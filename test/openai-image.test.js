import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { createOpenAIImageProvider } from '../server/providers/openai-image.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const reference = { name: 'ref.png', ext: 'png', mime: 'image/png', data: PNG };

let server;
let origin;
let seen;

before(async () => {
  server = createServer(async (req, res) => {
    if (req.url === '/result.png') return res.end(PNG);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ created: 1, data: [{ url: `${origin}/result.png` }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => (seen = []));

const provider = (overrides) =>
  createOpenAIImageProvider({
    apiKey: 'test-key',
    apiBase: `${origin}/compatible-mode/v1`,
    model: 'qwen-image-3.5',
    size: '960x1280',
    generatePath: '/images/generations',
    editPath: '/images/edits',
    editImageField: 'image',
    referenceMode: 'json',
    timeoutMs: 5000,
    ...overrides,
  });

// 字段依据：https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference
test('json 方式把参考图作为 data URI 发到文生图接口', async () => {
  const result = await provider().generate({ prompt: '新年好梦', reference });
  assert.equal(seen.length, 1);
  const [{ method, url, headers, body }] = seen;
  assert.equal(method, 'POST');
  assert.equal(url, '/compatible-mode/v1/images/generations');
  assert.equal(headers['content-type'], 'application/json');
  assert.equal(headers.authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(body), {
    model: 'qwen-image-3.5',
    prompt: '新年好梦',
    n: 1,
    size: '960x1280',
    image: `data:image/png;base64,${PNG.toString('base64')}`,
  });
  assert.deepEqual(result.data, PNG);
});

test('没有参考图时不发送 image 字段', async () => {
  await provider().generate({ prompt: '新年好梦', reference: null });
  assert.equal('image' in JSON.parse(seen[0].body), false);
});

test('edits 方式仍以 multipart 上传到编辑接口', async () => {
  await provider({ referenceMode: 'edits' }).generate({ prompt: '新年好梦', reference });
  const [{ url, headers, body }] = seen;
  assert.equal(url, '/compatible-mode/v1/images/edits');
  assert.match(headers['content-type'], /^multipart\/form-data; boundary=/);
  assert.ok(body.includes('name="image"; filename="ref.png"'));
  assert.ok(body.includes(PNG));
});

test('没填业务空间 ID 时视为未配置，不发请求', async () => {
  const p = provider({ apiBase: 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1' });
  assert.equal(p.ready, false);
  await assert.rejects(p.generate({ prompt: 'x' }), /业务空间 ID/);
});

test('拒绝未知的参考图方式', () => {
  assert.throws(() => provider({ referenceMode: 'edit' }), /IMAGE_REFERENCE/);
});

test('接口报错里的密钥和图片数据不会外泄', async () => {
  const echo = createServer((req, res) => {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'bad test-key image data:image/png;base64,AAAA+/== end' } }));
  });
  await new Promise((resolve) => echo.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${echo.address().port}`;
  await assert.rejects(provider({ apiBase }).generate({ prompt: 'x', reference }), {
    message: '生图接口返回错误（400）：bad [密钥] image [图片数据] end',
  });
  echo.close();
});

test('超时给出中文原因', async () => {
  const slow = createServer(() => {});
  await new Promise((resolve) => slow.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${slow.address().port}`;
  await assert.rejects(provider({ apiBase, timeoutMs: 1000 }).generate({ prompt: 'x' }), /超过 1 秒没有返回结果/);
  slow.closeAllConnections();
  slow.close();
});

test('Node 自带的 300 秒上限先触发时，也给出中文超时原因', async (t) => {
  for (const code of ['UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']) {
    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed', { cause: Object.assign(new Error(), { code }) });
    });
    await assert.rejects(provider({ timeoutMs: 300_000 }).generate({ prompt: 'x' }), /超过 300 秒没有返回结果/);
  }
});

test('没配 IMAGE_TIMEOUT_MS 时默认等 300 秒', () => {
  const script = "import('./server/config.js').then(({ config }) => console.log(config.image.timeoutMs))";
  // 空值按没配处理，同时避免读到本机 .env 里的设置。
  const out = execFileSync(process.execPath, ['-e', script], { env: { ...process.env, IMAGE_TIMEOUT_MS: '' } });
  assert.equal(Number(out), 300_000);
});
