import { SPEC } from './config.js';

// 读取 JPEG 的 SOF 段拿到宽高。
export function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

export function validateCoverJpeg(buf) {
  const size = jpegSize(buf);
  if (!size) return '文件不是有效的 JPEG';
  if (size.width !== SPEC.width || size.height !== SPEC.height) {
    return `尺寸应为 ${SPEC.width}×${SPEC.height}，实际为 ${size.width}×${size.height}`;
  }
  if (buf.length > SPEC.maxBytes) return `文件超过 ${SPEC.maxBytes} 字节`;
  return null;
}
