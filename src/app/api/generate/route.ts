import { NextRequest, NextResponse } from "next/server"
import { generateImage, type ReferenceImage } from "@/lib/providers/image"
import {
  MAX_REFERENCE_BYTES,
  ReferenceError,
  parseReferenceDataUrl,
  parseReferenceFile,
} from "@/lib/reference"

export const maxDuration = 300

// base64 后的参考图约为原文件的 4/3，再留出提示词和 JSON 的空间
const MAX_JSON_BYTES = Math.ceil((MAX_REFERENCE_BYTES * 4) / 3) + 64 * 1024

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

export async function POST(req: NextRequest) {
  let prompt: unknown
  let reference: ReferenceImage | null = null
  const contentType = req.headers.get("content-type") || ""

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData()
      prompt = form.get("prompt")
      const file = form.get("reference")
      if (file instanceof File && file.size > 0) reference = await parseReferenceFile(file)
    } else {
      const raw = await req.text()
      if (raw.length > MAX_JSON_BYTES) return bad("参考图不能超过 8 MB", 413)
      let body: Record<string, unknown>
      try {
        body = JSON.parse(raw)
      } catch {
        return bad("请求体不是有效 JSON")
      }
      prompt = body?.prompt
      const ref = body?.reference
      if (ref != null && ref !== "") {
        const name = typeof body?.referenceName === "string" ? body.referenceName : ""
        reference = parseReferenceDataUrl(ref, name)
      }
    }
  } catch (err) {
    if (err instanceof ReferenceError) return bad(err.message)
    return bad("请求内容无法解析")
  }

  if (!prompt || typeof prompt !== "string" || prompt.length > 2000) {
    return bad("invalid prompt")
  }

  try {
    const result = await generateImage(prompt, reference)
    return NextResponse.json({
      url: result.url,
      stage: "done",
      referenceProvided: Boolean(reference),
      usedReference: result.usedReference,
      referenceNote: result.referenceNote,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "生成失败"
    console.error("Generate image error:", message)
    const status = /还没接上|未配置|未知的 IMAGE_PROVIDER|未知的 IMAGE_REFERENCE/.test(message)
      ? 503
      : 500
    return NextResponse.json({ error: message }, { status })
  }
}
