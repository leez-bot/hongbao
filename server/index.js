import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, SPEC, config } from './config.js';
import { HttpError, createPipeline, publicReference } from './pipeline.js';
import { createImageProvider } from './providers/image.js';
import { createMarketProvider } from './providers/market.js';
import { createStore } from './store.js';
import { STYLES } from './styles.js';

const store = createStore(config.dataDir);
const image = createImageProvider(config.imageProvider);
const market = createMarketProvider(config.marketProvider);
const pipeline = createPipeline({ store, image, market });

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/cover.js': ['cover.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  const data = body instanceof Buffer ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(data);
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, '请求内容过大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function headerText(req, name) {
  const raw = String(req.headers[name] || '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

async function readJson(req) {
  try {
    const body = JSON.parse((await readBody(req, 64_000)).toString() || '{}');
    if (!body || typeof body !== 'object') throw new Error();
    return body;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, '请求格式错误');
  }
}

function imageStatus() {
  return {
    name: image.name,
    isMock: image.isMock,
    ready: image.ready,
    missing: image.missing || [],
    supportsReference: image.supportsReference,
    notice: image.isMock
      ? '当前是本地模拟生图，主题不会真正画进画面，也不能当作正式作品。要出真实封面，请把 IMAGE_PROVIDER 设为 openai 并配置密钥。'
      : image.ready
        ? ''
        : image.notReadyMessage,
  };
}

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const method = req.method;

  if (method === 'GET' && STATIC[path]) {
    const [file, type] = STATIC[path];
    return send(res, 200, await readFile(join(ROOT, 'web', file)), type);
  }
  if (method === 'GET' && path === '/api/state') {
    return send(res, 200, {
      spec: SPEC,
      styles: STYLES.map(({ id, name, bg, colors }) => ({ id, name, bg, colors })),
      providers: {
        image: imageStatus(),
        market: { name: market.name, isMock: market.isMock },
      },
      references: store.references().map(publicReference),
      covers: store.all(),
    });
  }
  if (method === 'POST' && path === '/api/covers') {
    return send(res, 201, await pipeline.generate(await readJson(req)));
  }
  if (method === 'POST' && path === '/api/covers/import') {
    const data = await readBody(req, SPEC.maxImportBytes);
    return send(res, 201, pipeline.importCover({ name: headerText(req, 'x-cover-name'), data }));
  }
  if (method === 'POST' && path === '/api/references') {
    const data = await readBody(req, SPEC.maxReferenceBytes);
    return send(res, 201, pipeline.addReference({ name: headerText(req, 'x-filename'), data }));
  }

  const refMatch = path.match(/^\/api\/references\/([\w-]+)$/);
  if (refMatch) {
    const ref = store.findReference(refMatch[1]);
    if (!ref) throw new HttpError(404, '参考图不存在');
    if (method === 'GET') return send(res, 200, store.readFile(ref.file), ref.mime);
    if (method === 'DELETE') return send(res, 200, pipeline.removeReference(ref.id));
  }

  const match = path.match(/^\/api\/covers\/([\w-]+)\/(\w+)$/);
  if (match) {
    const [, id, action] = match;
    if (method === 'POST') {
      if (action === 'regenerate') return send(res, 200, await pipeline.regenerate(id));
      if (action === 'confirm') return send(res, 200, pipeline.confirm(id));
      if (action === 'export') {
        const jpeg = await readBody(req, 1_000_000);
        return send(res, 200, pipeline.export(id, jpeg, Number(url.searchParams.get('v'))));
      }
      if (action === 'list') return send(res, 200, await pipeline.list(id, await readJson(req)));
    }
    if (method === 'GET') {
      const cover = store.find(id);
      if (cover && action === 'source') return send(res, 200, store.readFile(cover.source.file), cover.source.mime);
      if (cover?.upload && action === 'download') {
        return send(res, 200, store.readFile(cover.upload.file), 'image/jpeg', {
          'Content-Disposition': `attachment; filename="cover-${cover.id}.jpg"`,
        });
      }
    }
  }
  throw new HttpError(404, '页面不存在');
}

createServer((req, res) => {
  route(req, res).catch((err) => {
    if (!(err instanceof HttpError)) console.error(err);
    send(res, err.status || 500, { error: err.status ? err.message : '服务器错误' });
  });
}).listen(config.port, config.host, () => {
  const status = imageStatus();
  console.log(`红包封面 Demo 已启动：http://${config.host}:${config.port}`);
  if (status.notice) console.log(status.notice);
  else console.log(`生图服务：${status.name}${config.image.model ? ` / ${config.image.model}` : ''}`);
});
