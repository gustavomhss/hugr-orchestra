import type { LLMEvent } from "@orchestra/llm"
import { Effect, Semaphore } from "effect"
import type { Database } from "../../database/database"
import type { EventV2 } from "../../event"
import { SessionRecovery } from "../recovery"
import type { createLLMEventPublisher } from "./publish-llm-event"

/** Tool publication and its receipt share one commit. Streaming fragments keep their existing live-only path. */
export const createJournalPublisher = (input: {
  readonly db: Database.Interface["db"]
  readonly events: EventV2.Interface
  readonly attempt: SessionRecovery.Handle
  readonly publisher: ReturnType<typeof createLLMEventPublisher>
  readonly hosted: boolean
  readonly snapshotReady: Effect.Effect<string | undefined>
}) => {
  const withPublication = Semaphore.makeUnsafe(1).withPermit
  const publish = (event: LLMEvent, outputPaths: ReadonlyArray<string> = [], receipt = true) =>
    withPublication(Effect.gen(function* () {
      if (event.type !== "tool-call" && event.type !== "tool-result" && event.type !== "tool-error")
        return yield* input.publisher.publish(event, outputPaths)
      // Never wait on a snapshot's independent fiber while holding a SQL write transaction.
      if (event.type === "tool-call") yield* input.snapshotReady
      yield* input.events.transact(Effect.gen(function* () {
        yield* input.publisher.publish(event, outputPaths)
        if (event.type === "tool-call") yield* SessionRecovery.tool(input.db, input.attempt, {
          callID: event.id, name: event.name,
          executor: event.providerMetadata?.orchestra?.executor === "orchestra" ? "orchestra"
            : event.providerExecuted ? input.hosted ? "host" : "provider" : "orchestra",
          assistantMessageID: yield* input.publisher.assistantMessageID(event.id),
        })
        if (event.type === "tool-result" && receipt)
          yield* SessionRecovery.settleTool(input.db, input.attempt, event.id, event.result.type === "error" ? "failed" : "succeeded")
        if (event.type === "tool-error" && receipt)
          yield* SessionRecovery.settleTool(input.db, input.attempt, event.id, "failed")
      }))
    }))
  return { publish, withPublication }
}
