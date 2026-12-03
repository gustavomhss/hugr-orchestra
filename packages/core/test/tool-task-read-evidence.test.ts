import { describe, expect } from "bun:test"
import { Effect, Exit } from "effect"
import { ProjectV2 } from "@orchestra/core/project"
import { ReadReferences } from "@orchestra/core/tool/read-references"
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
