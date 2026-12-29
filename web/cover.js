const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('原图加载失败'));
    img.src = src;
  });

const toJpeg = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

// 居中裁剪到目标尺寸，并降低质量直到满足体积上限。
export async function exportCover(src, spec) {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, spec.width, spec.height);
  const scale = Math.max(spec.width / img.naturalWidth, spec.height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, (spec.width - w) / 2, (spec.height - h) / 2, w, h);

  for (let q = 92; q >= 20; q -= 4) {
    const blob = await toJpeg(canvas, q / 100);
    if (blob && blob.size <= spec.maxBytes) return blob;
  }
  throw new Error('无法把图片压缩到规定大小');
}

// 近似的红包展示效果，仅用于预览。
export function redPacketPreview(src) {
  return `<div class="packet">
    <img src="${src}" alt="" />
    <div class="packet-user"><i></i><b>微信用户</b><span>恭喜发财，大吉大利</span></div>
    <svg class="packet-flap" viewBox="0 0 957 1278" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 875 Q478.5 1015 957 875 L957 1278 L0 1278Z" fill="#d9543b" stroke="#e8a35a" stroke-width="4"/>
    </svg>
    <div class="packet-open">开</div>
  </div>`;
}
