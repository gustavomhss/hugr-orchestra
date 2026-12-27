export * as BoardNativeInsights from "./board-native-insights"
import {Clock, Effect, Option} from "effect"
import {EffectDrizzleQueryError} from "drizzle-orm/effect-core/errors"
import {SqlError} from "effect/unstable/sql/SqlError"
import type {Board as S} from "@orchestra/schema/board"
import type {Database} from "@orchestra/core/database/database"
import {Board} from "@orchestra/core/board/board"
import {BoardNative} from "@orchestra/core/board/native"
import {BoardMetricFacts as F} from "@orchestra/core/board/metric-facts"
import {BoardMetricPeriod as P} from "@orchestra/core/board/metric-period"
import type {SessionStore} from "@orchestra/core/session"
import {BoardNativeAdmission} from "./board-native-admission"

type Services = {db: Database.Interface["db"]; store: SessionStore.Interface; board: Pick<Board.Interface,"nativeProject">}
const refused = (message: string) => new Board.RefusedError({message})
const readSnapshot = Effect.fn("BoardNativeInsights.readSnapshot")(function* (s: Services, coreProjectID: string, q: S.NativeInsightsQuery) {
  const now = yield* Clock.currentTimeMillis
  const b = yield* Effect.try({try: () => P.bounds(now, q), catch: () => refused("Invalid reporting period, timezone or dates.")})
  const view = yield* s.board.nativeProject(coreProjectID)
  if (view.kind === "conflict") return yield* refused("Selected Board association is ambiguous.")
  if (view.kind !== "bound") return yield* new Board.NotFoundError({message:"No Board for selected Orchestra project."})
  const all = view.cards
  let title = view.project.name, scopeCards = all, memberCount = all.length, sharedWPCount = 0
  if (q.scope === "project") {
    if (q.scopeID !== undefined) return yield* refused("Project scope does not accept another ID.")
  } else if (q.scope === "unassigned") {
    if (q.scopeID !== undefined) return yield* refused("Unassigned scope does not accept another ID.")
    scopeCards=all.filter(c=>c.issue.epic===null); memberCount=scopeCards.length; title="Unassigned work packages"
  } else {
    if (!q.scopeID) return yield* refused("Exact selected scope required.")
    if (q.scope === "epic") {
      const e = view.epics.find(x => x.id === q.scopeID)
      if (!e) return yield* refused("Epic not in selected project.")
      title = e.title; scopeCards = all.filter(c => c.issue.epic === e.number); memberCount = scopeCards.length
    } else if (q.scope === "campaign") {
      const c = view.campaigns.find(x => x.campaignID === q.scopeID)
      if (!c) return yield* refused("Campaign not in selected project.")
      title = c.title
      const held = new Set(c.acquiredWPIDs)
      scopeCards = all.filter(x => held.has(x.issue.id)); memberCount = c.memberWPIDs.length; sharedWPCount = c.memberWPIDs.filter(x => !held.has(x)).length
    } else if (q.scope === "sprint") {
      const z = view.sprints.find(x => x.sprintID === q.scopeID)
      if (!z) return yield* refused("Sprint not in selected project.")
      title = z.title; const members = new Set(z.memberWPIDs)
      scopeCards = all.filter(x => members.has(x.issue.id)); memberCount = z.memberWPIDs.length
    } else {
      const card = all.find(x => x.issue.id === q.scopeID)
      if (!card) return yield* refused("Work package not in selected project.")
      title = card.issue.title; scopeCards = [card]; memberCount = 1
    }
  }
  const history = view.through === null ? [] : yield* BoardNative.readJournalEntries(s.db, view.project.id, view.through)
  const direct = new Map<string, Set<string>>(), roots = new Set<string>(), frames: F.RootWindow[] = []
  let unavailableAttribution = 0
  for (const r of history) {
    const e = r.event, a = e.action
    if (a.kind === "adopt" && e.actor.sessionID) roots.add(e.actor.sessionID)
    if (a.kind !== "bind" && a.kind !== "task-bind" && a.kind!=="task-review-bind" && a.kind!=="wp-chain-bind") continue
    const sessionID=a.kind==="task-review-bind"?a.reviewerSessionID:a.sessionID
    const ids = direct.get(sessionID) ?? new Set<string>(); ids.add(e.issueID); direct.set(sessionID, ids)
    if (a.kind==="bind" && a.seat === "archie" && BoardNative.isPlanningSession(a.sessionID)) {
      if (e.actor.sessionID) roots.add(e.actor.sessionID)
      const w = yield* BoardNativeAdmission.metricFrame(s, r.id).pipe(Effect.option, Effect.catchDefect(() => Effect.succeed(Option.none())))
      if (Option.isNone(w)) unavailableAttribution++; else if (w.value) frames.push(w.value)
    }
  }
  const lineage = yield* F.lineage(s.db, coreProjectID, view.project.id, direct, roots)
  unavailableAttribution += lineage.unavailable
  const rows = yield* F.read(s.db, [...lineage.direct.keys(), ...lineage.roots])
  const facts = F.facts(rows, {direct:lineage.direct, windows:frames.filter(w => lineage.roots.has(w.sessionID))})
  const has = (at: number | null) => at !== null && P.includes(b, at)
  const inPeriod = (f: F.Fact) => has(f.start) || has(f.end) || has(f.failure) || f.calls.some(has) || f.toolFailures.some(has)
  const included = new Set<string>(scopeCards.map(c => c.issue.id))
  const owned = facts.facts.filter(f => f.allocation.kind === "owned" && included.has(f.allocation.issueID) && inPeriod(f))
  const groups = new Map<string,F.Fact[]>(), byID = new Map<string,F.Fact[]>()
  for (const f of owned) {
    const k = JSON.stringify([f.seat,f.provider,f.model,f.variant]), list = groups.get(k) ?? []
    list.push(f); groups.set(k,list)
    if (f.allocation.kind === "owned") { const wp = byID.get(f.allocation.issueID) ?? []; wp.push(f); byID.set(f.allocation.issueID,wp) }
  }
  const delivery = {acceptedWP:0,reviewFixes:0,undatedAcceptances:0,undatedReviewFixes:0}
  const accepted = new Set<string>()
  for (const {event:e} of history) {
    if (!included.has(e.issueID)) continue
    const a = e.action
    if (a.kind === "close" && !accepted.has(e.issueID)) {
      accepted.add(e.issueID)
      if (e.occurredAt === undefined) delivery.undatedAcceptances++; else if (has(e.occurredAt)) delivery.acceptedWP++
    }
    if (a.kind === "result" && a.outcome === "review-fix") {
      if (e.occurredAt === undefined) delivery.undatedReviewFixes++; else if (has(e.occurredAt)) delivery.reviewFixes++
    }
  }
  return {
    kind:"bound",coreProjectID,projectID:view.project.id,through:view.through,...b,scope:q.scope,scopeID:q.scopeID??null,
    membership:q.scope==="campaign"?"campaign-acquired":"current-membership",title,memberCount,
    attributedWPCount:byID.size,legacyWPCount:scopeCards.filter(c=>c.kind==="legacy").length,sharedWPCount,
    totals:F.measure(owned,b),unallocatedRootActivity:q.scope==="project"?F.measure(facts.facts.filter(f=>lineage.roots.has(f.sessionID)&&f.allocation.kind==="unattributed"),b):null,
    byModel:[...groups.entries()].sort(([a],[z])=>a.localeCompare(z)).map(([,group])=>{const f=group[0]!;return {seat:f.seat,provider:f.provider,model:f.model,variant:f.variant,metrics:F.measure(group,b)}}),
    byWP:scopeCards.map(c=>({issueID:c.issue.id,ref:c.issue.ref,title:c.issue.title,metrics:F.measure(byID.get(c.issue.id)??[],b)})),
    delivery,coverage:{invalidMetadata:facts.invalid,unavailableAttribution,ambiguousFacts:facts.facts.filter(f=>f.allocation.kind==="ambiguous"&&inPeriod(f)).length,taskExecution:"unqualified",relayRetries:"unqualified",infrastructureCosts:"unqualified",budgetEnforcement:"unqualified"},
  } satisfies S.NativeInsightsRead
})

/** One consistent database snapshot, including nested Board and SessionStore reads. */
export const read = Effect.fn("BoardNativeInsights.read")(function* (s: Services, coreProjectID: string, q: S.NativeInsightsQuery) {
  return yield* s.db.transaction(() => readSnapshot(s,coreProjectID,q)).pipe(Effect.catchIf(
    (error): error is Extract<typeof error,SqlError|EffectDrizzleQueryError> => error instanceof SqlError || error instanceof EffectDrizzleQueryError,
    Effect.die,
  ))
})
