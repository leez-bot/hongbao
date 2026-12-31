/** 本地粒子动效（Node.js 实现）的类型声明，实现见 animate-local.mjs */

export type LocalEffect = "petals" | "snow" | "sparkles" | "confetti"

export declare const OUT_W: number
export declare const OUT_H: number
export declare const FPS: number
export declare const DURATION: number
export declare const TOTAL_FRAMES: number
export declare const LOCAL_EFFECTS: LocalEffect[]

export type AnimateOptions = {
  inputPath: string
  outputPath: string
  effect?: LocalEffect
  rng?: () => number
  onProgress?: (done: number, total: number) => void
}

/** 找到可用的 ffmpeg：FFMPEG_BIN 环境变量 > npm 依赖 ffmpeg-static > 系统 PATH */
export declare function resolveFfmpeg(): string

export declare function runFfmpeg(args: string[]): Promise<void>

/** 渲染本地动效并编码为 MP4，返回输出路径 */
export declare function animateLocalFile(opts: AnimateOptions): Promise<string>
