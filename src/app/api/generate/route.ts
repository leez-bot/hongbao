import { NextRequest, NextResponse } from "next/server"
import { generateImage } from "@/lib/providers/image"

export const maxDuration = 300

export async function POST(req: NextRequest) {
  let prompt: unknown
  try {
    const body = await req.json()
    prompt = body?.prompt
  } catch {
    return NextResponse.json({ error: "请求体不是有效 JSON" }, { status: 400 })
  }

  if (!prompt || typeof prompt !== "string" || prompt.length > 2000) {
    return NextResponse.json({ error: "invalid prompt" }, { status: 400 })
  }

  try {
    const result = await generateImage(prompt)
    return NextResponse.json({ url: result.url, stage: "done" })
  } catch (err) {
    const message = err instanceof Error ? err.message : "生成失败"
    console.error("Generate image error:", message)
    const status = /还没接上|未配置|未知的 IMAGE_PROVIDER/.test(message) ? 503 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
