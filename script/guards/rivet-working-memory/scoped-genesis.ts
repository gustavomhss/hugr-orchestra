// Local V2 primitive. Inputs are fatal-UTF-8 decoded Git blobs from the trusted caller.
// No filesystem, fallback merge, authority inference or replacement of the Genesis gate.
import { createHash } from "node:crypto"

type Row = Readonly<{
  decision: "updated" | "retained"
  documents: readonly string[]
  sources: Readonly<Record<string, string>>
  note: string
}>
export type GenesisIntent = Readonly<{
  path: string
  oldStamp: string
  newStamp: string
  predecessorSha256: string
  row: Row
}>

type Node = { start: number; end: number; value: string | Node[] | Map<string, Field> }
type Field = { node: Node; comma: number } // separator following this field, or -1 at the end
type Position = { row: Row; sources: Node; fields: Map<string, Field> }

function need(condition: unknown, error: string): asserts condition {
  if (!condition) throw new Error("scoped Genesis: " + error)
}
const stamp = /^(?:100(?:644|755):[a-f0-9]{40}|deleted)$/
const extras = /[\x00-\x1f\x7f\\]/
function pathName(path: string) {
  return path.length > 0 && path.length <= 4096 && !extras.test(path) && !/^[A-Za-z]:/.test(path) &&
    path.split("/").every(part => part && part !== "." && part !== ".." && part.toLowerCase() !== ".git")
}

// A ledger contains only strings, arrays and objects. Keep token ranges, including
// commas, so the reconciler edits neither spelling nor whitespace of peer rows.
function parse(raw: string): Node {
  need(typeof raw === "string" && raw.length <= 8 * 1024 * 1024, "ledger exceeds size limit")
  let i = 0
  let count = 0
  function skip() { while (i < raw.length && " \t\n\r".includes(raw[i]!)) i++ }
  function string() {
    const start = i++
    while (i < raw.length && raw[i] !== '"') i += raw[i] === "\\" ? 2 : 1
    need(i < raw.length, "unterminated string")
    return JSON.parse(raw.slice(start, ++i)) as string // validates escapes and literal controls
  }
  function read(depth: number): Node {
    skip()
    need(depth <= 8 && ++count <= 65_536, "ledger nesting or entry limit exceeded")
    const start = i
    if (raw[i] === '"') return leaf(start)
    const object = raw[i] === "{"
    need(object || raw[i] === "[", "expected ledger object, array or string")
    const end = object ? "}" : "]"
    i++
    skip()
    const fields = new Map<string, Field>()
    const list: Node[] = []
    if (raw[i] !== end) for (;;) {
      skip()
      let key = ""
      if (object) {
        need(raw[i] === '"', "expected field name")
        key = string()
        need(!fields.has(key), "duplicate JSON key")
        skip()
        need(raw[i++] === ":", "expected colon")
      }
      const node = read(depth + 1)
      skip()
      if (object) fields.set(key, { node, comma: raw[i] === "," ? i : -1 })
      else list.push(node)
      if (raw[i] === end) break
      need(raw[i++] === ",", "expected separator")
    }
    i++
    return { start, end: i, value: object ? fields : list }
  }
  function leaf(start: number): Node {
    const value = string()
    return { start, end: i, value }
  }
  const result = read(0)
  skip()
  need(i === raw.length, "trailing ledger bytes")
  return result
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype ||
    Object.getPrototypeOf(value) === null)
}
function keys(value: object, expected: readonly string[]) {
  return Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key))
}
function checkRow(row: unknown): asserts row is Row {
  need(record(row) && keys(row, ["decision", "documents", "sources", "note"]), "invalid row fields")
  need(row.decision === "updated" || row.decision === "retained", "invalid decision")
  need(typeof row.note === "string" && row.note.trim(), "missing rationale")
  need(Array.isArray(row.documents) && row.documents.length && row.documents.every(s =>
    typeof s === "string" && s.length && !extras.test(s)) &&
    new Set(row.documents).size === row.documents.length, "invalid documents")
  need(record(row.sources) && Object.keys(row.sources).length && Object.entries(row.sources).every(([p, s]) =>
    pathName(p) && typeof s === "string" && stamp.test(s)), "invalid source disposition")
}
function ledger(raw: string) {
  const root = parse(raw)
  need(Array.isArray(root.value), "expected ledger array")
  const byPath = new Map<string, Position>()
  const rows = root.value.map(node => {
    need(node.value instanceof Map, "expected row")
    // The span parser already rejected duplicate keys (including escaped aliases).
    const row: unknown = JSON.parse(raw.slice(node.start, node.end))
    checkRow(row)
    const sources = node.value.get("sources")!.node
    need(sources.value instanceof Map, "expected sources")
    const position = { row, sources, fields: sources.value }
    for (const p of sources.value.keys()) {
      need(!byPath.has(p), "duplicate source: " + p)
      byPath.set(p, position)
    }
    return { row, end: node.end }
  })
  return { byPath, rows }
}

// Sorted path/stamp pairs avoid object-property ordering (including numeric names).
// Document order is part of the predecessor; note, decision and every source are bound.
function fingerprint(row: Row) {
  const pairs = Object.keys(row.sources).sort().map(path => [path, row.sources[path]])
  return createHash("sha256").update(JSON.stringify(["genesis-predecessor/v1",
    row.decision, row.documents, pairs, row.note])).digest("hex")
}

function validate(intent: GenesisIntent): void {
  need(record(intent) && keys(intent, ["path", "oldStamp", "newStamp", "predecessorSha256", "row"]) &&
    typeof intent.path === "string" && pathName(intent.path) && typeof intent.oldStamp === "string" &&
    typeof intent.newStamp === "string" && stamp.test(intent.oldStamp) && stamp.test(intent.newStamp) &&
    intent.oldStamp !== intent.newStamp && typeof intent.predecessorSha256 === "string" &&
    /^[a-f0-9]{64}$/.test(intent.predecessorSha256), "invalid intent")
  checkRow(intent.row)
  need(keys(intent.row.sources, [intent.path]) && intent.row.sources[intent.path] === intent.newStamp,
    "intent differs from new disposition")
}

export function reconcileGenesis(liveRaw: string, intents: readonly GenesisIntent[]): string {
  const live = ledger(liveRaw)
  need(Array.isArray(intents) && intents.length <= 128, "invalid intents")
  if (!intents.length) return liveRaw
  const moves = new Map<Position, Set<string>>()
  const additions: string[] = []
  for (const intent of intents) {
    validate(intent)
    const group = live.byPath.get(intent.path)
    need(group && group.row.sources[intent.path] === intent.oldStamp &&
      fingerprint(group.row) === intent.predecessorSha256, "Genesis predecessor changed: " + intent.path)
    const paths = moves.get(group) ?? new Set<string>()
    need(!paths.has(intent.path), "duplicate intent")
    paths.add(intent.path)
    moves.set(group, paths)
    const row = { decision: intent.row.decision, documents: intent.row.documents,
      sources: { [intent.path]: intent.newStamp }, note: intent.row.note }
    additions.push(",\n  " + JSON.stringify(row, null, 2).replace(/\n/g, "\n  "))
  }
  const last = live.rows.at(-1)!.end
  const edits = [{ start: last, end: last, replacement: additions.join("") }]
  for (const [group, paths] of moves) {
    const fields = [...group.fields]
    need(paths.size < fields.length, "cannot erase historical Genesis group")
    for (let i = 0; i < fields.length;) {
      if (!paths.has(fields[i]![0])) { i++; continue }
      const first = i
      while (i < fields.length && paths.has(fields[i]![0])) i++
      const final = i === fields.length
      const start = first === 0 ? group.sources.start + 1 : fields[first - 1]![1].comma + (final ? 0 : 1)
      const field = fields[i - 1]![1]
      edits.push({ start, end: final ? field.node.end : field.comma + 1, replacement: "" })
    }
  }
  let result = liveRaw
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end)
  }
  return result
}

// The only accepted operation is moving an existing source into a new, single-source
// disposition at the end. Unsupported group deletions, in-place repairs, peer
// edits, noncanonical append encodings and unaccounted bytes fail closed.
export function deriveGenesisIntents(oldRaw: string, candidateRaw: string): readonly GenesisIntent[] {
  const prior = ledger(oldRaw)
  if (oldRaw === candidateRaw) return Object.freeze([])
  const candidate = ledger(candidateRaw)
  const added = candidate.rows.slice(prior.rows.length)
  need(added.length > 0 && added.length <= 128, "expected appended dispositions")
  const intents = added.map(({ row }) => {
    const paths = Object.keys(row.sources)
    need(paths.length === 1, "appended disposition must have one source")
    const path = paths[0]!
    const group = prior.byPath.get(path)
    need(group, "no previous disposition: " + path)
    Object.freeze(row.documents)
    Object.freeze(row.sources)
    return Object.freeze({ path, oldStamp: group.row.sources[path]!, newStamp: row.sources[path]!,
      predecessorSha256: fingerprint(group.row), row: Object.freeze(row) })
  })
  need(reconcileGenesis(oldRaw, intents) === candidateRaw, "unaccounted ledger edits")
  return Object.freeze(intents)
}
