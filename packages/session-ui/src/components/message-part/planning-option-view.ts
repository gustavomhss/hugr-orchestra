import { Option, Schema } from "effect"
import type { UiI18n } from "@orchestra/ui/context/i18n"

// Receipt reader, not another solver. Only bounded IDs, counts and the reported
// revision reach the UI; evidence references are neither displayed nor fetched.
const id = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,47}$/))
const reference = Schema.NonEmptyString
const cell = Schema.Struct({ item: id, state: Schema.Literals(["meets", "violates", "unknown"]), ref: reference })
const option = Schema.Struct({
  id, artifactSha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)), cells: Schema.Array(cell),
})
const base = {
  scope: Schema.Literal("declared-options-only"), revision: id,
  items: Schema.Array(Schema.Struct({ id, source: reference })), byOption: Schema.Array(option),
}
const listed = Schema.Array(Schema.Struct({ id, missing: Schema.Array(id) }))
const partial = Schema.Struct({ ...base, coverage: Schema.Literal("partial"), status: Schema.Literal("UNKNOWN") })
const surviving = Schema.Struct({
  ...base, coverage: Schema.Literal("complete"), status: Schema.Literals(["needs-evidence", "unrefuted"]),
  survivors: listed,
})
const blocked = Schema.Struct({
  ...base, coverage: Schema.Literal("complete"), status: Schema.Literal("all-blocked"),
  core: Schema.Array(id),
  necessity: Schema.Array(Schema.Struct({ item: id, optionId: id })),
  minimalReopenings: Schema.Array(Schema.Struct({ items: Schema.Array(id), options: listed })),
})
const receipt = Schema.Union([partial, surviving, blocked])
const read = Schema.decodeUnknownOption(Schema.fromJsonString(receipt), { onExcessProperty: "error" })

function cited(value: string) {
  return value.trim().length > 0 && !/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u.test(value) && [...value].length <= 256
}

function ordered(ids: readonly string[]) {
  return ids.every((item, i) => !i || (ids[i - 1] ?? "") < item)
}

function matrix(value: typeof receipt.Type) {
  const { items, byOption } = value
  if (!items.length || items.length > 12 || byOption.length < 2 || byOption.length > 16) return
  const keys = items.map((item) => item.id)
  if (!ordered(keys) || !ordered(byOption.map((entry) => entry.id)) || !items.every((item) => cited(item.source))) return
  if (new Set(byOption.map((entry) => entry.artifactSha256)).size !== byOption.length) return
  for (const entry of byOption) {
    if (entry.cells.length > keys.length || (value.coverage === "complete" && entry.cells.length !== keys.length)) return
    if (!ordered(entry.cells.map((item) => item.item))) return
    if (entry.cells.some((item) => !keys.includes(item.item) || !cited(item.ref))) return
  }
  return byOption.map((entry) => ({
    id: entry.id,
    omitted: keys.length - entry.cells.length,
    missing: entry.cells.filter((item) => item.state === "unknown").map((item) => item.item),
    violations: entry.cells.filter((item) => item.state === "violates").map((item) => item.item),
  }))
}

type Alternative = NonNullable<ReturnType<typeof matrix>>[number]

function equal(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function matches(declared: typeof listed.Type, expected: Alternative[]) {
  return declared.length === expected.length && expected.every((entry, index) => {
    const actual = declared[index]
    return actual?.id === entry.id && equal(actual.missing, entry.missing)
  })
}

// Check coverage and a private witness per member of this specific core. This
// does not re-run minimum-cardinality search or establish real-world feasibility.
function reopenings(value: typeof blocked.Type, options: Alternative[]) {
  const { core, necessity, minimalReopenings } = value
  if (!core.length || core.length > value.items.length || !ordered(core) || necessity.length !== core.length) return
  const intersections = options.map((entry) => entry.violations.filter((item) => core.includes(item)))
  if (intersections.some((hits) => !hits.length)) return
  for (const [index, item] of core.entries()) {
    const witness = intersections.findIndex((hits) => hits.length === 1 && hits[0] === item)
    const pair = necessity[index]
    if (witness < 0 || pair?.item !== item || pair.optionId !== options[witness]?.id) return
  }

  // The grouped alternatives are inclusion-minimal FULL violation sets. A core
  // witness alone cannot tell the owner which other blockers would remain.
  const groups = new Map<string, Alternative[]>()
  for (const entry of options) {
    if (options.some((other) => other.violations.length < entry.violations.length &&
      other.violations.every((item) => entry.violations.includes(item)))) continue
    const key = entry.violations.join(",")
    const group = groups.get(key)
    if (group) group.push(entry)
    else groups.set(key, [entry])
  }
  if (minimalReopenings.length !== groups.size || !groups.size) return
  const orderedGroups = [...groups.values()]
  for (const [index, group] of orderedGroups.entries()) {
    const actual = minimalReopenings[index]
    if (!actual || !group[0] || !equal(actual.items, group[0].violations) || !matches(actual.options, group)) return
  }
  return new Set(orderedGroups.flat())
}

export function planningOptionView(report: string, t: UiI18n["t"]) {
  if (report.length > 32768 || new TextEncoder().encode(report).byteLength > 32768) return
  const value = Option.getOrUndefined(read(report))
  if (!value) return
  const options = matrix(value)
  if (!options) return
  const name = "plan-option-core"
  const scope = t("ui.planning.optionScope", {
    revision: value.revision, count: options.length, items: value.items.length,
  })
  if (value.status === "UNKNOWN") return {
    name, scope,
    views: [{
      title: t("ui.planning.optionPartial"),
      counts: t("ui.planning.optionGaps", {
        omitted: options.reduce((sum, entry) => sum + entry.omitted, 0),
        unknown: options.reduce((sum, entry) => sum + entry.missing.length, 0),
      }),
      label: "",
      witness: t("ui.planning.optionUnknown"),
    }],
  }

  const evidence = (entry: Alternative) => entry.missing.length
    ? t("ui.planning.optionMissing", { items: entry.missing.join(", ") })
    : t("ui.planning.optionUnverified")
  if (value.status === "all-blocked") {
    const choices = reopenings(value, options)
    if (!choices) return
    const counts = t("ui.planning.optionCore", { core: value.core.join(", "), groups: value.minimalReopenings.length })
    // A superset can have fewer unresolved cells. Keep it inspectable without
    // the raw result; the distinction is set inclusion, never a preference.
    const broader = options.filter((entry) => !choices.has(entry))
    return {
      name, scope,
      views: [...choices, ...broader].map((entry) => ({
        title: t(choices.has(entry) ? "ui.planning.optionBlocked" : "ui.planning.optionBroader", { id: entry.id }),
        counts,
        label: t("ui.planning.optionViolations", { id: entry.id, items: entry.violations.join(", ") }) + " ·",
        witness: evidence(entry),
      })),
    }
  }

  const remaining = options.filter((entry) => !entry.violations.length)
  if (!remaining.length || !matches(value.survivors, remaining)) return
  const pending = remaining.filter((entry) => entry.missing.length)
  const clear = remaining.filter((entry) => !entry.missing.length)
  if ((value.status === "unrefuted") !== (clear.length > 0)) return
  const counts = t("ui.planning.optionSurvivors", { count: remaining.length, pending: pending.length })
  return {
    name, scope,
    views: [...clear, ...pending].map((entry) => ({
      title: t(entry.missing.length ? "ui.planning.optionNeeds" : "ui.planning.optionUnrefuted", { id: entry.id }),
      counts,
      label: "",
      witness: evidence(entry),
    })),
  }
}
