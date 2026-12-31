import { NextRequest, NextResponse } from "next/server"
import { generateVideo, type LocalEffect } from "@/lib/providers/video"

export const maxDuration = 600

const EFFECTS = new Set(["petals", "snow", "sparkles", "confetti"])

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "请求体不是有效 JSON" }, { status: 400 })
  }

  const image = body.image
  const motionPrompt = typeof body.motionPrompt === "string" ? body.motionPrompt : ""
  const mode = body.mode === "ai" ? "ai" : "local"
  const effect = (EFFECTS.has(String(body.effect)) ? body.effect : "petals") as LocalEffect

  if (!image || typeof image !== "string" || image.length > 12_000_000) {
    return NextResponse.json({ error: "缺少有效的底图 image" }, { status: 400 })
  }

  try {
    const result = await generateVideo(image, motionPrompt || "Gentle festive motion, locked camera.", mode, effect)
    return NextResponse.json({
      url: result.url,
      filename: result.filename,
      mode,
      effect: mode === "local" ? effect : undefined,
      stage: "done",
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "视频生成失败"
    console.error("Generate video error:", message)
    const status = /还没接上|未启用|VIDEO_PROVIDER/.test(message) ? 503 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
