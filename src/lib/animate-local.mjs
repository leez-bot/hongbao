/**
 * 本地粒子动效（Node.js 实现，用 Node.js 重写）。
 * 任意底图 → 轻微推近 + 粒子叠加 → 微信红包封面规格 MP4（960×1280、25fps、约 2.5s、H.264、yuv420p）。
 * 绘制用 @napi-rs/canvas，底图解码/缩放用 sharp，编码用 npm 依赖 ffmpeg-static 自带的 ffmpeg。
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import sharp from "sharp";
const OUT_W = 960;
const OUT_H = 1280;
const FPS = 25;
const DURATION = 2.5;
const TOTAL_FRAMES = Math.floor(FPS * DURATION);
const BITRATE = "2800k";
const LOCAL_EFFECTS = ["petals", "snow", "sparkles", "confetti"];
const uniform = (rng, a, b) => a + rng() * (b - a);
const randint = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const choice = (rng, items) => items[Math.floor(rng() * items.length)];
function easeInOut(t) {
  return t * t * (3 - 2 * t);
}
function ellipse(ctx, cx, cy, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}
class Petal {
  constructor(w, h, rng) {
    this.x = 0;
    this.y = 0;
    this.size = 0;
    this.vy = 0;
    this.vx = 0;
    this.alpha = 0;
    this.wobblePhase = 0;
    this.wobbleAmp = 0;
    this.w = w;
    this.h = h;
    this.rng = rng;
    this.reset(true);
  }
  reset(init = false) {
    const { rng } = this;
    this.x = uniform(rng, -20, this.w + 20);
    this.y = init ? uniform(rng, 0, this.h) : uniform(rng, -60, -10);
    this.size = uniform(rng, 3, 8);
    this.vy = uniform(rng, 1.2, 3);
    this.vx = uniform(rng, 0.5, 2);
    this.alpha = randint(rng, 140, 220);
    this.wobblePhase = uniform(rng, 0, Math.PI * 2);
    this.wobbleAmp = uniform(rng, 0.3, 1);
  }
  update() {
    this.y += this.vy;
    this.wobblePhase += 0.08;
    this.x += this.vx + Math.sin(this.wobblePhase) * this.wobbleAmp;
    if (this.y > this.h + 20 || this.x > this.w + 30) this.reset();
  }
  draw(ctx) {
    const s = this.size;
    const r = randint(this.rng, 200, 240);
    const g = randint(this.rng, 80, 130);
    const b = randint(this.rng, 100, 140);
    ellipse(ctx, this.x, this.y, s, s * 0.5, `rgba(${r},${g},${b},${this.alpha / 255})`);
  }
}
class Snowflake {
  constructor(w, h, rng) {
    this.x = 0;
    this.y = 0;
    this.size = 0;
    this.vy = 0;
    this.vx = 0;
    this.alpha = 0;
    this.wobblePhase = 0;
    this.w = w;
    this.h = h;
    this.rng = rng;
    this.reset(true);
  }
  reset(init = false) {
    const { rng } = this;
    this.x = uniform(rng, 0, this.w);
    this.y = init ? uniform(rng, 0, this.h) : uniform(rng, -80, -5);
    this.size = uniform(rng, 1.5, 5);
    this.vy = uniform(rng, 1, 3.5);
    this.vx = uniform(rng, -0.8, 0.8);
    this.alpha = randint(rng, 100, 220);
    this.wobblePhase = uniform(rng, 0, Math.PI * 2);
  }
  update() {
    this.y += this.vy;
    this.wobblePhase += 0.06;
    this.x += this.vx + Math.sin(this.wobblePhase) * 0.6;
    if (this.y > this.h + 10) this.reset();
  }
  draw(ctx) {
    const s = this.size;
    ellipse(ctx, this.x, this.y, s, s, `rgba(255,255,255,${this.alpha / 255})`);
  }
}
class Sparkle {
  constructor(w, h, rng) {
    this.x = 0;
    this.y = 0;
    this.size = 0;
    this.phase = 0;
    this.speed = 0;
    this.baseAlpha = 0;
    this.w = w;
    this.h = h;
    this.rng = rng;
    this.reset(true);
  }
  reset() {
    const { rng } = this;
    this.x = uniform(rng, 0, this.w);
    this.y = uniform(rng, 0, this.h * 0.85);
    this.size = uniform(rng, 1, 3.5);
    this.phase = uniform(rng, 0, Math.PI * 2);
    this.speed = uniform(rng, 0.08, 0.18);
    this.baseAlpha = randint(rng, 80, 180);
  }
  update() {
    this.phase += this.speed;
    if (this.phase > Math.PI * 2) {
      this.phase -= Math.PI * 2;
      if (this.rng() < 0.15) this.reset();
    }
  }
  draw(ctx) {
    const a = Math.trunc(this.baseAlpha * (0.4 + 0.6 * Math.abs(Math.sin(this.phase))));
    const s = this.size;
    ellipse(ctx, this.x, this.y, s, s, `rgba(255,220,120,${a / 255})`);
  }
}
const CONFETTI_COLORS = [
  [255, 60, 60, 200],
  [255, 200, 40, 200],
  [255, 255, 255, 180],
  [255, 120, 40, 200]
];
class Confetti {
  constructor(w, h, rng) {
    this.x = 0;
    this.y = 0;
    this.w_ = 0;
    this.h_ = 0;
    this.vy = 0;
    this.vx = 0;
    this.rot = 0;
    this.color = CONFETTI_COLORS[0];
    this.w = w;
    this.h = h;
    this.rng = rng;
    this.reset(true);
  }
  reset(init = false) {
    const { rng } = this;
    this.x = uniform(rng, 0, this.w);
    this.y = init ? uniform(rng, 0, this.h) : uniform(rng, -40, -5);
    this.w_ = uniform(rng, 3, 7);
    this.h_ = uniform(rng, 2, 5);
    this.vy = uniform(rng, 1.5, 4);
    this.vx = uniform(rng, -1.2, 1.2);
    this.rot = uniform(rng, 0, Math.PI);
    this.color = choice(rng, CONFETTI_COLORS);
  }
  update() {
    this.y += this.vy;
    this.x += this.vx;
    this.rot += 0.1;
    if (this.y > this.h + 10) this.reset();
  }
  draw(ctx) {
    const [r, g, b, a] = this.color;
    ctx.fillStyle = `rgba(${r},${g},${b},${a / 255})`;
    ctx.fillRect(this.x, this.y, this.w_, this.h_);
  }
}
function buildParticles(effect, w, h, rng) {
  switch (effect) {
    case "petals":
      return Array.from({ length: 40 }, () => new Petal(w, h, rng));
    case "snow":
      return Array.from({ length: 45 }, () => new Snowflake(w, h, rng));
    case "sparkles":
      return Array.from({ length: 50 }, () => new Sparkle(w, h, rng));
    case "confetti":
      return Array.from({ length: 55 }, () => new Confetti(w, h, rng));
  }
}
function resolveFfmpeg() {
  const fromEnv = process.env.FFMPEG_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  try {
    const req = createRequire(join(process.cwd(), "package.json"));
    const p = req("ffmpeg-static");
    if (p && existsSync(p)) return p;
  } catch {
  }
  return "ffmpeg";
}
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const bin = resolveFfmpeg();
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => {
      err += String(d);
    });
    child.on("error", (e) => {
      reject(
        new Error(
          e.code === "ENOENT" ? "\u627E\u4E0D\u5230 ffmpeg\u3002\u8BF7\u5728\u9879\u76EE\u76EE\u5F55\u91CD\u65B0\u6267\u884C npm install\uFF08\u4F1A\u5B89\u88C5 ffmpeg-static\uFF09\uFF0C\u6216\u8BBE\u7F6E FFMPEG_BIN" : `\u65E0\u6CD5\u542F\u52A8 ffmpeg\uFF1A${e.message}`
        )
      );
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg \u7F16\u7801\u5931\u8D25\uFF1A${err.slice(-400)}`));
    });
  });
}
async function animateLocalFile(opts) {
  const effect = opts.effect ?? "petals";
  if (!LOCAL_EFFECTS.includes(effect)) {
    throw new Error(`\u672A\u77E5 effect: ${effect}\uFF0C\u53EF\u9009 ${LOCAL_EFFECTS.join(", ")}`);
  }
  const rng = opts.rng ?? Math.random;
  let srcPng;
  try {
    srcPng = await sharp(opts.inputPath, { density: 96 }).resize(OUT_W, OUT_H, { fit: "fill", kernel: "lanczos3" }).png().toBuffer();
  } catch (e) {
    throw new Error(`\u65E0\u6CD5\u8BFB\u53D6\u5E95\u56FE\uFF1A${e.message}`);
  }
  const src = await loadImage(srcPng);
  const sw = OUT_W;
  const sh = OUT_H;
  const frameCanvas = createCanvas(OUT_W, OUT_H);
  const fctx = frameCanvas.getContext("2d");
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = "high";
  const overlay = createCanvas(OUT_W, OUT_H);
  const octx = overlay.getContext("2d");
  const particles = buildParticles(effect, OUT_W, OUT_H, rng);
  await mkdir(dirname(opts.outputPath), { recursive: true });
  const bin = resolveFfmpeg();
  const args = [
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${OUT_W}x${OUT_H}`,
    "-framerate",
    String(FPS),
    "-i",
    "pipe:0",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-maxrate",
    BITRATE,
    "-bufsize",
    "5600k",
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-movflags",
    "+faststart",
    opts.outputPath
  ];
  const ff = spawn(bin, args, { stdio: ["pipe", "ignore", "pipe"] });
  let ffErr = "";
  ff.stderr.on("data", (d) => {
    ffErr += String(d);
  });
  let spawnError = null;
  ff.on("error", (e) => {
    spawnError = new Error(
      e.code === "ENOENT" ? "\u627E\u4E0D\u5230 ffmpeg\u3002\u8BF7\u5728\u9879\u76EE\u76EE\u5F55\u91CD\u65B0\u6267\u884C npm install\uFF08\u4F1A\u5B89\u88C5 ffmpeg-static\uFF09\uFF0C\u6216\u8BBE\u7F6E FFMPEG_BIN" : `\u65E0\u6CD5\u542F\u52A8 ffmpeg\uFF1A${e.message}`
    );
  });
  ff.stdin.on("error", () => {
  });
  const done = new Promise((resolve, reject) => {
    ff.on("close", (code) => {
      if (spawnError) reject(spawnError);
      else if (code === 0) resolve();
      else reject(new Error(`FFmpeg \u7F16\u7801\u5931\u8D25\uFF1A${ffErr.slice(-400)}`));
    });
    ff.on("error", () => reject(spawnError ?? new Error("\u65E0\u6CD5\u542F\u52A8 ffmpeg")));
  });
  done.catch(() => {
  });
  const write = (buf) => new Promise((resolve) => {
    if (ff.stdin.destroyed || !ff.stdin.writable) return resolve();
    ff.stdin.write(buf, () => resolve());
  });
  try {
    for (let i = 0; i < TOTAL_FRAMES; i++) {
      const t = easeInOut(i / (TOTAL_FRAMES - 1));
      const zoom = 1 + 0.04 * t;
      const panY = 8e-3 * t * sh;
      const cropW = sw / zoom;
      const cropH = sh / zoom;
      const cx = sw / 2;
      const cy = sh / 2 + panY;
      let left = Math.max(0, cx - cropW / 2);
      let top = Math.max(0, cy - cropH / 2);
      const right = Math.min(sw, left + cropW);
      const bottom = Math.min(sh, top + cropH);
      left = Math.trunc(left);
      top = Math.trunc(top);
      const cw = Math.trunc(right) - left;
      const ch = Math.trunc(bottom) - top;
      fctx.drawImage(src, left, top, cw, ch, 0, 0, OUT_W, OUT_H);
      octx.clearRect(0, 0, OUT_W, OUT_H);
      octx.save();
      octx.filter = "blur(0.6px)";
      for (const p of particles) {
        p.update();
        p.draw(octx);
      }
      octx.restore();
      fctx.drawImage(overlay, 0, 0);
      const rgba = fctx.getImageData(0, 0, OUT_W, OUT_H).data;
      await write(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength));
      if (spawnError) break;
      opts.onProgress?.(i + 1, TOTAL_FRAMES);
    }
  } finally {
    if (!ff.stdin.destroyed) ff.stdin.end();
  }
  await done;
  return opts.outputPath;
}
export {
  DURATION,
  FPS,
  LOCAL_EFFECTS,
  OUT_H,
  OUT_W,
  TOTAL_FRAMES,
  animateLocalFile,
  resolveFfmpeg,
  runFfmpeg
};
