export * as CodeIndexTreeSitter from "./tree-sitter"

import { fileURLToPath } from "url"
import { Effect } from "effect"
import type { Language, Node, Parser, Query } from "web-tree-sitter"
import { lazy } from "../../util/lazy"
import type { Grammar } from "./filter"
import { CodeIndexGo } from "./go"
import { CodeIndexRust } from "./rust"

// The structural layer (J2.5), transplanted from the HuGR techlead onboard/extract.ts (a68e7af, MIT) by way of
// Arsenal onboard/extract.ts: 1-based lines per symbol and per import, the TS and Python import walks, and the
// graceful fallback, which here names its reason instead of returning an empty success. Changes: web-tree-sitter wasm
// (loaded as in O/tool/shell/scan.ts) instead of the native addon; definitions from the grammars' upstream tags.scm
// plus EXTRA for the techlead declaration kinds tags.scm omits (type, enum, const) and for members; closed ranges and
// containers; re-exports, dynamic imports and require; a byte cap reported as a reason.

/** Per-file byte cap; a larger file is skipped with this reason instead of being parsed. */
export const MAX_BYTES = 2 * 1024 * 1024

export type Definition = {
  readonly name: string
  /** Dotted container chain plus name, for example `DiscoveryResult.assemble`. */
  readonly qualified: string
  readonly kind: string
  readonly startLine: number
  readonly endLine: number
  readonly nameLine: number
  readonly exported: boolean
  /** Index of the innermost enclosing definition in the same array. */
  readonly container?: number
}

export type Import = {
  readonly specifier: string
  readonly line: number
  /** `reexport` is `export ... from`; `dynamic` is `import("...")`; `require` is `require("...")`. */
  readonly form: "static" | "reexport" | "dynamic" | "require"
  readonly names: ReadonlyArray<string>
}

export type Extract = {
  readonly path: string
  readonly lines: number
  readonly definitions: ReadonlyArray<Definition>
  readonly imports: ReadonlyArray<Import>
  readonly coverage: {
    readonly complete: boolean
    readonly reason?: "partial-parse" | "too-large" | "parser-unavailable"
    readonly detail?: string
  }
}

export const extract = Effect.fn("CodeIndexTreeSitter.extract")(function* (path: string, source: string, grammar: Grammar) {
  const lines = source.length === 0 ? 0 : source.split("\n").length - (source.endsWith("\n") ? 1 : 0)
  if (Buffer.byteLength(source) > MAX_BYTES)
    return { path, lines, definitions: [], imports: [], coverage: { complete: false, reason: "too-large" } } satisfies Extract
  // The wasm runtime and grammar load are the genuinely fallible boundary; the pipeline survives them with a reason.
  const loaded = yield* Effect.promise(() => grammars().then(
    (value) => ({ value }),
    (cause: unknown) => ({ detail: cause instanceof Error ? cause.message : String(cause) }),
  ))
  if (!("value" in loaded))
    return { path, lines, definitions: [], imports: [], coverage: { complete: false, reason: "parser-unavailable", detail: loaded.detail } } satisfies Extract
  const entry = loaded.value[grammar]
  const tree = entry.parser.parse(source)
  if (!tree) return { path, lines, definitions: [], imports: [], coverage: { complete: false, reason: "partial-parse" } } satisfies Extract
  const result = {
    path,
    lines,
    definitions: definitions(entry.tags, tree.rootNode, grammar),
    imports: entry.calls ? scriptImports(entry.calls, tree.rootNode)
      : grammar === "go" ? CodeIndexGo.imports(tree.rootNode)
      : grammar === "rust" ? CodeIndexRust.imports(tree.rootNode)
      : pythonImports(tree.rootNode),
    coverage: tree.rootNode.hasError ? { complete: false, reason: "partial-parse" } : { complete: true },
  } satisfies Extract
  tree.delete()
  return result
})

/** Read uses exact declaration spans over its captured text, without changing the persisted index format. */
export const MAX_READ_SIGNATURE_BYTES = 512

type ReadDeclaration = {
  readonly start: number
  readonly end: number
  readonly startLine: number
  readonly endLine: number
  readonly signature?: string
  readonly signatureTruncated?: boolean
  readonly signatureBytes?: number
}

export type ReadExtract = {
  readonly definitions: ReadonlyArray<Definition & ReadDeclaration>
  readonly coverage: Extract["coverage"]
}

export const read = Effect.fn("CodeIndexTreeSitter.read")(function* (path: string, source: string, grammar: Grammar) {
  if (Buffer.byteLength(source) > MAX_BYTES)
    return { definitions: [], coverage: { complete: false, reason: "too-large" } } satisfies ReadExtract
  const loaded = yield* Effect.promise(() => grammars().then(
    (value) => ({ value }),
    () => undefined,
  ))
  if (!loaded)
    return { definitions: [], coverage: { complete: false, reason: "parser-unavailable" } } satisfies ReadExtract
  const entry = loaded.value[grammar]
  const tree = entry.parser.parse(source)
  if (!tree)
    return { definitions: [], coverage: { complete: false, reason: "partial-parse" } } satisfies ReadExtract
  const ranges = new Map<number, ReadDeclaration>()
  const result = {
    definitions: definitions(entry.tags, tree.rootNode, grammar, { ranges, source }).map((definition, index) => ({
      ...definition, ...ranges.get(index)!,
    })),
    coverage: tree.rootNode.hasError ? { complete: false, reason: "partial-parse" } : { complete: true },
  } satisfies ReadExtract
  tree.delete()
  return result
})

const EXTRA = {
  script: `
(type_alias_declaration name: (type_identifier) @name) @definition.type
(enum_declaration name: (identifier) @name) @definition.enum
(internal_module name: (_) @name) @definition.namespace
(lexical_declaration (variable_declarator name: (identifier) @name) @definition.constant)
(variable_declaration (variable_declarator name: (identifier) @name) @definition.constant)
(public_field_definition name: (_) @name) @definition.property
(property_signature name: (_) @name) @definition.property
(method_definition name: (property_identifier) @name (#eq? @name "constructor")) @definition.method
`,
  python: `
(class_definition body: (block (expression_statement (assignment left: (identifier) @name) @definition.property)))
`,
  go: `
(source_file (const_declaration (const_spec name: (identifier) @name) @definition.constant))
(source_file (var_declaration (var_spec name: (identifier) @name) @definition.variable))
(field_declaration name: (field_identifier) @name) @definition.property
(method_elem name: (field_identifier) @name) @definition.method
`,
  rust: `
(field_declaration name: (field_identifier) @name) @definition.property
(function_signature_item name: (identifier) @name) @definition.method
(const_item name: (identifier) @name) @definition.constant
(static_item name: (identifier) @name) @definition.constant
`,
}

// Static imports and re-exports are top-level statements (the techlead walk); calls can sit anywhere.
const CALL_IMPORTS = `
(call_expression function: (import) arguments: (arguments . (string (string_fragment) @specifier))) @dynamic
(call_expression function: (identifier) @fn arguments: (arguments . (string (string_fragment) @specifier)) (#eq? @fn "require")) @require
`

// A function-valued declarator is a definition anywhere; any other declarator only at module or namespace scope, so
// locals inside bodies do not flood the outline.
const SCOPES = new Set(["program", "export_statement", "statement_block", "module"])

function definitions(query: Query, root: Node, grammar: Grammar, read?: { ranges: Map<number, ReadDeclaration>; source: string }) {
  const found = new Map<number, { node: Node; name: Node; kind: string }>()
  query.matches(root).forEach((match) => {
    const definition = match.captures.find((capture) => capture.name.startsWith("definition."))
    const name = match.captures.find((capture) => capture.name === "name")
    if (!definition || !name) return
    const captured = definition.name.slice("definition.".length)
    const kind = grammar === "rust" ? CodeIndexRust.kind(definition.node, captured) : captured
    // Upstream and EXTRA can both match one declarator; the upstream kind (function) wins over constant.
    if (found.has(definition.node.id) && kind === "constant") return
    if (kind === "constant" && (grammar === "typescript" || grammar === "tsx") && !constantInScope(definition.node)) return
    found.set(definition.node.id, { node: definition.node, name: name.node, kind: kind === "constant" ? declarationKind(definition.node) : kind })
  })
  const ordered = [...found.values()].toSorted((a, b) => a.node.startIndex - b.node.startIndex || b.node.endIndex - a.node.endIndex)
  const index = new Map(ordered.map((item, position) => [item.node.id, position]))
  const result: Definition[] = []
  ordered.forEach((item) => {
    const container = enclosing(item.node, index)
    const parent = container === undefined ? undefined : result[container]
    const range = span(item.node)
    if (read) read.ranges.set(result.length, literalSpan(item.node, item.name.text, read.source, grammar))
    result.push({
      name: item.name.text,
      qualified: parent ? `${parent.qualified}.${item.name.text}` : item.name.text,
      kind: parent && ["class", "interface"].includes(parent.kind) && item.kind === "function" ? "method" : item.kind,
      startLine: range.start,
      endLine: range.end,
      nameLine: item.name.startPosition.row + 1,
      exported: exported(item.node, item.name.text, parent, root, grammar),
      ...(container === undefined ? {} : { container }),
    })
  })
  return result
}

// The innermost definition whose node is an ancestor; ancestors start earlier, so they are already in the result.
function enclosing(node: Node, index: Map<number, number>) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    const position = index.get(parent.id)
    if (position !== undefined) return position
  }
  return undefined
}

function constantInScope(declarator: Node) {
  const value = declarator.childForFieldName("value")?.type
  if (value === "arrow_function" || value === "function_expression") return true
  const declaration = declarator.parent
  const scope = declaration?.parent
  if (!scope || !SCOPES.has(scope.type)) return false
  return scope.type !== "statement_block" || scope.parent?.type === "internal_module"
}

function declarationKind(declarator: Node) {
  if (declarator.type !== "variable_declarator") return "constant"
  const keyword = declarator.parent?.child(0)?.text
  return keyword === "let" || keyword === "var" ? "variable" : "const"
}

// Ranges are 1-based and closed. A decorated or exported declaration starts at its wrapper; an end at column 0
// belongs to the previous line.
function span(node: Node) {
  const declarator = node.type === "variable_declarator" ? (node.parent ?? node) : node
  const outer = ["export_statement", "decorated_definition"].includes(declarator.parent?.type ?? "") ? declarator.parent! : declarator
  const end = outer.endPosition.column === 0 && outer.endPosition.row > outer.startPosition.row ? outer.endPosition.row : outer.endPosition.row + 1
  return { start: outer.startPosition.row + 1, end }
}

// A multi-binding declaration selects its own declarator. Include keywords/decorators only when they belong
// to this whole declaration, so "const a = 1, b = 2" never silently returns b when selecting a.
function literalSpan(node: Node, name: string, source: string, grammar: Grammar): ReadDeclaration {
  const declaration = node.type === "variable_declarator" &&
    node.parent?.namedChildren.filter((child) => child && !comment(child)).length === 1 ? node.parent : node
  const outer = ["export_statement", "decorated_definition"].includes(declaration.parent?.type ?? "")
    ? declaration.parent! : declaration
  // Rust outer attributes are siblings, unlike Python's decorated_definition wrapper.
  let header = outer
  while (grammar === "rust" && header.previousNamedSibling?.type === "attribute_item" &&
    adjacent(source, header.previousNamedSibling.endIndex, header.startIndex)) header = header.previousNamedSibling
  let first = header
  while (first.previousNamedSibling && comment(first.previousNamedSibling) &&
    associatedComment(first.previousNamedSibling, first, name, source)) first = first.previousNamedSibling
  const end = headerEnd(node)
  const signature = end === undefined ? undefined : source.slice(header.startIndex, end).trimEnd()
  const signatureBytes = signature === undefined ? undefined : Buffer.byteLength(signature, "utf8")
  let bytes = 0
  let length = 0
  for (const character of signature ?? "") {
    const size = Buffer.byteLength(character, "utf8")
    if (bytes + size > MAX_READ_SIGNATURE_BYTES) break
    bytes += size
    length += character.length
  }
  return {
    start: first.startIndex,
    end: outer.endIndex,
    startLine: first.startPosition.row + 1,
    endLine: outer.endPosition.column === 0 && outer.endPosition.row > outer.startPosition.row
      ? outer.endPosition.row : outer.endPosition.row + 1,
    ...(signature === undefined ? {} : {
      signature: signature.slice(0, length), signatureBytes,
      signatureTruncated: length < signature.length,
    }),
  }
}

/** Locate the implementation through grammar fields, never the first brace (which may belong to a return type). */
function headerEnd(node: Node): number | undefined {
  if (node.type === "function_definition" || node.type === "class_definition")
    return node.children.find((child) => child?.type === ":")?.endIndex
  const body = node.childForFieldName("body")
  if (body) return body.startIndex
  const value = node.childForFieldName("value") ?? node.childForFieldName("right")
  if (value && node.type !== "type_alias_declaration") {
    if (value.type === "arrow_function") return value.children.find((child) => child?.type === "=>")?.endIndex
    const implementation = value.childForFieldName("body")
    return implementation?.startIndex ?? value.startIndex
  }
  const type = node.type === "type_spec" ? node.childForFieldName("type")
    : node.type === "type_alias_declaration" ? value : undefined
  if (type) {
    const brace = type.children.find((child) => child?.type === "{")
    return brace?.startIndex ?? node.endIndex
  }
  // Some grammars expose structural bodies as children rather than a named field.
  const block = node.namedChildren.find((child) => child && [
    "class_body", "interface_body", "enum_body", "declaration_list", "field_declaration_list",
    "ordered_field_declaration_list", "enum_variant_list", "statement_block", "block",
  ].includes(child.type))
  if (block) return block.startIndex
  if ([
    "function_signature", "function_signature_item", "method_signature", "abstract_method_signature",
    "method_elem", "property_signature", "field_declaration", "variable_declarator", "public_field_definition",
    "const_spec", "var_spec", "type_item", "mod_item", "enum_variant",
  ].includes(node.type)) return node.endIndex
  return undefined
}

function comment(node: Node) {
  return ["comment", "line_comment", "block_comment"].includes(node.type)
}

function adjacent(source: string, start: number, end: number) {
  const gap = source.slice(start, end)
  return /^\s*$/.test(gap) && (gap.match(/\r\n|\r|\n/g)?.length ?? 0) <= 1
}

/** Only contiguous, standalone documentation belongs to a declaration; file banners remain outside its ref. */
function associatedComment(previous: Node, next: Node, name: string, source: string) {
  if (!adjacent(source, previous.endIndex, next.startIndex)) return false
  const line = Math.max(source.lastIndexOf("\n", previous.startIndex - 1), source.lastIndexOf("\r", previous.startIndex - 1)) + 1
  if (source.slice(line, previous.startIndex).trim()) return false
  const column = previous.startPosition.column - (line === 0 && source.charCodeAt(0) === 0xfeff ? 1 : 0)
  if (previous.endPosition.row < next.startPosition.row && column !== next.startPosition.column) return false
  if (/(?:copyright|SPDX[- ]|all rights reserved|@license|@file(?:overview)?\b|@module\b|@packageDocumentation\b|licen[cs]e\s+(?:header|notice)|(?:MIT|BSD|Apache|GNU|GPL|LGPL|MPL|ISC)\s+licen[cs]e|licensed\s+under|(?:file|module)\s+(?:header|banner|overview|documentation)|auto[- ]generated|do not edit)/i.test(previous.text)) return false
  if (/^(?:\/\/|#|\/\*)\s*[-=*#]{3,}|^\/\*{3,}/.test(previous.text) || /^\s*(?:\/\/!|\/\*!)/.test(previous.text)) return false
  // Unmarked comments at the start of a file are ambiguous module banners. Explicit docs or a named declaration
  // remain eligible; a preceding import/declaration also distinguishes a local comment from a file header.
  if (!source.slice(0, previous.startIndex).trim() && !/^(?:\/\*\*|\/\/\/)/.test(previous.text) &&
    !previous.text.includes(name)) return false
  return true
}

function exported(node: Node, name: string, parent: Definition | undefined, root: Node, grammar: Grammar) {
  if (grammar === "python") return !name.startsWith("_") && (!parent || (parent.exported && parent.kind === "class"))
  if (grammar === "go") return CodeIndexGo.exported(name, parent)
  if (grammar === "rust") return CodeIndexRust.exported(node, parent)
  if (parent) return parent.exported && !name.startsWith("#") && !node.text.startsWith("private ") && ["class", "interface", "namespace", "module"].includes(parent.kind)
  const declaration = node.type === "variable_declarator" ? node.parent : node
  if (declaration?.parent?.type === "export_statement") return true
  return localExports(root).has(name)
}

// `export { a, b as c }` without a source exports local names.
const exportClauses = new WeakMap<Node, Set<string>>()
function localExports(root: Node) {
  const cached = exportClauses.get(root)
  if (cached) return cached
  const names = new Set(root.namedChildren.flatMap((node) => {
    if (node?.type !== "export_statement" || node.childForFieldName("source")) return []
    return node.descendantsOfType("export_specifier").flatMap((specifier) => specifier?.childForFieldName("name")?.text ?? [])
  }))
  exportClauses.set(root, names)
  return names
}

function scriptImports(calls: Query, root: Node) {
  const statements = root.namedChildren.flatMap((node): Import[] => {
    if (node?.type !== "import_statement" && node?.type !== "export_statement") return []
    const source = node.childForFieldName("source") ?? node.namedChildren.find((child) => child?.type === "string")
    if (!source) return []
    const form = node.type === "import_statement" ? "static" : "reexport"
    return [{ specifier: stripQuotes(source.text), line: node.startPosition.row + 1, form, names: importNames(node) }]
  })
  const dynamic = calls.matches(root).flatMap((match): Import[] => {
    const specifier = match.captures.find((capture) => capture.name === "specifier")
    const call = match.captures.find((capture) => capture.name === "dynamic" || capture.name === "require")
    if (!specifier || !call) return []
    return [{ specifier: specifier.node.text, line: call.node.startPosition.row + 1, form: call.name as "dynamic" | "require", names: [] }]
  })
  return [...statements, ...dynamic].toSorted((a, b) => a.line - b.line)
}

// Default, namespace and named bindings of an import clause; for `export ... from`, the exported names.
function importNames(node: Node) {
  const clause = node.namedChildren.find((child) => child?.type === "import_clause" || child?.type === "export_clause" || child?.type === "namespace_export")
  if (!clause) return []
  if (clause.type === "namespace_export") return clause.namedChildren.flatMap((child) => (child?.type === "identifier" ? [child.text] : []))
  return clause.namedChildren.flatMap((child) => {
    if (!child) return []
    if (child.type === "identifier") return [child.text]
    if (child.type === "namespace_import") return child.namedChildren.flatMap((id) => (id?.type === "identifier" ? [id.text] : []))
    if (child.type === "export_specifier") return child.childForFieldName("name")?.text ?? []
    return child.namedChildren.flatMap((spec) => (spec?.type === "import_specifier" ? (spec.childForFieldName("name")?.text ?? []) : []))
  })
}

function stripQuotes(text: string) {
  return text.replace(/^['"`]|['"`]$/g, "")
}

function pythonImports(root: Node) {
  return root.namedChildren.flatMap((node): Import[] => {
    if (!node) return []
    const line = node.startPosition.row + 1
    if (node.type === "import_from_statement") {
      const module = node.childForFieldName("module_name")
      const names = node.namedChildren.flatMap((child) => {
        if (!child || child.id === module?.id) return []
        if (child.type === "aliased_import") return child.childForFieldName("name")?.text ?? []
        return child.type === "dotted_name" || child.type === "identifier" ? [child.text] : []
      })
      return module ? [{ specifier: module.text, line, form: "static", names }] : []
    }
    if (node.type !== "import_statement") return []
    // `import a, b.c as d`: one import per module, with no names.
    return node.namedChildren.flatMap((child) => {
      if (!child) return []
      const module = child.type === "aliased_import" ? child.childForFieldName("name") : child.type === "dotted_name" ? child : undefined
      return module ? [{ specifier: module.text, line, form: "static" as const, names: [] }] : []
    })
  })
}

const resolveWasm = (asset: string) => {
  if (asset.startsWith("file://")) return fileURLToPath(asset)
  if (asset.startsWith("/") || /^[a-z]:/i.test(asset)) return asset
  return fileURLToPath(new URL(asset, import.meta.url))
}

const grammars = lazy(async () => {
  const { Parser, Language, Query } = await import("web-tree-sitter")
  const { default: treeWasm } = await import("web-tree-sitter/tree-sitter.wasm" as string, { with: { type: "wasm" } })
  const { default: typescriptWasm } = await import("tree-sitter-typescript/tree-sitter-typescript.wasm" as string, { with: { type: "wasm" } })
  const { default: tsxWasm } = await import("tree-sitter-typescript/tree-sitter-tsx.wasm" as string, { with: { type: "wasm" } })
  const { default: pythonWasm } = await import("tree-sitter-python/tree-sitter-python.wasm" as string, { with: { type: "wasm" } })
  const { default: goWasm } = await import("tree-sitter-go/tree-sitter-go.wasm" as string, { with: { type: "wasm" } })
  const { default: rustWasm } = await import("tree-sitter-rust/tree-sitter-rust.wasm" as string, { with: { type: "wasm" } })
  // Upstream tree-sitter.json composes the TypeScript tags from its own file plus the JavaScript one.
  const { default: typescriptTags } = await import("tree-sitter-typescript/queries/tags.scm" as string, { with: { type: "text" } })
  const { default: javascriptTags } = await import("tree-sitter-javascript/queries/tags.scm" as string, { with: { type: "text" } })
  const { default: pythonTags } = await import("tree-sitter-python/queries/tags.scm" as string, { with: { type: "text" } })
  const { default: goTags } = await import("tree-sitter-go/queries/tags.scm" as string, { with: { type: "text" } })
  const { default: rustTags } = await import("tree-sitter-rust/queries/tags.scm" as string, { with: { type: "text" } })
  const treePath = resolveWasm(treeWasm)
  await Parser.init({ locateFile: () => treePath })
  const [typescript, tsx, python, go, rust] = await Promise.all([typescriptWasm, tsxWasm, pythonWasm, goWasm, rustWasm]
    .map((asset) => Language.load(resolveWasm(asset))))
  const entry = (language: Language, tags: string, calls?: string) => {
    const parser: Parser = new Parser()
    parser.setLanguage(language)
    return { parser, tags: new Query(language, tags), calls: calls ? new Query(language, calls) : undefined }
  }
  const scriptTags = `${typescriptTags}\n${javascriptTags}\n${EXTRA.script}`
  return {
    typescript: entry(typescript, scriptTags, CALL_IMPORTS),
    tsx: entry(tsx, scriptTags, CALL_IMPORTS),
    python: entry(python, `${pythonTags}\n${EXTRA.python}`),
    go: entry(go, `${goTags}\n${EXTRA.go}`),
    rust: entry(rust, `${rustTags}\n${EXTRA.rust}`),
  }
})
