export * as ZCodeSelection from "./model-selection"

import type { ModelV2 } from "@orchestra/core/model"

export type Native = {
  readonly providerId: string
  readonly modelId: string
  readonly options?: { readonly reasoningLevel: string }
}

export type Mapping = { readonly canonical: ModelV2.Ref; readonly native: Native }

/** Qualification-only inputs. The trusted composition supplies the exact canonical-to-native mapping;
 * the current vendor session settings supply the observed available options. Neither proves entitlement. */
export type Request = {
  readonly ref: ModelV2.Ref
  readonly mapping: Mapping
  readonly available: unknown
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}
function invalid(): never { throw new Error("Exact ZCode model selection is unavailable") }

/** Strict subset of the pinned upstream ModelSelection; no extra request material is accepted or forwarded. */
export function decode(value: unknown): Native {
  if (!record(value) || !identity(value.providerId) || !identity(value.modelId) ||
      Object.keys(value).some((key) => !["providerId", "modelId", "options"].includes(key))) return invalid()
  if (value.options === undefined) return { providerId: value.providerId, modelId: value.modelId }
  if (!record(value.options) || Object.keys(value.options).length !== 1 ||
      !identity(value.options.reasoningLevel)) return invalid()
  return { providerId: value.providerId, modelId: value.modelId,
    options: { reasoningLevel: value.options.reasoningLevel } }
}
export function matches(expected: Native, observed: unknown): boolean {
  const actual = decode(observed)
  return actual.providerId === expected.providerId && actual.modelId === expected.modelId &&
    actual.options?.reasoningLevel === expected.options?.reasoningLevel
}

/** Match only an explicitly mapped model/variant against one current, non-disabled vendor option.
 * Do not substitute a vendor default, normalize IDs, or derive a reasoning option from a model name.
 * This function qualifies requested intent, not the model used by a live inference request. */
export function resolve(request: Request): Native {
  const { ref, mapping, available } = request
  if (!identity(ref.providerID) || !identity(ref.id) ||
      (ref.variant !== undefined && !identity(ref.variant)) ||
      ref.providerID !== mapping.canonical.providerID || ref.id !== mapping.canonical.id ||
      ref.variant !== mapping.canonical.variant) return invalid()
  const selected = decode(mapping.native)
  if (!Array.isArray(available) || available.length > 1024) return invalid()
  const candidates = available.map((item) => {
    if (!record(item)) return invalid()
    return { item, ref: decode(item.ref) }
  }).filter((candidate) => candidate.ref.providerId === selected.providerId && candidate.ref.modelId === selected.modelId)
  if (candidates.length !== 1) return invalid()
  const candidate = candidates[0]!
  if (candidate.item.disabledReason !== undefined) return invalid()
  const level = selected.options?.reasoningLevel
  const reasoning = candidate.item.reasoning
  if (reasoning === undefined) {
    if (level !== undefined || candidate.ref.options !== undefined) return invalid()
  } else {
    if (!record(reasoning) || !Array.isArray(reasoning.levels) || reasoning.levels.length > 128) return invalid()
    const levels = reasoning.levels.map((entry) => {
      if (!record(entry) || !identity(entry.value)) return invalid()
      return entry.value
    })
    if (new Set(levels).size !== levels.length ||
        (reasoning.defaultLevel !== undefined && (!identity(reasoning.defaultLevel) || !levels.includes(reasoning.defaultLevel))) ||
        (levels.length > 0 && (level === undefined || !levels.includes(level))) ||
        (levels.length === 0 && level !== undefined) ||
        (candidate.ref.options !== undefined && candidate.ref.options.reasoningLevel !== level)) return invalid()
  }
  return selected
}
