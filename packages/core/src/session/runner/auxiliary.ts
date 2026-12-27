import { LLM, LLMEvent, type LLMClientShape, type Model } from "@orchestra/llm"
import { Effect, Stream } from "effect"
import { eq } from "drizzle-orm"
import type { Database } from "../../database/database"
import { AuxiliaryContext } from "../auxiliary-context"
import type { SessionCompaction } from "../compaction"
import { SessionHistory } from "../history"
import { SessionSchema } from "../schema"
import type { SessionSubagentModels } from "../subagent-models"
import type { Interface } from "./index"
import { SessionRunnerModel } from "./model"
import { toLLMMessages } from "./to-llm-message"
import { WorkingMemoryView } from "../working-memory-view"
import { WorkingMemoryTurn } from "./working-memory"
import { SessionContextEpochTable } from "../sql"

export function createAuxiliary(input: {
  getSession: (sessionID: SessionSchema.ID) => Effect.Effect<SessionSchema.Info, SessionSubagentModels.StorageError>
  db: Database.Interface["db"]
  llm: LLMClientShape
  models: SessionRunnerModel.Interface
  subagentModels: SessionSubagentModels.Interface
  compaction: SessionCompaction.Interface
  native?: (session: SessionSchema.Info, model: Model) => Effect.Effect<SessionCompaction.NativeMaintenance | undefined>
}): Pick<Interface, "compact" | "generate"> {
  const getSession = input.getSession
  const db = input.db
  const llm = input.llm
  const models = input.models
  const subagentModels = input.subagentModels
  const compaction = input.compaction
  const compact = Effect.fn("SessionRunner.compact")(function* (sessionID: SessionSchema.ID) {
    if (compaction.joinMaintenance && (yield* compaction.joinMaintenance(sessionID).pipe(
      Effect.onInterrupt(() => compaction.cancelMaintenance?.(sessionID) ?? Effect.void)))) return true
    const session = yield* getSession(sessionID)
    const marker = yield* WorkingMemoryView.classify(db, session.id).pipe(
      Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
    if (compaction.nativeMaintenance) {
      const model = yield* models.resolve(session)
      if (!input.native) return false
      const native = yield* input.native(session, model)
      if (!native) return false
      return yield* compaction.compact({ sessionID: session.id, entries: [], workingMemory: marker,
        model, native, request: LLM.request({ model, http: { headers: SessionRunnerModel.sessionHeaders(model, session.id, session.parentID) } }),
      })
    }
    if (marker.kind === "bound" || marker.kind === "inactive") return false
    const epoch = yield* db.select({ baselineSeq: SessionContextEpochTable.baseline_seq }).from(SessionContextEpochTable)
      .where(eq(SessionContextEpochTable.session_id, session.id)).get().pipe(Effect.orDie)
    const entries = yield* SessionHistory.entriesForRunner(db, session.id, epoch?.baselineSeq ?? Number.MIN_SAFE_INTEGER, marker)
    if (entries.length === 0) return false
    const model = yield* models.resolve(session)
    yield* WorkingMemoryTurn.assertOrdinary(db, session.id, marker)
    return yield* compaction.compact({
      sessionID: session.id,
      entries,
      workingMemory: marker,
      model,
      request: LLM.request({ model, http: { headers: SessionRunnerModel.sessionHeaders(model, session.id, session.parentID) } }),
    })
  })

  const generate = Effect.fn("SessionRunner.generate")(function* (input: {
    readonly sessionID: SessionSchema.ID
    readonly prompt: string
  }) {
    const session = yield* getSession(input.sessionID)
    const marker = yield* WorkingMemoryView.classify(db, session.id).pipe(
      Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
    if (marker.kind === "bound" || marker.kind === "inactive")
      return yield* Effect.die(new WorkingMemoryView.Refused("auxiliary route cannot consume typed memory"))
    const model = yield* models.resolve(session)
    yield* subagentModels.assert(session.id, SessionRunnerModel.reference(model))
    const history = yield* SessionHistory.load(db, session.id)
    const chunks: string[] = []
    const request = LLM.request({
      model,
      http: { headers: SessionRunnerModel.sessionHeaders(model, session.id, session.parentID) },
      messages: toLLMMessages(history, model),
      prompt: input.prompt,
    })
    yield* AuxiliaryContext.observe("generate", request)
    yield* WorkingMemoryTurn.assertOrdinary(db, session.id, marker)
    yield* llm.stream(request).pipe(
      Stream.runForEach((event) => {
        if (LLMEvent.is.providerError(event)) return Effect.die(new Error(event.message))
        if (LLMEvent.is.textDelta(event)) chunks.push(event.text)
        return Effect.void
      }),
    )
    return chunks.join("")
  })


  return { compact, generate }
}
