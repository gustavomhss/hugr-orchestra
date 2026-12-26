import { Effect } from "effect"
import { isDeepStrictEqual } from "node:util"
import { SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import type { Database } from "@orchestra/core/database/database"
import { prepareIncrementalWorkingMemory, renderWorkingMemory, retainedReferences, workingMemoryAnchor } from "./index"
import { NativeWitnessReader } from "./native-witness"
import { nativeInventory } from "./native-inventory"
import { nativeCarrier } from "./native-carrier"
import { retainedValidation } from "./context"
import { Rejected, canonicalEqual, record, require } from "./protocol"
import { boundaryShape, sourceRef, validateHost } from "./witness"
import type { Boundary, Caps, IncrementalHostWitness, Reason, SourceRef, SourceWitness } from "./types"

export class NativePreflightRefusal extends Error {
  readonly _tag = "NativeWorkingMemory.PreflightRefusal"
  constructor(readonly reason: Reason) { super(reason) }
}

/** Only explicit domain validation refusal is recoverable before producer dispatch. */
const domain = <A>(run: () => A) => Effect.suspend(() => {
  try { return Effect.succeed(run()) }
  catch (error) {
    if (error instanceof Rejected) return Effect.fail(new NativePreflightRefusal(error.reason))
    return Effect.die(error)
  }
})

export function immutable<T>(value: T): T {
  // Preserve Effect's native DateTime and nominal objects; freeze ordinary data
  // arrays/records recursively, not their class internals.
  if (Array.isArray(value) || record(value)) {
    for (const child of Object.values(value)) immutable(child)
    Object.freeze(value)
  }
  return value
}
type Db = Database.Query
type Selection = {
  readonly keepTokens: number
  readonly manual: boolean
  /** Pure normalized-wire capacity check for the exact carrier, both attempts. */
  readonly carrierFits?: (carrier: string) => boolean
  /** Advisory monotonic check; the caller still owns the one actual deadline. */
  readonly deadline?: number
}
type Input = { readonly sessionID: string; readonly resolvedAgentID?: string; readonly caps: Caps } &
  ({ readonly boundary: Boundary; readonly selection?: never } | { readonly selection: Selection; readonly boundary?: never })

type Candidate = { readonly boundary: Boundary; readonly rawRows: number; readonly rawBytes: number;
  readonly rows: number; readonly bytes: number; readonly carrier: number }
function candidates(rows: Effect.Success<ReturnType<typeof Host.candidates>>, selection: Selection,
  capture: Host.Capture, budget: Host.ReadBudget, prior: import("./types").WorkingMemoryArtifact | undefined,
  refs: readonly SourceRef[]): readonly Candidate[] {
  if (!Number.isSafeInteger(selection.keepTokens) || selection.keepTokens < 0) return []
  const oldOutside = prior && prior.owner.seq > prior.boundary.seq && prior.owner.messageID !== capture.current.id
    ? prior.owner.seq : Number.MIN_SAFE_INTEGER
  const throughOwner = rows.findIndex((row) => row.id === capture.current.id && row.seq === capture.current.seq)
  let prefixOwnerBytes = 0
  if (throughOwner >= 0) for (let i = 0; i <= throughOwner; i++) prefixOwnerBytes += rows[i].bytes
  let rawBytes = 0, proofRows = 0, proofBytes = 0, carrier = 256
  let recent = rows.reduce((total, row) => total + Math.round(row.tailChars / 4), 0)
  const all: Candidate[] = [], kept: Candidate[] = []
  // This estimate reserves the actual mandatory repeated row + terminal
  // receipt work instead of treating one physical assistant as one read.
  // Count estimates are advisory and never accept custody/capacity.
  const retained = new Set(refs.map((ref) => ref.messageID)).size
  if (prior) carrier += Buffer.byteLength(JSON.stringify({
    items: prior.items, protectedIDs: prior.protectedIDs, now: prior.now, inventory: prior.inventory,
  }), "utf8")
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    rawBytes += row.bytes
    // A genuinely unfinished visible projection belongs to the raw suffix,
    // not any wider candidate. Malformed evidence still goes through the
    // actual host refusal path rather than being treated as a complete cut.
    if (rawBytes > budget.bytes || i + 1 > budget.rows || row.blocked === 1) break
    recent -= Math.round(row.tailChars / 4)
    if (row.seq >= 0 && (row.type === "assistant" || row.type === "shell")) {
      proofRows += 3 + row.tools * 4
      proofBytes += row.bytes * (1 + row.tools * 2) + (2 + row.tools * 2) * 512
    } else if (row.seq >= 0 && row.type === "user" && row.id !== capture.current.id) {
      proofRows += 5
      proofBytes += row.bytes * 4 + 1024
    }
    carrier += row.type === "assistant" || row.seq >= 0 && row.type === "user" ? row.bytes + 128 : 128
    if (row.closed !== 1 || row.seq < oldOutside) continue
    const outside = capture.current.seq > row.seq
    const suffixRows = outside ? throughOwner < 0 ? Infinity : throughOwner - i : 0
    const suffixBytes = outside ? throughOwner < 0 ? Infinity : prefixOwnerBytes - rawBytes : 0
    const choice = { boundary: { messageID: row.id, seq: row.seq }, rawRows: i + 1 + suffixRows,
      rawBytes: rawBytes + suffixBytes, rows: i + 1 + suffixRows + proofRows + retained * 4,
      bytes: rawBytes + suffixBytes + proofBytes + retained * 512, carrier }
    all.push(choice)
    if (recent >= selection.keepTokens) kept.push(choice)
  }
  const eligible = kept.length ? kept : selection.manual ? all : []
  const first = eligible[0]
  if (!first) return []
  // An external owner that cannot fit even as suffix cannot be omitted.
  // Prefer an actual eligible cut crossing it, if one exists.
  if ((first.rawRows > budget.rows || first.rawBytes > budget.bytes) && first.boundary.seq < capture.current.seq) {
    const crossing = eligible.find((entry) => entry.boundary.seq >= capture.current.seq)
    if (crossing) return eligible.filter((entry) => entry.boundary.seq >= crossing.boundary.seq)
  }
  return eligible
}
const plausible = (entry: Candidate, budget: Host.ReadBudget, caps: Caps) =>
  entry.rows <= budget.rows && entry.bytes <= budget.bytes && entry.carrier <= caps.producerBytes
const limitsFor = () => ({ ...Host.RAW_LIMITS })
const sameBoundary = (row: Host.Row | undefined, boundary: Boundary) => row?.id === boundary.messageID && row.seq === boundary.seq

/** One bounded retained-source reconstruction for incremental preparation,
 * cold projection and explicit recall. Known physical rows were already
 * charged to this same budget; no history reallocation or duplicate raw fetch. */
export const readRetainedSources = Effect.fnUntraced(function* (db: Db, capture: Host.Capture,
  reader: NativeWitnessReader, refs: readonly SourceRef[], budget: Host.ReadBudget, caps: Caps,
  known: readonly Host.Row[] = [capture.current.row]) {
  if (refs.length > caps.sources) return yield* Effect.fail(new NativePreflightRefusal("limit-exceeded"))
  const physical = new Map(known.map((row) => [row.id, row]))
  const byRow = new Map<string, SourceRef[]>()
  for (const ref of refs) {
    const entries = byRow.get(ref.messageID) ?? []
    entries.push(ref)
    byRow.set(ref.messageID, entries)
  }
  const locators = [...byRow].filter(([id]) => !physical.has(id)).map(([id, entries]) => ({ id, seq: entries[0].seq }))
  const limits = limitsFor()
  const rows = yield* Host.retained(db, capture.sessionID, locators, limits, budget)
  for (const row of rows) physical.set(row.id, row)
  const witnesses = new Map<string, SourceWitness>()
  for (const [id, entries] of byRow) {
    const row = physical.get(id)
    if (!row) return yield* Effect.fail(new NativePreflightRefusal("invalid-source"))
    for (const source of yield* reader.retained(row, entries)) witnesses.set(source.alias!, source)
  }
  const sources = yield* domain(() => refs.map((ref) => {
    const source = witnesses.get(ref.alias!)
    require(source && canonicalEqual(sourceRef(source), ref), "invalid-source")
    return source
  }))
  return { locators, rows, limits, sources, physical }
})

/** Prepare a complete bounded actual host snapshot and one frozen producer input.
 * No producer, permission change, event publication, or runtime activation here.
 * F3b3 must prove live authorization and use the returned atomic commit input. */
export const prepareNativeWorkingMemory = Effect.fnUntraced(function* (db: Db, input: Input) {
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const { sessionID, resolvedAgentID, caps } = input
    // Validate shape/caps before the first read; provisional shape is only a
    // structural bound for automatic candidate selection, never a source.
    const provisional = input.boundary ?? { messageID: sessionID, seq: 0 }
    yield* domain(() => {
      require(boundaryShape(provisional) && provisional.seq >= 0, "invalid-host")
      validateHost({ sessionID, inputID: sessionID, ownerKind: "human", boundary: provisional, protectedIDs: [], inventory: [], caps })
    })
    const capacity = { rows: caps.sources, bytes: caps.sourceBytes }
    const budget: Host.ReadBudget = { ...capacity }
    const capture = yield* Host.scope(tx, sessionID, resolvedAgentID, budget)
    const fenced = yield* Host.fence(tx, capture.sessionID)
    const anchor = capture.anchor
    if (fenced.revision !== capture.revision || !isDeepStrictEqual(fenced.pointer, anchor.kind === "bound" ? anchor.pointer : undefined))
      return yield* Effect.fail(new Host.Refusal({ reason: "stale-capture" }))
    const prior = anchor.kind === "bound" ? anchor.checkpoint.artifact : undefined
    if (anchor.kind === "bound" && (renderWorkingMemory(anchor.checkpoint.artifact) !== anchor.render ||
      !canonicalEqual(anchor.checkpoint.scope, capture.scope))) return yield* Effect.fail(new NativePreflightRefusal("invalid-prior"))
    if (capture.pendingSteer) return yield* Effect.fail(new NativePreflightRefusal("invalid-host"))
    // Saturating or corrupt lifetime ordinals are not a per-candidate
    // capacity error. Guard the maximal bounded suffix ordinal count before
    // entertaining a smaller/wider capacity fallback.
    if (prior && [prior.coverage.count, ...Object.values(prior.coverage.aliasHighWater)].some((value) =>
      !Number.isSafeInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER - caps.sources * caps.sources))
      return yield* Effect.fail(new NativePreflightRefusal("invalid-prior"))
    const priorAnchor = prior ? workingMemoryAnchor(prior) : undefined
    const oldRefs = yield* domain(() => prior ? retainedReferences(prior) : [])
    const prepareAt = (boundary: Boundary) => Effect.gen(function* () {
      const common = { sessionID: capture.sessionID, inputID: capture.current.id, ownerKind: capture.current.kind,
        boundary, protectedIDs: [], inventory: [], caps }
      yield* domain(() => validateHost(common))
      const range: Host.Range = { after: prior?.boundary.seq ?? null, through: boundary.seq, limits: limitsFor() }
      const freshRows = yield* Host.range(tx, capture.sessionID, range, budget)
      if (!sameBoundary(freshRows.at(-1), boundary) || freshRows.at(-1)?.decoded.type !== "assistant")
        return yield* Effect.fail(new NativePreflightRefusal("invalid-host"))
      const reader = new NativeWitnessReader(tx, capture, budget, caps, prior?.coverage.aliasHighWater)
      const newSources: SourceWitness[] = []
      // Synchronous validation errors inside witness production are explicit domain
      // failures; raw SQL/receipt errors retain their separate host failure channel.
      for (const row of freshRows) newSources.push(...yield* reader.fresh(row))
      let suffix: Host.CommitInput["suffix"]
      let currentInput: SourceWitness | undefined
      if (capture.current.seq > boundary.seq) {
        const suffixRange = { after: boundary.seq, through: capture.current.seq, limits: limitsFor() }
        const rows = yield* Host.range(tx, capture.sessionID, suffixRange, budget)
        currentInput = yield* domain(() => reader.outsideOwner(rows))
        suffix = { range: suffixRange, rows }
      }
      const old = yield* readRetainedSources(tx, capture, reader, oldRefs, budget, caps,
        [...freshRows, ...(suffix?.rows ?? []), capture.current.row])
      const retainedSources = old.sources
      if (prior && priorAnchor) yield* domain(() => retainedValidation({ artifact: prior, priorAnchor, retainedSources, caps }))
      const inventory = yield* nativeInventory(tx, capture, prior, newSources, budget)
      const host: IncrementalHostWitness = { ...common, newSources, retainedSources, priorAnchor, currentInput, inventory: inventory.entries }
      const prepared = yield* domain(() => {
        const result = prepareIncrementalWorkingMemory(host, prior)
        if (!result.ok) throw new Rejected(result.reason)
        return result
      })
      const carrier = yield* domain(() => nativeCarrier(host, prior, reader.inputs, reader.storedProjection))
      if (input.selection?.carrierFits && !input.selection.carrierFits(carrier))
        return yield* Effect.fail(new NativePreflightRefusal("limit-exceeded"))
      const checked = yield* Host.fence(tx, capture.sessionID)
      if (!isDeepStrictEqual(checked, fenced)) return yield* Effect.fail(new Host.Refusal({ reason: "stale-capture" }))
      const custody = immutable({
        capture, fresh: { range, rows: freshRows }, retained: { locators: old.locators, rows: old.rows, limits: old.limits }, suffix,
        sourceLimits: capacity, owners: [...reader.receipts.owners.values()], tools: [...reader.receipts.tools.values()],
        legacyOwners: [...reader.receipts.legacyOwners.values()], delegations: inventory.receipts,
        closures: [...reader.receipts.closures.values()], providerTools: [...reader.receipts.providerTools.values()],
      })
      return immutable({ capture, carrier, current: (db: Db, publicationCurrent?: Effect.Effect<boolean>) => Host.recheck(db, custody, publicationCurrent), apply: (response: string) => {
        const result = prepared.apply(response)
        if (!result.ok) return { ok: false as const, reason: result.reason }
        const artifact = immutable(result.artifact)
        const render = renderWorkingMemory(artifact)
        return { ok: true as const, artifact, render,
          commitInput: (reason: Host.CommitInput["reason"]): Host.CommitInput =>
            immutable({ ...custody, reason, checkpoint: { scope: capture.scope, artifact }, render }) }
      } })
    }).pipe(Effect.catchDefect((error) => error instanceof Rejected
      ? Effect.fail(new NativePreflightRefusal(error.reason)) : Effect.die(error)))

    // One metadata snapshot, one shared mutable read budget. A successfully
    // prepared minimum cut stays immutable while an optional wider cut is
    // attempted; fallback never reconstructs it or changes its carrier.
    const finish = <A extends { capture: Host.Capture }>(selected: A) => immutable({ ...selected,
      readCost: { rows: capacity.rows - budget.rows, bytes: capacity.bytes - budget.bytes } })
    if (input.boundary) return finish(yield* prepareAt(input.boundary))
    const selection = input.selection!
    const metadata = yield* Host.candidates(tx, capture, budget)
    const eligible = candidates(metadata, selection, capture, budget, prior, oldRefs)
    const minimum = eligible[0]
    if (!minimum) return yield* Effect.fail(new NativePreflightRefusal(
      metadata.length > budget.rows || metadata.reduce((sum, row) => sum + row.bytes, 0) > budget.bytes ? "limit-exceeded" : "invalid-now"))
    const begin = performance.now()
    // Only actual explicitly classified capacity refusal is eligible for
    // selecting another complete boundary. No corruption/stale/evidence fallback.
    const attempt = (choice: Candidate) => Effect.suspend(() => {
      delete budget.exhausted
      return prepareAt(choice.boundary).pipe(Effect.map((prepared) => ({ ok: true as const, prepared })),
        Effect.catch((error) => error.reason === "limit-exceeded" &&
          (error instanceof NativePreflightRefusal || budget.exhausted === true)
          ? Effect.succeed({ ok: false as const, error }) : Effect.fail(error)))
    })
    const first = yield* attempt(minimum)
    const elapsed = performance.now() - begin
    const choices = eligible.slice(1).filter((entry) => plausible(entry, budget, caps) &&
      (first.ok || minimum.boundary.seq < capture.current.seq && entry.boundary.seq >= capture.current.seq))
    const preferred = choices.at(-1)
    const timely = preferred && (selection.deadline === undefined ||
      selection.deadline - performance.now() > Math.max(1000, elapsed * Math.max(1, preferred.rows / Math.max(1, minimum.rows))))
    if (!preferred || !timely) return first.ok ? finish(first.prepared) : yield* Effect.fail(first.error)
    const wider = yield* attempt(preferred)
    if (wider.ok) return finish(wider.prepared)
    return first.ok ? finish(first.prepared) : yield* Effect.fail(wider.error)
  })).pipe(
    Effect.catchTag("SqlError", Effect.die),
    Effect.catchDefect((error) => error instanceof Rejected
      ? Effect.fail(new NativePreflightRefusal(error.reason)) : Effect.die(error)),
  )
})
