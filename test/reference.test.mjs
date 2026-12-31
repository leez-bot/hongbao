import assert from "node:assert/strict"
import { createServer } from "node:http"
import { register } from "node:module"
import { after, before, beforeEach, test } from "node:test"

register("./ts-alias-loader.mjs", import.meta.url)

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)
const PNG_DATA_URL = `data:image/png;base64,${PNG.toString("base64")}`

let server
let origin
let seen = []

before(async () => {
  server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    seen.push({ url: req.url, headers: req.headers, body: Buffer.concat(chunks) })
    res.setHeader("Content-Type", "application/json")
    res.end(JSON.stringify({ data: [{ b64_json: PNG.toString("base64") }] }))
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  origin = `http://127.0.0.1:${server.address().port}`
})
after(() => server.close())
beforeEach(() => {
  seen = []
  process.env.IMAGE_PROVIDER = "openai"
  process.env.IMAGE_API_BASE = `${origin}/compatible-mode/v1`
  process.env.IMAGE_API_KEY = "test-key"
  process.env.IMAGE_MODEL = "qwen-image-3.5"
  process.env.IMAGE_SIZE = "960x1280"
  process.env.IMAGE_QUALITY = ""
  process.env.IMAGE_RESPONSE_FORMAT = ""
  process.env.IMAGE_GENERATE_PATH = "/images/generations"
  delete process.env.IMAGE_REFERENCE
  delete process.env.IMAGE_EDIT_PATH
  delete process.env.IMAGE_EDIT_IMAGE_FIELD
})

async function generate(body) {
  const { POST } = await import("../src/app/api/generate/route.ts")
  const req = new Request("http://localhost/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const res = await POST(req)
  return { status: res.status, json: await res.json() }
}

test("默认 json：参考图作为 data URI 放进文生图 JSON 的 image 字段，并补充参考图提示词", async () => {
  const { status, json } = await generate({
    prompt: "以参考图里的小羊为主角",
    reference: PNG_DATA_URL,
    referenceName: "sheep.png",
  })
  assert.equal(status, 200)
  assert.equal(json.usedReference, true)
  assert.equal(json.referenceNote, null)
  assert.equal(seen.length, 1)
  const [{ url, headers, body }] = seen
  assert.equal(url, "/compatible-mode/v1/images/generations")
  assert.equal(headers["content-type"], "application/json")
  assert.equal(headers.authorization, "Bearer test-key")
  const payload = JSON.parse(body)
  assert.equal(payload.model, "qwen-image-3.5")
  assert.equal(payload.n, 1)
  assert.equal(payload.size, "960x1280")
  assert.equal(payload.image, PNG_DATA_URL)
  assert.ok(payload.prompt.startsWith("以参考图里的小羊为主角"))
  assert.match(payload.prompt, /附带了一张参考图/)
  assert.match(payload.prompt, /保持长相、发型等特征一致/)
  assert.match(payload.prompt, /只借鉴构图、配色和气质/)
  assert.match(payload.prompt, /描述里要求写的文字不受影响，照常写出/)
})

test("没有参考图时不发送 image 字段，也不加参考图提示词", async () => {
  const { status, json } = await generate({ prompt: "新年好梦" })
  assert.equal(status, 200)
  assert.equal(json.usedReference, false)
  assert.equal(json.referenceProvided, false)
  const payload = JSON.parse(seen[0].body)
  assert.equal("image" in payload, false)
  assert.equal(payload.prompt, "新年好梦")
})

test("IMAGE_REFERENCE=json 显式设置时同样带 image", async () => {
  process.env.IMAGE_REFERENCE = "json"
  await generate({ prompt: "x", reference: PNG_DATA_URL })
  assert.equal(JSON.parse(seen[0].body).image, PNG_DATA_URL)
})

test("edits 方式以 multipart 上传到编辑接口", async () => {
  process.env.IMAGE_REFERENCE = "edits"
  const { status, json } = await generate({
    prompt: "新年好梦",
    reference: PNG_DATA_URL,
    referenceName: "ref.png",
  })
  assert.equal(status, 200)
  assert.equal(json.usedReference, true)
  const [{ url, headers, body }] = seen
  assert.equal(url, "/compatible-mode/v1/images/edits")
  assert.match(headers["content-type"], /^multipart\/form-data; boundary=/)
  const text = body.toString("utf8")
  assert.match(text, /name="image"; filename="ref.png"/)
  assert.match(text, /Content-Type: image\/png/)
  assert.match(text, /name="model"\r\n\r\nqwen-image-3.5/)
  assert.match(text, /name="prompt"/)
  assert.match(text, /附带了一张参考图/)
  assert.ok(body.includes(PNG))
})

test("edits 方式没有参考图时仍走文生图 JSON", async () => {
  process.env.IMAGE_REFERENCE = "edits"
  await generate({ prompt: "新年好梦" })
  assert.equal(seen[0].url, "/compatible-mode/v1/images/generations")
  assert.equal("image" in JSON.parse(seen[0].body), false)
})

test("IMAGE_REFERENCE=off 时不传参考图，并明确告知没有使用", async () => {
  process.env.IMAGE_REFERENCE = "off"
  const { status, json } = await generate({ prompt: "新年好梦", reference: PNG_DATA_URL })
  assert.equal(status, 200)
  assert.equal(json.referenceProvided, true)
  assert.equal(json.usedReference, false)
  assert.match(json.referenceNote, /IMAGE_REFERENCE=off/)
  assert.equal(seen[0].url, "/compatible-mode/v1/images/generations")
  const payload = JSON.parse(seen[0].body)
  assert.equal("image" in payload, false)
  assert.equal(payload.prompt, "新年好梦")
})

test("mock 模式不使用参考图，并明确告知", async () => {
  process.env.IMAGE_PROVIDER = "mock"
  const { status, json } = await generate({ prompt: "新年好梦", reference: PNG_DATA_URL })
  assert.equal(status, 200)
  assert.equal(json.usedReference, false)
  assert.match(json.referenceNote, /mock/)
  assert.equal(seen.length, 0)
})

test("状态接口报告参考图是否可用", async () => {
  const { GET } = await import("../src/app/api/status/route.ts")
  let s = await (await GET()).json()
  assert.equal(s.image.reference.supported, true)
  assert.equal(s.image.reference.mode, "json")
  process.env.IMAGE_REFERENCE = "off"
  s = await (await GET()).json()
  assert.equal(s.image.reference.supported, false)
  process.env.IMAGE_PROVIDER = "mock"
  s = await (await GET()).json()
  assert.equal(s.image.reference.supported, false)
  assert.match(s.image.reference.message, /不会发给模型/)
})

test("未知的 IMAGE_REFERENCE 报错，不发请求", async () => {
  process.env.IMAGE_REFERENCE = "edit"
  const { status, json } = await generate({ prompt: "x", reference: PNG_DATA_URL })
  assert.equal(status, 503)
  assert.match(json.error, /IMAGE_REFERENCE/)
  assert.equal(seen.length, 0)
})

test("拒绝非图片、超大或不支持的参考图", async () => {
  let r = await generate({ prompt: "x", reference: `data:text/plain;base64,${Buffer.from("hello world!").toString("base64")}` })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /PNG、JPEG、WebP 或 GIF/)

  const big = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)])
  r = await generate({ prompt: "x", reference: `data:image/png;base64,${big.toString("base64")}` })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /8 MB/)

  r = await generate({ prompt: "x", reference: "not-a-data-url" })
  assert.equal(r.status, 400)
  assert.equal(seen.length, 0)
})

test("multipart 提交的参考图也能识别", async () => {
  const { POST } = await import("../src/app/api/generate/route.ts")
  const form = new FormData()
  form.set("prompt", "新年好梦")
  form.set("reference", new Blob([PNG], { type: "image/png" }), "ref.png")
  const res = await POST(new Request("http://localhost/api/generate", { method: "POST", body: form }))
  const json = await res.json()
  assert.equal(res.status, 200)
  assert.equal(json.usedReference, true)
  assert.equal(JSON.parse(seen[0].body).image, PNG_DATA_URL)
})

test("GIF 参考图按真实格式发送", async () => {
  const gif = Buffer.from("GIF89a\\x01\\x00\\x01\\x00\\x00\\x00\\x00;", "latin1")
  await generate({ prompt: "x", reference: `data:image/gif;base64,${gif.toString("base64")}` })
  assert.equal(JSON.parse(seen[0].body).image, `data:image/gif;base64,${gif.toString("base64")}`)
})
