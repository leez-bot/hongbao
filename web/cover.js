export const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败'));
    img.src = src;
  });

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

// 在原图上取一块与封面同比例的最大区域。position 为 0～1，表示它在多余方向上的位置。
export function cropRect(width, height, spec, position = 0.5) {
  const ratio = spec.width / spec.height;
  const axis = width / height > ratio ? 'x' : 'y';
  const w = axis === 'x' ? height * ratio : width;
  const h = axis === 'x' ? height : width / ratio;
  return { axis, x: (width - w) * position, y: (height - h) * position, w, h };
}

function drawCover(img, rect, spec) {
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, spec.width, spec.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, spec.width, spec.height);
  return canvas;
}

export async function cropToPng(img, rect, spec) {
  const blob = await toBlob(drawCover(img, rect, spec), 'image/png');
  if (!blob) throw new Error('裁剪失败，请换一张图片重试');
  return blob;
}

// 居中裁剪到目标尺寸，并降低质量直到满足体积上限。
export async function exportCover(src, spec) {
  const img = await loadImage(src);
  const canvas = drawCover(img, cropRect(img.naturalWidth, img.naturalHeight, spec), spec);
  for (let q = 92; q >= 20; q -= 4) {
    const blob = await toBlob(canvas, 'image/jpeg', q / 100);
    if (blob && blob.size <= spec.maxBytes) return blob;
  }
  throw new Error('无法把图片压缩到规定大小');
}

// 近似的拆红包页效果，仅用于预览。遮挡位置按微信红包封面开放平台“封面设计”里的示意图测量。
export function redPacketPreview(src) {
  return `<div class="packet">
    <img src="${src}" alt="" />
    <div class="packet-user"><div><i></i><b>微信用户的红包</b></div><span>恭喜发财，大吉大利</span></div>
    <svg class="packet-flap" viewBox="0 0 957 1571" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 1163 Q478.5 1393 957 1163 L957 1571 L0 1571Z" fill="#d9543b" stroke="#e8a35a" stroke-width="4"/>
    </svg>
    <div class="packet-open">开</div>
  </div>`;
}
