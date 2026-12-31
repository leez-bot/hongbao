import assert from "node:assert/strict"
import test from "node:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, existsSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const py = process.env.PYTHON_BIN ||
  (existsSync("/workspace/hongbao-venv/bin/python3")
    ? "/workspace/hongbao-venv/bin/python3"
    : "python3")

test("animate_local.py produces a small mp4 from a solid png", () => {
  const dir = mkdtempSync(join(tmpdir(), "hongbao-anim-"))
  const input = join(dir, "in.png")
  const output = join(dir, "out.mp4")

  const make = spawnSync(
    py,
    ["-c", "import sys; from PIL import Image; Image.new('RGB',(960,1280),(180,20,40)).save(sys.argv[1])", input],
    { encoding: "utf8" }
  )
  assert.equal(make.status, 0, make.stderr || make.stdout)
  assert.equal(existsSync(input), true)

  const r = spawnSync(
    py,
    [join(root, "scripts/animate_local.py"), "--input", input, "--output", output, "--effect", "sparkles"],
    { encoding: "utf8", timeout: 180000 }
  )
  assert.equal(r.status, 0, (r.stderr || "") + "\n" + (r.stdout || ""))
  assert.equal(existsSync(output), true)
  const size = statSync(output).size
  assert.ok(size > 1000, "mp4 too small: " + size)
  assert.ok(size < 5_000_000, "mp4 too large: " + size)
})
