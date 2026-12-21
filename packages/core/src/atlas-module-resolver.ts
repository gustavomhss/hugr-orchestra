import { isBuiltin } from "node:module"
import { posix } from "node:path"

type Resolution = { kind: "file"; target: string } | { kind: "external"; target: string; evidence: string }

type Package = {
  name?: string
  exports?: unknown
  imports?: unknown
  main?: unknown
  module?: unknown
  types?: unknown
  dependencies?: Record<string, unknown>
  devDependencies?: Record<string, unknown>
  optionalDependencies?: Record<string, unknown>
  peerDependencies?: Record<string, unknown>
}

type Config = {
  paths?: Record<string, unknown>
  pathsBase?: string
  baseUrl?: string
  outDir?: string
  rootDir?: string
  composite?: boolean
}

type Lock = {
  packages?: Record<string, unknown>
}

const dependencyFields = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const
const extensions = [".ts", ".tsx", ".d.ts", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs", ".json"]
const exactVersion = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/
const bunBuiltins = new Set(["bun", "bun:ffi", "bun:jsc", "bun:sqlite", "bun:test"])

export function moduleResolver(files: ReadonlySet<string>, text: (path: string) => string | undefined) {
  const packages = new Map<string, Package>()
  const directoriesByName = new Map<string, string[]>()
  const configs = new Map<string, Config>()
  const locks = new Map<string, Lock>()
  const rootManifest = object(readJSON("package.json"))
  const bunVersion =
    typeof rootManifest?.packageManager === "string" && rootManifest.packageManager.startsWith("bun@")
      ? rootManifest.packageManager.slice(4)
      : undefined

  for (const file of files) {
    if (posix.basename(file) !== "package.json") continue
    const manifest = object(readJSON(file)) as Package | undefined
    if (!manifest) continue
    const dir = posix.dirname(file)
    packages.set(dir, manifest)
    if (typeof manifest.name === "string") {
      const dirs = directoriesByName.get(manifest.name) ?? []
      dirs.push(dir)
      directoriesByName.set(manifest.name, dirs)
    }
  }

  return (source: string, specifier: string): Resolution | undefined => {
    const importer = posix.dirname(source)
    if (bunBuiltins.has(specifier)) {
      return {
        kind: "external",
        target: specifier,
        evidence:
          bunVersion && exactVersion.test(bunVersion)
            ? "package.json#packageManager bun@" + bunVersion
            : "Bun runtime module",
      }
    }

    if (specifier === "node:sqlite")
      return { kind: "external", target: specifier, evidence: "Node.js built-in since 22.5.0" }
    if (isBuiltin(specifier)) {
      return {
        kind: "external",
        target: specifier.startsWith("node:") ? specifier : "node:" + specifier,
        evidence: "node:module.isBuiltin",
      }
    }

    const clean = specifier
      .replace(/^(\.{1,2}\/[^?]+\.[cm]?[jt]sx?)\?[\w-]+=[\w.-]+$/, "$1")
      .replace(/\?(?:raw|url|worker|sharedworker|inline)(?:&(?:raw|url|inline))*$/, "")
    if (/^\.{1,2}(?:\/|$)/.test(clean)) return file(findFile(posix.join(importer, clean)))
    const ancestors = directories(importer)
    const owner = ancestors.find((dir) => packages.has(dir)) ?? "."
    const configPath = ancestors.map((dir) => posix.join(dir, "tsconfig.json")).find((path) => files.has(path))
    const config = configPath ? configAt(configPath) : undefined
    const alias = config?.paths && matchingRule(config.paths, clean)
    if (alias && Array.isArray(alias.value)) {
      for (const replacement of alias.value) {
        if (typeof replacement !== "string") continue
        const target = findFile(posix.join(config?.pathsBase ?? ".", replacement.replaceAll("*", alias.star)))
        if (target) return file(target)
      }
      // An explicit path into node_modules can still be bound to the locked package.
      if (
        !alias.value.some(
          (path) =>
            typeof path === "string" &&
            path.includes(
              "/node_modules/" +
                clean
                  .split("/")
                  .slice(0, clean.startsWith("@") ? 2 : 1)
                  .join("/") +
                "/",
            ),
        )
      )
        return
    }
    if (config?.baseUrl) {
      const target = findFile(posix.join(config.baseUrl, clean))
      if (target) return file(target)
    }

    // The web and Desktop renderer builds both install the app-shell Vite plugin.
    if (clean.startsWith("@/") && /^(apps\/web\/src\/|apps\/desktop\/src\/renderer\/)/.test(source)) {
      const configFile = source.startsWith("apps/web/")
        ? "apps/web/vite.config.ts"
        : "apps/desktop/electron.vite.config.ts"
      if (
        files.has(configFile) &&
        text(configFile)?.includes('"@orchestra/app/vite"') &&
        files.has("packages/app-shell/vite.js") &&
        text("packages/app-shell/vite.js")?.includes('"@": fileURLToPath(new URL("./src", import.meta.url))')
      ) {
        return file(findFile(posix.join("packages/app-shell/src", clean.slice(2))))
      }
    }
    if (clean.startsWith("#")) {
      const rule = matchingRule(object(packages.get(owner)?.imports) ?? {}, clean)
      if (rule) return file(packageTarget(owner, rule.value, rule.star))
      return
    }

    const name = clean.match(/^(?:@[\w.-]+\/)?[\w.-]+(?=\/|$)/)?.[0]
    if (!name || name.startsWith(".") || clean.includes("\\")) return
    const local = directoriesByName.get(name) ?? []
    if (local.length > 1 && !local.includes(owner)) return
    if (local.includes(owner) || local.length === 1) {
      const dir = local.includes(owner) ? owner : local[0]!
      const manifest = packages.get(dir)!
      const subpath = clean.length === name.length ? "." : "." + clean.slice(name.length)
      if (manifest.exports !== undefined) {
        const exports = object(manifest.exports)
        const rule =
          exports && Object.keys(exports).some((key) => key.startsWith("."))
            ? matchingRule(exports, subpath)
            : subpath === "."
              ? { value: manifest.exports, star: "" }
              : undefined
        if (rule) return file(packageTarget(dir, rule.value, rule.star))
        return
      }
      if (subpath !== ".") return file(findFile(posix.join(dir, subpath)))
      for (const entry of [manifest.module, manifest.main, manifest.types, "./index"]) {
        if (typeof entry !== "string") continue
        const target = packageTarget(dir, entry.startsWith("./") ? entry : "./" + entry, "")
        if (target) return file(target)
      }
      return
    }

    for (const dir of ancestors) {
      const manifest = packages.get(dir)
      const declared = dependencyFields
        .map((field) => manifest?.[field]?.[name])
        .find((value) => typeof value === "string")
      if (typeof declared === "string" && /^github:[\w.-]+\/[\w.-]+#[a-f0-9]{40}$/.test(declared)) {
        return {
          kind: "external",
          target: declared + clean.slice(name.length),
          evidence: posix.join(dir, "package.json") + "#" + name,
        }
      }
      if (typeof declared === "string" && declared.startsWith("file:") && declared.endsWith(".tgz")) {
        const archive = posix.join(dir, declared.slice(5))
        if (files.has(archive))
          return {
            kind: "external",
            target: "archive:" + archive + clean.slice(name.length),
            evidence: posix.join(dir, "package.json") + "#" + name,
          }
      }
      for (const lockName of ["bun.lock", "package-lock.json"]) {
        const path = posix.join(dir, lockName)
        if (!files.has(path)) continue
        const lock = locks.get(path) ?? (object(readJSON(path)) as Lock | undefined) ?? {}
        locks.set(path, lock)
        const npm = lockName === "package-lock.json"
        const packagePath = npm
          ? posix.join(posix.relative(dir, owner), "node_modules", name)
          : (packages.get(owner)?.name ?? "") + "/" + name
        const packageKey = npm ? "node_modules/" + name : name
        const key = lock.packages?.[packagePath] ? packagePath : packageKey
        const entry = lock.packages?.[key]
        const locator: unknown = Array.isArray(entry) ? entry[0] : undefined
        const version = npm
          ? object(entry)?.version
          : typeof locator === "string" && locator.startsWith(name + "@")
            ? locator.slice(name.length + 1)
            : undefined
        if (typeof version === "string" && exactVersion.test(version)) {
          return {
            kind: "external",
            target: "npm:" + name + "@" + version + clean.slice(name.length),
            evidence: path + "#packages/" + key,
          }
        }
      }
      if (typeof declared === "string" && exactVersion.test(declared)) {
        return {
          kind: "external",
          target: "npm:" + name + "@" + declared + clean.slice(name.length),
          evidence: posix.join(dir, "package.json") + "#" + name,
        }
      }
    }

    if (source === "modules/maestro/coordination/src/seat-skill-root.ts" && clean === "orchestra-seat-skills.gen.ts") {
      const generator = "modules/maestro/coordination/src/seat-skills-module.ts"
      if (
        files.has(generator) &&
        text(generator)?.includes('"orchestra-seat-skills.gen.ts": await seatSkillsModule()')
      ) {
        return { kind: "external", target: "generated:" + clean, evidence: generator + "#seatSkillsFiles" }
      }
    }
  }

  function readJSON(path: string): unknown {
    if (!files.has(path)) return
    const input = text(path)
    if (!input) return
    // Bun locks and tsconfig use JSON with comments and trailing commas. Preserve quoted substrings.
    const noComments = input.replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (token) =>
      token.startsWith('"') ? token : " ",
    )
    const json = noComments.replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, (token) => (token.startsWith('"') ? token : ""))
    try {
      return JSON.parse(json)
    } catch {
      return undefined
    }
  }

  function configAt(path: string, chain = new Set<string>()): Config {
    const cached = configs.get(path)
    if (cached) return cached
    if (chain.has(path)) return {}
    chain.add(path)
    const dir = posix.dirname(path)
    const data = object(readJSON(path))
    const options = object(data?.compilerOptions)
    const extension =
      typeof data?.extends === "string" && data.extends.startsWith(".") ? posix.join(dir, data.extends) : undefined
    const parent = extension ? configAt(extension.endsWith(".json") ? extension : extension + ".json", chain) : {}
    const baseUrl = typeof options?.baseUrl === "string" ? posix.join(dir, options.baseUrl) : parent.baseUrl
    const paths = object(options?.paths)
    const result = {
      ...parent,
      baseUrl,
      ...(paths && { paths, pathsBase: baseUrl ?? dir }),
      ...(typeof options?.outDir === "string" && { outDir: posix.join(dir, options.outDir) }),
      ...(typeof options?.rootDir === "string" && { rootDir: posix.join(dir, options.rootDir) }),
      ...(typeof options?.composite === "boolean" && { composite: options.composite }),
    }
    configs.set(path, result)
    return result
  }

  function findFile(path: string): string | undefined {
    if (posix.isAbsolute(path) || path === ".." || path.startsWith("../")) return
    const ext = posix.extname(path)
    const base = path.slice(0, path.length - ext.length)
    const replacements =
      ext === ".js"
        ? [".ts", ".tsx", ".d.ts"]
        : ext === ".mjs"
          ? [".mts", ".d.mts"]
          : ext === ".cjs"
            ? [".cts", ".d.cts"]
            : ext === ".jsx"
              ? [".tsx"]
              : []
    return [
      ...replacements.map((ext) => base + ext),
      path,
      ...extensions.map((ext) => path + ext),
      ...(!ext ? extensions.map((ext) => posix.join(path, "index" + ext)) : []),
    ].find((candidate) => files.has(candidate))
  }

  function packageTarget(dir: string, value: unknown, star: string): string | undefined {
    if (typeof value === "string") {
      if (!value.startsWith("./")) return
      const name = value.replaceAll("*", star)
      if (posix.normalize(name).startsWith("../")) return
      const path = posix.join(dir, name)
      const emitted = configAt(posix.join(dir, "tsconfig.json"))
      if (emitted.outDir && (emitted.rootDir || emitted.composite) && path.startsWith(emitted.outDir + "/")) {
        const original = path
          .slice(emitted.outDir.length + 1)
          .replace(/\.d\.ts$/, ".js")
          .replace(/\.d\.mts$/, ".mjs")
          .replace(/\.d\.cts$/, ".cjs")
        const source = findFile(posix.join(emitted.rootDir ?? dir, original))
        if (source) return source
      }
      return findFile(path)
    }
    if (Array.isArray(value)) return value.map((entry) => packageTarget(dir, entry, star)).find(Boolean)
    const conditions = object(value)
    if (!conditions) return
    for (const [condition, target] of Object.entries(conditions)) {
      if (!["types", "import", "browser", "bun", "node", "default"].includes(condition)) continue
      const resolved = packageTarget(dir, target, star)
      if (resolved) return resolved
    }
  }
}

function file(path: string | undefined): Resolution | undefined {
  if (path) return { kind: "file", target: path }
}

function object(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
}

function directories(dir: string): string[] {
  const result = [dir]
  while (dir !== ".") {
    dir = posix.dirname(dir)
    result.push(dir)
  }
  return result
}

function matchingRule(map: Record<string, unknown>, specifier: string): { value: unknown; star: string } | undefined {
  if (Object.hasOwn(map, specifier)) return { value: map[specifier], star: "" }
  const matches = Object.keys(map)
    .filter((key) => {
      const at = key.indexOf("*")
      return (
        at >= 0 &&
        specifier.length >= key.length - 1 &&
        specifier.startsWith(key.slice(0, at)) &&
        specifier.endsWith(key.slice(at + 1))
      )
    })
    .sort((a, b) => b.indexOf("*") - a.indexOf("*") || b.length - a.length)
  const key = matches[0]
  if (!key) return
  const [before, after = ""] = key.split("*")
  return { value: map[key], star: specifier.slice(before!.length, specifier.length - after.length) }
}
