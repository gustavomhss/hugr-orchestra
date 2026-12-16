import type { RelaySprint } from "@orchestra/schema/relay-sprint"
import { arraySchema, booleanSchema, objectSchema } from "./contract"
import type { JsonSchema } from "./contract"
import { proofMap } from "./proof-map"
import type { ProofMapInput } from "./proof-map"
import type { AcceptanceItem } from "./tools/plan-check"
import { validateArgs } from "./validate"
import { projectScenarios, scenarioSchema } from "./wind-tunnel"
import type { WindTunnelInput } from "./wind-tunnel"

interface Obligation extends AcceptanceItem {
  context?: string[]
  source: string
  instruction: string
}

interface Slice {
  id: string
  title: string
  reads: string[]
  writes: string[]
  covers: string[]
  inputs: { from: string; output: string }[]
  output: { id: string; description: string }
  stop: string
}

export interface HandoffInput {
  target: "task" | "relay"
  coverage: "complete" | "partial"
  baselineSha: string
  goal: string
  exclusions: string
  reads: string[]
  writes: string[]
  items: Obligation[]
  slices: Slice[]
  scenarios?: WindTunnelInput["scenarios"]
  expectedSha256?: string
}

const id: JsonSchema = { type: "string", minLength: 1, maxLength: 48, pattern: "^[A-Za-z0-9][A-Za-z0-9_.:-]*$" }
const line: JsonSchema = { type: "string", minLength: 1, maxLength: 768 }
const paths = {
  ...arraySchema({ ...line, maxLength: 192 }, 0, 32),
  uniqueItems: true,
  description: "Exact project-relative file names, ASCII segments, no glob, traversal or hidden path.",
}
const item = objectSchema({
  id, source: line, instruction: line, judged: booleanSchema,
  context: {
    ...paths, minItems: 1,
    description: "Required only for Relay judged items. Ordered project-relative files from this step's reads, distinct basenames ignoring case. Declares both judge context and hashed scope; no read permission or file availability implied.",
  },
  test: {
    ...line,
    description: "Supplied judge criterion if judged=true; otherwise exactly node path/to/script.mjs (.js/.cjs also accepted) from project root, in step reads and outside all writes.",
  },
}, ["id", "source", "instruction", "test"])
const slice = objectSchema({
  id, title: line, reads: paths, writes: paths, stop: line,
  covers: { ...arraySchema(id, 1, 32), uniqueItems: true },
  inputs: {
    ...arraySchema(objectSchema({ from: id, output: id }, ["from", "output"]), 0, 15),
    description: "Only declared dependencies: earlier step ID and exact output ID. Reference the last writer of each file read. Use [] for independent steps.",
  },
  output: objectSchema({ id, description: line }, ["id", "description"]),
}, ["id", "title", "reads", "writes", "covers", "inputs", "output", "stop"])

export const handoffSchema = objectSchema({
  target: { type: "string", enum: ["task", "relay"], description: "One Task slice or at least two ordered Relay steps, each with a supplied script check. No dispatch." },
  coverage: { type: "string", enum: ["complete", "partial"], description: "Partial declarations cannot produce a handoff." },
  baselineSha: { type: "string", pattern: "^[a-f0-9]{40}$" },
  goal: line, exclusions: line, reads: paths, writes: paths,
  items: arraySchema(item, 1, 32), slices: arraySchema(slice, 1, 16),
  scenarios: {
    ...arraySchema(scenarioSchema(16), 1, 8),
    description: "Relay only. Seed proposed step IDs. Trace only explicit input references to affected acceptance IDs, not scheduling, verification or live workflow state. Impact report limit: 16384 formatted UTF-8 bytes.",
  },
  expectedSha256: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Optional pin on exact output bytes. Not provenance or authorization." },
}, ["target", "coverage", "baselineSha", "goal", "exclusions", "reads", "writes", "items", "slices"])

function clean(value: string) {
  return value.isWellFormed() && value.trim().length > 0 &&
    !/[\p{Cc}\p{Cf}\u2028\u2029]|\$\{/u.test(value)
}

// Lexical proposal scope only. Filesystem existence, symlinks and authorization belong to the host.
function file(value: string) {
  return value.split("/").every((part) =>
    /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part) && !part.endsWith(".") &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))
}

function check(input: HandoffInput) {
  if (input.scenarios && input.target !== "relay") return "scenarios_require_relay"
  if (input.coverage !== "complete") return "partial_coverage"
  if ((input.target === "task") !== (input.slices.length === 1)) return "invalid_slice_count"
  const prose = [input.goal, input.exclusions,
    ...input.items.flatMap((entry) => [entry.source, entry.instruction, entry.test]),
    ...input.slices.flatMap((step) => [step.title, step.output.description, step.stop])]
  if (!prose.every(clean)) return "invalid_material"
  const files = new Set([...input.reads, ...input.writes])
  if (![...files].every(file) || new Set([...files].map((path) => path.toLowerCase())).size !== files.size)
    return "invalid_scope"

  const outstanding = new Map(input.items.map((entry) => [entry.id, entry]))
  if (outstanding.size !== input.items.length) return "duplicate_item"
  const kinds = new Map<string, boolean>()
  const producers = new Map<string, Slice["output"]>()
  const outputs = new Set<string>()
  const stateKeys = new Set<string>()
  const writers = new Map<string, string>()
  for (const step of input.slices) {
    if (producers.has(step.id) || outputs.has(step.output.id)) return "duplicate_identity"
    if ((!step.reads.length && !step.writes.length) ||
      step.reads.some((path) => !input.reads.includes(path)) ||
      step.writes.some((path) => !input.writes.includes(path))) return "invalid_scope"
    if (new Set(step.inputs.map((ref) => ref.from)).size !== step.inputs.length ||
      step.inputs.some((ref) => producers.get(ref.from)?.id !== ref.output)) return "invalid_input"
    if (input.target === "relay") {
      // Compare ArmState.safe suffixes portably without changing the proposed IDs.
      // Windows strips trailing dots and case-insensitive filesystems fold ASCII case.
      const stateKey = Buffer.from(step.id, "utf8").toString("latin1").replace(/[^A-Za-z0-9._-]/g, "_").toLowerCase()
      if (stateKey.endsWith(".")) return "invalid_state_key"
      if (stateKeys.has(stateKey)) return "state_key_collision"
      stateKeys.add(stateKey)
      const parents = new Set(step.inputs.map((ref) => ref.from))
      for (const path of step.reads) {
        const writer = writers.get(path)
        if (writer && !parents.has(writer)) return "missing_input"
      }
      for (const path of step.writes) writers.set(path, step.id)
    }
    producers.set(step.id, step.output)
    outputs.add(step.output.id)
    let gated = false
    for (const key of step.covers) {
      const entry = outstanding.get(key)
      if (!entry) return "invalid_ownership"
      outstanding.delete(key)
      if (kinds.has(entry.test) && kinds.get(entry.test) !== !!entry.judged) return "invalid_check"
      kinds.set(entry.test, !!entry.judged)
      if (input.target === "relay" && entry.judged) {
        // Relay reads context by line, displays only basenames and hashes space-separated paths.
        // Exact membership inherits portable path checks and the last-writer input check above.
        const context = entry.context
        if (!context?.length || context.some((path) => !step.reads.includes(path))) return "invalid_judge_context"
        if (new Set(context.map((path) => path.slice(path.lastIndexOf("/") + 1).toLowerCase())).size !== context.length)
          return "ambiguous_judge_context"
        // A declared read alone cannot make a future step's output available to this judge.
        if (context.some((path) => !writers.has(path) && input.slices.some((other) => other.writes.includes(path))))
          return "future_judge_context"
      } else if (entry.context !== undefined) return "invalid_judge_context"
      if (entry.judged) {
        // A Task quotes the oracle verbatim on its own line. Never let it pose as a scope or role.
        if (input.target === "task" && /^(?:\[|#|(?:goal|excluded|expected starting commit|read|write|step|on failure|system|developer|assistant|user|tool|role)\s*:|(?:source|require|produce|proposed check for)\s)/i.test(entry.test.trimStart()))
          return "ambiguous_witness"
        continue
      }
      const script = /^node ([A-Za-z0-9_./-]+\.(?:mjs|cjs|js))$/.exec(entry.test)?.[1]
      if (!script || !step.reads.includes(script) || input.writes.includes(script)) return "invalid_check"
      gated = true
    }
    // Default Relay authoring lint requires a deterministic control even beside a blocking judge.
    if (input.target === "relay" && !gated) return "ungated_step"
  }
  if (outstanding.size) return "invalid_ownership"
}

function compose(input: HandoffInput) {
  const brief = [
    "Goal: " + input.goal,
    "Excluded: " + input.exclusions,
    "Expected starting commit: " + input.baselineSha,
    ...(input.target === "relay" ? [
      "Pin the starting commit at admission only. Verify current state against the host checkpoint, including changes from prior accepted steps.",
      "Use the project root. Stop on unexplained drift, missing evidence or inputs, unavailable checks or missing authority.",
      "Read and write paths are proposed bounds only. Proposed scopes and checks grant no permissions.",
    ] : ["Use the project root. Stop on baseline drift, missing inputs or unavailable checks. Proposed scopes and checks grant no permissions."]),
  ]
  const links: ProofMapInput["links"] = []
  const items = new Map(input.items.map((entry) => [entry.id, entry]))
  const steps = input.slices.map((step) => {
    // Relay exposes the current instructions, not the sprint brief or future controls.
    const instructions = [
      ...(input.target === "relay" ? ["Step: " + step.id + " — " + step.title, ...brief] : []),
      "Read: " + JSON.stringify(step.reads),
      "Write: " + JSON.stringify(step.writes),
      ...step.inputs.map((ref) => {
        const producer = input.slices.find((other) => other.id === ref.from)!
        return "Require " + ref.from + "/" + ref.output + ": " + producer.output.description
      }),
    ]
    const checks = new Map<string, string[]>()
    const checklist = step.covers.map((key) => {
      const entry = items.get(key)!
      const instruction = "[" + key + "] " + entry.instruction
      instructions.push("Source " + key + ": " + entry.source, instruction)
      const link = { item: key, instruction }
      if (input.target === "task") {
        links.push(link)
        const label = key + (entry.judged ? " (independent judgment)" : " (project-root command)")
        checks.set(entry.test, [...(checks.get(entry.test) ?? []), label])
      } else links.push({
        ...link, step: step.id, control: key, assert: entry.instruction,
        ...(entry.context ? { paths: entry.context, bindContext: true } : {}),
      })
      return {
        id: key, assert: entry.instruction,
        ...(entry.judged
          ? { judge: entry.test, blocking: true, ...(entry.context ? { context: entry.context, paths: entry.context } : {}) }
          : { cmd: entry.test }),
      }
    })
    for (const [test, labels] of checks) instructions.push("Proposed check for " + labels.join(", ") + ":", test)
    instructions.push(
      "Produce " + step.output.id + ": " + step.output.description,
      "On failure: " + step.stop,
      "Return changed paths, output and evidence by criterion. Separate observed results from checks not run.",
    )
    return { id: step.id, title: step.title, kind: "execute" as const, instructions: instructions.join("\n"), checklist }
  })
  if (input.target === "task") return {
    artifact: [steps[0].id + ": " + steps[0].title, ...brief, steps[0].instructions].join("\n"), links,
  }
  const criteria = [
    "## Completeness Criteria",
    "Account for all " + input.items.length + " assigned criteria and declared outputs, including their handoffs.",
    "## Success Criteria",
    "Demonstrate the stated goal using the step-local criteria and evidence.",
    "## Invariants",
    "Preserve the exclusions and stay within each step's proposed paths and actual host permissions.",
    "## Quality Standards",
    "Check each required input against its producer. Record discrepancies and stop on missing evidence.",
    "## Definition of Done",
    "Supply all outputs and check results for independent acceptance. A proposal or self-report is not approval.",
  ]
  const sprint = { brief: [...brief, ...criteria].join("\n"), work_packages: steps } satisfies RelaySprint.Sprint
  return { artifact: JSON.stringify(sprint), links }
}

export function handoff(input: HandoffInput) {
  if (!validateArgs(handoffSchema, input).ok) return { error: "invalid_arguments" }
  if (Buffer.byteLength(JSON.stringify(input)) > 131072) return { error: "input_limit" }
  const error = check(input)
  if (error) return { error }
  const proposal = compose(input)
  if (Buffer.byteLength(proposal.artifact) > 65536) return { error: "artifact_limit" }
  const proof = proofMap({
    ...proposal, target: input.target, coverage: input.coverage, items: input.items, expectedSha256: input.expectedSha256,
  })
  if ("error" in proof) return { error: proof.error }
  if (proof.identity === "stale") return { error: "stale_artifact" }
  if (proof.rows.some((row) => row.instruction !== "quoted" ||
    !["quoted", "blocking-scoped-judge-quoted", "command-quoted"].includes(row.oracle))) return { error: "ambiguous_witness" }
  const packet = {
    scope: "proposal-only", target: input.target, ...proposal,
    sha256: proof.sha256, identity: proof.identity, rows: proof.rows,
  }
  if (!input.scenarios) return packet

  // The validated proposal owns this projection. Linear position, path overlap and
  // instruction text are not edges. Never write hypothetical scenarios into Relay.
  const nodes = input.slices.map((step) => ({
    id: step.id, depends_on: [...new Set(step.inputs.map((ref) => ref.from))],
  }))
  const trace = projectScenarios({ graph: { coverage: input.coverage, nodes }, scenarios: input.scenarios })
  if ("error" in trace) return { error: trace.error }
  const impact = {
    scope: "only-this-proposed-workflow",
    artifactSha256: proof.sha256,
    coverage: trace.coverage,
    scenarios: trace.scenarios.map((scenario) => {
      const reached = new Set([...scenario.direct, ...scenario.transitive.map((step) => step.id)])
      const affectedItems = input.slices.flatMap((step) => reached.has(step.id) ? step.covers : []).sort()
      return { ...scenario, affectedItems }
    }),
  }
  if (Buffer.byteLength(JSON.stringify(impact, null, 2)) > 16384) return { error: "impact_limit" }
  return { ...packet, impact }
}
