import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open, readlink, realpath, rename, unlink } from "node:fs/promises"
import { join, posix } from "node:path"
import { pathToFileURL } from "node:url"
import { create, fromBinary, toBinary } from "@bufbuild/protobuf"
import { IndexSchema, PositionEncoding, SymbolRole, TextEncoding } from "@c4312/scip/scip_pb"
import {
  createSourceFile,
  forEachChild,
  isAsExpression,
  isParenthesizedExpression,
  isCallExpression,
  isExportDeclaration,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isModuleDeclaration,
  isStringLiteral,
  isStringLiteralLike,
  ScriptTarget,
  SyntaxKind,
  type Node,
} from "typescript"
import { moduleResolver } from "./atlas-module-resolver"
import { resourceLinks } from "./atlas-resource-links"

type Link = { specifier: string; offset: number; length: number }
type Context = {
  source: string
  sha256: string
  specifier: string
  target: string
  evidence: string
  externalSha256?: string
}
type Reference = {
  specifier: string
  range: number[]
  kind: "external" | "file" | "missing"
  target?: string
  evidence?: string
}

const name = "orchestra-file-index"
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const code = /\.[cm]?[jt]sx?$/i
const symbol = (file: string) => "orchestra file repository . " + descriptor(file)
const descriptor = (value: string) => "`" + value.replaceAll("`", "``") + "`/"

// Parse syntax only. Executing a repository's config or resolving through the host's node_modules would
// give different answers on another machine. Ambient declarations are definitions, never dependencies.
export function moduleLinks(file: string, text: string, declarations: Link[] = []) {
  const source = createSourceFile(file, text, ScriptTarget.Latest)
  const links: Link[] = []
  function collect(node?: Node): void {
    if (!node) return
    if (isAsExpression(node) || isParenthesizedExpression(node)) return collect(node.expression)
    if (!isStringLiteralLike(node)) return
    const start = node.getStart(source)
    links.push({ specifier: node.text, offset: start + 1, length: node.end - start - 2 })
  }
  function visit(node: Node) {
    if (isModuleDeclaration(node) && isStringLiteral(node.name)) {
      const offset = node.name.getStart(source) + 1
      declarations.push({ specifier: node.name.text, offset, length: node.name.end - offset - 1 })
    }
    if (isImportDeclaration(node) || isExportDeclaration(node)) collect(node.moduleSpecifier)
    if (isImportTypeNode(node) && isLiteralTypeNode(node.argument)) collect(node.argument.literal)
    if (isExternalModuleReference(node)) collect(node.expression)
    if (
      isCallExpression(node) &&
      (node.expression.kind === SyntaxKind.ImportKeyword ||
        (isIdentifier(node.expression) && node.expression.text === "require"))
    )
      collect(node.arguments[0])
    forEachChild(node, visit)
  }
  visit(source)
  for (const item of source.referencedFiles)
    links.push({ specifier: item.fileName, offset: item.pos, length: item.end - item.pos })
  return links
}

function span(text: string) {
  const starts = [0]
  for (const match of text.matchAll(/\r\n|[\r\n\u2028\u2029]/g)) starts.push(match.index + match[0].length)
  function position(offset: number) {
    let low = 0
    let high = starts.length
    while (low + 1 < high) {
      const mid = (low + high) >>> 1
      if (starts[mid] <= offset) low = mid
      else high = mid
    }
    return [low, Buffer.byteLength(text.slice(starts[low], offset))]
  }
  return (offset: number, length: number) => {
    const start = position(offset)
    const end = position(offset + length)
    return start[0] === end[0] ? [...start, end[1]] : [...start, ...end]
  }
}

async function read(path: string) {
  if ((await realpath(path)) !== path) throw new Error("Unexpected link in " + path)
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error("Unsupported file " + path)
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

export async function fileIndex(root: string, inventory: string, contexts: Context[] = []) {
  const paths = inventory.split("\0")
  if (paths.pop() !== "" || !paths.length || paths.length > 250_000)
    throw new Error("Invalid or incomplete Git inventory")
  const files = new Set(paths)
  if (
    files.size !== paths.length ||
    paths.some(
      (path) =>
        /[\\:\x00-\x1f]/.test(path) ||
        path.split("/").some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git"),
    )
  ) {
    throw new Error("Ambiguous repository path or unmerged entry")
  }
  const rules = new Map<string, Context>()
  for (const rule of contexts) {
    const key = rule.source + "\0" + rule.specifier
    if (rule.externalSha256 !== undefined) {
      if (
        !/^[a-f0-9]{64}$/.test(rule.externalSha256) ||
        typeof rule.target !== "string" ||
        !rule.target.startsWith("git:") ||
        digest(await read(join(root, ".atlas", "file-index-evidence", rule.externalSha256))) !== rule.externalSha256
      ) {
        throw new Error("Missing or invalid external source for " + key)
      }
    }
    if (
      !files.has(rule.source) ||
      (!rule.externalSha256 && !files.has(rule.target)) ||
      rules.has(key) ||
      typeof rule.evidence !== "string" ||
      !rule.evidence.trim()
    )
      throw new Error("Invalid file-index context " + key)
    rules.set(key, rule)
  }
  const configs = new Map<string, string>()
  type Declaration = { specifier: string; range: number[] }
  const data = new Map<string, { sha256: string; kind: string; links: Reference[]; declarations: Declaration[] }>()
  let total = 0
  for (let at = 0; at < paths.length; at += 16) {
    await Promise.all(
      paths.slice(at, at + 16).map(async (file) => {
        const path = join(root, file)
        const symlink = (await lstat(path)).isSymbolicLink()
        if (symlink && (await realpath(join(path, ".."))) !== join(path, ".."))
          throw new Error("Unexpected parent link")
        const bytes = symlink ? Buffer.from(await readlink(path)) : await read(path)
        total += bytes.length
        if (total > 2 ** 31) throw new Error("File index exceeds 2 GiB")
        const sha256 = digest(bytes)
        const links: Reference[] = []
        const kind = symlink ? "link" : bytes.includes(0) ? "binary" : code.test(file) ? "module" : "text"
        const declarations: Declaration[] = []
        data.set(file, { sha256, kind, links, declarations })
        if (symlink) {
          const specifier = bytes.toString()
          const target = posix.join(posix.dirname(file), specifier)
          const range = [0, 0, bytes.length]
          links.push(
            !specifier.startsWith("/") && files.has(target)
              ? { specifier, range, kind: "file", target }
              : { specifier, range, kind: "missing" },
          )
          return
        }
        if (kind === "binary") return
        const text = bytes.toString()
        if (/(^|\/)(package(-lock)?\.json|bun\.lock|.*config.*\.(json|ts)|vite\.js|seat-skills-module\.ts)$/.test(file))
          configs.set(file, text)
        if (kind !== "module" && !/\.(css|json)$/i.test(file)) return
        const ranges = span(text)
        if (kind === "module") {
          const ambient: Link[] = []
          for (const item of moduleLinks(file, text, ambient)) {
            links.push({ specifier: item.specifier, range: ranges(item.offset, item.length), kind: "missing" })
          }
          for (const item of ambient)
            declarations.push({ specifier: item.specifier, range: ranges(item.offset, item.length) })
          return
        }
        for (const item of resourceLinks(file, text, files)) {
          const range = ranges(item.offset, item.specifier.length)
          links.push({ specifier: item.specifier, range, kind: item.target ? "file" : "missing", target: item.target })
        }
      }),
    )
  }

  const resolveModule = moduleResolver(files, (file) => configs.get(file))
  const external = new Map<string, Set<string>>()
  const documents = paths.map((file) => {
    const entry = data.get(file)!
    const occurrences = [{ symbol: symbol(file), range: [0, 0, 0], symbolRoles: Number(SymbolRole.Definition) }]
    for (const declaration of entry.declarations) {
      occurrences.push({
        symbol: "orchestra declaration repository . " + descriptor(file) + descriptor(declaration.specifier),
        range: declaration.range,
        symbolRoles: SymbolRole.Definition,
      })
    }
    const symbols = []
    for (const ref of entry.links) {
      const rule = rules.get(file + "\0" + ref.specifier)
      if (rule && entry.sha256 !== rule.sha256) throw new Error("Stale file-index context for " + file)
      if (rule)
        Object.assign(ref, {
          kind: rule.externalSha256 ? "external" : "file",
          target: rule.target,
          evidence: rule.externalSha256 ? rule.evidence + " sha256:" + rule.externalSha256 : rule.evidence,
        })
      else if (entry.kind === "module" || (file.endsWith(".css") && !ref.target && !ref.specifier.startsWith(".")))
        Object.assign(ref, resolveModule(file, ref.specifier))
      if (ref.kind === "external" && ref.target && ref.evidence) {
        // External import bindings refer to a package symbol, not a file in the repository. Preserve their
        // ranges and evidence without inventing repository nodes for builtins or absent node_modules.
        const target = "orchestra module external . " + descriptor(ref.target)
        const evidence = external.get(target) ?? new Set<string>()
        evidence.add(ref.evidence)
        external.set(target, evidence)
        const local: string = "local " + symbols.length
        symbols.push({
          symbol: local,
          displayName: ref.specifier,
          relationships: [{ symbol: target, isReference: true }],
        })
        occurrences.push({ symbol: local, range: ref.range, symbolRoles: SymbolRole.Import })
        continue
      }
      occurrences.push({
        symbol: ref.target ? symbol(ref.target) : "orchestra missing unknown . " + descriptor(ref.specifier),
        range: ref.range,
        symbolRoles: SymbolRole.Import,
      })
    }
    symbols.push({ symbol: symbol(file), displayName: file, documentation: [entry.kind + " sha256:" + entry.sha256] })
    return {
      relativePath: file,
      positionEncoding: PositionEncoding.UTF8CodeUnitOffsetFromLineStart,
      occurrences,
      symbols,
    }
  })
  const index = create(IndexSchema, {
    metadata: {
      projectRoot: pathToFileURL(root).href,
      textDocumentEncoding: TextEncoding.UTF8,
      toolInfo: { name, version: "1" },
    },
    documents,
    externalSymbols: Array.from(external, ([symbol, evidence]) => ({ symbol, documentation: [...evidence] })),
  })
  const bytes = toBinary(IndexSchema, index)
  return { bytes, report: { sha256: digest(bytes), files: paths.map((file) => ({ file, ...data.get(file)! })) } }
}

async function replace(path: string, bytes: Uint8Array | string) {
  const temp = path + "." + randomUUID()
  const handle = await open(temp, "wx", 0o600)
  try {
    try {
      await handle.writeFile(bytes)
    } finally {
      await handle.close()
    }
    await rename(temp, path)
  } finally {
    await unlink(temp).catch(() => undefined)
  }
}

export async function updateFileIndex(directory: string, inventory: string) {
  const root = await realpath(directory)
  const dir = join(root, ".atlas")
  const config = join(dir, "file-index.json")
  const input = await read(config)
  const options = JSON.parse(input.toString())
  if (options?.schema !== "orchestra-file-index/v1" || !Array.isArray(options.contexts))
    throw new Error("Invalid file-index configuration")
  const path = join(dir, "index.scip")
  const current = async () => {
    const state = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
      return undefined
    })
    if (!state) return
    const bytes = await read(path)
    const hash = digest(bytes)
    if (hash !== options.replaceSha256 && fromBinary(IndexSchema, bytes).metadata?.toolInfo?.name !== name) {
      throw new Error("Preserving existing index. Review and pin its SHA-256 before replacing it.")
    }
    return hash
  }
  const previous = await current()
  const additional: unknown = options.additional ?? []
  if (!Array.isArray(additional) || additional.some((file) => typeof file !== "string" || file.includes("\0")))
    throw new Error("Invalid additional sources")
  const paths = new Set(inventory.split("\0"))
  const result = await fileIndex(
    root,
    inventory +
      additional
        .filter((file) => !paths.has(file))
        .map((file) => file + "\0")
        .join(""),
    options.contexts,
  )
  if (!(await read(config)).equals(input) || (await current()) !== previous)
    throw new Error("Atlas index changed while indexing")
  await replace(join(dir, "file-index-" + result.report.sha256 + ".json"), JSON.stringify(result.report))
  await replace(path, result.bytes)
  return result.report.files.length
}
