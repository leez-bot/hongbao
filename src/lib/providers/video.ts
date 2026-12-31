import { mkdir, writeFile, readFile } from "node:fs/promises"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { spawn } from "node:child_process"
import { videoConfig, videoMissing } from "@/lib/env"

export type VideoResult = {
  /** 可下载的相对路径，如 /api/files/xxx.mp4 */
  url: string
  filename: string
}

const OUTPUT_DIR = join(process.cwd(), "output", "web")

async function ensureOutDir() {
  await mkdir(OUTPUT_DIR, { recursive: true })
}

function redact(text: string, apiKey: string): string {
  return apiKey ? text.split(apiKey).join("[密钥]") : text
}

async function downloadToFile(url: string, dest: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`下载视频失败：HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(dest, buf)
}

function runFfmpegExport(rawPath: string, finalPath: string, durationSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = [
      "-y",
      "-i",
      rawPath,
      "-t",
      String(durationSec),
      "-vf",
      "scale=960:1280:force_original_aspect_ratio=decrease,pad=960:1280:(ow-iw)/2:(oh-ih)/2",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "18",
      "-maxrate",
      "2800k",
      "-bufsize",
      "5600k",
      "-pix_fmt",
      "yuv420p",
      "-an",
      "-movflags",
      "+faststart",
      finalPath,
    ]
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] })
    let err = ""
    child.stderr.on("data", (d) => {
      err += String(d)
    })
    child.on("close", (code) => {
      if (code === 0) resolve()
      else reject(new Error(`FFmpeg 编码失败：${err.slice(-400)}`))
    })
  })
}

async function generateAtlasOrCustom(
  imageDataUrlOrHttp: string,
  motionPrompt: string
): Promise<VideoResult> {
  const missing = videoMissing()
  if (missing.length) {
    throw new Error(`还没接上 AI 图生视频。请配置 ${missing.join("、")} 后重启服务。`)
  }
  const { apiBase, apiKey, model, generatePath, timeoutMs, durationSec, exportDurationSec } =
    videoConfig

  const body: Record<string, unknown> = {
    model,
    prompt: motionPrompt,
    image: imageDataUrlOrHttp,
    duration: durationSec,
    cfg_scale: 0.5,
  }

  const path = generatePath.startsWith("/") ? generatePath : `/${generatePath}`
  const res = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Math.min(timeoutMs, 120_000)),
  })

  if (!res.ok) {
    const t = await res.text()
    throw new Error(`图生视频接口错误（${res.status}）：${redact(t, apiKey).slice(0, 180)}`)
  }

  const raw = await res.json()
  const inner =
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data) ? raw.data : raw

  let videoUrl: string | undefined = inner.outputs?.[0]
  if (!videoUrl) {
    const predictionId = inner.id as string | undefined
    const pollUrl =
      (inner.urls?.get as string | undefined) ||
      (predictionId
        ? `${apiBase}${videoConfig.pollPathTemplate.replace("{id}", predictionId)}`
        : undefined)
    if (!pollUrl) throw new Error("图生视频接口未返回视频或任务 ID")

    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 4000))
      const poll = await fetch(pollUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      if (!poll.ok) continue
      const result = await poll.json()
      const rInner =
        result.data && typeof result.data === "object" && !Array.isArray(result.data)
          ? result.data
          : result
      const status = rInner.status
      if (status === "succeeded" || status === "completed") {
        videoUrl = rInner.outputs?.[0]
        break
      }
      if (status === "failed" || status === "error" || status === "canceled") {
        throw new Error(`图生视频失败：${rInner.error || status}`)
      }
    }
    if (!videoUrl) throw new Error("图生视频超时，请稍后重试")
  }

  await ensureOutDir()
  const id = randomUUID().slice(0, 8)
  const rawPath = join(OUTPUT_DIR, `${id}_raw.mp4`)
  const finalName = `${id}_dynamic.mp4`
  const finalPath = join(OUTPUT_DIR, finalName)
  await downloadToFile(videoUrl, rawPath)
  await runFfmpegExport(rawPath, finalPath, exportDurationSec)
  return { url: `/api/files/${finalName}`, filename: finalName }
}

export type LocalEffect = "petals" | "snow" | "sparkles" | "confetti"

function runPythonAnimate(
  inputPath: string,
  outputPath: string,
  effect: LocalEffect
): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = join(process.cwd(), "scripts", "animate_local.py")
    const py = process.env.PYTHON_BIN || "python3"
    const child = spawn(
      py,
      [script, "--input", inputPath, "--output", outputPath, "--effect", effect],
      { stdio: ["ignore", "pipe", "pipe"] }
    )
    let err = ""
    let out = ""
    child.stdout.on("data", (d) => {
      out += String(d)
    })
    child.stderr.on("data", (d) => {
      err += String(d)
    })
    child.on("close", (code) => {
      if (code === 0) resolve()
      else reject(new Error(`本地动效失败：${(err || out).slice(-500)}`))
    })
  })
}

async function materializeImage(imageDataUrlOrHttp: string, dest: string) {
  if (imageDataUrlOrHttp.startsWith("data:")) {
    const m = /^data:([^;]+);base64,([\s\S]+)$/.exec(imageDataUrlOrHttp)
    if (!m) throw new Error("无法解析图片 data URL")
    await writeFile(dest, Buffer.from(m[2], "base64"))
    return
  }
  if (imageDataUrlOrHttp.startsWith("http://") || imageDataUrlOrHttp.startsWith("https://")) {
    const res = await fetch(imageDataUrlOrHttp)
    if (!res.ok) throw new Error(`下载底图失败：HTTP ${res.status}`)
    await writeFile(dest, Buffer.from(await res.arrayBuffer()))
    return
  }
  // 本地已保存的相对文件
  if (imageDataUrlOrHttp.startsWith("/api/files/")) {
    const name = imageDataUrlOrHttp.replace("/api/files/", "")
    const buf = await readFile(join(OUTPUT_DIR, name))
    await writeFile(dest, buf)
    return
  }
  throw new Error("不支持的图片来源")
}

export async function animateLocal(
  imageDataUrlOrHttp: string,
  effect: LocalEffect = "petals"
): Promise<VideoResult> {
  await ensureOutDir()
  const id = randomUUID().slice(0, 8)
  const inputPath = join(OUTPUT_DIR, `${id}_src.png`)
  const finalName = `${id}_local_${effect}.mp4`
  const finalPath = join(OUTPUT_DIR, finalName)
  await materializeImage(imageDataUrlOrHttp, inputPath)
  await runPythonAnimate(inputPath, finalPath, effect)
  return { url: `/api/files/${finalName}`, filename: finalName }
}

export async function generateVideo(
  imageDataUrlOrHttp: string,
  motionPrompt: string,
  mode: "ai" | "local" = "local",
  effect: LocalEffect = "petals"
): Promise<VideoResult> {
  if (mode === "local" || videoConfig.provider === "local") {
    return animateLocal(imageDataUrlOrHttp, effect)
  }
  if (videoConfig.provider === "off") {
    throw new Error("VIDEO_PROVIDER=off，未启用 AI 图生视频。可改用本地动效，或配置 VIDEO_*")
  }
  return generateAtlasOrCustom(imageDataUrlOrHttp, motionPrompt)
}
