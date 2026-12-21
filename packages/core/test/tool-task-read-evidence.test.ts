import { describe, expect } from "bun:test"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { EventV2 } from "@orchestra/core/event"
import { ProjectV2 } from "@orchestra/core/project"
import { SessionEvent } from "@orchestra/core/session/event"
import { ReadReferences } from "../src/tool/read-references"
import { testEffect } from "./lib/effect"
import { settleTool } from "./lib/tool"
import { directory, taskLayer, setup, record, result } from "./fixture/tool-task"

const it = testEffect(taskLayer(
  { directory, project: { id: ProjectV2.ID.global, directory } },
  (directory) => Effect.succeed({ id: ProjectV2.ID.global, directory }),
))

describe("Task's actual durable prompt and completed reply share only mentioned read references", () => {
  it.effect("shares a parent reference after prompt admission without injecting retained content", () => Effect.gen(function* () {
    const f = yield* setup
    const refs = yield* ReadReferences.Service
    const owned = yield* publish(refs, f.parent.id, "owned")
    const withheld = yield* publish(refs, f.parent.id, "withheld")
    const before = yield* refs.resolve(owned, f.parent.id)
    const response = result(yield* settleTool(f.registry, yield* record(f.parent.id, "handoff", { prompt: "Inspect " + owned })))
    expect((yield* refs.resolve(owned, response.sessionID)).operation).toEqual(before.operation)
    expect((yield* refs.resolve(owned, response.sessionID)).expiresAt).toBe(before.expiresAt)
    expect(Exit.isFailure(yield* refs.resolve(withheld, response.sessionID).pipe(Effect.exit))).toBe(true)
    expect(JSON.stringify(f.harness.requests)).toContain(owned)
    expect(JSON.stringify(f.harness.requests)).not.toContain("retained evidence owned")
  }))

  it.effect("returns a child's explicitly mentioned evidence to its parent", () => Effect.gen(function* () {
    const f = yield* setup
    const refs = yield* ReadReferences.Service
    const created = result(yield* settleTool(f.registry, yield* record(f.parent.id, "create")))
    const owned = yield* publish(refs, created.sessionID, "child")
    expect(Exit.isFailure(yield* refs.resolve(owned, f.parent.id).pipe(Effect.exit))).toBe(true)
    const response = result(yield* settleTool(f.registry, yield* record(f.parent.id, "return", {
      task_id: created.sessionID, prompt: "Return this reference " + owned,
    })))
    expect(response.text).toContain(owned)
    expect((yield* refs.resolve(owned, f.parent.id)).operation.kind).toBe("retained")
    expect(JSON.stringify(f.harness.requests)).not.toContain("retained evidence child")
  }))

  it.effect("makes an admitted prompt's reference available while another admission listener is still running", () => Effect.gen(function* () {
    const f = yield* setup
    const events = yield* EventV2.Service
    const refs = yield* ReadReferences.Service
    const child = result(yield* settleTool(f.registry, yield* record(f.parent.id, "initial")))
    const ref = yield* publish(refs, f.parent.id, "admission")
    const observed = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    const stop = yield* events.listen((event) => {
      const data = event.data as { sessionID?: string; prompt?: { text?: string } }
      return event.type === SessionEvent.PromptAdmitted.type && data.sessionID === child.sessionID && data.prompt?.text?.includes(ref)
        ? Deferred.succeed(observed, undefined).pipe(Effect.andThen(Deferred.await(release))) : Effect.void
    })
    yield* Effect.addFinalizer(() => Deferred.succeed(release, undefined).pipe(Effect.andThen(stop)))
    const call = yield* record(f.parent.id, "handoff-held-notification", { task_id: child.sessionID, prompt: "Inspect " + ref })
    const task = yield* settleTool(f.registry, call).pipe(Effect.forkChild)
    yield* Deferred.await(observed)
    expect((yield* refs.resolve(ref, child.sessionID)).operation.kind).toBe("retained")
    yield* Deferred.succeed(release, undefined)
    expect(result(yield* Fiber.join(task)).sessionID).toBe(child.sessionID)
  }))
})

function publish(refs: ReadReferences.Interface, sessionID: string, label: string) {
  return Effect.gen(function* () {
    const current = ReadReferences.invocation({ sessionID, callID: "publish-" + label })
    const ref = yield* Effect.gen(function* () {
      const artifact = yield* refs.retain(current, "retained evidence " + label)
      return yield* refs.prepare(current, {
        kind: "retained", source: { canonical: directory + "/source.txt", resource: "source.txt", kind: "file" },
        revision: { kind: "sha256", digest: "a".repeat(64) }, representation: "utf8",
        requested: { offset: 1 }, maximum: { maxLines: 2000, maxBytes: 50 * 1024 },
        artifact, position: 0, end: artifact.length,
      })
    }).pipe(Effect.provideService(ReadReferences.CurrentInvocation, current))
    yield* refs.finish(current, true)
    return ref
  })
}
