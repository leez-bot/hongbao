import { cropRect, cropToPng, exportCover, loadImage, redPacketPreview } from './cover.js';

const $ = (sel) => document.querySelector(sel);
const STATUS = { draft: '待确认', confirmed: '待导出', exported: '待上架', listed: '已上架' };
const TASK = { queued: '排队中', running: '生成中', failed: '生成失败', interrupted: '已中断' };
const POLL_MS = 1000;
const DEFAULT_PRICE = 8.9;
const IMPORT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_IMPORT_FILE = 30_000_000;

let state = { covers: [], spec: {}, references: [], providers: { image: {} } };
let referenceId = null;
let activeId = null;
let busy = false;
let importing = null;
let submitting = false;
let offline = false;
let clockOffset = 0;
let edits = 0;
let pollTimer = null;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const src = (c) => `/api/covers/${c.id}/source?v=${c.version}`;
const refSrc = (id) => `/api/references/${id}`;
// 描述可能很长，名称只取第一小句，最多 20 个字。
const shortName = (c) => {
  const chars = [...(c.theme.split(/[，。；！？]/)[0].trim() || c.theme)];
  return chars.length > 20 ? `${chars.slice(0, 19).join('')}…` : chars.join('');
};
const sourceLabel = (c) => (c.imported ? '导入成品图' : c.referenceId ? '描述 + 参考图' : '按描述生成');
const isActive = (c) => c.task?.state === 'queued' || c.task?.state === 'running';
const hasImage = (c) => c.version > 0;
const canList = (c) => hasImage(c) && !isActive(c) && c.status !== 'listed';
const tag = (c) => {
  const key = c.task?.state || c.status;
  return `<span class="tag ${key}">${TASK[key] || STATUS[key]}</span>`;
};
const yuan = (cents) => (cents / 100).toFixed(2).replace(/\.?0+$/, '');

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidePopover();
  el.showPopover();
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.hidePopover(), 3500);
}

async function api(path, body, method, headers) {
  const opts = { headers };
  if (body !== undefined || method) {
    opts.method = method || 'POST';
    if (body instanceof Blob) opts.body = body;
    else if (body !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new Error('连不上本地服务，请确认它还在运行');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

function applyProgress({ now, covers }) {
  clockOffset = Date.now() - now;
  if (JSON.stringify(covers) === JSON.stringify(state.covers)) return;
  const active = () => JSON.stringify(state.covers.find((c) => c.id === activeId));
  const before = active();
  state.covers = covers;
  renderCards();
  renderGenerate();
  // 详情没变就不重画，避免清掉正在填写的商品名和价格。
  if (active() !== before) renderDetail();
}

function setOffline(value) {
  if (offline === value) return;
  offline = value;
  renderNotice();
}

// 只要还有任务没结束就继续查进度；刷新页面后也会从这里接上。
function pollWhileActive() {
  if (pollTimer || !state.covers.some(isActive)) return;
  pollTimer = setTimeout(async () => {
    const seen = edits;
    try {
      const data = await api('/api/covers');
      // 查询期间用户做了别的操作时，这份结果可能已过时，等下一次。
      if (seen === edits && !busy) applyProgress(data);
      setOffline(false);
    } catch {
      setOffline(true);
    }
    pollTimer = null;
    pollWhileActive();
  }, POLL_MS);
}

const elapsed = (since) => {
  const s = Math.max(0, Math.floor((Date.now() - clockOffset - Date.parse(since)) / 1000));
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
};

setInterval(() => {
  if (offline) return;
  for (const el of document.querySelectorAll('[data-since]')) el.textContent = elapsed(el.dataset.since);
}, 1000);

function put(cover) {
  const i = state.covers.findIndex((c) => c.id === cover.id);
  if (i >= 0) state.covers[i] = cover;
  else state.covers.unshift(cover);
}

async function run(task) {
  if (busy) return;
  busy = true;
  edits += 1;
  document.body.classList.add('busy');
  try {
    await task();
  } catch (err) {
    toast(err.message);
  } finally {
    busy = false;
    edits += 1;
    document.body.classList.remove('busy');
    render();
  }
}

const actions = {
  confirm: async (c) => put(await api(`/api/covers/${c.id}/confirm`, {})),
  regenerate: async (c) => put(await api(`/api/covers/${c.id}/regenerate`, {})),
  discard: async (c) => {
    await api(`/api/covers/${c.id}`, undefined, 'DELETE');
    state.covers = state.covers.filter((x) => x.id !== c.id);
  },
  export: async (c) => {
    const blob = await exportCover(src(c), state.spec);
    put(await api(`/api/covers/${c.id}/export?v=${c.version}`, blob));
  },
  list: async (c, title, price) => put(await api(`/api/covers/${c.id}/list`, { title, price })),
};

function selectedReference() {
  return state.references.find((r) => r.id === referenceId) || null;
}

function renderNotice() {
  const image = state.providers.image || {};
  const notes = [];
  if (offline) notes.push('连不上本地服务，进度已停止更新。请确认终端里的服务还在运行，恢复后会自动接上。');
  if (image.notice) notes.push(image.notice);
  if (!image.ready) notes.push('没有密钥也可以用“导入成品图”，把现成图片做成封面。');
  if (state.providers.market?.isMock) notes.push('上架目前使用本地模拟，不会真正发布。');
  if (referenceId && image.ready && !image.isMock && !image.supportsReference) {
    notes.push('当前配置不会把参考图传给模型。参考图仍会显示在界面上。');
  }
  $('#notice').textContent = notes.join(' ');
  $('#notice').hidden = !notes.length;
  $('#notice').classList.toggle('warn', offline || Boolean(image.notice));
}

const themeLines = () => $('#themes').value.split('\n').map((t) => t.trim()).filter(Boolean);

function renderGenerate() {
  const left = state.covers.filter(isActive).length;
  const count = themeLines().length;
  const { maxBatch: max, maxDescription } = state.spec;
  const tooLong = themeLines().findIndex((t) => t.length > maxDescription);
  $('#generate').disabled = submitting || left > 0 || count > max || tooLong >= 0;
  $('#generate').textContent = submitting
    ? '正在提交…'
    : left
      ? `正在生成，还剩 ${left} 张…`
      : count > max
        ? `一次最多 ${max} 张，现在有 ${count} 行`
        : tooLong >= 0
          ? `第 ${tooLong + 1} 条描述超过 ${maxDescription} 字`
          : count
            ? `生成 ${count} 张封面`
            : '生成封面';
  $('#generate-hint').textContent = left ? '出一张显示一张。可以刷新页面，不会重复提交；请不要关闭终端里的服务。' : '';
}

function renderWaiting(c, kind) {
  const { task } = c;
  const place = !hasImage(c) && c.batch ? `<span>第 ${c.batch.index} 张，共 ${c.batch.total} 张</span>` : '';
  if (!isActive(c)) return `<div class="waiting ${kind} stopped"><strong>${TASK[task.state]}</strong>${place}</div>`;
  if (task.state === 'queued') {
    return `<div class="waiting ${kind}"><strong>排队中</strong>${place}<span class="muted">前面的完成后自动开始</span></div>`;
  }
  const limit = state.providers.image.timeoutSeconds;
  return `<div class="waiting ${kind}"><i class="spinner"></i><strong>${hasImage(c) ? '正在换一张' : '生成中'}</strong>${place}
    <span>已用 <span data-since="${task.startedAt}">${elapsed(task.startedAt)}</span></span>
    <span class="muted">接口 ${limit} 秒没返回会停止等待</span></div>`;
}

function renderCard(c) {
  const picture = !hasImage(c)
    ? renderWaiting(c, 'blank')
    : c.status === 'draft'
      ? `<img class="raw" src="${src(c)}" alt="" />`
      : redPacketPreview(src(c));
  const body = `<div class="thumb">${picture}${hasImage(c) && isActive(c) ? renderWaiting(c, 'cover') : ''}</div>
    <div class="card-body"><strong title="${esc(shortName(c))}">${esc(c.theme)}</strong>
    <div><span class="muted">${sourceLabel(c)}</span>${tag(c)}</div></div>`;
  const error = c.task?.error
    ? `<div class="card-error"><p>${esc(c.task.error)}</p><div>
        <button type="button" class="primary" data-card-act="regenerate" data-cover="${c.id}">重试</button>
        ${hasImage(c) ? '' : `<button type="button" data-card-act="discard" data-cover="${c.id}">移除</button>`}</div></div>`
    : '';
  return `<article class="card" data-state="${c.task?.state || 'done'}">
    ${hasImage(c) ? `<button type="button" class="card-main" data-id="${c.id}">${body}</button>` : body}${error}</article>`;
}

function renderReference() {
  const ref = selectedReference();
  $('#ref-preview').hidden = !ref;
  if (ref) {
    $('#ref-image').src = refSrc(ref.id);
    $('#ref-name').textContent = ref.name;
  }
  const others = state.references.filter((r) => r.id !== referenceId);
  $('#ref-list').innerHTML = others.length
    ? others
        .map(
          (r) => `<button type="button" class="ref-thumb" data-ref="${r.id}" title="${esc(r.name)}">
            <img src="${refSrc(r.id)}" alt="${esc(r.name)}" />
          </button>`,
        )
        .join('')
    : '';
  if (!state.providers.image?.supportsReference && referenceId) {
    $('#ref-hint').textContent = '已选中参考图。若接口支持，生成时会把它传给模型。';
  } else if (referenceId) {
    $('#ref-hint').textContent =
      '想保留图里的人物或物品，请在描述里写明，例如“以参考图里的小孩为主角，保持长相和发型”。不写明时，只借鉴构图和配色。';
  } else {
    $('#ref-hint').textContent = '可以上传照片或示例图，和描述一起交给模型。';
  }
}

function renderCards() {
  const covers = state.covers;
  $('#covers').innerHTML = covers.length
    ? covers.map(renderCard).join('')
    : '<p class="empty">还没有封面。在左侧写好画面描述后点击“生成封面”，或点右上角“导入成品图”。</p>';
  $('#batch-list').hidden = !covers.some(canList);

  const listed = covers.filter((c) => c.status === 'listed');
  $('#shop-count').textContent = listed.length;
  $('#listings').innerHTML = listed.length
    ? listed
        .map(
          (c) => `<button type="button" class="card" data-id="${c.id}">
            ${redPacketPreview(src(c))}
            <div class="card-body"><strong>${esc(c.listing.title)}</strong>
            <div><span class="price">¥${yuan(c.listing.priceCents)}</span><span class="muted">${esc(c.listing.listingId)}</span></div></div>
          </button>`,
        )
        .join('')
    : '<p class="empty">店铺还没有商品。先在工作台导出一张封面并上架。</p>';
}

function renderDetail() {
  const dialog = $('#detail');
  const c = state.covers.find((x) => x.id === activeId);
  if (!c) return;
  const { spec } = state;

  let controls = '';
  if (isActive(c)) {
    controls = '<p>现在这张会保留到新图完成。关闭窗口不影响生成。</p>';
  } else if (c.status === 'draft') {
    controls = `<p>先检查原图。确认后可以查看套上红包界面的效果。</p>
      <button type="button" class="primary" data-act="confirm">确认原图，查看预览</button>`;
  } else if (c.status === 'confirmed') {
    controls = `<p>右侧是近似的红包效果，导出文件只包含左侧原图。</p>
      <button type="button" class="primary" data-act="export">导出 JPEG</button>`;
  } else {
    const u = c.upload;
    controls = `<div class="file">
        <b>上传用文件</b>
        <span>${u.width}×${u.height} · ${(u.bytes / 1000).toFixed(0)} KB / 上限 ${spec.maxBytes / 1000} KB</span>
        <a href="/api/covers/${c.id}/download">下载 JPEG</a>
      </div>`;
    if (c.status === 'exported') {
      controls += `<form id="list-form">
        <label>商品名<input name="title" maxlength="40" required value="${esc(shortName(c))}" /></label>
        <label>价格（元）<input name="price" type="number" min="0.01" max="999" step="0.01" required value="${DEFAULT_PRICE}" /></label>
        <button type="submit" class="primary">模拟上架</button>
      </form>`;
    } else {
      controls += `<div class="file"><b>${esc(c.listing.title)}</b>
        <span>¥${yuan(c.listing.priceCents)} · ${esc(c.listing.listingId)}</span>
        <button type="button" data-act="shop">去模拟店铺看看</button></div>`;
    }
  }
  if (c.task?.error) {
    controls = `<div class="crop-warning"><b>换一张没有成功，原来的图还在。</b><br />${esc(c.task.error)}</div>${controls}`;
  }
  if (c.status !== 'listed' && !c.imported && !isActive(c)) controls += `<button type="button" data-act="regenerate">换一张</button>`;
  const refNote = c.usedReference
    ? '<p class="muted">这张图生成时使用了参考图。</p>'
    : c.referenceId
      ? '<p class="muted">当时选择了参考图，但当前接口没有把它传给模型。</p>'
      : '';

  dialog.innerHTML = `<div class="detail-head"><h2>${esc(shortName(c))} ${tag(c)}</h2>
      <button type="button" data-act="close" aria-label="关闭">×</button></div>
    <div class="detail-body">
      <figure><div class="thumb"><img class="raw" src="${src(c)}" alt="封面原图" />${isActive(c) ? renderWaiting(c, 'cover') : ''}</div><figcaption>原图</figcaption></figure>
      ${c.status === 'draft' ? '' : `<figure>${redPacketPreview(src(c))}<figcaption>模拟预览（非官方）</figcaption></figure>`}
      <div class="controls">${controls}${refNote}
        ${
          c.imported
            ? '<p class="muted">这张是导入的成品图，左侧是裁剪后的画面。</p>'
            : `<p class="description">${esc(c.theme)}</p>
              <details><summary>实际发送的提示词</summary><p>${esc(c.prompt)}</p></details>`
        }
      </div>
    </div>`;
}

function render() {
  renderNotice();
  renderReference();
  renderCards();
  renderGenerate();
  renderDetail();
  pollWhileActive();
}

function showTab(tab) {
  for (const name of ['studio', 'shop']) $(`#${name}`).hidden = name !== tab;
  for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
}

$('#create-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('#generate').disabled) return;
  const themes = themeLines();
  run(async () => {
    const image = state.providers.image || {};
    if (!image.ready) throw new Error(image.notice || '还没接上真实生图');
    submitting = true;
    renderGenerate();
    try {
      applyProgress(await api('/api/covers', { themes, referenceId }));
    } catch (err) {
      // 可能已经提交成功只是没收到回应，或另一个页面正在生成：先取回真实进度。
      await api('/api/covers').then(applyProgress, () => {});
      throw err;
    } finally {
      submitting = false;
    }
  });
});

$('#themes').addEventListener('input', renderGenerate);

$('#covers').addEventListener('click', (e) => {
  const button = e.target.closest('[data-card-act]');
  if (!button) return;
  const cover = state.covers.find((c) => c.id === button.dataset.cover);
  run(() => actions[button.dataset.cardAct](cover));
});

$('#ref-file').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  run(async () => {
    const res = await fetch('/api/references', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
      body: file,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '上传失败');
    state.references.unshift(data);
    referenceId = data.id;
    toast('参考图已上传');
  });
});

$('#ref-clear').addEventListener('click', () => {
  referenceId = null;
  render();
});

$('#ref-list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-ref]');
  if (!btn) return;
  referenceId = btn.dataset.ref;
  render();
});

$('#batch-list').addEventListener('click', () => {
  const pending = state.covers.filter(canList);
  if (!confirm(`将跳过逐张检查，把 ${pending.length} 张封面以 ¥${DEFAULT_PRICE} 导出并模拟上架，确定吗？`)) return;
  run(async () => {
    for (const { id } of pending) {
      const cur = () => state.covers.find((c) => c.id === id);
      if (cur().status === 'draft') await actions.confirm(cur());
      if (cur().status === 'confirmed') await actions.export(cur());
      await actions.list(cur(), shortName(cur()), DEFAULT_PRICE);
    }
    toast(`已模拟上架 ${pending.length} 张封面`);
  });
});

document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) showTab(tab.dataset.tab);
  const card = e.target.closest('[data-id]');
  if (card) openDetail(card.dataset.id);
});

function openDetail(id) {
  activeId = id;
  renderDetail();
  $('#detail').showModal();
}

const importer = $('#importer');

function renderCrop() {
  const { img, position } = importing;
  const { naturalWidth: width, naturalHeight: height } = img;
  const { spec } = state;
  const rect = cropRect(width, height, spec, position);
  Object.assign($('#crop-frame').style, {
    left: `${(rect.x / width) * 100}%`,
    top: `${(rect.y / height) * 100}%`,
    width: `${(rect.w / width) * 100}%`,
    height: `${(rect.h / height) * 100}%`,
  });
  const horizontal = rect.axis === 'x';
  const before = Math.round(horizontal ? rect.x : rect.y);
  const total = Math.round(horizontal ? width - rect.w : height - rect.h);
  const percent = Math.round((total / (horizontal ? width : height)) * 100);
  const [first, second] = horizontal ? ['左侧', '右侧'] : ['上方', '下方'];
  $('#crop-position-row').hidden = !total;
  $('#crop-position').value = Math.round(position * 100);
  $('#crop-info').textContent = total
    ? `原图 ${width}×${height}，和封面 ${spec.width}×${spec.height} 的比例不同。框外变暗的部分会被裁掉：${first} ${before} 像素、${second} ${total - before} 像素，共约 ${percent}%。拖动方框可以调整。`
    : `原图 ${width}×${height}，比例与封面 ${spec.width}×${spec.height} 一致，不需要裁剪。`;
  const enlarged = rect.w < spec.width;
  $('#crop-warning').hidden = !enlarged;
  $('#crop-warning').textContent = enlarged
    ? `保留区域只有 ${Math.round(rect.w)}×${Math.round(rect.h)}，会放大到 ${spec.width}×${spec.height}，画面可能不够清晰。`
    : '';
}

$('#import-open').addEventListener('click', () => $('#import-file').click());

$('#import-file').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  run(async () => {
    if (!IMPORT_TYPES.includes(file.type)) throw new Error('成品图只支持 PNG、JPEG、WebP 或 GIF');
    if (file.size > MAX_IMPORT_FILE) throw new Error(`成品图不能超过 ${MAX_IMPORT_FILE / 1e6} MB`);
    const url = URL.createObjectURL(file);
    let img;
    try {
      img = await loadImage(url);
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
    importing = { url, img, position: 0.5 };
    $('#crop-image').src = url;
    $('#import-name').value = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 40);
    renderCrop();
    importer.showModal();
  });
});

$('#crop-position').addEventListener('input', (e) => {
  importing.position = Number(e.target.value) / 100;
  renderCrop();
});

$('#crop-box').addEventListener('pointerdown', (e) => {
  const box = $('#crop-box');
  const { width, height } = box.getBoundingClientRect();
  const { img, position } = importing;
  const { axis, w, h } = cropRect(img.naturalWidth, img.naturalHeight, state.spec);
  const room = axis === 'x' ? width * (1 - w / img.naturalWidth) : height * (1 - h / img.naturalHeight);
  if (room < 1) return;
  const move = (ev) => {
    const delta = axis === 'x' ? ev.clientX - e.clientX : ev.clientY - e.clientY;
    importing.position = Math.min(1, Math.max(0, position + delta / room));
    renderCrop();
  };
  const stop = () => {
    box.removeEventListener('pointermove', move);
    box.removeEventListener('pointerup', stop);
    box.removeEventListener('pointercancel', stop);
  };
  box.setPointerCapture(e.pointerId);
  box.addEventListener('pointermove', move);
  box.addEventListener('pointerup', stop);
  box.addEventListener('pointercancel', stop);
});

$('#import-close').addEventListener('click', () => importer.close());
importer.addEventListener('close', () => {
  URL.revokeObjectURL(importing.url);
  $('#crop-image').removeAttribute('src');
  importing = null;
});

$('#import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  run(async () => {
    const { img, position } = importing;
    const rect = cropRect(img.naturalWidth, img.naturalHeight, state.spec, position);
    const png = await cropToPng(img, rect, state.spec);
    const name = encodeURIComponent($('#import-name').value.trim());
    const cover = await api('/api/covers/import', png, 'POST', { 'X-Cover-Name': name });
    put(cover);
    importer.close();
    openDetail(cover.id);
    toast('已导入，请检查画面后确认');
  });
});

const dialog = $('#detail');
dialog.addEventListener('close', () => (activeId = null));
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) return dialog.close();
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  if (act === 'close' || act === 'shop') {
    dialog.close();
    if (act === 'shop') showTab('shop');
    return;
  }
  run(() => actions[act](state.covers.find((c) => c.id === activeId)));
});
dialog.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  run(async () => {
    await actions.list(state.covers.find((c) => c.id === activeId), form.get('title'), Number(form.get('price')));
    toast('已模拟上架');
  });
});

state = await api('/api/state');
clockOffset = Date.now() - state.now;
$('#max-description').textContent = state.spec.maxDescription;
$('#themes').placeholder = `例如：
一只戴红围巾的橘猫坐在雪地里，身后是暖黄色灯笼，水彩插画，写上“新年快乐”四个字
每行一张，最多 ${state.spec.maxBatch} 行`;
render();
