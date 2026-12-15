import { createHash } from "node:crypto"
import type { RelaySprint } from "@orchestra/schema/relay-sprint"
import { arraySchema, booleanSchema, objectSchema } from "./contract"
import type { JsonSchema } from "./contract"
import type { AcceptanceItem } from "./tools/plan-check"

interface Link { item: string; instruction: string; step?: string; control?: string; assert?: string; paths?: string[]; bindContext?: boolean }
export interface ProofMapInput {
  coverage: "complete" | "partial"
  target: "task" | "relay"
  artifact: string
  expectedSha256?: string
  items: AcceptanceItem[]
  links: Link[]
}

const id: JsonSchema = { type: "string", minLength: 1, maxLength: 64, pattern: "^[A-Za-z0-9][A-Za-z0-9_.:-]*$" }
const quote: JsonSchema = { type: "string", minLength: 1, maxLength: 1024, pattern: "^[^\\r\\n\\u0000]+$" }
export const proofMapSchema = objectSchema({
  coverage: { type: "string", enum: ["complete", "partial"] },
  target: { type: "string", enum: ["task", "relay"] },
  artifact: { type: "string", minLength: 1, maxLength: 65536, description: "Original proposed Task prompt or Relay sprint JSON, up to 65536 UTF-8 bytes. No reserialization." },
  expectedSha256: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Optional prior digest of these exact artifact bytes; not host provenance." },
  items: arraySchema(objectSchema({
    id, test: { ...quote, description: "Exact command line or, for judged items, exact judge text." }, judged: booleanSchema,
  }, ["id", "test"]), 1, 32),
  links: arraySchema(objectSchema({
    item: id, instruction: { ...quote, description: "One exact instruction line. Task: immediately followed by its check or linked via plan-handoff labels. Relay requires step, control and assert." },
    step: id, control: id, assert: quote,
    paths: { ...arraySchema(quote, 1, 32), description: "Relay judged items only. Exact ordered raw judge paths; no expansion or authorization." },
    bindContext: { ...booleanSchema, const: true, description: "Relay judged items with paths only: also require the declared context array to equal these ordered paths." },
  }, ["item", "instruction"]), 0, 32),
}, ["coverage", "target", "artifact", "items", "links"])

// Only fields observed here are checked. This projection never replaces native RelaySprint decoding or lint.
type Check = Pick<RelaySprint.Control, "id" | "assert" | "cmd" | "judge" | "blocking" | "host_check"> & { paths?: unknown; context?: unknown }
type Step = Pick<RelaySprint.WorkPackage, "id" | "macro" | "instructions" | "kind"> & { checklist?: Check[] | null }
type Group = Pick<RelaySprint.Macro, "id" | "instructions">

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function valid(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && !value.includes("\0") && value.isWellFormed()
}

function group(value: unknown): value is Group & Record<string, unknown> {
  return record(value) && valid(value.id) && (value.instructions === undefined || typeof value.instructions === "string")
}

function check(value: unknown): value is Check {
  return record(value) && valid(value.id) &&
    [value.assert, value.cmd, value.judge].every((field) => field == null || typeof field === "string") &&
    (value.blocking === undefined || typeof value.blocking === "boolean") &&
    (value.host_check === undefined || valid(value.host_check))
}

function step(value: unknown): value is Step {
  return record(value) && group(value) &&
    (value.kind === undefined || ["execute", "gate", "review", "inject", "human"].some((kind) => kind === value.kind)) &&
    (value.macro == null || valid(value.macro)) &&
    (value.checklist == null || (Array.isArray(value.checklist) && value.checklist.every(check)))
}

// JSON.parse first validates syntax. Scan only structural tokens and complete strings afterwards:
// parse alone silently drops earlier keys, including equivalent escaped spellings.
function uniqueKeys(source: string) {
  const stack: Set<string>[] = []
  for (const token of source.matchAll(/"(?:[^"\\]|\\[\s\S])*"\s*:?|[{}\[\]]/g)) {
    const text = token[0]
    if (text === "{" || text === "[") {
      if (stack.length >= 32) return false
      stack.push(new Set())
    } else if (text === "}" || text === "]") stack.pop()
    else if (text.endsWith(":")) {
      const key: string = JSON.parse(text.slice(0, -1))
      const keys = stack.at(-1)
      if (!keys || keys.has(key)) return false
      keys.add(key)
    }
  }
  return true
}

function parse(source: string): unknown {
  try {
    return JSON.parse(source)
  } catch {
    return undefined
  }
}

function duplicate(rows: readonly { id: string }[]) {
  return new Set(rows.map((row) => row.id)).size !== rows.length
}

function projection(source: string) {
  const sprint = parse(source)
  if (!record(sprint) || !uniqueKeys(source) || (sprint.brief !== undefined && typeof sprint.brief !== "string")) return
  const steps: unknown = sprint.work_packages
  const groups: unknown = sprint.macros === undefined ? [] : sprint.macros
  if (!Array.isArray(steps) || !steps.length || steps.length > 128 || !steps.every(step)) return
  if (!Array.isArray(groups) || groups.length > 128 || !groups.every(group)) return
  const checks = steps.flatMap((wp) => wp.checklist ?? [])
  if (checks.length > 256 || duplicate(steps) || duplicate(groups) || duplicate(checks)) return
  const macros = new Map(groups.map((macro) => [macro.id, macro.instructions]))
  if (steps.some((wp) => wp.macro && !macros.has(wp.macro))) return
  // Index other-step witnesses once, even if many steps reuse a large macro.
  const bodies = new Set(steps.flatMap((wp) => [wp.instructions, wp.macro ? macros.get(wp.macro) : undefined]))
  const visible = new Set([...bodies].flatMap(lines))
  return { steps, macros, visible, brief: sprint.brief }
}

function lines(text?: string) {
  return text?.split(/\r\n|\r|\n/) ?? []
}

function occurrence(text: string[], quote: string) {
  const count = text.filter((line) => line === quote).length
  return count === 0 ? "absent" : count === 1 ? "quoted" : "ambiguous"
}

// plan-handoff groups several criterion labels above one shared oracle. Never pair an
// instruction with an arbitrary matching line elsewhere in the prompt. A manual prompt
// without headers can instead supply two consecutive lines. Neither form verifies meaning.
function taskQuotes(prompt: string[], links: Link[]) {
  const headers = new Map<string, { index: number; judged: boolean }>()
  const repeated = new Set<string>()
  let malformed = false
  prompt.forEach((line, index) => {
    if (!line.startsWith("Proposed check for ")) return
    if (!line.endsWith(":")) {
      malformed = true
      return
    }
    const labels = line.slice("Proposed check for ".length, -1).split(", ")
    for (const label of labels) {
      const match = /^([A-Za-z0-9][A-Za-z0-9_.:-]{0,63}) \((project-root command|independent judgment)\)$/.exec(label)
      if (!match) {
        malformed = true
        continue
      }
      const key = match[1]
      if (headers.has(key)) repeated.add(key)
      headers.set(key, { index, judged: match[2] === "independent judgment" })
    }
  })
  return (item: AcceptanceItem, link: Link) => {
    const id = item.id
    if (item.test === link.instruction || links.some((other) => other.item !== id && other.instruction === link.instruction))
      return { id, instruction: "ambiguous", oracle: "ambiguous" }
    const instruction = occurrence(prompt, link.instruction)
    const oracle = occurrence(prompt, item.test)
    if (oracle !== "quoted") return { id, instruction, oracle }
    const position = prompt.indexOf(link.instruction)
    if (malformed || repeated.has(id)) return { id, instruction, oracle: "ambiguous" }
    if (instruction !== "quoted") return { id, instruction, oracle: "unassociated" }
    const prefix = "[" + id + "] "
    if (/^\[[A-Za-z0-9][A-Za-z0-9_.:-]*\] /.test(link.instruction) && !link.instruction.startsWith(prefix))
      return { id, instruction, oracle: "unassociated" }
    if (!headers.size)
      return { id, instruction, oracle: prompt[position + 1] === item.test ? "quoted" : "unassociated" }
    const header = headers.get(id)
    if (prompt.filter((line) => line.startsWith(prefix)).length > 1)
      return { id, instruction: "ambiguous", oracle: "ambiguous" }
    const paired = header && header.judged === !!item.judged && position < header.index &&
      link.instruction.startsWith(prefix) && prompt[header.index + 1] === item.test
    return { id, instruction, oracle: paired ? "quoted" : "unassociated" }
  }
}

type Projection = NonNullable<ReturnType<typeof projection>>

// The planned step is a caller reference, not an observation of the live cursor.
// Inspect macro and step instructions only. Self-check reminders are neither instructions nor stopping controls.
function instructions(plan: Projection, wp: Step) {
  return [...lines(wp.macro ? plan.macros.get(wp.macro) : undefined), ...lines(wp.instructions)]
}

function location(plan: Projection, wp: Step, quote: string) {
  const local = occurrence(instructions(plan, wp), quote)
  if (local === "quoted" && quote.includes("${")) return "parameterized"
  if (local !== "absent") return local
  const global = lines(plan.brief).includes(quote)
  const elsewhere = plan.visible.has(quote)
  if (global && elsewhere) return "outside-step"
  if (global) return "brief-only"
  return elsewhere ? "other-step" : "absent"
}

// Relay gate/control.ts hashes the criterion together with the raw space-joined scope.
// Compare individual declarations instead: equal joined text must not erase path boundaries.
// Only judges consume paths. The arm, not this projection, expands parameters and obtains artifacts.
function judgeScope(raw: unknown, expected?: string[]) {
  if (raw == null) return expected ? "scope-drift" : undefined
  if (!Array.isArray(raw) || !raw.every(valid)) return "invalid-scope"
  if (raw.some((path) => path.includes("${"))) return "parameterized"
  if (!expected) return raw.length ? "scope-unpinned" : undefined
  if (raw.length !== expected.length || raw.some((path, i) => path !== expected[i])) return "scope-drift"
  return undefined
}

function oracle(plan: Projection, wp: Step, item: AcceptanceItem, link: Link) {
  const control = wp.checklist?.find((entry) => entry.id === link.control)
  if (!control)
    return plan.steps.some((other) => other.checklist?.some((entry) => entry.id === link.control)) ? "other-step" : "absent"
  if ([control.host_check, control.cmd, control.judge].filter(Boolean).length > 1) return "conflicting"
  if (control.host_check) return "host-unattested"
  if (control.assert !== link.assert) return "assert-drift"
  if (!control.cmd && !control.judge) return "absent"
  if (!!control.judge !== !!item.judged) return "kind-drift"
  if ((control.cmd || control.judge) !== item.test) return "oracle-drift"
  const scope = control.judge ? judgeScope(control.paths, link.paths) : undefined
  if (scope === "invalid-scope") return scope
  if (control.judge && !control.blocking) return "advisory"
  if (scope) return scope
  if (link.bindContext && judgeScope(control.context, link.paths)) return "context-drift"
  if (item.test.includes("${") || link.assert?.includes("${")) return "parameterized"
  if (control.cmd) return "command-quoted"
  return link.paths ? "blocking-scoped-judge-quoted" : "blocking-judge-quoted"
}

function relayRow(plan: Projection, item: AcceptanceItem, link: Link) {
  const wp = plan.steps.find((entry) => entry.id === link.step)
  const ref = { id: item.id, step: link.step, control: link.control }
  if (!wp) return { ...ref, instruction: "step-absent", oracle: "step-absent" }
  if (wp.kind === "human" || wp.kind === "inject") return { ...ref, instruction: "unsupported-kind", oracle: "unsupported-kind" }
  return { ...ref, instruction: location(plan, wp, link.instruction), oracle: oracle(plan, wp, item, link) }
}

export function proofMap(input: ProofMapInput) {
  if (!valid(input.artifact) || Buffer.byteLength(input.artifact) > 65536) return { error: "invalid_artifact" }
  if (duplicate(input.items) || input.items.some((item) => !valid(item.test))) return { error: "invalid_criteria" }
  const items = new Map(input.items.map((item) => [item.id, item]))
  const links = new Map(input.links.map((link) => [link.item, link]))
  if (links.size !== input.links.length || input.links.some((link) =>
    !items.has(link.item) || !valid(link.instruction) ||
    (link.paths && (input.target !== "relay" || !items.get(link.item)?.judged || !link.paths.every(valid))) ||
    (link.bindContext !== undefined && (!link.bindContext || !link.paths?.length)) ||
    (input.target === "relay"
      ? !link.step || !link.control || !valid(link.assert)
      : link.step !== undefined || link.control !== undefined || link.assert !== undefined)
  )) return { error: "invalid_links" }
  const plan = input.target === "relay" ? projection(input.artifact) : undefined
  if (input.target === "relay" && !plan) return { error: "invalid_relay_projection" }
  const taskRow = taskQuotes(plan ? [] : lines(input.artifact), input.links)
  const sha256 = createHash("sha256").update(input.artifact).digest("hex")
  return {
    scope: "declaration-only", target: input.target, coverage: input.coverage, sha256,
    identity: !input.expectedSha256 ? "unknown" : input.expectedSha256 === sha256 ? "matched" : "stale",
    rows: input.items.toSorted((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map((item) => {
      const link = links.get(item.id)
      if (!link) return { id: item.id, instruction: "unlinked", oracle: "unlinked" }
      return plan ? relayRow(plan, item, link) : taskRow(item, link)
    }),
  }
}
