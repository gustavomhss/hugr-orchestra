import { arraySchema, objectSchema } from "./contract"
import type { JsonSchema } from "./contract"
import { projectScenarios } from "./wind-tunnel"

interface Task { id: string; depends_on: string[]; fingerprint: string }
interface Projection { revision: string; coverage: "complete" | "partial"; nodes: Task[] }
export interface RevisionDiffInput { baseline: Projection; candidate: Projection }
type Side = keyof RevisionDiffInput
type Reason = "added" | "removed" | "fingerprint" | "dependency_added" | "dependency_removed"
interface Witness { id: string; side: Side; seed: string; via: string; depth: number }

const id: JsonSchema = { type: "string", minLength: 1, maxLength: 64, pattern: "^[A-Za-z0-9][A-Za-z0-9_.:-]*$" }
const task = objectSchema({
  id,
  depends_on: { ...arraySchema(id, 0, 127), uniqueItems: true },
  fingerprint: {
    type: "string", minLength: 64, maxLength: 64, pattern: "^[a-f0-9]{64}$",
    description: "Caller-supplied lowercase SHA-256 of task content and evidence, using the same convention on both sides. Not verified.",
  },
}, ["id", "depends_on", "fingerprint"])
const projection = objectSchema({
  revision: id,
  coverage: { type: "string", enum: ["complete", "partial"] },
  nodes: arraySchema(task, 1, 128),
}, ["revision", "coverage", "nodes"])
export const revisionDiffSchema = objectSchema({ baseline: projection, candidate: projection }, ["baseline", "candidate"])

// Compare providers as sets. A missing edge in a partial projection is not
// evidence of removal, even if its endpoints are both present.
function changes(before: Task | undefined, after: Task | undefined, input: RevisionDiffInput): Reason[] {
  if (!before) return input.baseline.coverage === "complete" ? ["added"] : []
  if (!after) return input.candidate.coverage === "complete" ? ["removed"] : []
  const reasons: Reason[] = []
  if (before.fingerprint !== after.fingerprint) reasons.push("fingerprint")
  if (input.candidate.coverage === "complete" && before.depends_on.some((key) => !after.depends_on.includes(key))) reasons.push("dependency_removed")
  if (input.baseline.coverage === "complete" && after.depends_on.some((key) => !before.depends_on.includes(key))) reasons.push("dependency_added")
  return reasons
}

function impact(graph: Projection, side: Side, seeds: string[]) {
  // Empty scenario list is internal validation-only: still reject a cycle or
  // dangling reference in either graph even when the two inputs are identical.
  const result = projectScenarios({ graph, scenarios: seeds.length ? [{ id: side, seeds }] : [] })
  if (!result.scenarios) return { error: result.error }
  const witnesses = new Map<string, Witness>()
  // Wind tunnel reports parents before children. Resolve roots independently
  // before choosing a side: a union of two DAGs could invent paths or cycles.
  const steps = result.scenarios[0]?.transitive ?? []
  for (const step of steps) {
    const seed = witnesses.get(step.via)?.seed ?? step.via
    witnesses.set(step.id, { ...step, seed, side })
  }
  // Selection below can change sides at an intermediate node. Retain both
  // predecessor forests so following one witness never requires that switch.
  steps.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  return { witnesses, tree: { seeds, steps } }
}

export function revisionDiff(input: RevisionDiffInput) {
  if (input.baseline.revision === input.candidate.revision) return { error: "same_revision" }
  const before = new Map(input.baseline.nodes.map((item) => [item.id, item]))
  const after = new Map(input.candidate.nodes.map((item) => [item.id, item]))
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort()
  const direct = keys.map((key) => ({ id: key, reasons: changes(before.get(key), after.get(key), input) }))
    .filter((item) => item.reasons.length)
  const oldSeeds = direct.filter((item) => item.reasons.some((reason) => reason !== "added" && reason !== "dependency_added"))
  const newSeeds = direct.filter((item) => item.reasons.some((reason) => reason !== "removed" && reason !== "dependency_removed"))
  const old = impact(input.baseline, "baseline", oldSeeds.map((item) => item.id))
  if (!old.witnesses) return { error: old.error, side: "baseline" }
  const current = impact(input.candidate, "candidate", newSeeds.map((item) => item.id))
  if (!current.witnesses) return { error: current.error, side: "candidate" }

  const complete = input.baseline.coverage === "complete" && input.candidate.coverage === "complete"
  const roots = new Set(direct.map((item) => item.id))
  const transitive: Witness[] = []
  const preserved: string[] = []
  const unknown: string[] = []
  for (const key of keys) {
    if (roots.has(key)) continue
    if (!before.has(key) || !after.has(key)) {
      unknown.push(key)
      continue
    }
    const previous = old.witnesses.get(key)
    const next = current.witnesses.get(key)
    const witness = next && (!previous || next.depth <= previous.depth) ? next : previous
    if (witness) {
      transitive.push(witness)
      continue
    }
    const remaining = complete ? preserved : unknown
    remaining.push(key)
  }
  return {
    scope: "declared-revisions", baseline: input.baseline.revision, candidate: input.candidate.revision,
    coverage: complete ? "complete" : "partial", direct, transitive, preserved, unknown,
    witnessTrees: { baseline: old.tree, candidate: current.tree },
    next: !complete ? "complete-projections" : direct.length ? "review-impact" : "no-declared-impact",
  }
}
