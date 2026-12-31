import { NextRequest, NextResponse } from "next/server"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"

const OUTPUT_DIR = join(process.cwd(), "output", "web")

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ name: string }> }
) {
  const { name } = await ctx.params
  if (!/^[a-zA-Z0-9._-]+\.(mp4|png|jpg|jpeg|webp)$/.test(name)) {
    return NextResponse.json({ error: "非法文件名" }, { status: 400 })
  }
  const path = join(OUTPUT_DIR, name)
  try {
    await stat(path)
  } catch {
    return NextResponse.json({ error: "文件不存在" }, { status: 404 })
  }
  const buf = await readFile(path)
  const type = name.endsWith(".mp4")
    ? "video/mp4"
    : name.endsWith(".png")
      ? "image/png"
      : "application/octet-stream"
  return new NextResponse(buf, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, max-age=3600",
    },
  })
}
