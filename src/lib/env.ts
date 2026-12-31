/** 从环境变量读取生图 / 生视频配置。密钥只来自环境，不写进代码。 */

function env(name: string, fallback = ""): string {
  const value = process.env[name]
  return value == null || value === "" ? fallback : value
}

function num(name: string, fallback: number): number {
  const n = Number(env(name, String(fallback)))
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export type ImageProviderKind = "openai" | "atlascloud" | "mock"
export type VideoProviderKind = "atlascloud" | "custom" | "local" | "off"

export const imageConfig = {
  provider: (env("IMAGE_PROVIDER", "openai") as ImageProviderKind),
  apiKey: env("IMAGE_API_KEY"),
  apiBase: env(
    "IMAGE_API_BASE",
    "https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"
  ).replace(/\/+$/, ""),
  model: env("IMAGE_MODEL", "qwen-image-3.5"),
  size: env("IMAGE_SIZE", "960x1280"),
  quality: env("IMAGE_QUALITY"),
  responseFormat: env("IMAGE_RESPONSE_FORMAT"),
  generatePath: env("IMAGE_GENERATE_PATH", "/images/generations"),
  timeoutMs: num("IMAGE_TIMEOUT_MS", 300_000),
}

export const videoConfig = {
  provider: (env("VIDEO_PROVIDER", "local") as VideoProviderKind),
  apiKey: env("VIDEO_API_KEY") || env("IMAGE_API_KEY"),
  apiBase: env("VIDEO_API_BASE", "https://api.atlascloud.ai/api/v1").replace(/\/+$/, ""),
  model: env("VIDEO_MODEL", "kwaivgi/kling-v3.0-pro/image-to-video"),
  generatePath: env("VIDEO_GENERATE_PATH", "/model/generateVideo"),
  pollPathTemplate: env("VIDEO_POLL_PATH", "/model/prediction/{id}"),
  timeoutMs: num("VIDEO_TIMEOUT_MS", 600_000),
  durationSec: num("VIDEO_DURATION_SEC", 5),
  /** 最终导出给微信的时长（秒） */
  exportDurationSec: num("VIDEO_EXPORT_DURATION_SEC", 2.5),
}

export function imageMissing(): string[] {
  if (imageConfig.provider === "mock") return []
  const missing: string[] = []
  if (/[{}]/.test(imageConfig.apiBase)) missing.push("IMAGE_API_BASE 里的业务空间 ID 或完整地址")
  if (!imageConfig.apiKey) missing.push("IMAGE_API_KEY")
  if (!imageConfig.model) missing.push("IMAGE_MODEL")
  return missing
}

export function videoMissing(): string[] {
  if (videoConfig.provider === "local" || videoConfig.provider === "off") return []
  const missing: string[] = []
  if (!videoConfig.apiKey) missing.push("VIDEO_API_KEY（或复用 IMAGE_API_KEY）")
  if (!videoConfig.apiBase) missing.push("VIDEO_API_BASE")
  if (!videoConfig.model) missing.push("VIDEO_MODEL")
  return missing
}

export function publicStatus() {
  const imgMiss = imageMissing()
  const vidMiss = videoMissing()
  return {
    image: {
      provider: imageConfig.provider,
      model: imageConfig.model,
      ready: imgMiss.length === 0,
      missing: imgMiss,
    },
    video: {
      provider: videoConfig.provider,
      model: videoConfig.provider === "local" ? "local-particles+ffmpeg" : videoConfig.model,
      ready: vidMiss.length === 0,
      missing: vidMiss,
    },
  }
}
