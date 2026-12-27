import { Effect } from "effect"
import { isDeepStrictEqual } from "node:util"
import type { Database } from "@orchestra/core/database/database"
import type { PermissionV2 } from "@orchestra/core/permission"
import { SessionWorkingMemoryHost as Host, type SessionCompaction } from "@orchestra/core/session"
import type { ToolRegistry } from "@orchestra/core/tool/registry"
import type { AnyTool } from "@orchestra/core/tool/tool"
import { ContinuityMaskingV2 } from "../masking"
import { renderWorkingMemory, retainedReferences, validateRetainedWorkingMemory, workingMemoryAnchor } from "./index"
import { renderConsumerWorkingMemory } from "./artifact"
import { immutable, NativePreflightRefusal, readRetainedSources } from "./native-adapter"
import { NativeWitnessReader } from "./native-witness"
import { bytes, canonicalEqual, Rejected, require } from "./protocol"
import type { Caps, InventoryEntry, SourceRef, WorkingMemoryArtifact } from "./types"

/** Normative structural ceilings; the real provider's smaller effective
 * envelope is a separate constraint at the runner/producer boundary. */
export const NATIVE_CAPS: Caps = Object.freeze({
  sources: 8192, sourceBytes: 32 * 1024 * 1024, producerBytes: 262144,
  artifactBytes: 2097152, renderBytes: 1048576, items: 2048, ops: 2048,
})
const capacity = () => ({ rows: NATIVE_CAPS.sources, bytes: NATIVE_CAPS.sourceBytes })
const MAX_ENTRIES = 64
const MAX_BYTES = 32 * 1024 * 1024
type Db = Database.Query
type Fence = SessionCompaction.ProjectionInput["fence"]
type Current = SessionCompaction.ProjectionInput["currentInput"]
type Entry = {
  readonly artifact: WorkingMemoryArtifact
  readonly scope: Host.Capture["scope"]
  readonly render: string
  readonly fence: Fence
  readonly currentInput: Current
  readonly markerSeq: number
  readonly baselineSeq: number
  readonly children: readonly { readonly identity: Host.TaskChildIdentity; readonly causal: readonly Host.GovernedChildBinding[] }[]
}
type CacheEntry = { readonly value: Entry; readonly bytes: number }
type AliasAuthorization = { readonly fence: Fence; readonly token: object; readonly grant: PermissionV2.AssertGrant;
  readonly initial: "allow" | "ask"; readonly children: Entry["children"] }
type ObservePermission = () => Effect.Effect<"allow" | "ask" | "deny" | undefined>
type AliasResult = { readonly kind: "legacy"; readonly fence: Effect.Success<ReturnType<typeof Host.fence>>;
    readonly authorization?: AliasAuthorization } | { readonly kind: "unavailable" } |
  { readonly kind: "known"; readonly ref: SourceRef; readonly row: Host.Row; readonly authorization: AliasAuthorization }
const unavailable = { kind: "unavailable" } as const
const scopeMatches = (entry: Entry, input: SessionCompaction.ProjectionInput) =>
  entry.artifact.sessionID === input.session.id && entry.scope.agentID === input.agent.id &&
  entry.scope.projectID === input.session.projectID && canonicalEqual(entry.scope.location, input.session.location) &&
  isDeepStrictEqual(entry.fence, input.fence) && isDeepStrictEqual(entry.currentInput, input.currentInput) &&
  entry.fence.pointer.eventID === input.marker.eventID && entry.fence.pointer.messageID === input.marker.messageID &&
  entry.markerSeq === input.marker.seq && entry.baselineSeq === input.baselineSeq

const cold = Effect.fnUntraced(function* (db: Db, capture: Host.Capture, budget: Host.ReadBudget) {
  const anchor = capture.anchor
  if (anchor.kind !== "bound" || capture.pendingSteer || capture.scoped || capture.attempt?.terminal === 1 ||
    !canonicalEqual(anchor.checkpoint.scope, capture.scope))
    return yield* Effect.fail(new NativePreflightRefusal("invalid-prior"))
  const fence = { revision: capture.revision, pointer: anchor.pointer }
  const artifact = anchor.checkpoint.artifact
  require(renderWorkingMemory(artifact) === anchor.render, "invalid-prior")
  const reader = new NativeWitnessReader(db, capture, budget, NATIVE_CAPS, artifact.coverage.aliasHighWater)
  const retained = yield* readRetainedSources(db, capture, reader, retainedReferences(artifact), budget, NATIVE_CAPS)
  // This is the same bounded pure structural/evidence reducer, with actual
  // independently read persisted event/projection + exact retained witnesses.
  const checked = validateRetainedWorkingMemory({ artifact, priorAnchor: workingMemoryAnchor(anchor.checkpoint.artifact),
    retainedSources: retained.sources, caps: NATIVE_CAPS })
  if (!checked.ok) return yield* Effect.fail(new NativePreflightRefusal(checked.reason))
  const selected = new Map<string, { identity: Host.TaskChildIdentity; causal: Host.GovernedChildBinding[] }>()
  for (const receipt of reader.receipts.tools.values()) {
    const task = receipt.taskSelection
    if (!task) continue
    const identity: Host.TaskChildIdentity = { parentID: task.child.parentID, projectID: task.child.projectID,
      childID: task.child.id, member: task.child.member }
    const key = JSON.stringify([identity.parentID, identity.projectID, identity.childID, identity.member])
    const found = selected.get(key) ?? { identity, causal: [] }
    if (task.causal) found.causal.push(task.causal.binding)
    selected.set(key, found)
  }
  const children = [...selected.values()]
  const after = yield* Host.fence(db, capture.sessionID)
  if (!isDeepStrictEqual(after, fence)) return yield* Effect.fail(new Host.Refusal({ reason: "stale-capture" }))
  // No physical row, full tool receipt/output or witness is retained after
  // cold validation. Cache only the bounded consumer view of the intact artifact.
  const render = renderConsumerWorkingMemory(checked.artifact)
  require(bytes(render) <= bytes(anchor.render) && bytes(render) <= NATIVE_CAPS.renderBytes, "limit-exceeded")
  return immutable({ artifact: checked.artifact, scope: capture.scope, render, fence,
    currentInput: { messageID: capture.current.id, seq: capture.current.seq },
    markerSeq: anchor.row.seq, baselineSeq: capture.epochSeq, children } satisfies Entry)
})

const currentBlock = Effect.fnUntraced(function* (db: Db, entry: Entry, budget: Host.ReadBudget) {
  for (const child of entry.children) yield* Host.recheckTaskChild(db, child.identity, child.causal, budget)
  const inventory: InventoryEntry[] = []
  for (const item of entry.artifact.inventory) {
    if (item.kind === "artifact") { inventory.push(item); continue }
    const live = yield* Host.delegationReceipt(db, entry.artifact.sessionID, entry.scope.projectID, item.taskID, item.member, budget)
    if (live.status !== "idle") inventory.push({ ...item, status: live.status })
  }
  if (canonicalEqual(inventory, entry.artifact.inventory)) return entry.render
  const block = renderConsumerWorkingMemory(entry.artifact, inventory)
  require(bytes(block) <= NATIVE_CAPS.renderBytes, "limit-exceeded")
  return block
})

/** The existing Location state owns this bounded volatile LRU and exact
 * canonical recall registration. No separate store, service, or grant. */
export class NativeProjectionState {
  private readonly entries = new Map<string, CacheEntry>()
  private retainedBytes = 0
  private hits = 0
  private misses = 0
  private registration?: { readonly tool: AnyTool; readonly token: object; readonly registry: ToolRegistry.Interface }

  setRecall(registry: ToolRegistry.Interface, tool: AnyTool) {
    const token = registry.currentRegistrationIdentity(ContinuityMaskingV2.RECALL, tool)
    this.registration = token ? { registry, tool, token } : undefined
  }
  currentRecall() {
    const reg = this.registration
    return reg && reg.registry.currentRegistrationIdentity(ContinuityMaskingV2.RECALL, reg.tool) === reg.token ? reg.token : undefined
  }
  stats() { return { entries: this.entries.size, retainedBytes: this.retainedBytes, hits: this.hits, misses: this.misses } }
  private remove(sessionID: string) {
    this.retainedBytes -= this.entries.get(sessionID)?.bytes ?? 0
    this.entries.delete(sessionID)
  }
  private save(entry: Entry) {
    const sessionID = entry.artifact.sessionID
    this.remove(sessionID)
    const size = bytes(JSON.stringify(entry))
    if (!Number.isSafeInteger(size) || size > MAX_BYTES) return
    this.entries.set(sessionID, { value: entry, bytes: size })
    this.retainedBytes += size
    while (this.entries.size > MAX_ENTRIES || this.retainedBytes > MAX_BYTES) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.remove(oldest)
    }
  }
  private validated(sessionID: string, fence: Fence, owner: Current) {
    const found = this.entries.get(sessionID)
    if (!found || !isDeepStrictEqual(found.value.fence, fence) || !isDeepStrictEqual(found.value.currentInput, owner)) {
      this.remove(sessionID)
      this.misses++
      return
    }
    this.entries.delete(sessionID); this.entries.set(sessionID, found)
    this.hits++
    return found.value
  }

  /** Called only through the host's optional native projection seam. A known
   * failure falls back to core's bounded raw window; unexpected defects stay
   * failures. No producer, replay scan, or external acquisition. */
  projection(db: Db, input: SessionCompaction.ProjectionInput, enabled: () => boolean): Effect.Effect<SessionCompaction.Projection | undefined> {
    const state = this
    return db.transaction((tx) => Effect.gen(function* () {
      if (!enabled() || state.currentRecall() !== input.recallRegistration) return
      const budget = capacity()
      // A warm hit needs only an indexed pointer/revision and scalar live
      // external proofs. A cold miss starts directly in the bounded scope
      // reader, with no previously materialized capture or budget reset.
      let entry = state.validated(input.session.id, input.fence, input.currentInput)
      const miss = entry === undefined
      if (entry) {
        if (!isDeepStrictEqual(yield* Host.fence(tx, input.session.id), input.fence)) {
          state.remove(input.session.id)
          return
        }
      } else {
        const capture = yield* Host.scope(tx, input.session.id, input.agent.id, budget)
        if (capture.anchor.kind !== "bound" || capture.anchor.row.seq !== input.marker.seq ||
          !isDeepStrictEqual({ revision: capture.revision, pointer: capture.anchor.pointer }, input.fence) ||
          capture.epochSeq !== input.baselineSeq || capture.current.id !== input.currentInput.messageID ||
          capture.current.seq !== input.currentInput.seq) return
        entry = yield* cold(tx, capture, budget)
      }
      if (!scopeMatches(entry, input)) return
      const block = yield* currentBlock(tx, entry, budget)
      if (!enabled() || state.currentRecall() !== input.recallRegistration ||
        !isDeepStrictEqual(yield* Host.fence(tx, input.session.id), input.fence)) return
      if (miss) state.save(entry)
      const validated = entry
      return {
        checkpointID: input.marker.eventID, messageID: input.marker.messageID, cutSeq: input.fence.pointer.cutSeq,
        currentInput: input.currentInput, fence: input.fence, recallRegistration: input.recallRegistration, block,
        current: (last: Db) => Effect.gen(function* () {
          if (!enabled() || state.currentRecall() !== input.recallRegistration ||
            !isDeepStrictEqual(yield* Host.fence(last, input.session.id), validated.fence)) return false
          return (yield* currentBlock(last, validated, capacity())) === block &&
            enabled() && state.currentRecall() === input.recallRegistration
        }).pipe(Effect.catch(() => Effect.succeed(false)),
          Effect.catchDefect((error) => error instanceof Rejected ? Effect.succeed(false) : Effect.die(error))),
      } satisfies SessionCompaction.Projection
    })).pipe(Effect.catchTag("SqlError", Effect.die),
      Effect.catch(() => Effect.succeed(undefined)),
      Effect.catchDefect((error) => error instanceof Rejected ? Effect.succeed(undefined) : Effect.die(error)))
  }

  /** Explicit recall runs after the tool's existing PermissionV2.assert.
   * Known typed aliases can never be resolved through another ordinal.
   * Unknown historical aliases may enter the existing authorized legacy path. */
  alias(db: Db, sessionID: string, agentID: string, reference: string, grant: PermissionV2.AssertGrant | undefined,
    observePermission: ObservePermission): Effect.Effect<AliasResult> {
    const state = this
    return db.transaction((tx) => Effect.gen(function* () {
      const budget = capacity()
      const fence = yield* Host.fence(tx, sessionID)
      if (!fence.pointer) {
        const marker = yield* Host.markerKind(tx, sessionID)
        return marker === "none" || marker === "legacy" ? { kind: "legacy", fence } as const : unavailable
      }
      const token = state.currentRecall()
      if (!token) return unavailable
      // The receipt belongs to the SAME actual assertion, not this later
      // observation. A policy grant never authorizes a subsequent ask.
      if (grant !== "policy" && grant !== "explicit") return unavailable
      const initial = yield* observePermission()
      if (initial !== "allow" && initial !== "ask" || grant === "policy" && initial !== "allow" ||
        state.currentRecall() !== token) return unavailable
      const capture = yield* Host.scope(tx, sessionID, agentID, budget)
      const anchor = capture.anchor
      if (anchor.kind !== "bound" || capture.pendingSteer || capture.scoped || capture.scope.agentID !== agentID ||
        !isDeepStrictEqual(fence, { revision: capture.revision, pointer: anchor.pointer })) return unavailable
      const owner = { messageID: capture.current.id, seq: capture.current.seq }
      const wanted = { revision: fence.revision, pointer: anchor.pointer }
      let entry = state.validated(sessionID, wanted, owner)
      const miss = entry === undefined
      if (!entry) entry = yield* cold(tx, capture, budget)
      if (!canonicalEqual(entry.scope, capture.scope) || entry.baselineSeq !== capture.epochSeq ||
        entry.markerSeq !== anchor.row.seq) return unavailable
      const authorization: AliasAuthorization = { fence: wanted, token, grant, initial, children: entry.children }
      // The alias map is a validated artifact, never merely a pointer or
      // checksum. External child proof must still be current on a warm hit.
      yield* currentBlock(tx, entry, budget)
      if (miss) state.save(entry)
      const refs = retainedReferences(entry.artifact)
      const ref = refs.find((source) => source.alias === reference)
      if (!ref && refs.some((source) => source.reservedAlias === reference || source.reservedAnswerAlias === reference)) return unavailable
      if (!ref) {
        if (!isDeepStrictEqual(yield* Host.fence(tx, sessionID), wanted) || state.currentRecall() !== token) return unavailable
        return { kind: "legacy", fence: wanted, authorization } as const
      }
      // The same-part genuine question pair is needed for exact native
      // validation. No proof-only companion raw content is added to another
      // output or cached; lookup returns the one requested stored row/part.
      const selected = refs.filter((source) => source === ref || ref.partID !== undefined &&
        source.messageID === ref.messageID && source.partID === ref.partID)
      const reader = new NativeWitnessReader(tx, capture, budget, NATIVE_CAPS, entry.artifact.coverage.aliasHighWater)
      const retained = yield* readRetainedSources(tx, capture, reader, selected, budget, NATIVE_CAPS)
      const row = retained.physical.get(ref.messageID)
      if (!row || row.seq !== ref.seq || row.sessionID !== sessionID ||
        !isDeepStrictEqual(yield* Host.fence(tx, sessionID), wanted) || state.currentRecall() !== token) return unavailable
      return { kind: "known", ref, row, authorization } as const
    })).pipe(Effect.catchTag("SqlError", Effect.die),
      Effect.catch(() => Effect.succeed(unavailable)),
      Effect.catchDefect((error) => error instanceof Rejected ? Effect.succeed(unavailable) : Effect.die(error)))
  }

  /** Fresh read-only permission after the bounded source (or explicit
   * historical fallback) read has completed, then the actual fence/token.
   * No second human prompt, cached grant, or stale read transaction policy. */
  currentAlias(db: Db, sessionID: string, authorization: AliasAuthorization, observePermission: ObservePermission) {
    const state = this
    return Effect.gen(function* () {
      const current = yield* observePermission()
      if (authorization.grant === "policy" ? current !== "allow" :
        authorization.grant !== "explicit" || current !== "allow" && current !== "ask") return false
      const currentProof = yield* db.transaction((tx) => Effect.gen(function* () {
        const budget = capacity()
        for (const child of authorization.children) yield* Host.recheckTaskChild(tx, child.identity, child.causal, budget)
        return isDeepStrictEqual(yield* Host.fence(tx, sessionID), authorization.fence)
      })).pipe(Effect.catchTag("SqlError", Effect.die), Effect.catch(() => Effect.succeed(false)))
      return currentProof && state.currentRecall() === authorization.token
    })
  }
}
