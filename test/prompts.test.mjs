import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

test("sheep themes exist and horse themes are gone from prompts source", () => {
  const src = readFileSync(join(root, "src/lib/prompts.ts"), "utf8")
  assert.match(src, /萌系羊羊/)
  assert.match(src, /国风瑞羊/)
  assert.match(src, /游戏CG神羊/)
  assert.match(src, /Year of the Goat\/Sheep 2027|Year of the Goat 2027|羊/)
  assert.doesNotMatch(src, /萌马|骏马|天马|guochao-horse|cute-horse|starry-horse/)
  assert.match(src, /with elegant Chinese calligraphy text/)
  assert.match(src, /no text, no words/)
})

test("env example separates IMAGE and VIDEO", () => {
  const env = readFileSync(join(root, ".env.example"), "utf8")
  assert.match(env, /IMAGE_PROVIDER=openai/)
  assert.match(env, /IMAGE_MODEL=qwen-image-3\.5/)
  assert.match(env, /VIDEO_PROVIDER=local/)
  assert.match(env, /VIDEO_API_BASE=/)
  assert.match(env, /VIDEO_MODEL=/)
})

test("LICENSE is MIT and credits upstream", () => {
  const lic = readFileSync(join(root, "LICENSE"), "utf8")
  assert.match(lic, /MIT License/)
  assert.match(lic, /majiayu000/)
})
