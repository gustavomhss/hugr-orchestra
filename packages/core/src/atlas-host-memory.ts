import { createNativeMemory, readNativeTaskFold } from "@orchestra/atlas-boundary/native-memory"
import { isDeepStrictEqual } from "node:util"
import { readAttempt } from "@orchestra/atlas-boundary/record-log"
import { readContextSelection, type ContextChunk } from "@orchestra/atlas-boundary/context"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostPrepareInput, AtlasHostOrigin } from "@orchestra/schema/atlas-host"
import type { Model } from "@orchestra/schema/model"
import { SessionID } from "@orchestra/schema/session-id"
import { Cause, Effect, Option, Schema } from "effect"
import { AgentV2 } from "./agent"
import { PermissionV2 } from "./permission"
import { RivetAtlas } from "./rivet-atlas"
import type { SessionV2 } from "./session"

type Input = Extract<AtlasHostPrepareInput, { readonly kind: "resume" }>
type Origin = typeof AtlasHostOrigin.Type
export type MemoryPrepared = { readonly state: "ready"; readonly origin: Origin; readonly memoryManifestId: string;
  readonly prompt: string; readonly revalidate?: Effect.Effect<boolean>; readonly originModel?: Model.Ref }
export type Blocked = { readonly state: "blocked"; readonly reason: string; readonly details: readonly string[] }

/** Explicit host-only capability. Neither a prepared preview nor model input
 * can supply these callbacks. The server binds the canonical DB and current
 * project Location; absent authority never opens an origin archive. */
export interface OriginAuthority {
  readonly current: (grant: RivetAtlas.Grant, expected?: RivetAtlas.OriginBinding) => Effect.Effect<boolean>
  readonly checkpoint: (grant: RivetAtlas.Grant, messageId: string, callId: string) => Effect.Effect<boolean>
  readonly history: (grant: RivetAtlas.Grant) => Effect.Effect<RivetAtlas.OriginHistory | undefined>
  readonly committed: (grant: RivetAtlas.Grant, files: readonly RivetAtlas.FileProof[], checkpoint: RivetAtlas.CheckpointWitness) => Effect.Effect<RivetAtlas.OriginBinding | undefined>
  readonly source: (grant: RivetAtlas.Grant) => Effect.Effect<{ readonly root: string; readonly agent: AgentV2.Info } | undefined>
}
type MemoryServices = {
  readonly sessions: Pick<SessionV2.Interface, "get" | "messages"> & Partial<Pick<SessionV2.Interface, "getPermission">>
  readonly agents?: Pick<AgentV2.Interface, "get">
  readonly origin?: OriginAuthority
}
type Binding = { readonly root: string; readonly projectId: string; readonly revision: string }
const configuredRecall = (agent: AgentV2.Info | undefined, member: string): agent is AgentV2.Info =>
  agent?.id === member && agent.native === true && !agent.hidden && (!agent.engine || agent.engine === "orchestra") &&
  PermissionV2.evaluate("context_recall", "*", agent.permissions).effect === "allow"

function currentOrigin(services: MemoryServices, binding: Pick<Binding, "root" | "projectId">, grant: RivetAtlas.Grant, landed?: RivetAtlas.OriginBinding) {
  return Effect.gen(function* () {
    if (!services.origin || !services.sessions.getPermission || !services.agents || !RivetAtlas.granted(grant) ||
      !(yield* services.origin.current(grant, landed))) return
    const sessionID = SessionID.make(grant.sessionId)
    const prior = yield* services.sessions.get(sessionID)
    if (prior.id !== sessionID || prior.projectID !== binding.projectId || prior.agent !== grant.member) return
    const source = yield* services.origin.source(grant)
    const destination = yield* services.agents.get(AgentV2.ID.make(grant.member))
    if (!source || source.root !== binding.root || !configuredRecall(source.agent, grant.member) ||
      !configuredRecall(destination, grant.member)) return
    const stored = yield* services.sessions.getPermission(sessionID)
    const overrides = stored.map((rule) => ({ action: rule.permission, resource: rule.pattern, effect: rule.action }))
    // Both configured authorities must allow. Prior Session rules can only
    // narrow that result in this profile; a matching explicit deny wins.
    if (overrides.some((rule) => PermissionV2.evaluate("context_recall", "*", [rule]).effect === "deny") ||
      PermissionV2.evaluate("context_recall", "*", source.agent.permissions, overrides).effect !== "allow" ||
      PermissionV2.evaluate("context_recall", "*", destination.permissions, overrides).effect !== "allow" ||
      !(yield* services.origin.current(grant, landed)) || !RivetAtlas.granted(grant)) return
    return { source, prior }
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))
}

function canonicalChunk(session: string, chunk: ContextChunk): boolean {
  const ref = chunk.reference
  if (chunk.session !== session || ref.first !== ref.last || !/^msg[A-Za-z0-9_-]+(?![\s\S])/.test(ref.first)) return false
  const title = /^assistant message (msg[A-Za-z0-9_-]+) \(continuation ([1-9][0-9]*)\/([1-9][0-9]*)\)(?![\s\S])/.exec(ref.title)
  if (!title || title[1] !== ref.first || !Number.isSafeInteger(Number(title[2])) || !Number.isSafeInteger(Number(title[3])) ||
    Number(title[2]) > Number(title[3])) return false
  const prefix = [`# ${ref.title}`, "", `Session: ${session}`, `First source: ${ref.first}`,
    `Last source: ${ref.last}`, "Role: assistant", `Continuation: ${title[2]}/${title[3]}`, "Payload bytes: "].join("\n")
  if (!chunk.markdown.startsWith(prefix)) return false
  const tail = chunk.markdown.slice(prefix.length)
  const separator = tail.indexOf("\n\n")
  const length = separator < 0 ? "" : tail.slice(0, separator)
  if (!/^[1-9][0-9]{0,5}(?![\s\S])/.test(length)) return false
  const body = tail.slice(separator + 2)
  const fence = /^(`{3,})markdown\n/.exec(body)
  if (!fence) return false
  const end = `\n${fence[1]}\n`
  if (!body.endsWith(end)) return false
  const payload = body.slice(fence[0].length, -end.length)
  return !payload.includes(fence[1]!) && Buffer.byteLength(payload, "utf8") === Number(length)
}

const Receipt = Schema.Struct({
  schema: Schema.Literal("atlas-memory-receipt-v1"), op: Schema.Literal("emit"), outcome: Schema.Literal("admitted"),
  binding: Schema.Struct({ projectID: Schema.String, memoryOwner: Schema.String, sessionID: Schema.String,
    root: Schema.String, callID: Schema.String, assistantMessageID: Schema.String }),
  ref: Schema.Struct({ eventId: Schema.String, contentHash: Schema.String }),
  reconciled: Schema.optional(Schema.Boolean),
})

export const prepareMemory = Effect.fn("AtlasHost.prepareMemory")(function* (
  services: MemoryServices,
  binding: Binding,
  input: Input,
): Effect.fn.Return<MemoryPrepared | Blocked> {
  // Default-off origin mode must not read the memory store or archive at all
  // before the exact host grant and current task/permission proof.
  const grant = input.mode === "origin-bound" ? RivetAtlas.currentGrant() : undefined
  if (input.mode === "origin-bound" && process.platform === "win32") return blocked("origin-context-platform-unavailable")
  if (input.mode === "origin-bound" && !input.eventId) return blocked("checkpoint-event-required")
  if (input.mode === "origin-bound" && (!grant || grant.projectId !== binding.projectId || grant.taskId !== input.taskId ||
    grant.member !== input.member || (input.attempt !== undefined && input.attempt !== grant.attempt) ||
    (input.previousSessionId !== undefined && input.previousSessionId !== grant.sessionId)))
    return blocked("origin-grant-unavailable")
  const authority = grant ? yield* currentOrigin(services, binding, grant) : undefined
  if (grant && !authority) return blocked("origin-authority-unavailable")
  if (input.mode === "current-memory") {
    // The ordinary global Memory recall and provenance are intentionally
    // unchanged. Explicit origin resolution never consults this global store.
    const recall = yield* Effect.try({ try: () => createNativeMemory({
      storage: { projectID: binding.projectId, root: binding.root },
      source: { worktree: binding.root, revision: binding.revision },
      memoryOwner: input.member,
      execution: { actor: { memberId: input.member, projectId: binding.projectId, sessionId: "atlas-ui-preview" }, executionSessionID: "atlas-ui-preview" },
      unit: { kind: "task", id: input.taskId },
    }).recall({ kind: "task", taskId: input.taskId }),
      catch: () => "memory-store-unavailable" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!recall) return blocked("memory-store-unavailable")
    if (recall.store !== "complete") return blocked(`memory-store-${recall.store}`)
    if (recall.records.length === 0) return blocked("current-memory-empty")
    const material = { projectId: binding.projectId, member: input.member, taskId: input.taskId,
      records: recall.records, refs: recall.refs }
    return { state: "ready" as const, memoryManifestId: readDigest(material),
      origin: { taskId: input.taskId, member: input.member, attempt: null, previousSessionId: null, eventId: null, contentHash: null, contextRefs: [] },
      prompt: `Start a new run using the explicitly selected current memory of task ${input.taskId}. This is not a replay of an historical checkpoint.\n${JSON.stringify(material, null, 2)}` }
  }
  if (!input.eventId) return blocked("checkpoint-event-required")
  if (!grant || !authority || !services.origin) return blocked("origin-authority-unavailable")
  const port = services.origin
  // The host grant names the exact task attempt and source Session. No
  // search of other attempts or sessions, including same-seat lookalikes.
  const loadAttempt = () => Effect.try({ try: () => {
    const read = readAttempt(binding.root, input.taskId, grant.attempt)
    const entry = read.entry
    // Board records providerID in the metering field named "engine".
    // Native execution is proven separately by current agent and checkpoint
    // journal; provider/model metering must exactly name the prior Session.
    const model = authority.prior.model
    if (read.rejected > 0 || !entry || entry.n !== grant.attempt || entry.metering.seat !== grant.member ||
      entry.metering.session !== grant.sessionId || !model?.providerID || !model.id ||
      entry.metering.engine !== model.providerID || entry.metering.model !== model.id) return undefined
    return entry
  }, catch: () => "attempt-record-unavailable" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  const attempt = yield* loadAttempt()
  if (!attempt) return blocked("attempt-record-unavailable")
  const sessionID = SessionID.make(grant.sessionId)
  // Projected header-only history plus bounded canonical native checkpoint
  // assistant messages, supplied by the production DB proof. Do not read
  // the full source transcript or scan any other Session.
  const coherentHistory = (value: RivetAtlas.OriginHistory | undefined): value is RivetAtlas.OriginHistory =>
    value !== undefined && value.headers.length <= 1000 && value.checkpoints.length <= 64 &&
    new Set(value.headers.map((header) => header.id)).size === value.headers.length &&
    new Set(value.checkpoints.map((message) => message.id)).size === value.checkpoints.length &&
    value.checkpoints.every((message) => value.headers.some((header) => header.id === message.id && header.type === "assistant"))
  const history = yield* port.history(grant)
  if (!coherentHistory(history)) return blocked("checkpoint-origin-cannot-be-enumerated")
  const matchingReceipts = (list: RivetAtlas.OriginHistory["checkpoints"]) => list.flatMap((message) => message.type === "assistant" && message.agent === grant.member ?
    message.content.flatMap((part) =>
      part.type === "tool" && part.name === "atlas_memory_emit" && part.provider?.executed !== true &&
      part.state.status === "completed" ? [{
        receipt: Schema.decodeUnknownOption(Receipt)(part.state.structured.atlasMemory), input: part.state.input,
        messageId: message.id, callId: part.id, model: message.model,
      }] : []) : [])
    .filter((candidate) => {
      if (Option.isNone(candidate.receipt)) return false
      const receipt = candidate.receipt.value
      const entry = candidate.input.entry
      return receipt.reconciled !== true && receipt.binding.projectID === binding.projectId &&
        receipt.binding.memoryOwner === input.member && receipt.binding.sessionID === sessionID &&
        receipt.binding.root === authority.prior.location.directory && receipt.binding.callID === candidate.callId &&
        receipt.binding.assistantMessageID === candidate.messageId &&
        receipt.ref.eventId === input.eventId &&
        typeof entry === "object" && entry !== null && "taskId" in entry && entry.taskId === input.taskId
    })
  const receipts = matchingReceipts(history.checkpoints)
  if (receipts.length !== 1) return blocked(receipts.length ? "checkpoint-origin-ambiguous" : "checkpoint-origin-not-proven")
  const checkpoint = receipts[0]!
  const originModel = checkpoint.model
  // The canonical checkpoint may name a wire model that differs from the
  // prior Session's catalog alias. Without an exact proven mapping, refuse;
  // never infer a model identity or search the catalog for a lookalike.
  if (originModel.providerID !== authority.prior.model?.providerID || originModel.id !== authority.prior.model?.id ||
    Option.isNone(checkpoint.receipt) ||
    !(yield* port.checkpoint(grant, checkpoint.messageId, checkpoint.callId))) return blocked("checkpoint-origin-not-proven")
  const reference = checkpoint.receipt.value.ref
  // Only the proven native journal receipt selects the exact direct task
  // shard. The current task can accumulate other valid events; the selected
  // record and canonical receipt must still match exactly at every fence.
  const loadFold = () => readNativeTaskFold(binding.root, grant.member, grant.taskId, reference)
  const fold = loadFold()
  if (!fold.ok) return blocked(fold.refusal)
  if (!isDeepStrictEqual(fold.record.entry, checkpoint.input.entry)) return blocked("checkpoint-origin-not-proven")
  const messageIds = history.headers.map((header) => header.id)
  const historyDigest = readDigest(history.headers)
  // The local bounded archive acquisition is synchronous, including its final fence.
  const loadArchive = () => {
    try {
      const boundary = messageIds.indexOf(checkpoint.messageId)
      if (boundary < 0) return undefined
      const selected = readContextSelection(binding.root, grant.member, grant.sessionId, (refs) => {
        if (!refs.length || refs.length > RivetAtlas.MAX_REFERENCES ||
          refs.some((ref) => messageIds.indexOf(ref.first) < 0 || messageIds.indexOf(ref.last) < messageIds.indexOf(ref.first)))
          return undefined
        const references = refs.filter((ref) => messageIds.indexOf(ref.last) <= boundary)
        if (!references.length || references.some((ref) => ref.bytes > RivetAtlas.MAX_CHUNK_BYTES ||
          history.headers[messageIds.indexOf(ref.first)]?.type !== "assistant") ||
          references.reduce((sum, ref) => sum + ref.bytes, 0) > RivetAtlas.MAX_BYTES) return undefined
        return references.map((ref) => ref.id)
      })
      if (!selected || !selected.chunks.length || selected.files.length !== selected.chunks.length + 1 ||
        selected.chunks.some((chunk) => !canonicalChunk(grant.sessionId, chunk))) return undefined
      return { chunks: selected.chunks, logDigest: readDigest(selected.archive), files: selected.files }
    } catch { return undefined }
  }
  const archived = loadArchive()
  const witness: RivetAtlas.CheckpointWitness = { ref: reference, record: fold.record }
  const landed = archived ? yield* port.committed(grant, archived.files, witness) : undefined
  if (!archived || !landed) return blocked("origin-context-unavailable",
    ["The exact checkpoint and its retained context must already be committed in the marked Board bundle."])
  const checkpointDigest = readDigest({ receipt: Option.getOrUndefined(checkpoint.receipt), input: checkpoint.input,
    messageId: checkpoint.messageId, callId: checkpoint.callId, model: originModel })
  const attemptDigest = readDigest(attempt)
  const archiveDigest = readDigest(archived)
  const sameOrigin = (fresh: Effect.Success<ReturnType<typeof currentOrigin>>) => fresh !== undefined &&
    fresh.prior.location.directory === authority.prior.location.directory &&
    fresh.prior.location.workspaceID === authority.prior.location.workspaceID &&
    fresh.prior.model?.providerID === authority.prior.model?.providerID && fresh.prior.model?.id === authority.prior.model?.id
  // Private, in-process only. This exact checkpoint/attempt/material witness
  // survives compose's later awaited snapshot/rules and storage calls, but
  // is never itself persisted or supplied by a preview or a model.
  const revalidate = Effect.gen(function* () {
    if (!sameOrigin(yield* currentOrigin(services, binding, grant, landed))) return false
    const freshHistory = yield* port.history(grant)
    if (!coherentHistory(freshHistory) || readDigest(freshHistory.headers) !== historyDigest) return false
    const selectedReceipt = matchingReceipts(freshHistory.checkpoints)
    if (selectedReceipt.length !== 1 || !isDeepStrictEqual(selectedReceipt[0]!.model, originModel) ||
      !isDeepStrictEqual(selectedReceipt[0]!.input, checkpoint.input) || readDigest({
      receipt: Option.getOrUndefined(selectedReceipt[0]!.receipt), input: selectedReceipt[0]!.input,
      messageId: selectedReceipt[0]!.messageId, callId: selectedReceipt[0]!.callId, model: selectedReceipt[0]!.model,
    }) !== checkpointDigest || !(yield* port.checkpoint(grant, checkpoint.messageId, checkpoint.callId))) return false
    const freshAttempt = yield* loadAttempt()
    if (!freshAttempt || readDigest(freshAttempt) !== attemptDigest) return false
    const freshFold = loadFold()
    if (!freshFold.ok || !isDeepStrictEqual(freshFold.record, fold.record) ||
      !isDeepStrictEqual(freshFold.fold, fold.fold)) return false
    const freshArchive = loadArchive()
    if (!freshArchive || readDigest(freshArchive) !== archiveDigest ||
      !isDeepStrictEqual(yield* port.committed(grant, freshArchive.files, witness), landed)) return false
    if (!sameOrigin(yield* currentOrigin(services, binding, grant, landed)) ||
      !(yield* port.checkpoint(grant, checkpoint.messageId, checkpoint.callId)) ||
      !(yield* port.current(grant, landed))) return false
    // A valid later append is harmless. The selected current record must still
    // match the immutable marked witness after the last awaited Git/authority work.
    // No effect runs between the two final synchronous reads and the live grant check.
    const finalFold = loadFold()
    const finalArchive = loadArchive()
    return finalFold.ok && isDeepStrictEqual(finalFold.record, fold.record) &&
      isDeepStrictEqual(finalFold.fold, fold.fold) && finalArchive !== undefined &&
      readDigest(finalArchive) === archiveDigest && RivetAtlas.granted(grant)
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))
  if (!(yield* revalidate)) return blocked("origin-authority-changed")
  const origin: Origin = { taskId: input.taskId, member: input.member, attempt: attempt.n,
    previousSessionId: attempt.metering.session, eventId: reference.eventId, contentHash: reference.contentHash,
    contextRefs: archived.chunks.map((chunk) => chunk.reference.id) }
  const material = { projectId: binding.projectId, origin, record: fold.record, fold: fold.fold, context: archived.chunks }
  // The material digest is the historical prompt envelope's identity. The
  // model witness stays internal to the host's preparation, not this digest.
  return { state: "ready" as const, origin, originModel, memoryManifestId: readDigest(material), revalidate,
    prompt: `Resume task ${input.taskId} from the explicitly selected checkpoint, attempt ${attempt.n}. Use the historical memory below with current governance. Prior model calls are not replayed.\n${JSON.stringify(material, null, 2)}` }
})

function blocked(reason: string, details: readonly string[] = []): Blocked {
  return { state: "blocked", reason, details }
}
