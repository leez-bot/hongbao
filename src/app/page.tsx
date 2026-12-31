"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Download, Loader2, Sparkles, RotateCw, Film, Wand2, ImagePlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { themeOptions, buildPrompt, type ThemeOption } from "@/lib/prompts"

type ReferenceSupport = {
  supported: boolean
  mode: string
  message: string
}

type StatusPayload = {
  image: {
    provider: string
    model: string
    ready: boolean
    missing: string[]
    reference?: ReferenceSupport
  }
  video: { provider: string; model: string; ready: boolean; missing: string[] }
}

type ProgressKind = "image" | "video-local" | "video-ai" | null

type ReferencePick = { name: string; dataUrl: string; size: number }

const MAX_REFERENCE_BYTES = 8 * 1024 * 1024
const REFERENCE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"]

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error("读取参考图失败"))
    reader.readAsDataURL(file)
  })
}

const IMAGE_HINTS = [
  "正在提交生图请求…",
  "模型正在绘制封面…",
  "仍在等待生图结果，请稍候…",
  "生图时间可能较长，请继续等待…",
]

const VIDEO_LOCAL_HINTS = [
  "正在准备底图…",
  "本地渲染粒子动效帧…",
  "FFmpeg 编码为微信规格 MP4…",
]

const VIDEO_AI_HINTS = [
  "正在提交图生视频任务…",
  "视频模型生成中，通常需要几分钟…",
  "仍在等待视频结果…",
  "下载并裁剪到 960×1280、≤2800kbps…",
]

export default function HomePage() {
  const [theme, setTheme] = useState<ThemeOption>(themeOptions[0])
  const [text, setText] = useState(themeOptions[0].defaultText)
  const [customPrompt, setCustomPrompt] = useState("")
  const [loading, setLoading] = useState(false)
  const [progressKind, setProgressKind] = useState<ProgressKind>(null)
  const [progressText, setProgressText] = useState("")
  const [elapsed, setElapsed] = useState(0)
  const [images, setImages] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<StatusPayload | null>(null)
  const [effect, setEffect] = useState<ThemeOption["localEffect"]>(themeOptions[0].localEffect)
  const [reference, setReference] = useState<ReferencePick | null>(null)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [referenceResult, setReferenceResult] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const pickReference = useCallback(async (file: File | undefined | null) => {
    if (!file) return
    setReferenceError(null)
    const extOk = /\.(png|jpe?g|webp|gif)$/i.test(file.name)
    if (file.type ? !REFERENCE_MIMES.includes(file.type) : !extOk) {
      setReferenceError("参考图只支持 PNG、JPEG、WebP 或 GIF")
      return
    }
    if (file.size > MAX_REFERENCE_BYTES) {
      setReferenceError(`参考图不能超过 8 MB（当前 ${formatSize(file.size)}）`)
      return
    }
    try {
      const dataUrl = await readAsDataUrl(file)
      setReference({ name: file.name, dataUrl, size: file.size })
      setReferenceResult(null)
    } catch {
      setReferenceError("读取参考图失败，请重新选择")
    }
  }, [])

  const clearReference = useCallback(() => {
    setReference(null)
    setReferenceError(null)
    setReferenceResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }, [])

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null))
  }, [])

  useEffect(() => {
    if (!loading || !progressKind) {
      if (timerRef.current) clearInterval(timerRef.current)
      return
    }
    setElapsed(0)
    const hints =
      progressKind === "image"
        ? IMAGE_HINTS
        : progressKind === "video-ai"
          ? VIDEO_AI_HINTS
          : VIDEO_LOCAL_HINTS
    setProgressText(hints[0])
    timerRef.current = setInterval(() => {
      setElapsed((s) => {
        const next = s + 1
        const idx = Math.min(hints.length - 1, Math.floor(next / 8))
        setProgressText(hints[idx])
        return next
      })
    }, 1000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [loading, progressKind])

  const handleThemeChange = (t: ThemeOption) => {
    setTheme(t)
    setText(t.defaultText)
    setEffect(t.localEffect)
  }

  const generate = useCallback(async () => {
    setLoading(true)
    setProgressKind("image")
    setError(null)
    setVideoUrl(null)
    const prompt = customPrompt || buildPrompt(theme, text)
    setReferenceResult(null)
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reference
            ? { prompt, reference: reference.dataUrl, referenceName: reference.name }
            : { prompt }
        ),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || "生成失败")
        return
      }
      if (reference) {
        setReferenceResult(
          data.usedReference
            ? "这张图生成时使用了参考图。"
            : data.referenceNote || "这张图生成时没有使用参考图。"
        )
      }
      setImages((prev) => [data.url, ...prev])
      setSelected(data.url)
    } catch {
      setError("网络错误，请重试")
    } finally {
      setLoading(false)
      setProgressKind(null)
    }
  }, [customPrompt, theme, text, reference])

  const makeVideo = useCallback(
    async (mode: "local" | "ai") => {
      if (!selected) return
      setLoading(true)
      setProgressKind(mode === "ai" ? "video-ai" : "video-local")
      setError(null)
      try {
        const res = await fetch("/api/generate-video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: selected,
            mode,
            effect,
            motionPrompt: theme.motionPrompt,
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          setError(data.error || "视频生成失败")
          return
        }
        setVideoUrl(data.url)
      } catch {
        setError("网络错误，请重试")
      } finally {
        setLoading(false)
        setProgressKind(null)
      }
    },
    [selected, effect, theme]
  )

  const downloadImage = useCallback(() => {
    if (!selected) return
    const a = document.createElement("a")
    a.href = selected
    a.download = "红包封面_静态.png"
    a.target = "_blank"
    a.click()
  }, [selected])

  const downloadVideo = useCallback(() => {
    if (!videoUrl) return
    const a = document.createElement("a")
    a.href = videoUrl
    a.download = "红包封面_动态.mp4"
    a.click()
  }, [videoUrl])

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <header className="h-12 border-b border-white/10 flex items-center px-5 gap-3">
        <span className="text-red-500 font-bold">红包封面 AI 工坊</span>
        <span className="text-white/30 text-xs">羊年动态封面 · 选主题 → 生图 → 做动效 → 下载</span>
      </header>

      {status && (
        <div className="px-5 py-2 text-xs border-b border-white/5 bg-white/[0.02] flex flex-wrap gap-x-6 gap-y-1">
          <span className={status.image.ready ? "text-emerald-400/90" : "text-amber-400/90"}>
            生图：{status.image.provider}/{status.image.model}
            {status.image.ready ? " · 已就绪" : ` · 缺 ${status.image.missing.join("、")}`}
          </span>
          <span className={status.video.ready ? "text-emerald-400/90" : "text-amber-400/90"}>
            视频：{status.video.provider}/{status.video.model}
            {status.video.ready ? " · 已就绪" : ` · 缺 ${status.video.missing.join("、")}`}
          </span>
          <span className="text-white/30">本地动效不需要视频 API Key</span>
        </div>
      )}

      <div className="flex h-[calc(100vh-48px-36px)]">
        <div className="w-80 border-r border-white/10 p-4 space-y-5 overflow-y-auto flex-shrink-0">
          <section>
            <label className="text-xs text-white/50 mb-2 block">三大羊年主风格</label>
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              {themeOptions
                .filter((t) => ["cute", "guofeng", "gamecg"].includes(t.style))
                .map((t) => (
                  <button
                    key={t.id}
                    onClick={() => handleThemeChange(t)}
                    className={cn(
                      "flex flex-col items-center gap-0.5 p-2 rounded-lg text-xs transition-all",
                      theme.id === t.id
                        ? "bg-red-600 text-white"
                        : "bg-white/5 hover:bg-white/10 text-white/50"
                    )}
                  >
                    <span className="text-base">{t.emoji}</span>
                    <span>{t.name}</span>
                  </button>
                ))}
            </div>
            <label className="text-xs text-white/50 mb-2 block">更多主题</label>
            <div className="grid grid-cols-4 gap-1.5">
              {themeOptions
                .filter((t) => t.style === "other")
                .map((t) => (
                  <button
                    key={t.id}
                    onClick={() => handleThemeChange(t)}
                    className={cn(
                      "flex flex-col items-center gap-0.5 p-2 rounded-lg text-xs transition-all",
                      theme.id === t.id
                        ? "bg-red-600 text-white"
                        : "bg-white/5 hover:bg-white/10 text-white/50"
                    )}
                  >
                    <span className="text-base">{t.emoji}</span>
                    <span className="truncate w-full text-center">{t.name}</span>
                  </button>
                ))}
            </div>
          </section>

          <section>
            <label className="text-xs text-white/50 mb-2 block">封面文字（AI 直接画进图里）</label>
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="如：三阳开泰"
              maxLength={8}
              className="bg-white/5 border-white/10 text-white"
            />
            <p className="text-xs text-white/30 mt-1">留空则不含文字；有文字时会画进画面</p>
          </section>

          <section>
            <label className="text-xs text-white/50 mb-2 block">自定义提示词（可选，覆盖主题）</label>
            <textarea
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="留空使用主题默认提示词…"
              className="w-full h-20 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder:text-white/20 resize-none focus:outline-none focus:border-red-500/50"
            />
          </section>

          <section>
            <label className="text-xs text-white/50 mb-2 block">参考图（可选）</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                void pickReference(e.target.files?.[0])
                e.target.value = ""
              }}
            />
            {reference ? (
              <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={reference.dataUrl}
                  alt="参考图预览"
                  className="w-16 h-16 object-cover rounded-md bg-black/30 flex-shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-white/80 truncate" title={reference.name}>
                    {reference.name}
                  </p>
                  <p className="text-[11px] text-white/30">{formatSize(reference.size)}</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[11px] text-white/50 hover:text-white underline underline-offset-2"
                  >
                    换一张
                  </button>
                </div>
                <button
                  type="button"
                  onClick={clearReference}
                  aria-label="移除参考图"
                  title="移除参考图"
                  className="p-1.5 rounded-md text-white/50 hover:text-white hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  void pickReference(e.dataTransfer.files?.[0])
                }}
                className={cn(
                  "w-full rounded-lg border border-dashed px-3 py-4 text-xs flex flex-col items-center gap-1 transition-colors",
                  dragging
                    ? "border-red-500 bg-red-500/10 text-white"
                    : "border-white/15 bg-white/[0.03] text-white/50 hover:border-white/30 hover:text-white/70"
                )}
              >
                <ImagePlus className="w-5 h-5" />
                <span>点击选择，或把图片拖到这里</span>
                <span className="text-[11px] text-white/30">PNG、JPEG、WebP、GIF，不超过 8 MB</span>
              </button>
            )}
            {referenceError && <p className="text-xs text-red-400 mt-1.5">{referenceError}</p>}
            {status?.image.reference && (
              <p
                className={cn(
                  "text-[11px] mt-1.5 leading-relaxed",
                  status.image.reference.supported ? "text-white/35" : "text-amber-300/90"
                )}
              >
                {status.image.reference.supported
                  ? reference
                    ? "想保留图里的人物、动物或物品，请在提示词里写明；不写明时只借鉴构图、配色和气质。"
                    : "可以上传照片或示例图，生成时和提示词一起交给模型。"
                  : `${reference ? "已选参考图，但" : ""}${status.image.reference.message}`}
              </p>
            )}
            {referenceResult && (
              <p
                className={cn(
                  "text-xs mt-1.5 rounded p-2",
                  referenceResult.includes("使用了参考图")
                    ? "text-emerald-300/90 bg-emerald-900/20"
                    : "text-amber-300/90 bg-amber-900/20"
                )}
              >
                {referenceResult}
              </p>
            )}
          </section>

          <Button
            onClick={generate}
            disabled={loading}
            className="w-full bg-red-600 hover:bg-red-700 h-10"
          >
            {loading && progressKind === "image" ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                生成中…
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 mr-2" />
                生成静态封面
              </>
            )}
          </Button>

          {selected && (
            <section className="space-y-2 border-t border-white/10 pt-4">
              <label className="text-xs text-white/50 mb-1 block">本地动效粒子</label>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ["petals", "花瓣"],
                    ["snow", "雪花"],
                    ["sparkles", "光斑"],
                    ["confetti", "彩屑"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setEffect(id)}
                    className={cn(
                      "text-xs py-1.5 rounded-md",
                      effect === id ? "bg-red-600 text-white" : "bg-white/5 text-white/50"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Button
                onClick={() => makeVideo("local")}
                disabled={loading}
                variant="outline"
                className="w-full border-white/10 text-white hover:bg-white/10"
              >
                {loading && progressKind === "video-local" ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    本地动效中…
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4 mr-2" />
                    本地动效（免费）
                  </>
                )}
              </Button>
              <Button
                onClick={() => makeVideo("ai")}
                disabled={loading || (status !== null && !status.video.ready)}
                variant="outline"
                className="w-full border-white/10 text-white hover:bg-white/10"
              >
                {loading && progressKind === "video-ai" ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    AI 视频中…
                  </>
                ) : (
                  <>
                    <Film className="w-4 h-4 mr-2" />
                    AI 图生视频
                  </>
                )}
              </Button>
              <p className="text-[11px] text-white/25 leading-relaxed">
                本地动效在本机用 Node.js 生成，不消耗视频额度。AI 图生视频使用独立的 VIDEO_* 配置。
              </p>
            </section>
          )}

          {loading && progressText && (
            <p className="text-xs text-amber-200/80 bg-amber-900/20 rounded p-2">
              {progressText}
              <span className="text-white/40"> · 已等待 {elapsed}s</span>
            </p>
          )}

          {error && (
            <p className="text-xs text-red-400 bg-red-900/20 rounded p-2 whitespace-pre-wrap">{error}</p>
          )}

          {selected && (
            <div className="space-y-2 border-t border-white/10 pt-4">
              <Button
                onClick={downloadImage}
                variant="outline"
                className="w-full border-white/10 text-white hover:bg-white/10"
              >
                <Download className="w-4 h-4 mr-2" />
                下载静态图
              </Button>
              {videoUrl && (
                <Button
                  onClick={downloadVideo}
                  variant="outline"
                  className="w-full border-white/10 text-white hover:bg-white/10"
                >
                  <Download className="w-4 h-4 mr-2" />
                  下载动态 MP4
                </Button>
              )}
              <Button
                onClick={generate}
                disabled={loading}
                variant="ghost"
                className="w-full text-white/50 hover:text-white hover:bg-white/5"
              >
                <RotateCw className="w-4 h-4 mr-2" />
                重新生成静态图
              </Button>
              <p className="text-xs text-white/20 text-center">静态可参考 957×1278 · 动态导出 960×1280</p>
            </div>
          )}
        </div>

        <div className="flex-1 flex items-center justify-center bg-neutral-900 overflow-auto p-6">
          {videoUrl ? (
            <div className="relative">
              <video
                key={videoUrl}
                src={videoUrl}
                autoPlay
                loop
                muted
                playsInline
                className="max-h-[80vh] rounded-2xl shadow-2xl shadow-red-950/30"
                style={{ aspectRatio: "960/1280" }}
              />
            </div>
          ) : selected ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selected}
                alt="红包封面"
                className="max-h-[80vh] rounded-2xl shadow-2xl shadow-red-950/30"
                style={{ aspectRatio: "957/1278" }}
              />
            </div>
          ) : (
            <div className="text-center text-white/20">
              <Sparkles className="w-20 h-20 mx-auto mb-4 opacity-20" />
              <p className="text-lg">选择羊年主题，点击生成</p>
              <p className="text-sm mt-1">先出静态图，再一键做本地动效或 AI 视频</p>
            </div>
          )}
        </div>

        {images.length > 1 && (
          <div className="w-40 border-l border-white/10 p-3 overflow-y-auto">
            <p className="text-xs text-white/30 mb-2">历史记录</p>
            <div className="space-y-2">
              {images.map((url, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setSelected(url)
                    setVideoUrl(null)
                  }}
                  className={cn(
                    "w-full rounded-lg overflow-hidden border-2 transition-all",
                    selected === url ? "border-red-500" : "border-transparent hover:border-white/20"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="w-full aspect-[957/1278] object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
