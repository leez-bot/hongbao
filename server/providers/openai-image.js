import { randomUUID } from 'node:crypto';
import { asImageResult } from '../image-bytes.js';

function joinUrl(base, path) {
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

// 接口的报错可能原样带回请求内容，显示和打印前去掉密钥与图片数据。
function redact(text, apiKey) {
  const clean = text.replace(/data:[\w/+.-]+;base64,[\w+/=]*/g, '[图片数据]');
  return apiKey ? clean.replaceAll(apiKey, '[密钥]') : clean;
}

function describeFailure(err, timeoutMs, fallback) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return `生图接口超过 ${Math.round(timeoutMs / 1000)} 秒没有返回结果，已停止等待，但这次请求可能已经计费${timeoutMs < 300_000 ? '。经常这样时请增大 IMAGE_TIMEOUT_MS' : ''}`;
  }
  // Node 自带的 fetch 最多等 300 秒，IMAGE_TIMEOUT_MS 设得更大时会先走到这里。
  if (/^UND_ERR_(HEADERS|BODY)_TIMEOUT$/.test(err?.cause?.code)) return '生图接口超过 300 秒没有返回结果，已停止等待，但这次请求可能已经计费';
  return fallback;
}

function publicError(status, bodyText, apiKey) {
  let detail = '';
  try {
    const json = JSON.parse(bodyText);
    detail = json?.error?.message || json?.message || json?.error || '';
  } catch {
    detail = bodyText;
  }
  detail = redact(String(detail), apiKey).replace(/\s+/g, ' ').trim().slice(0, 180);
  if (status === 401 || status === 403) return '生图接口拒绝了密钥，请检查 IMAGE_API_KEY 和该服务的权限设置';
  if (status === 404) return '生图接口地址不存在，请检查 IMAGE_API_BASE 和路径是否与该服务文档一致';
  if (status === 429) return '生图接口请求过于频繁，请稍后再试';
  if (detail) return `生图接口返回错误（${status}）：${detail}`;
  return `生图接口返回错误（${status}）`;
}

function parseApiResponse(res, text, apiKey) {
  if (!res.ok) throw new Error(publicError(res.status, text, apiKey));
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('生图接口返回的不是 JSON，请核对该服务是否兼容 OpenAI 图片接口');
  }
}

async function downloadImage(url, timeoutMs) {
  let buf;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
  } catch {
    throw new Error('图片已经生成，但下载失败。重试会重新生成一张');
  }
  if (buf.length > 15_000_000) throw new Error('生图接口返回的图片过大');
  return asImageResult(buf);
}

async function imageFromPayload(payload, timeoutMs) {
  const item = payload?.data?.[0];
  if (!item) throw new Error('生图接口没有返回图片');
  if (item.b64_json) return asImageResult(Buffer.from(item.b64_json, 'base64'));
  if (item.url) return downloadImage(item.url, timeoutMs);
  throw new Error('生图接口返回中既没有 b64_json 也没有 url，请核对该服务的返回格式');
}

function appendOptional(target, image) {
  if (image.size) target.size = image.size;
  if (image.quality) target.quality = image.quality;
  if (image.responseFormat) target.response_format = image.responseFormat;
}

function multipart(fields, file, fieldName) {
  const boundary = `----hongbao${randomUUID()}`;
  const chunks = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    );
  }
  chunks.push(
    `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${file.name}"\r\nContent-Type: ${file.mime}\r\n\r\n`,
  );
  return {
    body: Buffer.concat([Buffer.from(chunks.join('')), file.data, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    type: `multipart/form-data; boundary=${boundary}`,
  };
}

const REFERENCE_MODES = ['edits', 'json', 'off'];

export function createOpenAIImageProvider(image) {
  if (!REFERENCE_MODES.includes(image.referenceMode)) {
    throw new Error(`未知的 IMAGE_REFERENCE "${image.referenceMode}"，可选值为 ${REFERENCE_MODES.join('、')}`);
  }
  const missing = [];
  if (/[{}]/.test(image.apiBase)) missing.push('IMAGE_API_BASE 里的业务空间 ID');
  if (!image.apiKey) missing.push('IMAGE_API_KEY');
  if (!image.model) missing.push('IMAGE_MODEL');
  const ready = missing.length === 0;
  const supportsReference = image.referenceMode !== 'off';

  async function request(url, { headers, body }) {
    let res;
    let text;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${image.apiKey}`, ...headers },
        body,
        signal: AbortSignal.timeout(image.timeoutMs),
      });
      text = await res.text();
    } catch (err) {
      const fallback = '无法连接生图接口，请检查 IMAGE_API_BASE 和网络';
      throw new Error(describeFailure(err, image.timeoutMs, fallback));
    }
    return imageFromPayload(parseApiResponse(res, text, image.apiKey), image.timeoutMs);
  }

  return {
    name: 'openai',
    isMock: false,
    ready,
    missing,
    supportsReference,
    notReadyMessage: `还没接上真实生图。请配置 ${missing.join('、') || '生图接口'} 后重启服务。`,
    async generate({ prompt, reference }) {
      if (!ready) throw new Error(this.notReadyMessage);
      if (reference && image.referenceMode === 'edits') {
        const fields = { model: image.model, prompt, n: '1' };
        appendOptional(fields, image);
        const form = multipart(
          fields,
          { name: reference.name || `reference.${reference.ext}`, mime: reference.mime, data: reference.data },
          image.editImageField,
        );
        return request(joinUrl(image.apiBase, image.editPath), {
          headers: { 'Content-Type': form.type },
          body: form.body,
        });
      }
      const payload = { model: image.model, prompt, n: 1 };
      if (reference && image.referenceMode === 'json') {
        payload.image = `data:${reference.mime};base64,${reference.data.toString('base64')}`;
      }
      appendOptional(payload, image);
      return request(joinUrl(image.apiBase, image.generatePath), {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    },
  };
}
