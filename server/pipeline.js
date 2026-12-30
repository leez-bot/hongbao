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

// 封面状态流转：draft -> confirmed -> exported -> listed
export function createPipeline({ store, image, market }) {
  function get(id, ...allowed) {
    const cover = store.find(id);
    if (!cover) throw new HttpError(404, '封面不存在');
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
    requireImage();
    const style = getStyle(cover.styleId);
    const reference = loadReference(cover.referenceId);
    cover.seed = randomInt(1, 2 ** 31);
    cover.version = (cover.version || 0) + 1;
    cover.prompt = buildPrompt(cover.theme, style, { hasReference: Boolean(reference) });
    let result;
    try {
      result = await image.generate({
        prompt: cover.prompt,
        style,
        seed: cover.seed,
        reference: reference && image.supportsReference ? reference : null,
      });
    } catch (err) {
      throw new HttpError(err.status || 502, err.message || '生图失败');
    }
    cover.source = {
      file: store.writeFile(`${cover.id}-v${cover.version}.${result.ext}`, result.data),
      mime: result.mime,
      provider: image.name,
    };
    cover.usedReference = Boolean(reference && image.supportsReference);
    cover.status = 'draft';
    cover.upload = null;
  }

  function commit(cover) {
    cover.updatedAt = new Date().toISOString();
    store.save();
    return cover;
  }

  return {
    async generate({ themes, styleId, referenceId }) {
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

      const covers = [];
      for (const theme of list) {
        const now = new Date().toISOString();
        const cover = {
          id: randomUUID().slice(0, 12),
          theme,
          styleId,
          styleName: style.name,
          prompt: buildPrompt(theme, style, { hasReference: Boolean(referenceId) }),
          referenceId: referenceId || null,
          createdAt: now,
          updatedAt: now,
          listing: null,
        };
        await render(cover);
        covers.push(store.add(cover));
        store.save();
      }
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

    async regenerate(id) {
      const cover = get(id, 'draft', 'confirmed', 'exported');
      if (cover.imported) throw new HttpError(409, '导入的成品图不能重新生成，请重新导入');
      await render(cover);
      return commit(cover);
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
