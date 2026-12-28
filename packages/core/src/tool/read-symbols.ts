export * as ReadSymbols from "./read-symbols"

import { Context, Effect, Layer } from "effect"
import { makeLocationNode } from "../effect/app-node"
import { LSP } from "../lsp"
import type { ReadSelection } from "./read-selection"

export type Candidate = ReadSelection.Candidate & { readonly shortName: string }
export type Result = {
  readonly candidates: readonly Candidate[]
  readonly complete: boolean
  readonly reason?: string
  readonly basis: "lsp" | "tree-sitter"
}
export interface Interface {
  readonly inspect: (path: string, text: string) => Effect.Effect<Result>
}
export class Service extends Context.Service<Service, Interface>()("@orchestra/ReadSymbols") {}

const MAX_SYMBOLS = 4096
const MAX_DEPTH = 64

const layer = Layer.effect(Service, Effect.gen(function* () {
  const lsp = yield* LSP.Service
  return Service.of({
    inspect: (path, text) => inspect(lsp, path, text),
  })
}))

export const node = makeLocationNode({ service: Service, layer, deps: [LSP.node] })

/** Called only after source authorization and one bounded UTF-8 capture. Ordinary reads never enter here. */
export const inspect = Effect.fn("ReadSymbols.inspect")(function* (lsp: Pick<LSP.Interface, "documentSymbolSnapshot">, path: string, text: string): Effect.fn.Return<Result> {
  // A synchronized LSP range proves location, not the implementation boundary or attached documentation. Prefer
  // the local grammar for literal headers and spans, without an RPC when it supplies usable declarations.
  // Never present an LSP detail string as original source.
  // No index build, external process, or second file read is involved.
  const { CodeIndexFilter } = yield* Effect.promise(() => import("../research-toolkit/code-index/filter"))
  const grammar = CodeIndexFilter.grammar(path)
  if (!grammar) {
    const snapshots = yield* lsp.documentSymbolSnapshot({ file: path, text })
    return snapshots.length ? normalize(path, text, snapshots) : {
      candidates: [], complete: false, basis: "tree-sitter", reason: "unsupported-language",
    }
  }
  const { CodeIndexTreeSitter } = yield* Effect.promise(() => import("../research-toolkit/code-index/tree-sitter"))
  const parsed = yield* CodeIndexTreeSitter.read(path, text, grammar)
  const depths: number[] = []
  const selected = parsed.definitions.slice(0, MAX_SYMBOLS)
  const candidates = selected.flatMap((item, index): Candidate[] => {
    const depth = item.container === undefined ? 0 : (depths[item.container] ?? MAX_DEPTH) + 1
    depths[index] = depth
    if (!validSpan(text, item.start, item.end) || depth > MAX_DEPTH ||
      item.qualified.length > 2048 || !item.name.length || item.name.length > 512) return []
    return [{
      name: item.qualified,
      shortName: item.name,
      span: { start: item.start, end: item.end },
      line: item.startLine,
      depth,
      symbolKind: item.kind,
      ...(item.signature === undefined ? {} : {
        signature: item.signature,
        signatureTruncated: item.signatureTruncated,
        signatureBytes: item.signatureBytes,
      }),
      select: { symbol: item.qualified },
    }]
  })
  const complete = parsed.coverage.complete && parsed.definitions.length <= MAX_SYMBOLS && candidates.length === selected.length
  if (!parsed.coverage.complete || !candidates.length) {
    const snapshots = yield* lsp.documentSymbolSnapshot({ file: path, text })
    const fallback = normalize(path, text, snapshots)
    if (fallback.complete && fallback.candidates.length) return fallback
    if (!complete && !candidates.length && fallback.candidates.length) return fallback
  }
  return {
    candidates,
    complete,
    basis: "tree-sitter",
    ...(!complete ? { reason: parsed.coverage.reason ?? "symbol-limit" } : {}),
  }
})

/** Validate hierarchical/flat LSP results against the text the client actually synchronized, never a path-only cache. */
export function normalize(_path: string, text: string, snapshots: readonly LSP.DocumentSnapshot[]): Result {
  const lines = positions(text)
  const candidates: Candidate[] = []
  const seen = new Set<string>()
  const pending: { item: unknown; parent?: Candidate; depth: number }[] = []
  let complete = snapshots.length > 0
  let flat = false
  for (const snapshot of snapshots) {
    if (snapshot.text !== text || (snapshot.symbols !== null && !Array.isArray(snapshot.symbols))) {
      complete = false
      continue
    }
    const items = snapshot.symbols ?? []
    if (!Array.isArray(items)) continue
    if (pending.length + items.length > MAX_SYMBOLS) complete = false
    pending.push(...items.slice(0, MAX_SYMBOLS - pending.length).reverse().map((item) => ({ item, depth: 0 })))
  }
  let visited = 0
  while (pending.length && visited++ < MAX_SYMBOLS) {
    const next = pending.pop()!
    const item = record(next.item)
    if (!item || typeof item.name !== "string" || !item.name.length || item.name.length > 512 || next.depth > MAX_DEPTH) {
      complete = false
      continue
    }
    // SymbolInformation is a location, often just the identifier. It cannot establish a declaration body.
    if (item.range === undefined) {
      flat = true
      complete = false
      continue
    }
    const span = range(item.range, text, lines)
    const selection = range(item.selectionRange, text, lines)
    if (!span || (next.parent && (span.start < next.parent.span.start || span.end > next.parent.span.end)) ||
      !selection || selection.start < span.start || selection.end > span.end ||
      text.slice(selection.start, selection.end) !== item.name) {
      complete = false
      continue
    }
    const container = next.parent?.name ?? (typeof item.containerName === "string" ? item.containerName : "")
    const name = container ? container + "." + item.name : item.name
    if (name.length > 2048) {
      complete = false
      continue
    }
    const candidate: Candidate = {
      name, shortName: item.name, span, line: lineAt(span.start, lines.starts), depth: next.depth,
      symbolKind: typeof item.kind === "number" && Number.isSafeInteger(item.kind)
        ? LSP_KINDS[item.kind - 1] ?? "symbol" : "symbol",
      select: { symbol: name },
    }
    const key = JSON.stringify([name, span.start, span.end])
    if (!seen.has(key)) {
      seen.add(key)
      candidates.push(candidate)
    }
    if (item.children !== undefined && !Array.isArray(item.children)) complete = false
    if (Array.isArray(item.children)) {
      const remaining = Math.max(0, MAX_SYMBOLS - visited - pending.length)
      if (item.children.length > remaining) complete = false
      pending.push(...item.children.slice(0, remaining).reverse().map((child) => ({
        item: child, parent: candidate, depth: next.depth + 1,
      })))
    }
  }
  if (pending.length) complete = false
  return {
    candidates: candidates.toSorted((left, right) => left.span.start - right.span.start || right.span.end - left.span.end),
    complete,
    basis: "lsp",
    ...(!complete ? { reason: flat ? "flat-symbol-location"
      : snapshots.length ? "unverified-symbols" : "no-active-language-server" } : {}),
  }
}

// LSP SymbolKind numeric values are presentation metadata only; source and name anchors are validated above.
const LSP_KINDS = [
  "file", "module", "namespace", "package", "class", "method", "property", "field", "constructor", "enum",
  "interface", "function", "variable", "constant", "string", "number", "boolean", "array", "object", "key",
  "null", "enum-member", "struct", "event", "operator", "type-parameter",
] as const

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function validSpan(text: string, start: number, end: number) {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start && end <= text.length &&
    boundary(text, start) && boundary(text, end)
}

function boundary(text: string, index: number) {
  return !(index > 0 && index < text.length &&
    text.charCodeAt(index - 1) >= 0xd800 && text.charCodeAt(index - 1) <= 0xdbff &&
    text.charCodeAt(index) >= 0xdc00 && text.charCodeAt(index) <= 0xdfff)
}

function positions(text: string) {
  const starts = [0]
  const ends: number[] = []
  for (const match of text.matchAll(/\r\n|\r|\n/g)) {
    ends.push(match.index)
    starts.push(match.index + match[0].length)
  }
  ends.push(text.length)
  return { starts, ends }
}

function range(value: unknown, text: string, lines: ReturnType<typeof positions>) {
  const item = record(value)
  const start = position(item?.start, lines)
  const end = position(item?.end, lines)
  return start !== undefined && end !== undefined && validSpan(text, start, end) ? { start, end } : undefined
}

function position(value: unknown, lines: ReturnType<typeof positions>) {
  const item = record(value)
  if (!item || typeof item.line !== "number" || typeof item.character !== "number" ||
    !Number.isSafeInteger(item.line) || !Number.isSafeInteger(item.character) || item.line < 0 || item.character < 0) return
  const start = lines.starts[item.line]
  const end = lines.ends[item.line]
  if (start === undefined || end === undefined || item.character > end - start) return
  return start + item.character
}

function lineAt(offset: number, starts: readonly number[]) {
  let low = 0
  let high = starts.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (starts[middle] <= offset) low = middle + 1
    else high = middle
  }
  return low
}
