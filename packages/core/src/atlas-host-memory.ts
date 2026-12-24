import { createNativeMemory } from "@orchestra/atlas-boundary/native-memory"
import { readAttempt } from "@orchestra/atlas-boundary/record-log"
import { contextFileProofs, readContext, readContextChunk } from "@orchestra/atlas-boundary/context"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostPrepareInput, AtlasHostOrigin } from "@orchestra/schema/atlas-host"
import { SessionID } from "@orchestra/schema/session-id"
import { Cause, Effect, Option, Schema } from "effect"
import { AgentV2 } from "./agent"
import { PermissionV2 } from "./permission"
import { RivetAtlas } from "./rivet-atlas"
import type { SessionV2 } from "./session"

type Input = Extract<AtlasHostPrepareInput, { readonly kind: "resume" }>
type Origin = typeof AtlasHostOrigin.Type
export type MemoryPrepared = { readonly state: "ready"; readonly origin: Origin; readonly memoryManifestId: string;
  readonly prompt: string; readonly revalidate?: Effect.Effect<boolean> }
export type Blocked = { readonly state: "blocked"; readonly reason: string; readonly details: readonly string[] }

/** Explicit host-only capability. Neither a prepared preview nor model input
 * can supply these callbacks. The server binds the canonical DB and current
 * project Location; absent authority never opens an origin archive. */
export interface OriginAuthority {
  readonly current: (grant: RivetAtlas.Grant) => Effect.Effect<boolean>
  readonly checkpoint: (grant: RivetAtlas.Grant, messageId: string, callId: string) => Effect.Effect<boolean>
  readonly history: (grant: RivetAtlas.Grant) => Effect.Effect<RivetAtlas.OriginHistory | undefined>
  readonly committed: (grant: RivetAtlas.Grant, files: readonly RivetAtlas.FileProof[]) => Effect.Effect<boolean>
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

function currentOrigin(services: MemoryServices, binding: Pick<Binding, "root" | "projectId">, grant: RivetAtlas.Grant) {
  return Effect.gen(function* () {
    if (!services.origin || !services.sessions.getPermission || !services.agents || !RivetAtlas.granted(grant) ||
      !(yield* services.origin.current(grant))) return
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
      !(yield* services.origin.current(grant)) || !RivetAtlas.granted(grant)) return
    return { source, prior }
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))
}

function canonicalChunk(session: string, chunk: NonNullable<ReturnType<typeof readContextChunk>>): boolean {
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
  // Project/seat binding is supplied by the host. No resolver is allowed to guess a different seat or task.
  const opened = yield* Effect.try({ try: () => {
    const memory = createNativeMemory({
      storage: { projectID: binding.projectId, root: binding.root },
      source: { worktree: binding.root, revision: binding.revision },
      memoryOwner: input.member,
      execution: { actor: { memberId: input.member, projectId: binding.projectId, sessionId: "atlas-ui-preview" }, executionSessionID: "atlas-ui-preview" },
      unit: { kind: "task", id: input.taskId },
    })
    return { memory, recall: memory.recall({ kind: "task", taskId: input.taskId }) }
  }, catch: () => "memory-store-unavailable" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  if (!opened) return blocked("memory-store-unavailable")
  if (opened.recall.store !== "complete") return blocked(`memory-store-${opened.recall.store}`)
  if (input.mode === "current-memory") {
    if (opened.recall.records.length === 0) return blocked("current-memory-empty")
    const material = { projectId: binding.projectId, member: input.member, taskId: input.taskId,
      records: opened.recall.records, refs: opened.recall.refs }
    return { state: "ready" as const, memoryManifestId: readDigest(material),
      origin: { taskId: input.taskId, member: input.member, attempt: null, previousSessionId: null, eventId: null, contentHash: null, contextRefs: [] },
      prompt: `Start a new run using the explicitly selected current memory of task ${input.taskId}. This is not a replay of an historical checkpoint.\n${JSON.stringify(material, null, 2)}` }
  }
  if (!input.eventId) return blocked("checkpoint-event-required")
  const selected = opened.recall.refs.filter((ref) => ref.eventId === input.eventId)
  if (selected.length !== 1) return blocked(selected.length ? "checkpoint-event-ambiguous" : "checkpoint-event-unavailable")
  const reference = selected[0]!
  const fold = yield* Effect.try({ try: () => opened.memory.resolveFold({ kind: "task", id: input.taskId }, reference), catch: () => "fold-unavailable" })
    .pipe(Effect.catch(() => Effect.succeed(undefined)))
  if (!fold || !fold.ok) return blocked(fold && !fold.ok ? fold.refusal : "fold-unavailable")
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
        messageId: message.id, callId: part.id,
      }] : []) : [])
    .filter((candidate) => {
      if (Option.isNone(candidate.receipt)) return false
      const receipt = candidate.receipt.value
      const entry = candidate.input.entry
      return receipt.reconciled !== true && receipt.binding.projectID === binding.projectId &&
        receipt.binding.memoryOwner === input.member && receipt.binding.sessionID === sessionID &&
        receipt.binding.root === authority.prior.location.directory && receipt.binding.callID === candidate.callId &&
        receipt.binding.assistantMessageID === candidate.messageId &&
        receipt.ref.eventId === reference.eventId && receipt.ref.contentHash === reference.contentHash &&
        typeof entry === "object" && entry !== null && "taskId" in entry && entry.taskId === input.taskId
    })
  const receipts = matchingReceipts(history.checkpoints)
  if (receipts.length !== 1) return blocked(receipts.length ? "checkpoint-origin-ambiguous" : "checkpoint-origin-not-proven")
  const checkpoint = receipts[0]!
  if (!(yield* port.checkpoint(grant, checkpoint.messageId, checkpoint.callId))) return blocked("checkpoint-origin-not-proven")
  const messageIds = history.headers.map((header) => header.id)
  const historyDigest = readDigest(history.headers)
  const loadArchive = () => Effect.try({ try: () => {
    const archive = readContext(binding.root, grant.member, grant.sessionId)
    if (archive.rejected > 0 || archive.seat !== grant.member || archive.references.length === 0 ||
      archive.references.length > RivetAtlas.MAX_REFERENCES) return undefined
    const boundary = messageIds.indexOf(checkpoint.messageId)
    if (boundary < 0 || archive.references.some((ref) => messageIds.indexOf(ref.first) < 0 ||
        messageIds.indexOf(ref.last) < messageIds.indexOf(ref.first))) return undefined
    const references = archive.references.filter((ref) => messageIds.indexOf(ref.last) <= boundary)
    if (!references.length || references.some((ref) => ref.bytes > RivetAtlas.MAX_CHUNK_BYTES) ||
      references.reduce((sum, ref) => sum + ref.bytes, 0) > RivetAtlas.MAX_BYTES) return undefined
    const chunks = references.map((ref) => {
      const chunk = readContextChunk(binding.root, grant.member, grant.sessionId, ref.id)
      if (!chunk || readDigest(chunk.reference) !== readDigest(ref) || !canonicalChunk(grant.sessionId, chunk) ||
        history.headers[messageIds.indexOf(ref.first)]?.type !== "assistant") return undefined
      return chunk
    })
    if (chunks.some((chunk) => chunk === undefined)) return undefined
    const files = contextFileProofs(binding.root, grant.member, grant.sessionId, references.map((ref) => ref.id))
    if (!files || files.length !== references.length + 1 ||
      readDigest(readContext(binding.root, grant.member, grant.sessionId)) !== readDigest(archive)) return undefined
    return { chunks: chunks.filter((chunk): chunk is NonNullable<typeof chunk> => chunk !== undefined),
      logDigest: readDigest(archive), files }
  }, catch: () => "origin-context-unavailable" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  const archived = yield* loadArchive()
  if (!archived || !(yield* port.committed(grant, archived.files))) return blocked("origin-context-unavailable")
  const checkpointDigest = readDigest({ receipt: Option.getOrUndefined(checkpoint.receipt), input: checkpoint.input,
    messageId: checkpoint.messageId, callId: checkpoint.callId })
  const attemptDigest = readDigest(attempt)
  const foldDigest = readDigest({ record: fold.record, fold: fold.fold })
  const archiveDigest = readDigest(archived)
  const sameOrigin = (fresh: Effect.Success<ReturnType<typeof currentOrigin>>) => fresh !== undefined &&
    fresh.prior.location.directory === authority.prior.location.directory &&
    fresh.prior.location.workspaceID === authority.prior.location.workspaceID &&
    fresh.prior.model?.providerID === authority.prior.model?.providerID && fresh.prior.model?.id === authority.prior.model?.id
  // Private, in-process only. This exact checkpoint/attempt/material witness
  // survives compose's later awaited snapshot/rules and storage calls, but
  // is never itself persisted or supplied by a preview or a model.
  const revalidate = Effect.gen(function* () {
    if (!sameOrigin(yield* currentOrigin(services, binding, grant))) return false
    const freshHistory = yield* port.history(grant)
    if (!coherentHistory(freshHistory) || readDigest(freshHistory.headers) !== historyDigest) return false
    const selectedReceipt = matchingReceipts(freshHistory.checkpoints)
    if (selectedReceipt.length !== 1 || readDigest({
      receipt: Option.getOrUndefined(selectedReceipt[0]!.receipt), input: selectedReceipt[0]!.input,
      messageId: selectedReceipt[0]!.messageId, callId: selectedReceipt[0]!.callId,
    }) !== checkpointDigest || !(yield* port.checkpoint(grant, checkpoint.messageId, checkpoint.callId))) return false
    const freshAttempt = yield* loadAttempt()
    if (!freshAttempt || readDigest(freshAttempt) !== attemptDigest) return false
    const recall = opened.memory.recall({ kind: "task", taskId: input.taskId })
    if (recall.store !== "complete" || recall.refs.filter((ref) => ref.eventId === reference.eventId &&
      ref.contentHash === reference.contentHash).length !== 1) return false
    const freshFold = opened.memory.resolveFold({ kind: "task", id: input.taskId }, reference)
    if (!freshFold.ok || readDigest({ record: freshFold.record, fold: freshFold.fold }) !== foldDigest) return false
    const freshArchive = yield* loadArchive()
    if (!freshArchive || readDigest(freshArchive) !== archiveDigest ||
      !(yield* port.committed(grant, freshArchive.files))) return false
    return sameOrigin(yield* currentOrigin(services, binding, grant)) &&
      (yield* port.checkpoint(grant, checkpoint.messageId, checkpoint.callId)) && RivetAtlas.granted(grant)
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))
  if (!(yield* revalidate)) return blocked("origin-authority-changed")
  const origin: Origin = { taskId: input.taskId, member: input.member, attempt: attempt.n,
    previousSessionId: attempt.metering.session, eventId: reference.eventId, contentHash: reference.contentHash,
    contextRefs: archived.chunks.map((chunk) => chunk.reference.id) }
  const material = { projectId: binding.projectId, origin, record: fold.record, fold: fold.fold, context: archived.chunks }
  return { state: "ready" as const, origin, memoryManifestId: readDigest(material), revalidate,
    prompt: `Resume task ${input.taskId} from the explicitly selected checkpoint, attempt ${attempt.n}. Use the historical memory below with current governance. Prior model calls are not replayed.\n${JSON.stringify(material, null, 2)}` }
})

function blocked(reason: string, details: readonly string[] = []): Blocked {
  return { state: "blocked", reason, details }
}
