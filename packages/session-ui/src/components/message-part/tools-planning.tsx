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
  oracle: Schema.Literals([...common, "quoted", "ambiguous", "conflicting", "host-unattested", "assert-drift",
    "kind-drift", "oracle-drift", "advisory", "command-quoted", "blocking-judge-quoted",
    "scope-drift", "invalid-scope", "scope-unpinned", "blocking-scoped-judge-quoted"]),
})
const proof = Schema.Struct({
  scope: Schema.Literal("declaration-only"), target: Schema.Literals(["task", "relay"]), coverage,
  identity: Schema.Literals(["matched", "unknown", "stale"]),
  sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)), rows: Schema.Array(row),
})

const strict = { onExcessProperty: "error" } as const
const readEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(envelope), strict)
const readWind = Schema.decodeUnknownOption(Schema.fromJsonString(wind), strict)
const readRevision = Schema.decodeUnknownOption(Schema.fromJsonString(revision), strict)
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
    return !item.step && !item.control && tokens.includes(item.instruction) && tokens.includes(item.oracle)
  }
  if (!item.step || !item.control || item.oracle === "quoted" || item.oracle === "ambiguous") return false
  const missing = ["unsupported-kind", "step-absent"]
  return (!missing.includes(item.instruction) && !missing.includes(item.oracle)) || item.instruction === item.oracle
}

function summarize(props: ToolProps, t: UiI18n["t"]) {
  if (props.status !== "completed" || props.hideDetails || props.metadata.truncated) return
  const name = props.input.name
  if (name !== "plan-wind-tunnel" && name !== "plan-revision-diff" && name !== "plan-proof-map") return
  if (typeof props.output !== "string" || props.output.length > 65536) return
  const report = Option.getOrUndefined(readEnvelope(props.output))?.content[0].text
  if (!report) return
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
  return {
    name, scope: scope(value.coverage),
    views: [{
      title: t(value.identity === "matched" ? "ui.planning.matched"
        : value.identity === "stale" ? "ui.planning.stale" : "ui.planning.unknown"),
      counts: t("ui.planning.proof", { count: value.rows.length }),
      label: "",
      witness: value.identity === "matched"
        ? t("ui.planning.criterion", { id: first.id, instruction: first.instruction, oracle: first.oracle })
        : undefined,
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
