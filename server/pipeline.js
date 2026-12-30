import { randomInt, randomUUID } from 'node:crypto';
import { SPEC } from './config.js';
import { pngSize, sniffImage } from './image-bytes.js';
import { validateCoverJpeg } from './jpeg.js';
import { buildPrompt, getStyle } from './styles.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function safeName(name) {
  const base = String(name || 'reference')
    .replace(/[/\\?%*:|"<>]/g, '')
    .trim()
    .slice(0, 80);
  return base || 'reference';
}

export const isActive = (cover) => cover.task?.state === 'queued' || cover.task?.state === 'running';

const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();
const seconds = (ms) => (ms / 1000).toFixed(1);

function logToTerminal(message) {
  console.log(`[生图 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${message}`);
}

// 封面状态流转：pending（还没有图）-> draft -> confirmed -> exported -> listed
// 生图进度单独记在 cover.task：queued -> running -> 成功后清空，或 failed / interrupted。
// 这样“换一张”失败时，原来的图和状态都不受影响。
export function createPipeline({ store, image, market, concurrency = 1, log = logToTerminal }) {
  const queue = [];
  let running = 0;

  function get(id, ...allowed) {
    const cover = store.find(id);
    if (!cover) throw new HttpError(404, '封面不存在');
    if (isActive(cover)) throw new HttpError(409, '这张封面正在生成，请等它完成');
    if (allowed.length && !allowed.includes(cover.status)) throw new HttpError(409, '当前状态不能执行此操作');
    return cover;
  }

  function requireImage() {
    if (!image.ready) throw new HttpError(503, image.notReadyMessage);
  }

  function loadReference(referenceId) {
    if (!referenceId) return null;
    const ref = store.findReference(referenceId);
    if (!ref) throw new HttpError(400, '参考图不存在，请重新上传');
    return {
      id: ref.id,
      name: ref.name,
      mime: ref.mime,
      ext: ref.ext,
      data: store.readFile(ref.file),
    };
  }

  async function render(cover) {
    const style = getStyle(cover.styleId);
    const reference = loadReference(cover.referenceId);
    const usedReference = Boolean(reference && image.supportsReference);
    const seed = randomInt(1, 2 ** 31);
    const version = (cover.version || 0) + 1;
    const prompt = buildPrompt(cover.theme, style, { hasReference: Boolean(reference) });
    const result = await image.generate({ prompt, style, seed, reference: usedReference ? reference : null });
    const file = store.writeFile(`${cover.id}-v${version}.${result.ext}`, result.data);
    Object.assign(cover, {
      seed,
      version,
      prompt,
      usedReference,
      source: { file, mime: result.mime, provider: image.name },
      status: 'draft',
      upload: null,
    });
  }

  async function work(cover) {
    const started = Date.now();
    const { index, total } = cover.batch || {};
    const label = `${cover.id}「${oneLine(cover.theme)}」${cover.version ? '换一张' : total ? `第 ${index}/${total} 张` : ''}`;
    cover.task = { state: 'running', startedAt: new Date(started).toISOString() };
    // 先落盘再调用接口：服务中途退出时，重启后能认出这张可能已经提交过。
    store.save();
    log(`开始 ${label}${cover.referenceId && image.supportsReference ? '，带参考图' : ''}`);
    try {
      await render(cover);
      cover.task = null;
      log(`成功 ${label}，用时 ${seconds(Date.now() - started)} 秒`);
    } catch (err) {
      const error = oneLine(err.message || '生图失败');
      cover.task = { ...cover.task, state: 'failed', error, endedAt: new Date().toISOString() };
      log(`失败 ${label}，用时 ${seconds(Date.now() - started)} 秒：${error}`);
    }
    touch(cover);
  }

  function pump() {
    while (running < concurrency && queue.length) {
      const cover = queue.shift();
      running += 1;
      work(cover)
        .catch((err) => console.error(err))
        .finally(() => {
          running -= 1;
          pump();
        });
    }
  }

  function enqueue(covers) {
    for (const cover of covers) cover.task = { state: 'queued' };
    store.save();
    queue.push(...covers);
    pump();
  }

  function touch(cover) {
    cover.updatedAt = new Date().toISOString();
    store.save();
    return cover;
  }

  function commit(cover) {
    cover.task = null;
    return touch(cover);
  }

  return {
    // 只在启动时调用。上次没跑完的任务标为中断，是否重试由用户决定，避免重复扣费。
    recover() {
      const left = store.all().filter(isActive);
      for (const cover of left) {
        const submitted = cover.task.state === 'running';
        cover.task = {
          ...cover.task,
          state: 'interrupted',
          error: submitted
            ? '服务中途停止，没有收到结果。这次请求可能已经计费，重试会再请求一次。'
            : '服务停止时还在排队，没有提交给生图接口。',
        };
      }
      if (!left.length) return;
      store.save();
      log(`上次有 ${left.length} 张没有完成，已标为中断，不会自动重试`);
    },

    generate({ themes, styleId, referenceId }) {
      requireImage();
      const style = getStyle(styleId);
      if (!style) throw new HttpError(400, '请选择风格');
      if (referenceId) loadReference(referenceId);
      const list = (Array.isArray(themes) ? themes : [])
        .map((t) => String(t).trim())
        .filter(Boolean);
      if (!list.length) throw new HttpError(400, '请输入至少一个主题');
      if (list.length > SPEC.maxBatch) throw new HttpError(400, `一次最多生成 ${SPEC.maxBatch} 张`);
      if (list.some((t) => t.length > 40)) throw new HttpError(400, '每个主题最多 40 个字');
      const left = store.all().filter(isActive).length;
      if (left) throw new HttpError(409, `还有 ${left} 张正在生成，请等它们完成后再提交`);

      const now = new Date().toISOString();
      const covers = list.map((theme, i) => ({
        id: randomUUID().slice(0, 12),
        theme,
        styleId,
        styleName: style.name,
        referenceId: referenceId || null,
        batch: { index: i + 1, total: list.length },
        version: 0,
        status: 'pending',
        upload: null,
        createdAt: now,
        updatedAt: now,
        listing: null,
      }));
      // 新封面加在列表最前，倒序添加才能让第 1 张排在第一位。
      for (const cover of covers.toReversed()) store.add(cover);
      enqueue(covers);
      return covers;
    },

    // 裁剪在浏览器里由用户确认，这里只接收裁好的成图，避免服务端再悄悄改动画面。
    importCover({ name, data }) {
      const theme = String(name || '').trim();
      if (!theme || theme.length > 40) throw new HttpError(400, '封面名称为 1～40 个字');
      const size = pngSize(data);
      if (!size) throw new HttpError(400, '导入的图片格式不正确，请在页面上重新选择');
      if (size.width !== SPEC.width || size.height !== SPEC.height) {
        throw new HttpError(400, `导入的图片应先裁剪为 ${SPEC.width}×${SPEC.height}`);
      }
      const id = randomUUID().slice(0, 12);
      const now = new Date().toISOString();
      const cover = store.add({
        id,
        theme,
        styleId: null,
        styleName: '导入成品图',
        imported: true,
        version: 1,
        source: { file: store.writeFile(`${id}-v1.png`, data), mime: 'image/png', provider: 'import' },
        status: 'draft',
        upload: null,
        createdAt: now,
        updatedAt: now,
        listing: null,
      });
      store.save();
      return cover;
    },

    // “换一张”和失败后的重试都走这里。
    regenerate(id) {
      const cover = get(id, 'pending', 'draft', 'confirmed', 'exported');
      if (cover.imported) throw new HttpError(409, '导入的成品图不能重新生成，请重新导入');
      requireImage();
      enqueue([cover]);
      return cover;
    },

    discard(id) {
      get(id, 'pending');
      store.remove(id);
      store.save();
      return { ok: true };
    },

    confirm(id) {
      const cover = get(id, 'draft');
      cover.status = 'confirmed';
      return commit(cover);
    },

    export(id, jpeg, version) {
      const cover = get(id, 'confirmed');
      if (version !== cover.version) throw new HttpError(409, '原图已更新，请重新预览');
      const error = validateCoverJpeg(jpeg);
      if (error) throw new HttpError(400, error);
      cover.upload = {
        file: store.writeFile(`${cover.id}-cover.jpg`, jpeg),
        width: SPEC.width,
        height: SPEC.height,
        bytes: jpeg.length,
      };
      cover.status = 'exported';
      return commit(cover);
    },

    async list(id, { title, price }) {
      const cover = get(id, 'exported');
      title = String(title || '').trim();
      price = Number(price);
      if (!title || title.length > 40) throw new HttpError(400, '商品名为 1～40 个字');
      if (!Number.isFinite(price) || price <= 0 || price > 999) throw new HttpError(400, '价格需在 0.01～999 元之间');
      const cents = Math.round(price * 100);
      if (cents < 1) throw new HttpError(400, '价格需在 0.01～999 元之间');
      const result = await market.list({ coverId: cover.id, title, price: cents, file: cover.upload.file });
      cover.listing = { ...result, title, priceCents: cents, listedAt: new Date().toISOString() };
      cover.status = 'listed';
      return commit(cover);
    },

    addReference({ name, data }) {
      if (store.references().length >= SPEC.maxReferences) {
        throw new HttpError(400, `最多保存 ${SPEC.maxReferences} 张参考图，请先删除不用的`);
      }
      if (!data?.length) throw new HttpError(400, '请选择一张参考图');
      if (data.length > SPEC.maxReferenceBytes) throw new HttpError(413, '参考图不能超过 8 MB');
      const kind = sniffImage(data);
      if (!kind || kind.ext === 'svg') throw new HttpError(400, '参考图只支持 PNG、JPEG、WebP 或 GIF');
      const id = randomUUID().slice(0, 12);
      const ref = {
        id,
        name: safeName(name),
        file: store.writeFile(`ref-${id}.${kind.ext}`, data),
        mime: kind.mime,
        ext: kind.ext,
        bytes: data.length,
        createdAt: new Date().toISOString(),
      };
      store.addReference(ref);
      store.save();
      return publicReference(ref);
    },

    removeReference(id) {
      const ref = store.removeReference(id);
      if (!ref) throw new HttpError(404, '参考图不存在');
      store.save();
      return { ok: true };
    },
  };
}

export function publicReference(ref) {
  return {
    id: ref.id,
    name: ref.name,
    mime: ref.mime,
    bytes: ref.bytes,
    createdAt: ref.createdAt,
  };
}
