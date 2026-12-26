import { createHash } from "node:crypto"
import { parseTree, type Node, type ParseError } from "jsonc-parser"
import { SECTIONS, type Reason, type Section } from "./types"

export class Rejected extends Error {
  constructor(readonly reason: Reason) { super(reason) }
}
export function require(condition: unknown, reason: Reason): asserts condition {
  if (!condition) throw new Rejected(reason)
}
export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && [Object.prototype, null].includes(Object.getPrototypeOf(value))
export const keys = (obj: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []) =>
  required.every((key) => Object.hasOwn(obj, key)) && Object.keys(obj).every((key) => required.includes(key) || optional.includes(key))
export const integer = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0
export const sequence = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value)
export const bytes = (value: string) => Buffer.byteLength(value, "utf8")
export const utf8 = (value: unknown): value is string => typeof value === "string" && value.isWellFormed()
export const identifier = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_.:-]{1,160}(?![\s\S])/.test(value)
export const digest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}(?![\s\S])/.test(value)
export const ITEM_ID = /^m[1-9][0-9]*(?![\s\S])/
export const HANDLE = /^n[1-9][0-9]*(?![\s\S])/
export const ALIAS = /^[uat][1-9][0-9]*(?![\s\S])/
export const itemID = (value: unknown): value is string => typeof value === "string" && ITEM_ID.test(value) && integer(Number(value.slice(1)))
export const referenceID = (value: unknown): value is string => itemID(value) || typeof value === "string" && HANDLE.test(value) && integer(Number(value.slice(1)))
export const aliasID = (value: unknown): value is string => typeof value === "string" && ALIAS.test(value) && integer(Number(value.slice(1)))
export const unique = (values: readonly unknown[]) => new Set(values).size === values.length

/** Exact literals retain genuine code bytes; rendering escapes template delimiters. */
export function safeLiteral(value: unknown, multiline = false): value is string {
  return utf8(value) && value.trim().length > 0 && bytes(value) <= 8192 &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(value) &&
    (multiline || !/[\r\n\u2028\u2029]/u.test(value))
}
/** Producer gist is never template structure. */
export function safeText(value: unknown): value is string {
  return safeLiteral(value) && !/<\/?[A-Za-z!][^>]*>|\{\{|\}\}|\$\{|```/u.test(value) &&
    !/(?:^|\n)\s*#{1,6}\s/u.test(value)
}

/** Canonical JSON object encoding, not normalization of source text. */
export function canonical(value: unknown, depth = 0): string {
  require(depth <= 24, "invalid-shape")
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item, depth + 1)).join(",")}]`
  if (record(value)) return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonical(value[key], depth + 1)}`).join(",")}}`
  require(value === null || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value) || utf8(value), "invalid-shape")
  return JSON.stringify(value)
}
export const sha = (value: unknown) => createHash("sha256").update(canonical(value), "utf8").digest("hex")
export const canonicalEqual = (left: unknown, right: unknown) => canonical(left) === canonical(right)

const fieldSpec: Record<Section, { required: readonly string[]; optional: readonly string[]; labels?: Readonly<Record<string, readonly string[]>> }> = {
  objective: { required: ["goal", "why", "done_when"], optional: [] },
  rules: { required: ["kind", "rule", "quote"], optional: [], labels: { kind: ["must", "must_not", "may", "prefer", "correction"] } },
  decisions: { required: ["decision", "why", "by"], optional: ["rejected", "quote"], labels: { by: ["user", "agent", "agreed"] } },
  findings: { required: ["finding", "why", "status"], optional: ["check"], labels: { status: ["confirmed", "hypothesis"] } },
  failures: { required: ["tried", "cause", "lesson"], optional: ["error"] },
  values: { required: ["name", "value"], optional: ["use"] },
  plan: { required: ["task", "status"], optional: ["done_when", "needs", "detail", "user"], labels: { status: ["todo", "doing", "waiting", "verify", "done"] } },
}
export const isSection = (value: unknown): value is Section => SECTIONS.some((section) => section === value)
export const exactField = (name: string): name is "quote" | "error" | "value" => ["quote", "error", "value"].includes(name)
export type Patch = Record<string, string | string[] | null>
export function fieldsShape(section: Section, fields: unknown, patch: false): fields is Record<string, string | string[]>
export function fieldsShape(section: Section, fields: unknown, patch: boolean): fields is Patch
export function fieldsShape(section: Section, fields: unknown, patch: boolean): fields is Patch {
  if (!record(fields)) return false
  const spec = fieldSpec[section]
  if (!keys(fields, patch ? [] : spec.required, [...spec.required, ...spec.optional]) || (patch && !Object.keys(fields).length)) return false
  return Object.entries(fields).every(([name, value]) => {
    if (value === null) return patch && spec.optional.includes(name)
    if (name === "needs") return Array.isArray(value) && unique(value) && value.every(referenceID)
    return typeof value === "string" && (exactField(name) ? safeLiteral(value, name === "error") : safeText(value)) && (spec.labels?.[name] === undefined || spec.labels[name].includes(value))
  })
}
export type Op =
  | { op: "add"; section: Section; fields: Patch; src: string[]; key?: string }
  | { op: "update"; id: string; fields: unknown; src: string[] }
  | { op: "retire"; id: string; reason: string; src?: string[]; quote?: string }
export type Envelope = { now: { doing: string; next: string; src: string[] }; ops: Op[] }
export function aliases(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && unique(value) && value.every(aliasID)
}
function opShape(value: unknown): value is Op {
  if (!record(value)) return false
  if (value.op === "add") return keys(value, ["op", "section", "fields", "src"], ["key"]) && isSection(value.section) &&
    fieldsShape(value.section, value.fields, false) && aliases(value.src) &&
    (value.key === undefined || typeof value.key === "string" && HANDLE.test(value.key) && integer(Number(value.key.slice(1))))
  if (value.op === "update") return keys(value, ["op", "id", "fields", "src"]) && itemID(value.id) && record(value.fields) && aliases(value.src)
  return value.op === "retire" && keys(value, ["op", "id", "reason"], ["src", "quote"]) && itemID(value.id) && safeText(value.reason) &&
    (value.src === undefined || aliases(value.src)) && (value.quote === undefined || safeLiteral(value.quote))
}
function uniqueKeys(node: Node): boolean {
  if (node.type === "object" && !unique((node.children ?? []).map((child) => child.children?.[0]?.value))) return false
  return node.children?.every(uniqueKeys) ?? true
}
/** Bound nesting before parsing so the duplicate-key parser cannot recurse on adversarial depth. */
function boundedJSON(text: string) {
  let quoted = false, escaped = false, depth = 0
  for (const char of text) {
    if (quoted) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === "{" || char === "[") { if (++depth > 12) return false }
    else if (char === "}" || char === "]") depth--
  }
  return depth === 0 && !quoted
}
export function parseEnvelope(text: string, cap: number, operations: number): Envelope {
  require(utf8(text), "invalid-json")
  require(bytes(text) <= cap, "limit-exceeded")
  require(boundedJSON(text), "invalid-json")
  const errors: ParseError[] = []
  const tree = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false })
  require(tree && !errors.length && uniqueKeys(tree), "invalid-json")
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Rejected("invalid-json") }
  require(record(value) && keys(value, ["now", "ops"]) && Array.isArray(value.ops), "invalid-shape")
  require(value.ops.length <= operations, "limit-exceeded")
  require(value.ops.every(opShape), "invalid-shape")
  const now = value.now
  require(record(now) && keys(now, ["doing", "next", "src"]) && safeText(now.doing) && safeText(now.next) && aliases(now.src), "invalid-now")
  return { now: { doing: now.doing, next: now.next, src: now.src }, ops: value.ops }
}
