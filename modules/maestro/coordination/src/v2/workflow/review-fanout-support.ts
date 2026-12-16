export * as ReviewFanoutSupportV2 from "./review-fanout-support"

import { isDeepStrictEqual } from "node:util"
import { Effect, Option, Schema } from "effect"
import { ReviewCatalog } from "@orchestra/core/review/catalog"
import { ReviewRoute } from "@orchestra/core/review/route"
import { ReviewRouting } from "@orchestra/core/review/routing"
import { ReviewSeatTools } from "@orchestra/core/review/seat-tools"
import type { SessionSchema, SessionStore } from "@orchestra/core/session"
import type { SessionScope } from "@orchestra/core/session/scope"
import { SkillV2 } from "@orchestra/core/skill"
import { SkillTool } from "@orchestra/core/tool/skill"
import { Tool } from "@orchestra/core/tool/tool"
import type { ReviewResultV2 } from "../governance/review-result"
import type { ReviewFanoutV2 } from "./review-fanout"

const DELEGATION = ["task"]
const REPORT_TOOLS = new Set<string>([...ReviewSeatTools.CODE, "skill", "review_analyze"])
const REPORT_TECHNIQUES = ["lucy-audit-context", "lucy-audit-spec-map", "lucy-audit-controls", "lucy-audit-report"]

type Input = ReviewFanoutV2.Input
type Tier = ReviewCatalog.Catalog["route"]["tiers"][number]
type Lens = ReviewRouting.Lens
type Entry = Extract<ReviewResultV2.EntryRecord, { status: "eligible" }>

type Routed = {
  readonly record: ReviewRouting.Record
  readonly runs: (lens: Lens, open: ReadonlyArray<{ readonly lens: string }>) => boolean
}

export function routeOf(input: Input) {
  return Effect.try({
    try: (): Routed => {
      const delta = ReviewRoute.route(input.request, input.base, input.head, input.catalog, input.repositoryFiles)
      const first = input.firstRound?.routing
      if (!first) return { record: delta, runs: () => true }
      // A rereview reuses the first round's route; the delta can only add lenses and packs to it.
      const fresh = delta.lenses.filter((lens) => !first.lenses.some((other) => other.id === lens.id))
      const record: ReviewRouting.Record = {
        ...first,
        profile: delta.profile,
        lenses: [...first.lenses, ...fresh],
        packs: [...first.packs, ...delta.packs.filter((pack) => !first.packs.some((other) => other.id === pack.id))],
        deviations: [],
      }
      return {
        record,
        runs: (lens: Lens, open: ReadonlyArray<{ readonly lens: string }>) =>
          open.some((finding) => finding.lens === lens.id) || fresh.some((other) => other.id === lens.id),
      }
    },
    catch: (error) =>
      new Tool.Failure({
        message:
          error instanceof ReviewRoute.RouteError
            ? `ReviewRequestRejected: ${error.code}. ${error.message}`
            : `ReviewRequestRejected: route-failed. ${String(error)}`,
      }),
  })
}

// Model additions are appended with their quotes; a confirmed or added overlay routes its lenses and packs.
export function applyEntry(record: ReviewRouting.Record, entry: Entry, catalog: ReviewCatalog.Catalog) {
  const overlays = record.overlays.map((overlay): ReviewRouting.Overlay => {
    if (overlay.source !== "content") return overlay
    const confirmed = entry.overlays.confirmed.find((item) => item.id === overlay.id)
    if (confirmed) return { ...overlay, confirmed: confirmed.quote }
    const declined = entry.overlays.declined.find((item) => item.id === overlay.id)
    return declined ? { ...overlay, declined: declined.reason } : overlay
  })
  const known = (id: string) => catalog.overlays.some((overlay) => overlay.id === id)
  const added = entry.overlays.added.filter((item) => known(item.id) && !overlays.some((overlay) => overlay.id === item.id))
  const confirmed = entry.overlays.confirmed.filter((item) =>
    record.overlays.some((overlay) => overlay.id === item.id && overlay.source === "content"),
  )
  const routedBy = [...confirmed, ...added]
  const lenses = routedBy.flatMap((item) =>
    (catalog.overlays.find((overlay) => overlay.id === item.id)?.lenses ?? []).map((id) => ({ id, because: `overlay:${item.id}`, quote: item.quote })),
  )
  const order = catalog.route.tiers.map((tier) => tier.id)
  const raise = entry.raise && order.indexOf(entry.raise.tier) === order.indexOf(record.tier.id) + 1 ? entry.raise : undefined
  const profile = catalog.route.profiles.find((item) => item.id === record.profile.id)
  const raised = raise
    ? (profile?.lenses[runTier(catalog, raise.tier).id] ?? []).map((id) => ({ id, because: `tier:${raise.tier}`, quote: raise.quote }))
    : []
  const appended = [...lenses, ...raised]
    .filter((lens, index, all) => all.findIndex((other) => other.id === lens.id) === index)
    .filter((lens) => !record.lenses.some((other) => other.id === lens.id))
    .flatMap((lens): ReviewRouting.Lens[] => {
      const node = catalog.lenses.find((item) => item.id === lens.id)?.node
      return node ? [{ id: lens.id, node, because: lens.because, source: "model", quote: lens.quote }] : []
    })
  const packs = routedBy
    .flatMap((item) => (catalog.overlays.find((overlay) => overlay.id === item.id)?.checks ?? []).map((id) => ({ id, quote: item.quote })))
    .filter((pack, index, all) => all.findIndex((other) => other.id === pack.id) === index)
    .filter((pack) => !record.packs.some((other) => other.id === pack.id))
    .flatMap((pack): ReviewRouting.Pack[] => {
      const lane = catalog.packs.find((item) => item.id === pack.id)?.lane
      return lane ? [{ id: pack.id, lane, status: "routed", source: "model", quote: pack.quote }] : []
    })
  return {
    record: {
      ...record,
      tier: raise ? { ...record.tier, raise: { id: raise.tier, source: "model" as const, quote: raise.quote } } : record.tier,
      overlays: [...overlays, ...added.map((item): ReviewRouting.Overlay => ({ id: item.id, source: "model", quote: item.quote }))],
      lenses: [...record.lenses, ...appended],
      packs: [...record.packs, ...packs],
    },
    deviations: [
      ...entry.overlays.added
        .filter((item) => !known(item.id))
        .map((item) => deviation("entry", "overlay-unknown", `the lead added overlay ${item.id}, which the catalog lacks`)),
      ...(entry.raise && !raise
        ? [deviation("entry", "raise-refused", `the lead asked for tier ${entry.raise.tier}; only one step above ${record.tier.id} is allowed`)]
        : []),
    ],
  }
}

export function runTier(catalog: ReviewCatalog.Catalog, id: string): Tier {
  const tier = catalog.route.tiers.find((item) => item.id === id)
  const run = tier?.built ? tier : catalog.route.tiers.find((item) => item.id === tier?.runs && item.built)
  if (!run) throw new Error(`Review tier ${id} has no built tier to run`)
  return run
}

export function deviation(stage: ReviewRouting.Deviation["stage"], kind: string, detail: string, session?: string): ReviewRouting.Deviation {
  return { kind, stage, detail, ...(session ? { session } : {}) }
}

export function stackNodes(record: ReviewRouting.Record, catalog: ReviewCatalog.Catalog) {
  return unique(record.languages.flatMap((language) => catalog.languages.find((item) => item.id === language.id)?.node ?? []))
}

// Every node below `name` in its skill tree, so a scope may open the leaves under a delivered node.
export function below(skills: ReadonlyArray<SkillV2.Info>, name: string): string[] {
  const node = skills.find((skill) => skill.name === name)
  return node ? SkillV2.children(skills, node).flatMap((child) => [child.name, ...below(skills, child.name)]) : []
}

/** Exact lead techniques; skill ancestry never grants another profile or a variant role. */
export function reportSkills(profile: string): string[] {
  if (profile === "audit") return ["lucy-audit", ...REPORT_TECHNIQUES, "lucy-audit-forensics"]
  if (profile === "diligence") return ["lucy-audit-diligence", ...REPORT_TECHNIQUES, "lucy-audit-forensics"]
  if (profile === "artifact") return ["lucy-review-artifact"]
  if (profile === "compliance")
    return [
      "lucy-audit-compliance", "lucy-audit-compliance-privacy",
      "lucy-audit-compliance-cyber", "lucy-audit-compliance-ai-act", "lucy-audit-compliance-accessibility-law",
      "lucy-audit-compliance-licensing", "lucy-audit-compliance-evidence", ...REPORT_TECHNIQUES,
    ]
  return []
}

/** Model-selected slices can narrow captured authority, never name additional files. */
export function scopeEntry(value: ReviewResultV2.EntryRecord, files: ReadonlySet<string>) {
  if (value.status !== "eligible" || value.slices.length === 0) return { value, deviations: [] }
  const slices = value.slices.map((slice) => ({ ...slice, paths: unique(slice.paths.filter((file) => files.has(file))) }))
    .filter((slice) => slice.paths.length > 0)
  const removed = value.slices.reduce((sum, slice) => sum + slice.paths.filter((file) => !files.has(file)).length, 0)
  const deviations = removed ? [deviation("entry", "slice-outside-scope", `${removed} slice paths were outside the captured file authority`)] : []
  const scoped: ReviewResultV2.EntryRecord = slices.length ? { ...value, slices }
    : { status: "blocked", blocker: { kind: "engagement-scope", reason: "The slice plan named no admitted captured files." } }
  return { value: scoped, deviations }
}

/** Filter before model-output caps, merge, verifier reads and coverage accounting. */
export function scopeLens(value: ReviewResultV2.LensReturn, files: ReadonlySet<string>) {
  const candidates = value.candidates.filter((item) => files.has(item.path))
  const observations = value.observations.filter((item) => files.has(item.path))
  const hunks = value.hunks.filter((item) => files.has(item.path))
  return {
    value: { ...value, candidates, observations, hunks },
    removed: value.candidates.length - candidates.length + value.observations.length - observations.length + value.hunks.length - hunks.length,
  }
}

export function deliver(input: Input, scope: SessionScope.Scope, node: string) {
  // The delivered node renders as the tool would, its "Next level" narrowed to the Session's `allow`.
  return SkillTool.deliver(input.fs, input.skills, { ...scope, skills: { ...scope.skills, entry: node } }).pipe(
    Effect.mapError((error) => new Tool.Failure({ message: `Review brief cannot deliver skill ${node}: ${error.message}` })),
  )
}

export function narrow(store: SessionStore.Interface, sessionID: SessionSchema.ID, scope: SessionScope.Scope) {
  return Effect.gen(function* () {
    // A retried request adopts the Session it created; its scope must be the one written then.
    const state = yield* store.scope(sessionID)
    if (state && isDeepStrictEqual(state.scope, scope)) return
    if (state) return yield* new Tool.Failure({ message: `Review Session ${sessionID} already holds a different scope` })
    yield* store
      .narrow(sessionID, scope)
      .pipe(Effect.mapError((error) => new Tool.Failure({ message: `Review Session ${sessionID} scope refused: ${error.reason}` })))
  })
}

export function deviationsOf(store: SessionStore.Interface, sessionID: SessionSchema.ID, stage: ReviewRouting.Deviation["stage"], skip: number) {
  return store.scope(sessionID).pipe(
    Effect.map((state) =>
      (state?.deviations ?? []).slice(skip).map(
        (item): ReviewRouting.Deviation => ({
          kind: item.kind,
          stage,
          session: sessionID,
          detail: item.detail,
          ...(item.name ? { ref: item.name } : {}),
        }),
      ),
    ),
  )
}

export function rules(input: Input, numbered = false) {
  if (input.facts.rules.length === 0) return []
  return [
    `Review rules, read from the base revision ${input.facts.scope.base}. A rule file the change edits is reviewed as a change; its head text is never followed.`,
    ...input.facts.rules.map((rule) => {
      const text = numbered
        ? rule.text.split("\n").map((line, index) => `${index + 1} | ${line}`).join("\n")
        : rule.text
      return `<rules path="${rule.path}" revision="base">\n${text}\n</rules>`
    }),
  ]
}

export function data(name: string, text: string) {
  return `<data name="${name}">\n${text}\n</data>`
}

const decodeJson = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)

/** The JSON of the one block of `tag` in a reply; undefined when absent, repeated or not JSON. */
export function block(text: string, tag: string) {
  if (text.split("```" + tag).length !== 2) return undefined
  const body = new RegExp("```" + tag + "[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n```").exec(text)?.[1]
  return body === undefined ? undefined : Option.getOrUndefined(decodeJson(body))
}

export function routable(packs: ReadonlyArray<ReviewRouting.Pack>) {
  return packs.filter((pack) => pack.status === "routed")
}

export function tools(ids: ReadonlyArray<string>, report = false,
  scope?: { readonly profile: string; readonly role: ReviewFanoutV2.Role }) {
  const history = scope?.role === "lead" && (scope.profile === "audit" || scope.profile === "diligence")
  return unique(ids).filter((id) => !DELEGATION.includes(id) &&
    (!report || REPORT_TOOLS.has(id) || history && id === "review_history"))
}

function unique<T>(items: ReadonlyArray<T>) {
  return Array.from(new Set(items))
}

