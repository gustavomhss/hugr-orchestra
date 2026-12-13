import { expect, test } from "bun:test"
import { constants } from "node:fs"
import { appendFile, copyFile } from "node:fs/promises"
import { join } from "node:path"
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, type LLMRequest } from "@orchestra/llm"
import { Database } from "../src/database/database"
import { DatabaseMigration } from "../src/database/migration"
import { SessionV2 } from "../src/session"
import { SessionExecutionFence } from "../src/session/execution/fence"
import { SessionMessage } from "../src/session/message"
import { Prompt } from "../src/session/prompt"
import { SessionRecovery } from "../src/session/recovery"
import { SessionRecoveryControl } from "../src/session/recovery-control"
import { SessionRunnerModel } from "../src/session/runner/model"
import { SkillGuidance } from "../src/skill/guidance"
import { SystemContext } from "../src/system-context"
import { ToolRegistry } from "../src/tool/registry"
import { Tool } from "../src/tool/tool"
import { snapshots } from "./fixture/migration-safety"
import { tmpdir } from "./fixture/tmpdir"
import { Harness, sessionID } from "./session-runner-harness"

test("a verified backup holds an interrupted write through review, explicit resume and reopen", async () => {
  await using tmp = await tmpdir()
  const source = join(tmp.path, "source.db")
  const restored = join(tmp.path, "restored.db")
  const marker = join(tmp.path, "receipts.txt")
  const written = Deferred.makeUnsafe<void>()
  const providerDone = Deferred.makeUnsafe<void>()
  const requests: LLMRequest[] = []
  const original = { sessionID, id: SessionMessage.ID.create(), prompt: Prompt.make({ text: "Record one receipt" }) }
  const followup = { sessionID, id: SessionMessage.ID.create(), prompt: Prompt.make({ text: "Report progress only" }) }

  const open = (file: string) => Harness.layer({
    directory: tmp.path,
    nodes: [SessionExecutionFence.node, SessionRecoveryControl.node],
    replacements: [[Database.node, Database.layerFromPath(file)]],
    models: SessionRunnerModel.layerWith(() => Effect.succeed(Harness.recoveryModel)),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
      prepare: () => Effect.die("unused"),
      generate: () => Effect.die("unused"),
      stream: (request) => Stream.unwrap(Effect.sync(() => {
        requests.push(request)
        if (requests.length === 1) return Stream.concat(
          Stream.make(
            LLMEvent.stepStart({ index: 0 }),
            LLMEvent.toolCall({ id: "receipt", name: "echo", input: { text: "once" } }),
            LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
            LLMEvent.finish({ reason: "tool-calls" }),
          ),
          Stream.fromEffect(Deferred.succeed(providerDone, undefined)).pipe(Stream.drain),
        )
        return Stream.fromIterable(Harness.fragmentFixture("text", "answer", ["Recorded"]).completeEvents)
      })),
    })),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      echo: Tool.make({
        description: "Append a receipt",
        input: Schema.Struct({ text: Schema.String }),
        output: Schema.Struct({ text: Schema.String }),
        execute: (input) => Effect.gen(function* () {
          yield* Effect.promise(() => appendFile(marker, input.text + "\n"))
          yield* Deferred.succeed(written, undefined)
          // A second invocation must leave observable evidence even after the original scope has closed.
          if (file === source) yield* Effect.never
          return input
        }),
        toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
      }),
    }))),
  })

  const captured = await Effect.runPromise(Effect.gen(function* () {
    yield* Harness.setupAt(tmp.path)
    const database = yield* Database.Service
    const sessions = yield* SessionV2.Service
    yield* sessions.prompt({ ...original, resume: false })
    const run = yield* sessions.resume(sessionID).pipe(Effect.exit, Effect.forkChild)
    yield* Effect.all([Deferred.await(written), Deferred.await(providerDone)]).pipe(Effect.timeout("10 seconds"))
    yield* sessions.prompt({ ...followup, resume: false })
    const transcript = yield* sessions.context(sessionID)
    expect(transcript).toMatchObject([
      { type: "user", id: original.id, text: original.prompt.text },
      { type: "assistant", content: [{ type: "tool", id: "receipt", state: { status: "running" } }] },
    ])
    // Capture the write after its external effect but before the tool can report success.
    yield* DatabaseMigration.applyOnly(database.db, [{
      id: "test_after_receipt",
      up: (tx) => tx.run("UPDATE session SET title = 'After backup'").pipe(Effect.asVoid),
    }])
    yield* sessions.interrupt(sessionID)
    const stopped = yield* Fiber.join(run)
    expect(Exit.isFailure(stopped) && Cause.hasInterruptsOnly(stopped.cause)).toBe(true)
    expect(yield* sessions.active).toEqual(new Set())
    expect((yield* sessions.get(sessionID)).title).toBe("After backup")
    return transcript
  }).pipe(Effect.provide(open(source)), Effect.scoped))

  const names = await snapshots(source)
  expect(names).toHaveLength(1)
  await Effect.runPromise(DatabaseMigration.verifyBackup(source, names[0]!))
  await copyFile(join(tmp.path, names[0]!), restored, constants.COPYFILE_EXCL)
  expect(await Bun.file(marker).text()).toBe("once\n")

  const completed = await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const sessions = yield* SessionV2.Service
    const control = yield* SessionRecoveryControl.Service
    expect(yield* SessionRecovery.recover(database.db)).toEqual([])
    expect(yield* sessions.get(sessionID)).toMatchObject({ id: sessionID, title: "test", location: { directory: tmp.path } })
    expect(yield* sessions.context(sessionID)).toEqual(captured)
    const held = yield* control.get(sessionID)
    expect(held).toMatchObject({ state: "held", attempt: {
      reason: "tool-outcome-unknown",
      tools: [{ callID: "receipt", name: "echo", outcome: "unknown", executor: "orchestra" }],
    } })
    expect(yield* sessions.resume(sessionID).pipe(Effect.flip)).toBeInstanceOf(SessionRecovery.RequiredError)
    expect(requests).toHaveLength(1)
    const review = yield* control.reconcile(sessionID, {
      attemptID: held.attempt!.id,
      action: "stop",
      note: "Checked the receipt file",
      tools: [{ callID: "receipt", outcome: "succeeded", evidence: "One line in receipts.txt" }],
    })
    expect(review).toMatchObject({ state: "idle", wakePending: false })
    expect(yield* SessionRecovery.recover(database.db)).toEqual([])
    expect(requests).toHaveLength(1)
    yield* sessions.resume(sessionID)
    expect(requests).toHaveLength(2)
    const history = JSON.stringify(requests[1]?.messages)
    expect(history).toContain(original.prompt.text)
    expect(history).toContain("One line in receipts.txt")
    expect(history).toContain(followup.prompt.text)
    const transcript = yield* sessions.context(sessionID)
    expect(transcript.filter((message) => message.type === "user").map((message) => message.id)).toEqual([
      original.id, followup.id,
    ])
    expect(transcript.at(-1)).toMatchObject({ type: "assistant", content: [{ type: "text", text: "Recorded" }] })
    return transcript
  }).pipe(Effect.provide(open(restored)), Effect.scoped))

  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const sessions = yield* SessionV2.Service
    const control = yield* SessionRecoveryControl.Service
    yield* sessions.prompt(original)
    yield* sessions.wait(sessionID)
    expect(yield* SessionRecovery.recover(database.db)).toEqual([])
    expect(yield* sessions.context(sessionID)).toEqual(completed)
    expect(yield* control.get(sessionID)).toMatchObject({ state: "idle", review: {
      resolution: "stop", tools: [{ callID: "receipt", outcome: "succeeded", source: "operator" }],
    } })
  }).pipe(Effect.provide(open(restored)), Effect.scoped))
  expect(requests).toHaveLength(2)
  expect(await Bun.file(marker).text()).toBe("once\n")
  await Effect.runPromise(DatabaseMigration.verifyBackup(source, names[0]!))
}, 30_000)
