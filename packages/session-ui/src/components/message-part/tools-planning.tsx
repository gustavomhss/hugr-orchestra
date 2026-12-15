import { createMemo, createSignal, For, Show } from "solid-js"
import { Option, Schema } from "effect"
import { useI18n, type UiI18n } from "@orchestra/ui/context/i18n"
import { BasicTool, GenericTool } from "../basic-tool"
import { ToolRegistry, type ToolProps } from "./registry"

// Only the native two-text-part result is understood here. These are display
// contracts, not a second planner or a claim about the live workspace.
const chunk = Schema.Struct({ type: Schema.Literal("text"), text: Schema.NonEmptyString })
const envelope = Schema.Struct({ content: Schema.Tuple([chunk, chunk]) })
const id = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/))
const coverage = Schema.Literals(["complete", "partial"])
const edge = { id, via: id, depth: Schema.Int }
const steps = Schema.Array(Schema.Struct(edge))
const ids = Schema.Array(id)
const scenario = Schema.Struct({ id, direct: ids, transitive: steps, unaffected: ids, unknown: ids })
const wind = Schema.Struct({ scope: Schema.Literal("declared-graph"), coverage, scenarios: Schema.Array(scenario) })
const tree = Schema.Struct({ seeds: ids, steps })
const reasons = Schema.Array(Schema.Literals(["added", "removed", "fingerprint", "dependency_added", "dependency_removed"]))
const revision = Schema.Struct({
  scope: Schema.Literal("declared-revisions"), coverage, baseline: id, candidate: id,
  direct: Schema.Array(Schema.Struct({ id, reasons })),
  transitive: Schema.Array(Schema.Struct({ ...edge, seed: id, side: Schema.Literals(["baseline", "candidate"]) })),
  preserved: ids, unknown: ids, witnessTrees: Schema.Struct({ baseline: tree, candidate: tree }),
  next: Schema.Literals(["complete-projections", "review-impact", "no-declared-impact"]),
})
const common = ["absent", "other-step", "unlinked", "step-absent", "unsupported-kind", "parameterized"] as const
const row = Schema.Struct({
  id, step: Schema.optionalKey(id), control: Schema.optionalKey(id),
  instruction: Schema.Literals([...common, "quoted", "ambiguous", "outside-step", "brief-only"]),
  oracle: Schema.Literals([...common, "quoted", "ambiguous", "unassociated", "conflicting", "host-unattested", "assert-drift",
    "kind-drift", "oracle-drift", "advisory", "command-quoted", "blocking-judge-quoted",
    "scope-drift", "invalid-scope", "scope-unpinned", "context-drift", "blocking-scoped-judge-quoted"]),
})
const proof = Schema.Struct({
  scope: Schema.Literal("declaration-only"), target: Schema.Literals(["task", "relay"]), coverage,
  identity: Schema.Literals(["matched", "unknown", "stale"]),
  sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)), rows: Schema.Array(row),
})

const handoffId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,47}$/))
const link = Schema.Struct({
  item: handoffId, instruction: Schema.NonEmptyString, step: Schema.optionalKey(handoffId),
  control: Schema.optionalKey(handoffId), assert: Schema.optionalKey(Schema.NonEmptyString),
  paths: Schema.optionalKey(Schema.Array(Schema.String)),
  bindContext: Schema.optionalKey(Schema.Literal(true)),
})
const handoff = Schema.Struct({
  scope: Schema.Literal("proposal-only"), target: proof.fields.target,
  artifact: Schema.NonEmptyString, sha256: proof.fields.sha256, identity: Schema.Literals(["matched", "unknown"]),
  links: Schema.Array(link), rows: proof.fields.rows,
})

const strict = { onExcessProperty: "error" } as const
const readEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(envelope), strict)
const readWind = Schema.decodeUnknownOption(Schema.fromJsonString(wind), strict)
const readRevision = Schema.decodeUnknownOption(Schema.fromJsonString(revision), strict)
const readHandoff = Schema.decodeUnknownOption(Schema.fromJsonString(handoff), strict)
const readProof = Schema.decodeUnknownOption(Schema.fromJsonString(proof), strict)

function unique(values: readonly string[], max: number) {
  return values.length > 0 && values.length <= max && new Set(values).size === values.length
}

function forest(input: typeof tree.Type) {
  const nodes = [...input.seeds, ...input.steps.map((step) => step.id)]
  if (nodes.length && !unique(nodes, 128)) return
  const paths = new Map(input.seeds.map((seed) => [seed, { seed, via: seed, depth: 0 }]))
  for (const step of input.steps.toSorted((a, b) => a.depth - b.depth)) {
    const parent = paths.get(step.via)
    if (!parent || step.depth !== parent.depth + 1) return
    paths.set(step.id, { ...step, seed: parent.seed })
  }
  return paths
}

function validRevision(value: typeof revision.Type) {
  const direct = value.direct.map((item) => item.id)
  const keys = [...direct, ...value.transitive.map((item) => item.id), ...value.preserved, ...value.unknown]
  if (value.baseline === value.candidate || !unique(keys, 256)) return false
  const complete = value.coverage === "complete"
  if (complete ? value.unknown.length : value.preserved.length) return false
  if (value.next !== (!complete ? "complete-projections" : direct.length ? "review-impact" : "no-declared-impact")) return false
  if (value.direct.some(({ reasons }) => !unique(reasons, 3)
    || (reasons.length > 1 && (reasons.includes("added") || reasons.includes("removed"))))) return false
  const trees = value.witnessTrees
  const baseline = forest(trees.baseline)
  const candidate = forest(trees.candidate)
  if (!baseline || !candidate) return false
  for (const side of [trees.baseline, trees.candidate]) {
    if (side.seeds.some((key) => !direct.includes(key)) || side.steps.some((step) => !keys.includes(step.id))) return false
  }
  for (const item of value.direct) {
    const before = item.reasons.some((reason) => reason !== "added" && reason !== "dependency_added")
    const after = item.reasons.some((reason) => reason !== "removed" && reason !== "dependency_removed")
    if (trees.baseline.seeds.includes(item.id) !== before || trees.candidate.seeds.includes(item.id) !== after) return false
  }
  if (value.preserved.some((key) => baseline.has(key) || candidate.has(key))) return false
  return value.transitive.every((item) => {
    const path = (item.side === "baseline" ? baseline : candidate).get(item.id)
    return path?.seed === item.seed && path.via === item.via && path.depth === item.depth
  })
}

function validScenario(value: typeof wind.Type) {
  if (!unique(value.scenarios.map((item) => item.id), 8)) return false
  const sets = value.scenarios.map((item) => {
    if (!item.direct.length || !forest({ seeds: item.direct, steps: item.transitive })) return
    if (value.coverage === "complete" ? item.unknown.length : item.unaffected.length) return
    const nodes = [...item.direct, ...item.transitive.map((step) => step.id), ...item.unknown, ...item.unaffected]
    if (unique(nodes, 128)) return nodes.sort().join(" ")
  })
  return sets.every((set) => set && set === sets[0])
}

function validRow(item: typeof row.Type, target: "task" | "relay") {
  if (item.instruction === "unlinked" || item.oracle === "unlinked")
    return item.instruction === item.oracle && !item.step && !item.control
  if (target === "task") {
    const tokens = ["quoted", "absent", "ambiguous"]
    return !item.step && !item.control && tokens.includes(item.instruction) &&
      (tokens.includes(item.oracle) || item.oracle === "unassociated")
  }
  if (!item.step || !item.control || ["quoted", "ambiguous", "unassociated"].includes(item.oracle)) return false
  const missing = ["unsupported-kind", "step-absent"]
  return (!missing.includes(item.instruction) && !missing.includes(item.oracle)) || item.instruction === item.oracle
}

// Count only the author's successful proposal. Match by ID: proof rows are
// sorted independently of link order. The artifact remains opaque and collapsed.
function proposal(value: typeof handoff.Type, t: UiI18n["t"]) {
  if (value.links.length !== value.rows.length || !unique(value.rows.map((item) => item.id), 32)) return
  const links = new Map(value.links.map((entry) => [entry.item, entry]))
  if (links.size !== value.rows.length) return
  const packages = new Set<string>()
  const scripted = new Set<string>()
  for (const item of value.rows) {
    const entry = links.get(item.id)
    if (!entry || item.instruction !== "quoted" || !validRow(item, value.target)) return
    const prefix = "[" + item.id + "] "
    if (!entry.instruction.startsWith(prefix) || !entry.instruction.slice(prefix.length).trim()) return
    if (value.target === "task") {
      if (entry.step || entry.control || entry.assert || entry.paths || entry.bindContext || item.oracle !== "quoted") return
      continue
    }
    if (!entry.step || entry.step !== item.step || entry.control !== item.id || item.control !== item.id ||
      !entry.assert || entry.instruction !== prefix + entry.assert) return
    if (item.oracle === "command-quoted") {
      if (entry.paths || entry.bindContext) return
      scripted.add(entry.step)
    } else if (item.oracle === "blocking-scoped-judge-quoted") {
      if (!entry.bindContext || !entry.paths || !unique(entry.paths, 32) ||
        entry.paths.some((path) => !path.trim() || path.length > 192)) return
    } else return
    packages.add(entry.step)
  }
  const task = value.target === "task"
  if (!task && (packages.size < 2 || packages.size > 16 || scripted.size !== packages.size)) return
  const bytes = new TextEncoder().encode(value.artifact).byteLength
  if (bytes > 65536 || !value.artifact.trim() || value.artifact.includes("\u0000")) return
  return {
    name: "plan-handoff",
    scope: t(value.identity === "matched" ? "ui.planning.pin" : "ui.planning.unpinned"),
    views: [{
      title: t(task ? "ui.planning.task" : "ui.planning.relay"),
      counts: t("ui.planning.proposal", { steps: task ? 1 : packages.size, count: value.rows.length, bytes }),
      label: t("ui.planning.digest"),
      witness: value.sha256.slice(0, 12) + "…",
    }],
  }
}

function summarize(props: ToolProps, t: UiI18n["t"]) {
  if (props.status !== "completed" || props.hideDetails || props.metadata.truncated) return
  const name = props.input.name
  if (name !== "plan-wind-tunnel" && name !== "plan-revision-diff" && name !== "plan-proof-map" && name !== "plan-handoff") return
  if (typeof props.output !== "string" || props.output.length > 65536) return
  const report = Option.getOrUndefined(readEnvelope(props.output))?.content[0].text
  if (!report) return
  if (name === "plan-handoff") {
    const value = Option.getOrUndefined(readHandoff(report))
    return value && proposal(value, t)
  }
  const scope = (mode: typeof coverage.Type) => t(mode === "partial" ? "ui.planning.partial" : "ui.planning.complete")
  const impact = (value: typeof scenario.Type | typeof revision.Type) => t("ui.planning.impact", {
    direct: value.direct.length, downstream: value.transitive.length, unknown: value.unknown.length,
  })
  if (name === "plan-wind-tunnel") {
    const value = Option.getOrUndefined(readWind(report))
    if (!value || !validScenario(value)) return
    return {
      name, scope: scope(value.coverage),
      views: value.scenarios.map((item) => {
        const step = item.transitive[0]
        return {
          title: t("ui.planning.scenario", { id: item.id }),
          counts: impact(item),
          label: t(step ? "ui.planning.edge" : "ui.planning.source"),
          witness: step ? step.via + " → " + step.id : item.direct[0],
        }
      }),
    }
  }
  if (name === "plan-revision-diff") {
    const value = Option.getOrUndefined(readRevision(report))
    if (!value || !validRevision(value)) return
    const step = value.transitive[0]
    return {
      name, scope: scope(value.coverage),
      views: [{
        title: t("ui.planning.revision") + " · " + value.baseline + " → " + value.candidate,
        counts: impact(value),
        label: t(step ? "ui.planning.edge" : "ui.planning.source"),
        witness: step ? value[step.side] + " · " + step.via + " → " + step.id : value.direct[0]?.id,
      }],
    }
  }
  const value = Option.getOrUndefined(readProof(report))
  if (!value || !unique(value.rows.map((item) => item.id), 32) || !value.rows.every((item) => validRow(item, value.target))) return
  const first = value.rows.find((item) =>
    item.instruction !== "quoted" || !["quoted", "command-quoted", "blocking-judge-quoted", "blocking-scoped-judge-quoted"].includes(item.oracle),
  ) ?? value.rows[0]
  if (!first) return
  const contextDrift = value.rows.find((item) => item.oracle === "context-drift")
  return {
    name, scope: scope(value.coverage),
    views: [{
      title: t(value.identity === "matched" ? "ui.planning.matched"
        : value.identity === "stale" ? "ui.planning.stale" : "ui.planning.unknown"),
      counts: t("ui.planning.proof", { count: value.rows.length }),
      label: "",
      witness: value.identity === "matched"
        ? t("ui.planning.criterion", { id: first.id, instruction: first.instruction, oracle: first.oracle })
        : contextDrift && t("ui.planning.contextDrift", { id: contextDrift.id }),
    }],
  }
}

ToolRegistry.register({
  name: "maestro_arsenal_execute",
  render(props) {
    const i18n = useI18n()
    const card = createMemo(() => summarize(props, i18n.t))
    return (
      <Show keyed when={card()} fallback={<GenericTool {...props} />}>
        {(result) => {
          // Reset the preview on a different receipt. Selection never reparses the payload.
          const [index, select] = createSignal(0)
          const current = () => result.views[index()]
          return (
            <section data-component="planning-result" style={{ "min-width": "0", "overflow-wrap": "anywhere" }}>
              <div style={{ "border-inline-start": "2px solid var(--border-weak-base)", "padding-inline-start": "12px" }}>
                <Show when={result.views.length > 1} fallback={<strong>{current()?.title}</strong>}>
                  <select
                    aria-label={i18n.t("ui.planning.choose")}
                    style={{ "max-width": "100%", color: "var(--text-strong)", background: "var(--surface-base)" }}
                    onChange={(event) => select(event.currentTarget.selectedIndex)}
                  >
                    <For each={result.views}>{(view) => <option>{view.title}</option>}</For>
                  </select>
                </Show>
                <div aria-live="polite" aria-atomic="true">
                  <div>{result.scope} · {current()?.counts}</div>
                  <Show when={current()?.witness}>
                    <div>{current()?.label} <bdi dir="ltr">{current()?.witness}</bdi></div>
                  </Show>
                </div>
              </div>
              <BasicTool {...props} icon="mcp" hasContent defer={props.deferContent}
                trigger={{ title: i18n.t("ui.planning.raw"), subtitle: result.name }}>
                <pre dir="ltr" style={{ "white-space": "pre-wrap", "overflow-wrap": "anywhere" }}>{props.output}</pre>
              </BasicTool>
            </section>
          )
        }}
      </Show>
    )
  },
})
