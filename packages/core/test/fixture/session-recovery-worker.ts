import { Cause, Effect, Exit } from "effect"
import { appendFile } from "node:fs/promises"
import { LLMEvent } from "@orchestra/llm"
import { Database } from "../../src/database/database"
import { EventV2 } from "../../src/event"
import { AgentV2 } from "../../src/agent"
import { ModelV2 } from "../../src/model"
import { ProviderV2 } from "../../src/provider"
import { SessionInput } from "../../src/session/input"
import { SessionMessage } from "../../src/session/message"
import { Prompt } from "../../src/session/prompt"
import { SessionRecovery } from "../../src/session/recovery"
import { createLLMEventPublisher } from "../../src/session/runner/publish-llm-event"
import { createJournalPublisher } from "../../src/session/runner/journal-publisher"
import { layer, seed, sessionID } from "./session-recovery"

const file = process.argv[2]!
const phase = process.argv[3]!
const pause = (boundary: string) => Effect.acquireUseRelease(Effect.sync(() => setInterval(() => {}, 1000)),
  () => Effect.sync(() => process.stdout.write(`recovery-boundary:${boundary}\n`)).pipe(Effect.andThen(Effect.never)),
  (timer) => Effect.sync(() => clearInterval(timer)))

const result = await Effect.runPromiseExit(Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  if (phase === "inspect") {
    const safe = yield* SessionRecovery.recover(database.db)
    console.log(`recovery-result:${JSON.stringify({ safe, status: yield* SessionRecovery.status(database.db, sessionID) })}`)
    return
  }
  if (phase === "owner") return yield* pause(phase)
  yield* SessionInput.admit(database.db, events, { id: SessionMessage.ID.make("msg_crash_input"), sessionID,
    prompt: Prompt.make({ text: "Perform a recorded operation" }), delivery: "steer" }, undefined, phase !== "admit-only")
  if (phase === "admitted" || phase === "admit-only") return yield* pause(phase)
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 5)
  yield* events.transact(SessionInput.promoteSteers(database.db, events, sessionID, 999).pipe(
    Effect.andThen(SessionRecovery.step(database.db, attempt, 1))))
  if (phase === "prepared") return yield* pause(phase)
  yield* SessionRecovery.dispatch(database.db, attempt)
  if (phase === "dispatched") return yield* pause(phase)
  const publisher = createLLMEventPublisher(events, { sessionID, agent: AgentV2.defaultID,
    model: { id: ModelV2.ID.make("fault-test"), providerID: ProviderV2.ID.make("fault-test") } })
  const journal = createJournalPublisher({ db: database.db, events, attempt, publisher, hosted: false, snapshotReady: Effect.succeed(undefined) })
  yield* journal.publish(LLMEvent.toolCall({ id: "external-effect", name: "write", input: { file: "test-marker" } }))
  yield* Effect.promise(() => appendFile(`${file}.effect`, "executed-once\n"))
  if (phase === "tool-effect") return yield* pause(phase)
  yield* journal.publish(LLMEvent.toolResult({ id: "external-effect", name: "write", result: { type: "text", value: "written" } }))
  yield* SessionRecovery.finish(database.db, attempt, Exit.succeed({ type: "provider-turn" as const, step: 1, needsContinuation: true }))
  return yield* pause("settled")
}).pipe(Effect.provide(layer(file)), Effect.scoped))
if (Exit.isFailure(result)) {
  console.error(`recovery-worker-error:${Cause.pretty(result.cause)}`)
  process.exitCode = 2
}
