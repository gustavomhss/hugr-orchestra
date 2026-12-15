import { arraySchema, objectSchema } from "./contract"
import type { Descriptor, JsonSchema } from "./contract"
import { validateArgs } from "./validate"

interface Requirement { id: string; source: string }
interface Cell { item: string; state: "meets" | "violates" | "unknown"; ref: string }
interface Alternative { id: string; artifactSha256: string; cells: Cell[] }
export interface OptionCoreInput {
  revision: string
  coverage: "complete" | "partial"
  items: Requirement[]
  options: Alternative[]
}

const id: JsonSchema = { type: "string", minLength: 1, maxLength: 48, pattern: "^[A-Za-z0-9][A-Za-z0-9_.:-]*$" }
const reference: JsonSchema = {
  type: "string", minLength: 1, maxLength: 256,
  description: "Declared source, counterexample or unresolved evidence reference. Never dereferenced.",
}
const cell = objectSchema({
  item: id, state: { type: "string", enum: ["meets", "violates", "unknown"] }, ref: reference,
}, ["item", "state", "ref"])

export const optionCoreSchema = objectSchema({
  revision: id,
  coverage: { type: "string", enum: ["complete", "partial"], description: "Partial scope never yields a certificate." },
  items: arraySchema(objectSchema({ id, source: reference }, ["id", "source"]), 1, 12),
  options: arraySchema(objectSchema({
    id, artifactSha256: { type: "string", pattern: "^[0-9a-f]{64}$" },
    cells: { ...arraySchema(cell, 0, 12), description: "One cell per hard requirement for complete coverage. Unknown is not a violation." },
  }, ["id", "artifactSha256", "cells"]), 2, 16),
}, ["revision", "coverage", "items", "options"])

export const optionCoreDescriptor: Descriptor = {
  name: "plan-option-core",
  description: "Find a smallest set of hard requirements blocking every declared option, plus inclusion-minimal violation sets to reconsider. No ranking, verified facts or waivers. Input JSON and report JSON each at most 32768 UTF-8 bytes; the host separately limits the full response.",
  inputSchema: optionCoreSchema,
  effects: [],
}

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

function cited(ref: string) {
  return ref.isWellFormed() && ref.trim().length > 0 && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(ref)
}

// Enumerate combinations by cardinality then sorted ID. The schema bounds the search
// to 2^12 - 1 nonempty sets. Each option must intersect the chosen set at least once.
function minimum(ids: string[], sets: Set<string>[]) {
  function search(start: number, remaining: number, prefix: string[]): string[] | undefined {
    if (!remaining) return sets.every((set) => prefix.some((key) => set.has(key))) ? prefix : undefined
    for (let i = start; i <= ids.length - remaining; i++) {
      const found = search(i + 1, remaining - 1, [...prefix, ids[i]])
      if (found) return found
    }
  }
  for (let width = 1; width <= ids.length; width++) {
    const found = search(0, width, [])
    if (found) return found
  }
}

function assess(input: OptionCoreInput) {
  const items = input.items.toSorted((a, b) => compare(a.id, b.id))
  const ids = new Set(items.map((item) => item.id))
  if (ids.size !== items.length || new Set(input.options.map((option) => option.id)).size !== input.options.length ||
    new Set(input.options.map((option) => option.artifactSha256)).size !== input.options.length)
    return { error: "duplicate_identity" }
  if (items.some((item) => !cited(item.source))) return { error: "invalid_reference" }
  for (const option of input.options) {
    if (option.cells.some((entry) => !cited(entry.ref))) return { error: "invalid_reference" }
    if (option.cells.some((entry) => !ids.has(entry.item)) ||
      new Set(option.cells.map((entry) => entry.item)).size !== option.cells.length)
      return { error: "invalid_matrix" }
    if (input.coverage === "complete" && option.cells.length !== items.length) return { error: "incomplete_matrix" }
  }
  const byOption = input.options.toSorted((a, b) => compare(a.id, b.id)).map((option) => ({
    id: option.id, artifactSha256: option.artifactSha256,
    cells: option.cells.toSorted((a, b) => compare(a.item, b.item)),
  }))
  const basis = { scope: "declared-options-only", revision: input.revision, coverage: input.coverage, items, byOption }
  if (input.coverage === "partial") return { ...basis, status: "UNKNOWN" }

  const sets = byOption.map((option) => new Set(option.cells.filter((entry) => entry.state === "violates").map((entry) => entry.item)))
  const survivors = byOption.flatMap((option, index) => {
    if (sets[index].size) return []
    const missing = option.cells.filter((entry) => entry.state === "unknown").map((entry) => entry.item)
    return [{ id: option.id, missing }]
  })
  if (survivors.length) return {
    ...basis, survivors, status: survivors.some((entry) => !entry.missing.length) ? "unrefuted" : "needs-evidence",
  }

  const core = minimum([...ids], sets)
  if (!core) return { error: "missing_certificate" }
  const necessity = []
  for (const item of core) {
    // Removing this item only breaks the certificate; other requirements can still block this witness.
    const witness = sets.findIndex((set) => set.has(item) && core.every((key) => key === item || !set.has(key)))
    if (witness < 0) return { error: "missing_witness" }
    necessity.push({ item, optionId: byOption[witness].id })
  }

  // Unlike the core, each reopening uses an option's FULL violation set. Even then,
  // lifting violations cannot clear missing evidence or establish actual feasibility.
  const minimalReopenings = sets.flatMap((set, index) => {
    const keys = [...set]
    const same = (other: Set<string>) => other.size === set.size && keys.every((key) => other.has(key))
    if (sets.findIndex(same) !== index || sets.some((other) => other.size < set.size && [...other].every((key) => set.has(key)))) return []
    const options = byOption.filter((_, i) => same(sets[i])).map((option) => ({
      id: option.id, missing: option.cells.filter((entry) => entry.state === "unknown").map((entry) => entry.item),
    }))
    return [{ items: keys, options }]
  })
  return { ...basis, status: "all-blocked", core, necessity, minimalReopenings }
}

export function optionCore(input: OptionCoreInput) {
  if (!validateArgs(optionCoreSchema, input).ok) return { error: "invalid_arguments" }
  if (Buffer.byteLength(JSON.stringify(input)) > 32768) return { error: "input_limit" }
  const result = assess(input)
  if (Buffer.byteLength(JSON.stringify(result)) > 32768) return { error: "output_limit" }
  return result
}
