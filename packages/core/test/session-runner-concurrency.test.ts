import { describe, expect } from "bun:test"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { Deferred, Effect, Fiber } from "effect"
import { SessionRunnerFixture } from "./session-runner-fixture"
import { insertSession, otherSessionID, sessionID } from "./session-runner-harness"

const runnerFixture = SessionRunnerFixture.create()
const { requests, it, setup, providerUnavailable, userTexts } = runnerFixture

describe("SessionRunnerLLM", () => {
  it.effect("runs steering input accepted while the active provider turn fails", () =>
    Effect.gen(function* () {
      yield* setup
      const session = yield* SessionV2.Service
      yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "Start working" }), resume: false })

      requests.length = 0
      runnerFixture.responses = undefined
      runnerFixture.response = []
      const failure = providerUnavailable()
      const firstGate = yield* Deferred.make<void>(), firstStarted = yield* Deferred.make<void>()
      const nextGate = yield* Deferred.make<void>(), nextStarted = yield* Deferred.make<void>()
      runnerFixture.streamFailure = failure
      runnerFixture.streamGate = firstGate
      runnerFixture.streamStarted = firstStarted

      const first = yield* session.resume(sessionID).pipe(Effect.forkChild)
      yield* Effect.gen(function* () {
        yield* Deferred.await(firstStarted)
        yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "Recover with this" }) })
        // The first stream already captured its failure and gate. Install
        // the distinct next provider barrier before releasing it, without
        // issuing another wake or resume from the fixture.
        runnerFixture.streamFailure = undefined
        runnerFixture.streamGate = nextGate
        runnerFixture.streamStarted = nextStarted
        yield* Deferred.succeed(firstGate, undefined)
        expect(yield* Fiber.join(first).pipe(Effect.flip)).toBe(failure)
        yield* Deferred.await(nextStarted)

        expect(requests).toHaveLength(2)
        expect(userTexts(requests[1]!)).toEqual(["Start working", "Recover with this"])
        yield* Deferred.succeed(nextGate, undefined)
        yield* session.wait(sessionID)
        expect(requests).toHaveLength(2)
      }).pipe(Effect.ensuring(Effect.gen(function* () {
        yield* Deferred.succeed(firstGate, undefined)
        yield* Deferred.succeed(nextGate, undefined)
        runnerFixture.streamFailure = undefined
        runnerFixture.streamGate = undefined
        runnerFixture.streamStarted = undefined
      })))
    }),
  )

  it.effect("runs different sessions concurrently", () =>
    Effect.gen(function* () {
      yield* setup
      yield* insertSession(otherSessionID)
      const session = yield* SessionV2.Service
      yield* session.prompt({ sessionID, prompt: Prompt.make({ text: "Run first" }), resume: false })
      yield* session.prompt({ sessionID: otherSessionID, prompt: Prompt.make({ text: "Run second" }), resume: false })

      requests.length = 0
      runnerFixture.responses = undefined
      runnerFixture.response = []
      const gate = yield* Deferred.make<void>()
      const firstStarted = yield* Deferred.make<void>(), secondStarted = yield* Deferred.make<void>()
      runnerFixture.streamGate = gate
      runnerFixture.streamStarted = firstStarted

      const first = yield* session.resume(sessionID).pipe(Effect.forkChild)
      yield* Effect.gen(function* () {
        yield* Deferred.await(firstStarted)
        runnerFixture.streamStarted = secondStarted
        const second = yield* session.resume(otherSessionID).pipe(Effect.forkChild)
        // Both actual provider streams must enter before either is released.
        // A serialized runner cannot reach this barrier.
        yield* Deferred.await(secondStarted)
        expect(yield* Deferred.isDone(gate)).toBe(false)
        expect(requests).toHaveLength(2)
        expect(requests.map((request) => request.providerOptions?.openai?.promptCacheKey)).toEqual([
          sessionID,
          otherSessionID,
        ])
        yield* Deferred.succeed(gate, undefined)
        yield* Fiber.join(first)
        yield* Fiber.join(second)
        expect(requests).toHaveLength(2)
      }).pipe(Effect.ensuring(Effect.gen(function* () {
        yield* Deferred.succeed(gate, undefined)
        runnerFixture.streamGate = undefined
        runnerFixture.streamStarted = undefined
      })))
    }),
  )
})
