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
export type ReferenceMode = "json" | "edits" | "off"
export type VideoProviderKind = "atlascloud" | "custom" | "local" | "off"

/** 每次读取时取当前环境变量，便于测试切换配置 */
export const imageConfig = {
  get provider() {
    return (env("IMAGE_PROVIDER", "openai") as ImageProviderKind)
  },
  get apiKey() {
    return env("IMAGE_API_KEY")
  },
  get apiBase() {
    return env(
      "IMAGE_API_BASE",
      "https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"
    ).replace(/\/+$/, "")
  },
  get model() {
    return env("IMAGE_MODEL", "qwen-image-3.5")
  },
  get size() {
    return env("IMAGE_SIZE", "960x1280")
  },
  get quality() {
    return env("IMAGE_QUALITY")
  },
  get responseFormat() {
    return env("IMAGE_RESPONSE_FORMAT")
  },
  get generatePath() {
    return env("IMAGE_GENERATE_PATH", "/images/generations")
  },
  get timeoutMs() {
    return num("IMAGE_TIMEOUT_MS", 300_000)
  },
  // 参考图怎么传：json 放进文生图 JSON 的 image 字段（千问，默认）；edits 以 multipart 上传到编辑接口（OpenAI）；off 不传。
  get referenceMode(): string {
    return env("IMAGE_REFERENCE", "json").trim().toLowerCase()
  },
  get editPath(): string {
    return env("IMAGE_EDIT_PATH", "/images/edits")
  },
  get editImageField(): string {
    return env("IMAGE_EDIT_IMAGE_FIELD", "image")
  },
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

export type ReferenceSupport = {
  supported: boolean
  mode: ReferenceMode | "invalid" | "unsupported"
  /** 给界面看的说明 */
  message: string
}

/** 当前生图配置能不能把参考图发给模型 */
export function referenceSupport(): ReferenceSupport {
  const provider = imageConfig.provider
  if (provider === "mock") {
    return {
      supported: false,
      mode: "unsupported",
      message: "当前是模拟生图（IMAGE_PROVIDER=mock），参考图不会发给模型。",
    }
  }
  if (provider !== "openai") {
    return {
      supported: false,
      mode: "unsupported",
      message: `当前生图方式 ${provider} 不支持参考图，参考图不会发给模型。`,
    }
  }
  const mode = imageConfig.referenceMode
  if (mode === "off") {
    return {
      supported: false,
      mode: "off",
      message: "当前配置 IMAGE_REFERENCE=off，参考图不会发给模型。",
    }
  }
  if (mode === "json") {
    return {
      supported: true,
      mode: "json",
      message: "参考图会随提示词一起发给生图接口（JSON 的 image 字段）。",
    }
  }
  if (mode === "edits") {
    return {
      supported: true,
      mode: "edits",
      message: "参考图会以文件形式上传到图片编辑接口。",
    }
  }
  return {
    supported: false,
    mode: "invalid",
    message: `未知的 IMAGE_REFERENCE "${mode}"，可选值为 json、edits、off。`,
  }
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
      reference: referenceSupport(),
    },
    video: {
      provider: videoConfig.provider,
      model: videoConfig.provider === "local" ? "local-particles+ffmpeg" : videoConfig.model,
      ready: vidMiss.length === 0,
      missing: vidMiss,
    },
  }
}
