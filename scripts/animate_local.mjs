#!/usr/bin/env node
/**
 * 本地动效命令行（可选）：任意底图 → 微信红包封面规格 MP4。
 * 用法：node scripts/animate_local.mjs --input path/to/cover.png --output out.mp4 --effect petals
 * effect 可选：petals | snow | sparkles | confetti
 */
import { parseArgs } from "node:util"
import { animateLocalFile, LOCAL_EFFECTS } from "../src/lib/animate-local.mjs"

const { values } = parseArgs({
  options: {
    input: { type: "string" },
    output: { type: "string" },
    effect: { type: "string", default: "petals" },
    help: { type: "boolean", short: "h" },
  },
})

if (values.help || !values.input || !values.output) {
  console.log(
    "用法：node scripts/animate_local.mjs --input <底图> --output <输出.mp4> [--effect petals|snow|sparkles|confetti]"
  )
  process.exit(values.help ? 0 : 1)
}
if (!LOCAL_EFFECTS.includes(values.effect)) {
  console.error(`未知 effect: ${values.effect}，可选 ${LOCAL_EFFECTS.join(", ")}`)
  process.exit(1)
}

try {
  await animateLocalFile({
    inputPath: values.input,
    outputPath: values.output,
    effect: values.effect,
    onProgress: (done, total) => {
      if (done % 15 === 0 || done === total) console.log(`frame ${done}/${total}`)
    },
  })
  console.log(`ok ${values.output}`)
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
