import { existsSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { join } from "node:path"

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..")

function withExt(path) {
  if (existsSync(path) && /\.[cm]?[jt]sx?$/.test(path)) return path
  for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
    if (existsSync(path + ext)) return path + ext
  }
  return null
}

export async function resolve(specifier, context, next) {
  let base = null
  if (specifier.startsWith("@/")) base = join(root, "src", specifier.slice(2))
  else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
    base = fileURLToPath(new URL(specifier, context.parentURL))
  }
  if (base) {
    const found = withExt(base)
    if (found) return { url: pathToFileURL(found).href, shortCircuit: true }
  }
  try {
    return await next(specifier, context)
  } catch (err) {
    if (err?.code === "ERR_MODULE_NOT_FOUND" && !specifier.startsWith(".")) {
      return next(`${specifier}.js`, context)
    }
    throw err
  }
}
