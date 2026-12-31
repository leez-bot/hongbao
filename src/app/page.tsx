"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Download, Loader2, Sparkles, RotateCw, Film, Wand2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { themeOptions, buildPrompt, type ThemeOption } from "@/lib/prompts"

type StatusPayload = {
  image: { provider: string; model: string; ready: boolean; missing: string[] }
  video: { provider: string; model: string; ready: boolean; missing: string[] }
}

type ProgressKind = "image" | "video-local" | "video-ai" | null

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
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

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
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || "生成失败")
        return
      }
      setImages((prev) => [data.url, ...prev])
      setSelected(data.url)
    } catch {
      setError("网络错误，请重试")
    } finally {
      setLoading(false)
      setProgressKind(null)
    }
  }, [customPrompt, theme, text])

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
                本地动效用 Pillow + FFmpeg，不消耗视频额度。AI 图生视频使用独立的 VIDEO_* 配置。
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
