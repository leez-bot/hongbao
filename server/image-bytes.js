export function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (buf.toString('ascii', 0, 3) === 'GIF') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  const head = buf.toString('utf8', 0, Math.min(buf.length, 256)).trimStart();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) {
    return { ext: 'svg', mime: 'image/svg+xml' };
  }
  return null;
}

// PNG 的宽高固定在文件头的 IHDR 段。
export function pngSize(buf) {
  if (buf.length < 24 || sniffImage(buf)?.ext !== 'png') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export function asImageResult(buf) {
  const kind = sniffImage(buf);
  if (!kind) throw new Error('生图接口返回的内容不是可识别的图片');
  return { ext: kind.ext, mime: kind.mime, data: buf };
}
