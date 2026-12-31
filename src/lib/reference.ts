import type { ReferenceImage } from "@/lib/providers/image"

/** 参考图上限 8 MB */
export const MAX_REFERENCE_BYTES = 8 * 1024 * 1024

export const REFERENCE_TYPES_LABEL = "PNG、JPEG、WebP 或 GIF"

type Mime = ReferenceImage["mime"]

/** 按文件头判断真实格式，不信任扩展名或声明的类型 */
export function sniffImage(buf: Buffer): { ext: string; mime: Mime } | null {
  if (buf.length < 12) return null
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", mime: "image/png" }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" }
  }
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return { ext: "webp", mime: "image/webp" }
  }
  if (buf.toString("ascii", 0, 3) === "GIF") {
    return { ext: "gif", mime: "image/gif" }
  }
  return null
}

export class ReferenceError extends Error {}

function checkBytes(data: Buffer, name: string): ReferenceImage {
  if (data.length === 0) throw new ReferenceError("参考图是空文件")
  if (data.length > MAX_REFERENCE_BYTES) throw new ReferenceError("参考图不能超过 8 MB")
  const kind = sniffImage(data)
  if (!kind) throw new ReferenceError(`参考图只支持 ${REFERENCE_TYPES_LABEL}`)
  const safeName = (name || "").replace(/[^\w.\-\u4e00-\u9fa5]/g, "_").slice(0, 80)
  return {
    name: safeName && /\.[a-z0-9]+$/i.test(safeName) ? safeName : `reference.${kind.ext}`,
    mime: kind.mime,
    data,
  }
}

/** 解析页面传来的 data URL 参考图 */
export function parseReferenceDataUrl(value: unknown, name = ""): ReferenceImage {
  if (typeof value !== "string") throw new ReferenceError("参考图格式不正确")
  const m = /^data:([\w.+-]+\/[\w.+-]+)?(;base64)?,([\s\S]*)$/.exec(value)
  if (!m || !m[2]) throw new ReferenceError("参考图格式不正确")
  const b64 = m[3].replace(/\s+/g, "")
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw new ReferenceError("参考图数据无效")
  // 先按 base64 长度估算大小，避免解码超大内容
  if (Math.floor((b64.length * 3) / 4) > MAX_REFERENCE_BYTES + 2) {
    throw new ReferenceError("参考图不能超过 8 MB")
  }
  return checkBytes(Buffer.from(b64, "base64"), name)
}

/** 解析 multipart 上传的参考图 */
export async function parseReferenceFile(file: File): Promise<ReferenceImage> {
  if (file.size > MAX_REFERENCE_BYTES) throw new ReferenceError("参考图不能超过 8 MB")
  return checkBytes(Buffer.from(await file.arrayBuffer()), file.name)
}
