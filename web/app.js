import { exportCover, redPacketPreview } from './cover.js';

const $ = (sel) => document.querySelector(sel);
const STATUS = { draft: '待确认', confirmed: '待导出', exported: '待上架', listed: '已上架' };
const DEFAULT_PRICE = 8.9;

let state = { covers: [], styles: [], spec: {} };
let styleId = null;
let activeId = null;
let busy = false;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const src = (c) => `/api/covers/${c.id}/source?v=${c.version}`;
const yuan = (cents) => (cents / 100).toFixed(2).replace(/\.?0+$/, '');

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidePopover();
  el.showPopover();
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.hidePopover(), 2500);
}

async function api(path, body) {
  const opts = body === undefined ? {} : { method: 'POST', body: body instanceof Blob ? body : JSON.stringify(body) };
  const res = await fetch(path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

function put(cover) {
  const i = state.covers.findIndex((c) => c.id === cover.id);
  if (i >= 0) state.covers[i] = cover;
  else state.covers.unshift(cover);
}

async function run(task) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  try {
    await task();
  } catch (err) {
    toast(err.message);
  } finally {
    busy = false;
    document.body.classList.remove('busy');
    render();
  }
}

const actions = {
  confirm: async (c) => put(await api(`/api/covers/${c.id}/confirm`, {})),
  regenerate: async (c) => put(await api(`/api/covers/${c.id}/regenerate`, {})),
  export: async (c) => {
    const blob = await exportCover(src(c), state.spec);
    put(await api(`/api/covers/${c.id}/export?v=${c.version}`, blob));
  },
  list: async (c, title, price) => put(await api(`/api/covers/${c.id}/list`, { title, price })),
};

function renderCards() {
  const covers = state.covers;
  $('#covers').innerHTML = covers.length
    ? covers
        .map(
          (c) => `<button type="button" class="card" data-id="${c.id}">
            ${c.status === 'draft' ? `<img class="raw" src="${src(c)}" alt="" />` : redPacketPreview(src(c))}
            <div class="card-body"><strong>${esc(c.theme)}</strong>
            <div><span class="muted">${esc(c.styleName)}</span><span class="tag ${c.status}">${STATUS[c.status]}</span></div></div>
          </button>`,
        )
        .join('')
    : '<p class="empty">还没有封面。在左侧输入主题、选择风格后点击“生成封面”。</p>';
  $('#batch-list').hidden = !covers.some((c) => c.status !== 'listed');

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
  if (c.status === 'draft') {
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
        <label>商品名<input name="title" maxlength="40" required value="${esc(`${c.theme} · ${c.styleName}`.slice(0, 40))}" /></label>
        <label>价格（元）<input name="price" type="number" min="0.01" max="999" step="0.01" required value="${DEFAULT_PRICE}" /></label>
        <button type="submit" class="primary">模拟上架</button>
      </form>`;
    } else {
      controls += `<div class="file"><b>${esc(c.listing.title)}</b>
        <span>¥${yuan(c.listing.priceCents)} · ${esc(c.listing.listingId)}</span>
        <button type="button" data-act="shop">去模拟店铺看看</button></div>`;
    }
  }
  if (c.status !== 'listed') controls += `<button type="button" data-act="regenerate">换一张</button>`;

  dialog.innerHTML = `<div class="detail-head"><h2>${esc(c.theme)} <span class="tag ${c.status}">${STATUS[c.status]}</span></h2>
      <button type="button" data-act="close" aria-label="关闭">×</button></div>
    <div class="detail-body">
      <figure><img class="raw" src="${src(c)}" alt="封面原图" /><figcaption>原图</figcaption></figure>
      ${c.status === 'draft' ? '' : `<figure>${redPacketPreview(src(c))}<figcaption>模拟预览（非官方）</figcaption></figure>`}
      <div class="controls">${controls}
        <details><summary>生图提示词</summary><p>${esc(c.prompt)}</p></details>
      </div>
    </div>`;
}

function render() {
  renderCards();
  renderDetail();
}

function showTab(tab) {
  for (const name of ['studio', 'shop']) $(`#${name}`).hidden = name !== tab;
  for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
}

$('#create-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const themes = $('#themes').value.split('\n').map((t) => t.trim()).filter(Boolean);
  run(async () => {
    const covers = await api('/api/covers', { themes, styleId });
    covers.forEach(put);
    toast(`已生成 ${covers.length} 张封面`);
  });
});

$('#styles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-style]');
  if (!b) return;
  styleId = b.dataset.style;
  for (const el of $('#styles').children) el.classList.toggle('active', el === b);
});

$('#batch-list').addEventListener('click', () => {
  const pending = state.covers.filter((c) => c.status !== 'listed');
  if (!confirm(`将跳过逐张检查，把 ${pending.length} 张封面以 ¥${DEFAULT_PRICE} 导出并模拟上架，确定吗？`)) return;
  run(async () => {
    for (const { id } of pending) {
      const cur = () => state.covers.find((c) => c.id === id);
      if (cur().status === 'draft') await actions.confirm(cur());
      if (cur().status === 'confirmed') await actions.export(cur());
      await actions.list(cur(), `${cur().theme} · ${cur().styleName}`.slice(0, 40), DEFAULT_PRICE);
    }
    toast(`已模拟上架 ${pending.length} 张封面`);
  });
});

document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) showTab(tab.dataset.tab);
  const card = e.target.closest('[data-id]');
  if (card) {
    activeId = card.dataset.id;
    renderDetail();
    $('#detail').showModal();
  }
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
styleId = state.styles[0].id;
$('#themes').placeholder = `最多 ${state.spec.maxBatch} 个主题`;
$('#styles').innerHTML = state.styles
  .map(
    (s) => `<button type="button" data-style="${s.id}" class="${s.id === styleId ? 'active' : ''}">
      <i style="background:linear-gradient(${s.bg[0]}, ${s.colors[0]})"></i>${esc(s.name)}</button>`,
  )
  .join('');
const mock = [state.providers.image.isMock && '生图', state.providers.market.isMock && '上架'].filter(Boolean);
$('#notice').textContent = mock.length ? `演示模式：${mock.join('和')}目前使用本地模拟实现，不会调用付费服务，也不会真正发布。` : '';
$('#notice').hidden = !mock.length;
render();
