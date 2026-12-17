import { createMemo, createSignal, For, Show } from "solid-js"
import { Option, Schema } from "effect"
import { useI18n, type UiI18n } from "@orchestra/ui/context/i18n"
import { BasicTool, GenericTool } from "../basic-tool"
import { planningOptionView } from "./planning-option-view"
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
  impact: Schema.optionalKey(Schema.Struct({
    scope: Schema.Literal("only-this-proposed-workflow"),
    artifactSha256: proof.fields.sha256, coverage: Schema.Literal("complete"),
    scenarios: Schema.Array(Schema.Struct({ ...scenario.fields, affectedItems: ids })),
  })),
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

function revisionForests(value: typeof revision.Type) {
  const direct = value.direct.map((item) => item.id)
  const keys = [...direct, ...value.transitive.map((item) => item.id), ...value.preserved, ...value.unknown]
  if (value.baseline === value.candidate || !unique(keys, 256)) return
  const complete = value.coverage === "complete"
  if (complete ? value.unknown.length : value.preserved.length) return
  if (value.next !== (!complete ? "complete-projections" : direct.length ? "review-impact" : "no-declared-impact")) return
  if (value.direct.some(({ reasons }) => !unique(reasons, 3)
    || (reasons.length > 1 && (reasons.includes("added") || reasons.includes("removed"))))) return
  const trees = value.witnessTrees
  const baseline = forest(trees.baseline)
  const candidate = forest(trees.candidate)
  if (!baseline || !candidate) return
  for (const side of [trees.baseline, trees.candidate]) {
    if (side.seeds.some((key) => !direct.includes(key)) || side.steps.some((step) => !keys.includes(step.id))) return
  }
  for (const item of value.direct) {
    // An absent task cannot be an intermediate hop either. A changed edge alone does not remove its task.
    if (item.reasons.includes("added") && baseline.has(item.id)) return
    if (item.reasons.includes("removed") && candidate.has(item.id)) return
    const before = item.reasons.some((reason) => reason !== "added" && reason !== "dependency_added")
    const after = item.reasons.some((reason) => reason !== "removed" && reason !== "dependency_removed")
    if (trees.baseline.seeds.includes(item.id) !== before || trees.candidate.seeds.includes(item.id) !== after) return
  }
  if (value.preserved.some((key) => baseline.has(key) || candidate.has(key))) return
  const valid = value.transitive.every((item) => {
    const path = (item.side === "baseline" ? baseline : candidate).get(item.id)
    return path?.seed === item.seed && path.via === item.via && path.depth === item.depth
  })
  if (valid) return { baseline, candidate }
}

function scenarioForests(value: typeof wind.Type) {
  if (!unique(value.scenarios.map((item) => item.id), 8)) return
  const result: { item: typeof scenario.Type; paths: Paths; signature: string }[] = []
  for (const item of value.scenarios) {
    if (!item.direct.length || (value.coverage === "complete" ? item.unknown.length : item.unaffected.length)) return
    const paths = forest({ seeds: item.direct, steps: item.transitive })
    const nodes = [...item.direct, ...item.transitive.map((step) => step.id), ...item.unknown, ...item.unaffected]
    if (!paths || !unique(nodes, 128)) return
    const signature = nodes.sort().join(" ")
    if (result.length && result[0]?.signature !== signature) return
    result.push({ item, paths, signature })
  }
  return result
}

type Paths = NonNullable<ReturnType<typeof forest>>
type Translator = UiI18n["t"]

// One path to a farthest reported dependent, never a splice of two revisions.
// The validated forest contains at most 128 nodes and depth falls on every hop.
function trail<T extends { id: string; depth: number }>(steps: readonly T[], side: (step: T) => Paths) {
  const end = steps.reduce<T | undefined>((best, step) =>
    !best || step.depth > best.depth || (step.depth === best.depth && step.id < best.id) ? step : best, undefined)
  if (!end) return
  const paths = side(end)
  const nodes = [end.id]
  let node = paths.get(end.id)
  while (node && node.depth > 0) {
    nodes.push(node.via)
    node = paths.get(node.via)
  }
  return { end, nodes: nodes.reverse() }
}

const changeKeys = {
  added: "ui.planning.added",
  removed: "ui.planning.removed",
  fingerprint: "ui.planning.fingerprint",
  dependency_added: "ui.planning.dependencyAdded",
  dependency_removed: "ui.planning.dependencyRemoved",
} as const

function workList(item: typeof scenario.Type | typeof revision.Type, partial: boolean, t: Translator) {
  const comparison = "preserved" in item
  const direct = comparison
    ? item.direct.map((entry) => entry.id + " · " + entry.reasons.map((key) => t(changeKeys[key])).join(", "))
    : item.direct
  const downstream = item.transitive.map((entry) => entry.id)
  const outside = partial ? item.unknown : comparison ? item.preserved : item.unaffected
  return {
    observed: direct.length + downstream.length,
    total: direct.length + downstream.length + outside.length,
    groups: [
      { title: t(comparison ? "ui.planning.changes" : "ui.planning.origins"), entries: direct },
      { title: t("ui.planning.dependents"), entries: downstream },
      { title: t(partial ? "ui.planning.unknownWork" : "ui.planning.outside"), entries: outside },
    ],
    note: partial ? t("ui.planning.incomplete") : outside.length
      ? t(direct.length ? "ui.planning.noPath" : "ui.planning.freshness") : "",
    empty: t(direct.length ? "ui.planning.noDownstream" : "ui.planning.noChanges"),
  }
}

type Impact = ReturnType<typeof workList> & { path: readonly string[] | undefined; caption: string }

function ImpactPreview(props: { value: Impact }) {
  const t = useI18n().t
  const [expanded, expand] = createSignal(false)
  const path = props.value.path ?? []
  const groups = props.value.groups
  const more = path.length > 5 || groups.some((group) => group.entries.length > 2)
  const route = () => {
    if (expanded() || path.length <= 5) return path.join(" → ")
    return [path.slice(0, 2).join(" → "), t("ui.planning.middle", { count: path.length - 4 }),
      path.slice(-2).join(" → ")].join(" ")
  }
  return (
    <div data-component="planning-impact" style={{
      display: "grid", "grid-template-columns": "minmax(0, 1fr)", gap: "8px", "margin-block": "8px",
    }}>
      <div>
        <Show when={path.length > 0} fallback={<strong>{props.value.empty}</strong>}>
          <div style={{ color: "var(--v2-text-text-muted)" }}>{props.value.caption}</div>
          <bdi dir="ltr" style={{ "font-weight": "var(--font-weight-medium)", color: "var(--v2-text-text-base)" }}>
            {route()}
          </bdi>
        </Show>
      </div>
      <dl style={{
        display: "grid", gap: "8px", margin: "0",
        "grid-template-columns": "repeat(auto-fit, minmax(min(100%, 10rem), 1fr))",
      }}>
        <For each={groups}>
          {(group) => (
            <div style={{
              "min-width": "0", padding: "8px", "border-radius": "6px",
              background: "var(--v2-background-bg-layer-02)",
            }}>
              <dt style={{ "font-weight": "var(--font-weight-medium)" }}>{group.title} · {group.entries.length}</dt>
              <dd style={{ margin: "0" }}>
                <For each={expanded() ? group.entries : group.entries.slice(0, 2)}>
                  {(entry) => <div><bdi dir="ltr">{entry}</bdi></div>}
                </For>
                <Show when={!expanded() && group.entries.length > 2}>
                  <span>{t("ui.planning.more", { count: group.entries.length - 2 })}</span>
                </Show>
              </dd>
            </div>
          )}
        </For>
      </dl>
      <Show when={props.value.note}>
        <div style={{ color: "var(--v2-text-text-muted)" }}>{props.value.note}</div>
      </Show>
      <Show when={more}>
        <button
          type="button"
          aria-expanded={expanded()}
          style={{ "justify-self": "start", cursor: "pointer", color: "var(--v2-text-text-accent)", "min-height": "28px" }}
          onClick={() => expand((open) => !open)}
        >
          {t(expanded() ? "ui.planning.hide" : "ui.planning.show")}
        </button>
      </Show>
    </div>
  )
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
  const scope = t(value.identity === "matched" ? "ui.planning.pin" : "ui.planning.unpinned")
  const overview = {
    title: t(task ? "ui.planning.task" : "ui.planning.relay"),
    counts: t("ui.planning.proposal", { steps: task ? 1 : packages.size, count: value.rows.length, bytes }),
    label: t("ui.planning.digest"),
    witness: value.sha256.slice(0, 12) + "…",
  }
  const impact = value.impact
  if (!impact) return { name: "plan-handoff", scope, views: [overview] }
  if (task || impact.artifactSha256 !== value.sha256) return
  const scenarios = scenarioForests({ scope: "declared-graph", coverage: impact.coverage, scenarios: impact.scenarios })
  if (!scenarios || scenarios[0]?.signature !== [...packages].toSorted().join(" ")) return
  const criteria = new Map(impact.scenarios.map((entry) => [entry.id, entry.affectedItems]))
  for (const { item, paths } of scenarios) {
    const affected = criteria.get(item.id)
    const implied = value.links.filter((entry) => entry.step && paths.has(entry.step)).map((entry) => entry.item).sort()
    if (!affected || !unique(affected, 32) || affected.length !== implied.length ||
      affected.some((key, index) => key !== implied[index])) return
  }
  return {
    name: "plan-handoff", scope,
    views: [overview, ...scenarios.map(({ item, paths }) => ({
      title: t("ui.planning.scenario", { id: item.id }),
      impact: () => {
        const work = workList(item, false, t)
        return {
          ...work,
          groups: [...work.groups, { title: t("ui.planning.handoffCriteria"), entries: criteria.get(item.id) ?? [] }],
          path: trail(item.transitive, () => paths)?.nodes, caption: t("ui.planning.route"),
        }
      },
    }))],
  }
}

function summarize(props: ToolProps, t: UiI18n["t"]) {
  if (props.status !== "completed" || props.hideDetails || props.metadata.truncated) return
  const name = props.input.name
  if (name !== "plan-wind-tunnel" && name !== "plan-revision-diff" && name !== "plan-proof-map" &&
    name !== "plan-handoff" && name !== "plan-option-core") return
  if (typeof props.output !== "string" || props.output.length > 65536) return
  const report = Option.getOrUndefined(readEnvelope(props.output))?.content[0].text
  if (!report) return
  if (name === "plan-option-core") return planningOptionView(report, t)
  if (name === "plan-handoff") {
    const value = Option.getOrUndefined(readHandoff(report))
    return value && proposal(value, t)
  }
  const scope = (mode: typeof coverage.Type) => t(mode === "partial" ? "ui.planning.partial" : "ui.planning.complete")
  if (name === "plan-wind-tunnel") {
    const value = Option.getOrUndefined(readWind(report))
    if (!value) return
    const scenarios = scenarioForests(value)
    if (!scenarios) return
    return {
      name, scope: scope(value.coverage),
      views: scenarios.map(({ item, paths }) => ({
        title: t("ui.planning.scenario", { id: item.id }),
        impact: () => ({
          ...workList(item, value.coverage === "partial", t),
          path: trail(item.transitive, () => paths)?.nodes,
          caption: t("ui.planning.route"),
        }),
      })),
    }
  }
  if (name === "plan-revision-diff") {
    const value = Option.getOrUndefined(readRevision(report))
    if (!value) return
    const trees = revisionForests(value)
    if (!trees) return
    return {
      name, scope: scope(value.coverage),
      views: [{
        title: t("ui.planning.revision") + " · " + value.baseline + " → " + value.candidate,
        impact: () => {
          const route = trail(value.transitive, (step) => trees[step.side])
          const side = route?.end.side
          return {
            ...workList(value, value.coverage === "partial", t),
            path: route?.nodes,
            caption: side ? t(side === "baseline" ? "ui.planning.before" : "ui.planning.after",
              { revision: value[side] }) : "",
          }
        },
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
          const preview = createMemo(() => {
            const view = current()
            return view && "impact" in view ? view.impact() : undefined
          })
          const summary = () => {
            const view = current()
            return view && "counts" in view ? view : undefined
          }
          return (
            <section data-component="planning-result" style={{ "min-width": "0", "overflow-wrap": "anywhere" }}>
              <div style={{ "border-inline-start": "2px solid var(--border-weak-base)", "padding-inline-start": "12px" }}>
                <Show when={result.views.length > 1} fallback={<strong>{current()?.title}</strong>}>
                  <select
                    aria-label={i18n.t(result.name === "plan-option-core" ? "ui.planning.optionChoose"
                      : result.name === "plan-handoff" ? "ui.planning.handoffChoose" : "ui.planning.choose")}
                    style={{ "max-width": "100%", color: "var(--text-strong)", background: "var(--surface-base)" }}
                    onChange={(event) => select(event.currentTarget.selectedIndex)}
                  >
                    <For each={result.views}>{(view) => <option>{view.title}</option>}</For>
                  </select>
                </Show>
                <div aria-live="polite" aria-atomic="true">
                  <Show when={summary()}>
                    {(detail) => (
                      <>
                        <div>{result.scope} · {detail().counts}</div>
                        <Show when={detail().witness}>
                          <div>{detail().label} <bdi dir="ltr">{detail().witness}</bdi></div>
                        </Show>
                      </>
                    )}
                  </Show>
                  <Show when={preview()}>
                    {(detail) => (
                      <span style={{ color: "var(--v2-text-text-muted)" }}>
                        {result.name === "plan-handoff" ? i18n.t("ui.planning.handoffImpact") : result.scope}
                        {" · "}{i18n.t("ui.planning.reached", {
                          count: detail().observed,
                          total: detail().total,
                        })}
                      </span>
                    )}
                  </Show>
                </div>
                <Show keyed when={preview()}>{(value) => <ImpactPreview value={value} />}</Show>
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
