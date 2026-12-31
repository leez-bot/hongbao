import { imageConfig, imageMissing, referenceSupport } from "@/lib/env"
import { withReferencePrompt } from "@/lib/prompts"

export type ImageResult = {
  /** data URL 或 https URL，前端可直接展示 */
  url: string
}

/** 已校验过的参考图 */
export type ReferenceImage = {
  name: string
  mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif"
  data: Buffer
}

export type GenerateImageOutcome = ImageResult & {
  /** 参考图是否真的随请求发给了生图接口 */
  usedReference: boolean
  /** 选了参考图但没有发给模型时的说明 */
  referenceNote: string | null
}

function redact(text: string, apiKey: string): string {
  const clean = text.replace(/data:[\w/+.-]+;base64,[\w+/=]*/g, "[图片数据]")
  return apiKey ? clean.split(apiKey).join("[密钥]") : clean
}

function publicError(status: number, bodyText: string, apiKey: string): string {
  let detail = ""
  try {
    const json = JSON.parse(bodyText)
    detail = json?.error?.message || json?.message || json?.error || ""
  } catch {
    detail = bodyText
  }
  detail = redact(String(detail), apiKey).replace(/\s+/g, " ").trim().slice(0, 180)
  if (status === 401 || status === 403) return "生图接口拒绝了密钥，请检查 IMAGE_API_KEY"
  if (status === 404) return "生图接口地址不存在，请检查 IMAGE_API_BASE 和路径"
  if (status === 429) return "生图接口请求过于频繁，请稍后再试"
  if (detail) return `生图接口返回错误（${status}）：${detail}`
  return `生图接口返回错误（${status}）`
}

function joinUrl(base: string, path: string): string {
  return `${base}${path.startsWith("/") ? path : `/${path}`}`
}

async function postOpenAI(
  url: string,
  init: { headers: Record<string, string>; body: string | FormData }
): Promise<ImageResult> {
  const { apiKey, timeoutMs } = imageConfig
  let res: Response
  let text: string
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, ...init.headers },
      body: init.body,
      signal: AbortSignal.timeout(timeoutMs),
    })
    text = await res.text()
  } catch (err) {
    const name = (err as Error)?.name
    if (name === "TimeoutError" || name === "AbortError") {
      throw new Error(`生图接口超过 ${Math.round(timeoutMs / 1000)} 秒没有返回，已停止等待（请求可能已计费）`)
    }
    throw new Error("无法连接生图接口，请检查 IMAGE_API_BASE 和网络")
  }

  if (!res.ok) throw new Error(publicError(res.status, text, apiKey))
  let json: Record<string, unknown>
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error("生图接口返回的不是 JSON，请核对该服务是否兼容 OpenAI 图片接口")
  }

  const item = (json.data as Array<{ b64_json?: string; url?: string }> | undefined)?.[0]
  if (!item) throw new Error("生图接口没有返回图片")
  if (item.b64_json) return { url: `data:image/png;base64,${item.b64_json}` }
  if (item.url) return { url: item.url }
  throw new Error("生图接口返回中既没有 b64_json 也没有 url")
}

function optionalFields(): Record<string, string> {
  const { size, quality, responseFormat } = imageConfig
  const fields: Record<string, string> = {}
  if (size) fields.size = size
  if (quality) fields.quality = quality
  if (responseFormat) fields.response_format = responseFormat
  return fields
}

async function generateOpenAI(prompt: string, reference: ReferenceImage | null): Promise<ImageResult> {
  const { apiBase, model, generatePath, editPath, editImageField, referenceMode } = imageConfig

  // edits：参考图以 multipart 文件上传到图片编辑接口（OpenAI 用这个）
  if (reference && referenceMode === "edits") {
    const form = new FormData()
    form.set("model", model)
    form.set("prompt", prompt)
    form.set("n", "1")
    for (const [k, v] of Object.entries(optionalFields())) form.set(k, v)
    form.set(
      editImageField,
      new Blob([new Uint8Array(reference.data)], { type: reference.mime }),
      reference.name
    )
    return postOpenAI(joinUrl(apiBase, editPath), { headers: {}, body: form })
  }

  const payload: Record<string, unknown> = { model, prompt, n: 1, ...optionalFields() }
  // json：参考图以 data URI 放进文生图 JSON 的 image 字段（千问用这个）
  if (reference && referenceMode === "json") {
    payload.image = `data:${reference.mime};base64,${reference.data.toString("base64")}`
  }
  return postOpenAI(joinUrl(apiBase, generatePath), {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}
function extractAtlasUrl(data: Record<string, unknown>): string | null {
  const outputs = data.outputs as string[] | undefined
  if (outputs?.[0]) return outputs[0]
  const images = data.images as Array<{ url?: string }> | undefined
  if (images?.[0]?.url) return images[0].url
  const arr = data.data as Array<{ url?: string }> | undefined
  if (arr?.[0]?.url) return arr[0].url
  return null
}

async function pollAtlas(
  apiBase: string,
  apiKey: string,
  taskId: string,
  timeoutMs: number
): Promise<ImageResult> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 2000))
    const pollRes = await fetch(`${apiBase}/model/prediction/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    if (!pollRes.ok) {
      if (pollRes.status >= 400 && pollRes.status < 500) {
        throw new Error(`轮询失败：${pollRes.status}`)
      }
      continue
    }
    const raw = await pollRes.json()
    const data =
      raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
        ? (raw.data as Record<string, unknown>)
        : (raw as Record<string, unknown>)
    const status = data.status
    if (status === "completed" || status === "succeeded") {
      const url = extractAtlasUrl(data)
      if (url) return { url }
      throw new Error("AI 返回数据中无图片 URL")
    }
    if (status === "failed" || status === "error") {
      throw new Error(`AI 图片生成失败：${data.error || "未知错误"}`)
    }
  }
  throw new Error("AI 图片生成超时，请重试")
}

async function generateAtlasCloud(prompt: string): Promise<ImageResult> {
  const { apiBase, apiKey, model, timeoutMs } = imageConfig
  const body = {
    model,
    prompt,
    aspect_ratio: "3:4",
    output_format: "png",
    enable_sync_mode: true,
  }
  const res = await fetch(`${apiBase}/model/generateImage`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) {
    const errText = await res.text()
    throw new Error(publicError(res.status, errText, apiKey))
  }
  const raw = await res.json()
  const data =
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : (raw as Record<string, unknown>)
  const imageUrl = extractAtlasUrl(data)
  if (imageUrl) return { url: imageUrl }
  const taskId = data.id as string | undefined
  if (!taskId) throw new Error("AI 返回数据中无图片 URL 或任务 ID")
  return pollAtlas(apiBase, apiKey, taskId, timeoutMs)
}

/** 本地 mock：返回一张占位 SVG，绝不冒充正式作品 */
async function generateMock(prompt: string): Promise<ImageResult> {
  const label = prompt.slice(0, 40).replace(/[<>&"]/g, "")
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1280">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#8B0000"/><stop offset="100%" stop-color="#C41E3A"/>
  </linearGradient></defs>
  <rect width="960" height="1280" fill="url(#g)"/>
  <text x="480" y="560" text-anchor="middle" fill="#FFD700" font-size="48" font-family="sans-serif">模拟图 · 非正式作品</text>
  <text x="480" y="640" text-anchor="middle" fill="#fff" font-size="28" font-family="sans-serif">${label}</text>
  <text x="480" y="720" text-anchor="middle" fill="#ffffff99" font-size="22" font-family="sans-serif">IMAGE_PROVIDER=mock</text>
</svg>`
  const b64 = Buffer.from(svg).toString("base64")
  return { url: `data:image/svg+xml;base64,${b64}` }
}

export async function generateImage(
  prompt: string,
  reference: ReferenceImage | null = null
): Promise<GenerateImageOutcome> {
  const missing = imageMissing()
  if (missing.length && imageConfig.provider !== "mock") {
    throw new Error(`还没接上真实生图。请配置 ${missing.join("、")} 后重启服务。`)
  }
  const support = referenceSupport()
  if (support.mode === "invalid" && imageConfig.provider === "openai") {
    throw new Error(support.message)
  }
  // 只有接口支持时才把参考图发出去，并在提示词里补充参考图的用法；否则照常生成，但明确告知没有使用参考图。
  const useReference = Boolean(reference) && support.supported
  const finalPrompt = useReference ? withReferencePrompt(prompt) : prompt
  const ref = useReference ? reference : null
  const meta = {
    usedReference: useReference,
    referenceNote: reference && !useReference ? support.message : null,
  }
  switch (imageConfig.provider) {
    case "openai":
      return { ...(await generateOpenAI(finalPrompt, ref)), ...meta }
    case "atlascloud":
      return { ...(await generateAtlasCloud(finalPrompt)), ...meta }
    case "mock":
      return { ...(await generateMock(finalPrompt)), ...meta }
    default:
      throw new Error(`未知的 IMAGE_PROVIDER：${imageConfig.provider}，可选 openai / atlascloud / mock`)
  }
}
