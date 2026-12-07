#!/usr/bin/env bun
import { createHash } from "node:crypto"
import { lstat, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import matter from "gray-matter"
import { OUTPUTS, PACK_REFERENCES, RUNTIME_REFERENCES, renderCompatibility, renderDefaults, renderEntrySkills } from "./projection"

const OWNER = "modules/backend-toolkit"
const ENTRY = OWNER + "/script/generate.ts"
const OWNED_DIRECTORIES = ["src", "script", "skills", "test"].map((name) => OWNER + "/" + name)
const OWNED_FILES = ["package.json", "bunfig.toml", "tsconfig.json", "README.md"].map((name) => OWNER + "/" + name)
const EXTERNAL_FILES = [
  "bun.lock",
  "package.json",
  "packages/core/package.json",
  "packages/core/src/backend-toolkit/notice-sources.ts",
  "packages/core/src/backend-toolkit/target.ts",
  "packages/core/src/pinned-artifact.ts",
  "packages/core/src/toolkit/manifest.ts",
  ...PACK_REFERENCES.map((reference) => "packages/core/src/toolkit/packs/" + reference.id + ".ts"),
  "packages/core/src/toolkit/packs/kubeconform.notices.json",
  "packages/core/src/toolkit/runtime.ts",
  ...RUNTIME_REFERENCES.map((reference) => "packages/core/src/toolkit/runtimes/" + reference.id + ".ts"),
  "script/toolchain-registry.json",
]
const BUILTINS = new Set(["node:crypto", "node:fs/promises", "node:path", "node:url"])
const VALUE_EXTERNALS = new Set([
  ...PACK_REFERENCES.map((reference) => "packages/core/src/toolkit/packs/" + reference.id + ".ts"),
  ...RUNTIME_REFERENCES.map((reference) => "packages/core/src/toolkit/runtimes/" + reference.id + ".ts"),
  "packages/core/src/toolkit/packs/kubeconform.notices.json",
  "packages/core/src/backend-toolkit/notice-sources.ts",
])

export type Input = {
  path: string
  mode: "100644" | "100755"
  bytes: number
  sha256: string
  blob: string
  content: Buffer
}

function digest(bytes: Uint8Array, algorithm = "sha256") {
  return createHash(algorithm).update(bytes).digest("hex")
}

function identify(file: string, bytes: Buffer, executable: boolean): Input {
  return {
    path: file,
    mode: executable ? "100755" : "100644",
    bytes: bytes.length,
    sha256: digest(bytes),
    blob: createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex"),
    content: bytes,
  }
}

function locator(root: string, relative: string) {
  if (!relative || relative.includes("\\") || path.posix.isAbsolute(relative) ||
      path.posix.normalize(relative) !== relative || relative === ".." || relative.startsWith("../"))
    throw new Error("projection:path:" + relative)
  return path.join(root, ...relative.split("/"))
}

async function regular(root: string, relative: string, directory = false) {
  const file = locator(root, relative)
  const info = await lstat(file)
  if (info.isSymbolicLink() || (directory ? !info.isDirectory() : !info.isFile()) || await realpath(file) !== file)
    throw new Error("projection:source-path:" + relative)
  return info
}

/** All owned files are inputs, whether tracked or untracked. Projection outputs never enter this set. */
export async function readInputs(directory: string) {
  const root = await realpath(directory)
  const files = [...OWNED_FILES, ...EXTERNAL_FILES]
  for (const owned of OWNED_DIRECTORIES) await walk(owned)
  const inputs = new Map<string, Input>()
  for (const relative of [...new Set(files)].sort()) {
    if ((OUTPUTS as readonly string[]).includes(relative)) throw new Error("projection:output-as-input:" + relative)
    const info = await regular(root, relative)
    inputs.set(relative, identify(relative, await readFile(locator(root, relative)), (info.mode & 0o111) !== 0))
  }
  return inputs

  async function walk(relative: string): Promise<void> {
    await regular(root, relative, true)
    for (const entry of (await readdir(locator(root, relative), { withFileTypes: true })).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      if (entry.name === "node_modules") continue
      const child = relative + "/" + entry.name
      if (entry.isSymbolicLink()) throw new Error("projection:source-symlink:" + child)
      if (entry.isDirectory()) await walk(child)
      else if (entry.isFile()) files.push(child)
      else throw new Error("projection:source-kind:" + child)
    }
  }
}

export function inputRecords(inputs: ReadonlyMap<string, Input>) {
  return [...inputs.values()].map(({ content, ...record }) => record)
}

export function inputDigest(inputs: ReadonlyMap<string, Input>) {
  return digest(Buffer.from(JSON.stringify(inputRecords(inputs))))
}

type Token = { text: string; kind: "word" | "string" | "number" | "regex" | "punct" | "template"; end: boolean }

/** A conservative lexical pass locates loader calls; Bun remains the source parser and import resolver. */
function dependencyTokens(source: string) {
  const tokens: Token[] = []
  const controls: boolean[] = []
  const backtick = String.fromCharCode(96)
  let index = 0
  const last = () => tokens.at(-1)
  const push = (text: string, kind: Token["kind"], end = false) => tokens.push({ text, kind, end })
  sequence(false)
  return tokens

  function sequence(interpolation: boolean): void {
    while (index < source.length) {
      const char = source[index]
      if (index === 0 && source.startsWith("#!")) {
        while (index < source.length && !/[\r\n]/.test(source[index])) index++
        continue
      }
      if (/\s/.test(char)) { index++; continue }
      if (source.startsWith("//", index)) {
        index += 2
        while (index < source.length && !/[\r\n\u2028\u2029]/.test(source[index])) index++
        continue
      }
      if (source.startsWith("/*", index)) {
        const end = source.indexOf("*/", index + 2)
        if (end < 0) throw new Error("projection:comment")
        index = end + 2
        continue
      }
      if (char === "'" || char === '"') {
        const start = index++
        while (index < source.length && source[index] !== char) {
          if (source[index] === "\\") index++
          index++
        }
        if (index === source.length) throw new Error("projection:string")
        index++
        push(source.slice(start, index), "string", true)
        continue
      }
      if (char === backtick) {
        push(backtick, "punct")
        index++
        while (index < source.length && source[index] !== backtick) {
          if (source[index] === "\\") { index += 2; continue }
          if (source.startsWith("$" + "{", index)) {
            push("$" + "{", "punct")
            index += 2
            sequence(true)
            continue
          }
          index++
        }
        if (index === source.length) throw new Error("projection:template")
        index++
        push(backtick, "template", true)
        continue
      }
      if (char === "{") {
        push(char, "punct")
        index++
        sequence(true)
        continue
      }
      if (char === "}") {
        push(char, "punct", true)
        index++
        if (interpolation) return
        throw new Error("projection:brace")
      }
      if (char === "/") {
        if (last()?.text === "}") throw new Error("projection:ambiguous-slash")
        if (last()?.end) {
          push(char, "punct")
          index++
          continue
        }
        index++
        let characterClass = false
        let closed = false
        while (index < source.length) {
          const next = source[index++]
          if (next === "\\") { index++; continue }
          if (next === "[") characterClass = true
          if (next === "]") characterClass = false
          if (next === "/" && !characterClass) { closed = true; break }
        }
        if (!closed) throw new Error("projection:regexp")
        while (index < source.length && /[A-Za-z]/.test(source[index])) index++
        push("/", "regex", true)
        continue
      }
      if (/[A-Za-z_$]/.test(char)) {
        const start = index++
        while (index < source.length && /[A-Za-z0-9_$]/.test(source[index])) index++
        const word = source.slice(start, index)
        push(word, "word", !["return", "throw", "case", "delete", "void", "typeof", "new", "in", "instanceof",
          "yield", "await", "else", "do"].includes(word))
        continue
      }
      if (/[0-9]/.test(char)) {
        const number = source.slice(index).match(/^(?:0[xX][0-9a-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|[0-9_]+(?:\.[0-9_]*)?(?:[eE][+-]?[0-9_]+)?n?)/)![0]
        index += number.length
        push(number, "number", true)
        continue
      }
      if (char === "\\") throw new Error("projection:escaped-identifier")
      if (char === "(") {
        controls.push(last()?.kind === "word" && ["if", "while", "for", "with", "switch", "catch"].includes(last()!.text))
        push(char, "punct")
      } else if (char === ")") {
        const control = controls.pop()
        if (control === undefined) throw new Error("projection:parenthesis")
        push(char, "punct", !control)
      } else if ((char === "+" || char === "-") && source[index + 1] === char) {
        push(char + char, "punct", true)
        index++
      } else push(char, "punct", char === "]")
      index++
    }
    if (interpolation) throw new Error("projection:unclosed-brace")
  }
}

/** Bun 1.3.14 scan erases type-only imports; neither transform/macros nor scanImports run here. */
export function scanValueImports(text: string) {
  // Bun omits require-call import records unless allowBunRuntime is enabled.
  const scan = new Bun.Transpiler({ loader: "ts", target: "bun", allowBunRuntime: true }).scan(text)
  for (const item of scan.imports)
    if (!["import-statement", "dynamic-import", "require-call", "require-resolve"].includes(item.kind))
      throw new Error("projection:import-kind:" + item.kind)
  const tokens = dependencyTokens(text)
  const found = new Map<string, number>([["dynamic-import", 0], ["require-call", 0], ["require-resolve", 0]])
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.kind === "word" && token.text === "globalThis" && tokens[index + 1]?.text === "[")
      throw new Error("projection:computed-global")
    if (token.kind !== "word" || token.text !== "import" && token.text !== "require") continue
    const direct = tokens[index + 1]?.text === "("
    const resolved = token.text === "require" && tokens[index + 1]?.text === "." &&
      tokens[index + 2]?.text === "resolve" && tokens[index + 3]?.text === "("
    if (token.text === "import" && !direct) continue
    if (!direct && !resolved) throw new Error("projection:require-reference")
    const argument = index + (resolved ? 4 : 2)
    if (tokens[argument]?.kind !== "string" || tokens[argument + 1]?.text !== ")")
      throw new Error(token.text === "import" ? "projection:computed-import" : "projection:computed-require")
    const kind = token.text === "import" ? "dynamic-import" : resolved ? "require-resolve" : "require-call"
    found.set(kind, found.get(kind)! + 1)
  }
  for (const [kind, count] of found)
    if (count !== scan.imports.filter((item) => item.kind === kind).length)
      throw new Error("projection:unmatched-loader:" + kind)
  return scan
}

export async function resolveCoreEntry(root: string, specifier: string, importer: string, inputs: ReadonlyMap<string, Input>) {
  const manifest = inputs.get("packages/core/package.json")
  if (!manifest) throw new Error("projection:core-manifest")
  const exports = (JSON.parse(manifest.content.toString("utf8")) as { exports: Record<string, unknown> }).exports
  const key = "." + specifier.slice("@orchestra/core".length)
  const declared = exports[key]
  if (typeof declared !== "string" || !declared.startsWith("./")) throw new Error("projection:core-export:" + specifier)
  const expected = locator(root, "packages/core/" + declared.slice(2))
  const resolved = await realpath(Bun.resolveSync(specifier, path.dirname(locator(root, importer))))
  if (resolved !== expected) throw new Error("projection:foreign-workspace:" + specifier)
  return path.relative(root, resolved).split(path.sep).join("/")
}

async function grayMatter(root: string, importer: string) {
  const resolved = await realpath(Bun.resolveSync("gray-matter", path.dirname(locator(root, importer))))
  if (!resolved.startsWith(path.join(root, "node_modules") + path.sep) &&
      !resolved.startsWith(path.join(root, OWNER, "node_modules") + path.sep))
    throw new Error("projection:foreign-dependency:gray-matter")
  const manifest = JSON.parse(await readFile(path.join(path.dirname(resolved), "package.json"), "utf8")) as {
    name: string; version: string
  }
  if (manifest.name !== "gray-matter" || manifest.version !== "4.0.3")
    throw new Error("projection:dependency-version:gray-matter")
  return manifest.version
}

export async function auditImports(root: string, inputs: ReadonlyMap<string, Input>) {
  const visited = new Set<string>()
  const edges: { from: string; specifier: string; kind: string; target: string }[] = []
  await visit(ENTRY)
  return { files: [...visited].sort(), edges: edges.sort((a, b) => {
    const left = JSON.stringify(a), right = JSON.stringify(b)
    return left < right ? -1 : left > right ? 1 : 0
  }) }

  async function visit(relative: string): Promise<void> {
    if (visited.has(relative)) return
    const input = inputs.get(relative)
    if (!input || !(relative.startsWith(OWNER + "/src/") || relative === ENTRY ||
        relative === OWNER + "/script/projection.ts" || VALUE_EXTERNALS.has(relative)))
      throw new Error("projection:undeclared-value-input:" + relative)
    visited.add(relative)
    if (relative.endsWith(".json")) return
    const source = scanValueImports(input.content.toString("utf8"))
    for (const item of source.imports) {
      const specifier = item.path
      if (BUILTINS.has(specifier) && relative === ENTRY) {
        edges.push({ from: relative, specifier, kind: item.kind, target: specifier })
        continue
      }
      if (specifier === "gray-matter" && relative === ENTRY) {
        await grayMatter(root, relative)
        edges.push({ from: relative, specifier, kind: item.kind, target: "locked:gray-matter@4.0.3" })
        continue
      }
      const resolved = specifier.startsWith("@orchestra/core/") ?
        await resolveCoreEntry(root, specifier, relative, inputs) :
        specifier.startsWith(".") ?
          path.relative(root, await realpath(Bun.resolveSync(specifier, path.dirname(locator(root, relative))))).split(path.sep).join("/") :
          undefined
      if (!resolved) throw new Error("projection:undeclared-import:" + specifier)
      await regular(root, resolved)
      edges.push({ from: relative, specifier, kind: item.kind, target: resolved })
      await visit(resolved)
    }
  }
}

export async function readSkills(root: string, inputs: ReadonlyMap<string, Input>) {
  await regular(root, OWNER + "/skills", true)
  const skills = (await readdir(locator(root, OWNER + "/skills"), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  if (!skills.length) throw new Error("No packaged backend entry skills")
  for (const name of skills) {
    if (!/^backend-[a-z]+(?:-[a-z]+)*$/.test(name)) throw new Error("Invalid backend entry skill directory: " + name)
    const input = inputs.get(OWNER + "/skills/" + name + "/SKILL.md")
    if (!input || matter(input.content.toString("utf8")).data.name !== name)
      throw new Error("Backend entry skill name mismatch: " + name)
  }
  return skills
}

export function validateCatalogSource(inputs: ReadonlyMap<string, Input>, ids: readonly string[]) {
  const source = inputs.get(OWNER + "/src/catalog.ts")?.content.toString("utf8")
  const body = source?.match(/export const ENGINES = \{\n([\s\S]*?)\n\} satisfies Readonly<Record<string, Pack>>\n*$/)?.[1]
  if (!body) throw new Error("projection:catalog-shape")
  const names = body.split("\n").filter((line) => line.trim() && !line.trim().startsWith("//")).map((line) => {
    const match = line.match(/^\s*\[([A-Za-z_$][\w$]*)\.id\]: \1,\s*$/)
    if (!match) throw new Error("projection:catalog-entry")
    return match[1]
  })
  if (names.length !== ids.length || new Set(names).size !== names.length) throw new Error("projection:catalog-duplicate")
  const exclusive = [...inputs.values()].filter((input) => input.path.startsWith(OWNER + "/src/packs/") &&
    input.path.endsWith(".ts") && new Bun.Transpiler({ loader: "ts" }).scan(input.content.toString("utf8")).exports.includes("default"))
    .map((input) => path.posix.basename(input.path, ".ts"))
  const expected = [...PACK_REFERENCES.map((reference) => reference.id), ...exclusive].sort()
  if (JSON.stringify(expected) !== JSON.stringify([...ids].sort())) throw new Error("projection:catalog-members")
}

async function outputParents(root: string, relative: string) {
  const segments = relative.split("/").slice(0, -1)
  for (let index = 1; index <= segments.length; index++) {
    const parent = segments.slice(0, index).join("/")
    const info = await lstat(locator(root, parent)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined
      throw error
    })
    if (!info) return
    if (!info.isDirectory() || info.isSymbolicLink() || await realpath(locator(root, parent)) !== locator(root, parent))
      throw new Error("projection:output-parent:" + parent)
  }
}

export async function synchronizeOutputs(directory: string, outputs: ReadonlyMap<string, string>, mode: "write" | "check") {
  const root = await realpath(directory)
  if (JSON.stringify([...outputs.keys()].sort()) !== JSON.stringify([...OUTPUTS].sort()))
    throw new Error("projection:output-set")
  await outputParents(root, OUTPUTS[0])
  const generated = "packages/core/generated/backend-toolkit"
  const existing = await readdir(locator(root, generated)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [] as string[]
    throw error
  })
  const expected = new Set(OUTPUTS.filter((file) => file.startsWith(generated + "/")).map((file) => path.posix.basename(file)))
  for (const name of existing)
    if (!expected.has(name)) throw new Error("projection:extra-output:" + name)
  const changed: string[] = []
  for (const [relative, content] of outputs) {
    await outputParents(root, relative)
    const info = await lstat(locator(root, relative)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined
      throw error
    })
    if (info && (!info.isFile() || info.isSymbolicLink())) throw new Error("projection:output-kind:" + relative)
    if (info && (info.mode & 0o111) !== 0) throw new Error("projection:output-mode:" + relative)
    if (!info || !(await readFile(locator(root, relative))).equals(Buffer.from(content))) changed.push(relative)
  }
  if (mode === "check" && changed.length) throw new Error("projection:stale-or-missing:" + changed.join(","))
  if (mode === "write") for (const relative of changed) {
    await mkdir(path.dirname(locator(root, relative)), { recursive: true })
    await writeFile(locator(root, relative), outputs.get(relative)!)
  }
  return changed
}

export async function generate(mode: "write" | "check") {
  const entry = await realpath(fileURLToPath(import.meta.url))
  const root = await realpath(path.resolve(path.dirname(entry), "../../.."))
  if (entry !== locator(root, ENTRY)) throw new Error("projection:entry-root")
  const inputs = await readInputs(root)
  const rootManifest = JSON.parse(inputs.get("package.json")!.content.toString("utf8")) as { packageManager: string }
  const ownerManifest = JSON.parse(inputs.get(OWNER + "/package.json")!.content.toString("utf8")) as {
    dependencies: Record<string, string>
  }
  if (rootManifest.packageManager !== "bun@" + Bun.version || ownerManifest.dependencies["gray-matter"] !== "4.0.3")
    throw new Error("projection:toolchain")
  const closure = await auditImports(root, inputs)
  const catalog = await import("../src/catalog")
  const runtimes = await import("../src/runtimes")
  const compatibility = await import("../src/compatibility/cassandra")
  const actionlint = await import("@orchestra/core/toolkit/packs/actionlint")
  const astGrep = await import("@orchestra/core/toolkit/packs/ast-grep")
  const gitleaks = await import("@orchestra/core/toolkit/packs/gitleaks")
  const kubeconform = await import("@orchestra/core/toolkit/packs/kubeconform")
  const squawk = await import("@orchestra/core/toolkit/packs/squawk")
  const node = await import("@orchestra/core/toolkit/runtimes/node")
  const go = await import("@orchestra/core/toolkit/runtimes/go")
  const skills = await readSkills(root, inputs)
  validateCatalogSource(inputs, Object.keys(catalog.ENGINES))
  const code = new Map<string, string>([
    [OUTPUTS[0], renderDefaults({
      engines: catalog.ENGINES, runtimes: runtimes.RUNTIMES, skills,
      sharedPacks: { actionlint: actionlint.default, "ast-grep": astGrep.default, gitleaks: gitleaks.default,
        kubeconform: kubeconform.default, squawk: squawk.default },
      sharedRuntimes: { node: node.default, go: go.default },
    })],
    [OUTPUTS[1], renderCompatibility(compatibility.METADATA, compatibility.DIALER)],
    [OUTPUTS[3], renderEntrySkills()],
  ])
  const after = await readInputs(root)
  if (inputDigest(after) !== inputDigest(inputs)) throw new Error("projection:inputs-changed-during-render")
  const provenance = {
    format: 1,
    producer: ENTRY,
    toolchain: { bun: Bun.version, packageManager: rootManifest.packageManager, grayMatter: "4.0.3" },
    inputDigest: inputDigest(inputs),
    inputs: inputRecords(inputs),
    valueClosure: closure,
    outputs: [...code].map(([file, text]) => {
      const { content, ...record } = identify(file, Buffer.from(text), false)
      return record
    }),
  }
  const outputs = new Map<string, string>([
    [OUTPUTS[0], code.get(OUTPUTS[0])!],
    [OUTPUTS[1], code.get(OUTPUTS[1])!],
    [OUTPUTS[2], JSON.stringify(provenance, null, 2) + "\n"],
    [OUTPUTS[3], code.get(OUTPUTS[3])!],
  ])
  const changed = await synchronizeOutputs(root, outputs, mode)
  return { inputs: inputs.size, outputs: outputs.size, inputDigest: provenance.inputDigest, changed }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args.length !== 1 || !["--write", "--check"].includes(args[0])) throw new Error("usage: generate.ts --write|--check")
  console.log(JSON.stringify(await generate(args[0] === "--write" ? "write" : "check")))
}
