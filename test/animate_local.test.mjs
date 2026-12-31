import assert from "node:assert/strict"
import test from "node:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, existsSync, statSync, readFileSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"
import { resolveFfmpeg } from "../src/lib/animate-local.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

function probe(file) {
  const ff = resolveFfmpeg()
  // ffmpeg -i 会把流信息写到 stderr，退出码非 0 属正常
  const r = spawnSync(ff, ["-hide_banner", "-i", file], { encoding: "utf8" })
  return (r.stderr || "") + (r.stdout || "")
}

test("ffmpeg comes from the npm dependency, not a system install", () => {
  const ff = resolveFfmpeg()
  assert.ok(ff.includes("ffmpeg-static"), "expected bundled ffmpeg-static, got " + ff)
  assert.equal(existsSync(ff), true)
})

for (const effect of ["petals", "snow", "sparkles", "confetti"]) {
  test(`animate_local.mjs (${effect}) produces a WeChat-spec mp4 from a png`, async () => {
    const dir = mkdtempSync(join(tmpdir(), "hongbao-anim-"))
    const input = join(dir, "in.png")
    const output = join(dir, "out.mp4")
    await sharp({ create: { width: 960, height: 1280, channels: 3, background: { r: 180, g: 20, b: 40 } } })
      .png()
      .toFile(input)

    const r = spawnSync(
      process.execPath,
      [join(root, "scripts/animate_local.mjs"), "--input", input, "--output", output, "--effect", effect],
      { encoding: "utf8", timeout: 180000 }
    )
    assert.equal(r.status, 0, (r.stderr || "") + "\n" + (r.stdout || ""))
    assert.equal(existsSync(output), true)
    const size = statSync(output).size
    assert.ok(size > 1000, "mp4 too small: " + size)
    assert.ok(size < 5_000_000, "mp4 too large: " + size)

    const info = probe(output)
    assert.match(info, /Video: h264/)
    assert.match(info, /yuv420p/)
    assert.match(info, /960x1280/)
    assert.match(info, /25 fps/)
    const dur = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(info)
    assert.ok(dur, "no duration in " + info)
    const seconds = Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3])
    assert.ok(seconds >= 2.3 && seconds <= 2.7, "duration " + seconds)
    const kbps = /bitrate: (\d+) kb\/s/.exec(info)
    if (kbps) assert.ok(Number(kbps[1]) < 2800, "bitrate " + kbps[1])
  })
}

test("svg mock base image can be animated", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hongbao-svg-"))
  const input = join(dir, "mock.svg")
  const output = join(dir, "mock.mp4")
  const { writeFileSync } = await import("node:fs")
  writeFileSync(
    input,
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1280"><rect width="960" height="1280" fill="#8B0000"/></svg>'
  )
  const r = spawnSync(
    process.execPath,
    [join(root, "scripts/animate_local.mjs"), "--input", input, "--output", output, "--effect", "snow"],
    { encoding: "utf8", timeout: 180000 }
  )
  assert.equal(r.status, 0, (r.stderr || "") + "\n" + (r.stdout || ""))
  assert.ok(statSync(output).size > 1000)
})

test("runtime code and docs no longer require Python", () => {
  const files = [
    "src/lib/providers/video.ts",
    "src/lib/animate-local.mjs",
    "src/app/page.tsx",
    "README.md",
    ".env.example",
    "package.json",
    "next.config.ts",
  ]
  for (const f of files) {
    const text = readFileSync(join(root, f), "utf8")
    assert.doesNotMatch(text, /PYTHON_BIN|\.py\b|pip install|python3? -m venv|Pillow/i, f + " still mentions Python")
  }
  assert.equal(existsSync(join(root, "requirements.txt")), false)
  assert.deepEqual(readdirSync(join(root, "scripts")).filter((f) => f.endsWith(".py")), [])
})
