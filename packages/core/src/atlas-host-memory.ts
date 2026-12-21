import { createNativeMemory } from "@orchestra/atlas-boundary/native-memory"
import { attemptNumbers, readAttempt } from "@orchestra/atlas-boundary/record-log"
import { readContext, readContextChunk } from "@orchestra/atlas-boundary/context"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostPrepareInput, AtlasHostOrigin } from "@orchestra/schema/atlas-host"
import { SessionID } from "@orchestra/schema/session-id"
import { Effect, Option, Schema } from "effect"
import type { SessionV2 } from "./session"

type Input = Extract<AtlasHostPrepareInput, { readonly kind: "resume" }>
type Origin = typeof AtlasHostOrigin.Type
export type MemoryPrepared = { readonly state: "ready"; readonly origin: Origin; readonly memoryManifestId: string; readonly prompt: string }
export type Blocked = { readonly state: "blocked"; readonly reason: string; readonly details: readonly string[] }

const Receipt = Schema.Struct({
  schema: Schema.Literal("atlas-memory-receipt-v1"), op: Schema.Literal("emit"), outcome: Schema.Literal("admitted"),
  binding: Schema.Struct({ projectID: Schema.String, memoryOwner: Schema.String, sessionID: Schema.String,
    root: Schema.String, callID: Schema.String, assistantMessageID: Schema.String }),
  ref: Schema.Struct({ eventId: Schema.String, contentHash: Schema.String }),
  reconciled: Schema.optional(Schema.Boolean),
})

export const prepareMemory = Effect.fn("AtlasHost.prepareMemory")(function* (
  services: { readonly sessions: Pick<SessionV2.Interface, "get" | "messages"> },
  binding: { readonly root: string; readonly projectId: string; readonly revision: string },
  input: Input,
) {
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
  const attempts = yield* Effect.try({ try: () => {
    const numbers = input.attempt === undefined ? attemptNumbers(binding.root, input.taskId) : [input.attempt]
    if (numbers.length > 100) throw new Error("attempt-selection-required")
    const reads = numbers.map((n) => readAttempt(binding.root, input.taskId, n))
    if (reads.some((read) => read.rejected > 0)) throw new Error("attempt-record-partial")
    return reads
      .flatMap((read) => read.entry ? [read.entry] : [])
      .filter((entry) => entry.metering.seat === input.member &&
        (input.previousSessionId === undefined || entry.metering.session === input.previousSessionId))
  }, catch: () => "attempt-record-unavailable" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  if (!attempts?.length) return blocked("attempt-record-unavailable")
  const matches = yield* Effect.forEach(attempts, (attempt) => Effect.gen(function* () {
    const sessionID = SessionID.make(attempt.metering.session)
    const prior = yield* services.sessions.get(sessionID)
    if (prior.projectID !== binding.projectId || prior.agent !== input.member) return { unavailable: true as const }
    const messages = yield* services.sessions.messages({ sessionID, limit: 1001, order: "asc" })
    if (messages.length > 1000) return { unavailable: true as const }
    const receipts = messages.flatMap((message) => message.type === "assistant" ? message.content.flatMap((part) =>
      part.type === "tool" && part.name === "atlas_memory_emit" && part.state.status === "completed" ? [{
        receipt: Schema.decodeUnknownOption(Receipt)(part.state.structured.atlasMemory), input: part.state.input,
        messageId: message.id, callId: part.id,
      }] : []) : [])
      .filter((candidate) => {
        if (Option.isNone(candidate.receipt)) return false
        const receipt = candidate.receipt.value
        const entry = candidate.input.entry
        return receipt.reconciled !== true && receipt.binding.projectID === binding.projectId &&
          receipt.binding.memoryOwner === input.member && receipt.binding.sessionID === sessionID &&
          receipt.binding.root === binding.root && receipt.binding.callID === candidate.callId &&
          receipt.binding.assistantMessageID === candidate.messageId &&
          receipt.ref.eventId === reference.eventId && receipt.ref.contentHash === reference.contentHash &&
          typeof entry === "object" && entry !== null && "taskId" in entry && entry.taskId === input.taskId
      })
    if (receipts.length > 1) return { unavailable: true as const }
    return { unavailable: false as const, matches: receipts.map((receipt) => ({ attempt, messageId: receipt.messageId,
      messageIds: messages.map((message) => String(message.id)) })) }
  }).pipe(Effect.catch(() => Effect.succeed({ unavailable: true as const }))))
  if (matches.some((match) => match.unavailable)) return blocked("checkpoint-origin-cannot-be-enumerated")
  const found = matches.flatMap((match) => match.unavailable ? [] : match.matches)
  if (found.length !== 1) return blocked(found.length ? "checkpoint-origin-ambiguous" : "checkpoint-origin-not-proven")
  const selectedAttempt = found[0]!
  const attempt = selectedAttempt.attempt
  const archived = yield* Effect.try({ try: () => {
    const archive = readContext(binding.root, input.member, attempt.metering.session)
    if (archive.rejected > 0 || archive.seat !== input.member || archive.references.length === 0) return undefined
    const checkpoint = selectedAttempt.messageIds.indexOf(selectedAttempt.messageId)
    // An archive can acquire later chunks in the same session. Only ranges ending at the chosen checkpoint belong
    // to this historical origin. Unknown message boundaries are not evidence of a historical prefix.
    if (checkpoint < 0 || archive.references.some((ref) => selectedAttempt.messageIds.indexOf(ref.first) < 0 ||
        selectedAttempt.messageIds.indexOf(ref.last) < selectedAttempt.messageIds.indexOf(ref.first))) return undefined
    const references = archive.references.filter((ref) => selectedAttempt.messageIds.indexOf(ref.last) <= checkpoint)
    if (!references.length) return undefined
    const chunks = references.map((ref) => readContextChunk(binding.root, input.member, ref.id))
    if (chunks.some((chunk) => chunk === undefined || chunk.session !== attempt.metering.session)) return undefined
    return chunks.filter((chunk): chunk is NonNullable<typeof chunk> => chunk !== undefined)
  }, catch: () => "origin-context-unavailable" }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  if (!archived) return blocked("origin-context-unavailable")
  const origin: Origin = { taskId: input.taskId, member: input.member, attempt: attempt.n,
    previousSessionId: attempt.metering.session, eventId: reference.eventId, contentHash: reference.contentHash,
    contextRefs: archived.map((chunk) => chunk.reference.id) }
  const material = { projectId: binding.projectId, origin, record: fold.record, fold: fold.fold, context: archived }
  return { state: "ready" as const, origin, memoryManifestId: readDigest(material),
    prompt: `Resume task ${input.taskId} from the explicitly selected checkpoint, attempt ${attempt.n}. Use the historical memory below with current governance. Prior model calls are not replayed.\n${JSON.stringify(material, null, 2)}` }
})

function blocked(reason: string, details: readonly string[] = []): Blocked {
  return { state: "blocked", reason, details }
}
