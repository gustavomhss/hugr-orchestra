import path from "node:path"
import { describe, expect } from "bun:test"
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Option } from "effect"
import { adjust } from "effect/testing/TestClock"
import { systemError } from "effect/PlatformError"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Config } from "@orchestra/core/config"
import { FSUtil } from "@orchestra/core/fs-util"
import { Global } from "@orchestra/core/global"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ReadReferences } from "../src/tool/read-references"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)
const owner = { sessionID: "ses_read_references", callID: "read-reference" }
const source: ReadReferences.Source = { canonical: "/workspace/source.txt", resource: "source.txt", kind: "file" }
const revision: ReadReferences.ContinueOperation["revision"] = { kind: "sha256", digest: "a".repeat(64) }
const maximum = { maxLines: 2_000, maxBytes: 50 * 1024 }
const continuation = (offset = 2): ReadReferences.ContinueOperation => ({
  kind: "continue", source, revision, representation: "text-lines", requested: { offset: 1 },
  maximum, offset, limit: 20,
})
const retained = (artifact: ToolOutputStore.RetainedArtifact): ReadReferences.RetainedOperation => ({
  kind: "retained", source, revision, representation: "text-lines", requested: { offset: 1 },
  maximum, artifact, position: 0, end: artifact.length,
})

describe("prepared read references", () => {
  it.effect("commits, expires and isolates retained baseline IDs through the existing lifecycle", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const artifact = yield* inside(current, refs.retain(owner, "baseline bytes"))
      const id = yield* inside(current, refs.prepare(owner, {
        kind: "baseline", source, revision, representation: "utf8", requested: { offset: 1 },
        maximum, artifact, scope: { kind: "file" },
      }))
      expect(id).toMatch(/^readbase_[a-f0-9]{32}$/)
      expect(failure(yield* refs.resolveBaseline(id, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      yield* refs.finish(current, true)
      expect((yield* refs.resolveBaseline(id, owner.sessionID)).operation.artifact.digest).toBe(artifact.digest)
      expect(failure(yield* refs.resolve(id, owner.sessionID).pipe(Effect.exit)).reason).toBe("malformed")
      expect(failure(yield* refs.resolveBaseline(id, "ses_other").pipe(Effect.exit)).reason).toBe("unavailable")
      yield* adjust(ReadReferences.TTL_MILLIS)
      expect(failure(yield* refs.resolveBaseline(id, owner.sessionID).pipe(Effect.exit)).reason).toBe("expired")
    })),
  )

  it.live("does not activate a comparison baseline when canonical settlement fails", () =>
    withReferences(({ refs, fs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const artifact = yield* inside(current, refs.retain(owner, "not committed"))
      const id = yield* inside(current, refs.prepare(owner, {
        kind: "baseline", source, revision, representation: "utf8", requested: { offset: 1 },
        maximum, artifact, scope: { kind: "file" },
      }))
      yield* refs.finish(current, false)
      expect(failure(yield* refs.resolveBaseline(id, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      yield* refs.cleanup()
      expect(yield* fs.exists(artifact.path)).toBe(false)
    })),
  )

  it.live("activates only after canonical success and freezes the complete operation", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const mutable = { ...continuation(), source: { ...source }, evidence: { lines: [1, 2] } }
      const ref = yield* inside(current, refs.prepare(owner, mutable))
      expect(failure(yield* refs.resolve(ref, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      mutable.source.canonical = "/workspace/replaced.txt"
      mutable.evidence.lines.push(3)
      yield* refs.finish(current, true)
      const result = yield* refs.resolve(ref, owner.sessionID)
      expect(result.operation.source.canonical).toBe(source.canonical)
      expect(result.operation.evidence).toEqual({ lines: [1, 2] })
      expect(Object.isFrozen(result.operation)).toBe(true)
      expect(Object.isFrozen(result.operation.evidence)).toBe(true)
      yield* refs.finish(current, false)
      expect((yield* refs.resolve(ref, owner.sessionID)).operation).toEqual(result.operation)
      const later = yield* publish(refs, { ...continuation(), evidence: mutable.evidence })
      expect((yield* refs.resolve(later, owner.sessionID)).operation.evidence).toEqual({ lines: [1, 2, 3] })
    })),
  )

  it.live("discards failed candidates and their artifacts without disturbing an earlier successful reference", () =>
    withReferences(({ refs, fs }) => Effect.gen(function* () {
      const first = yield* publish(refs, continuation())
      const current = ReadReferences.invocation({ ...owner, callID: "failed" })
      const artifact = yield* inside(current, refs.retain(current, "retained but not delivered"))
      const failed = yield* inside(current, refs.prepare(current, retained(artifact)))
      expect(yield* fs.exists(artifact.path)).toBe(true)
      yield* refs.finish(current, false)
      yield* refs.cleanup()
      expect(yield* fs.exists(artifact.path)).toBe(false)
      expect(failure(yield* refs.resolve(failed, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      expect((yield* refs.resolve(first, owner.sessionID)).operation.kind).toBe("continue")
    })),
  )

  it.effect("expires references using the Effect clock and cleans their backing content", () =>
    withReferences(({ refs, fs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const artifact = yield* inside(current, refs.retain(owner, "expires"))
      const ref = yield* inside(current, refs.prepare(owner, retained(artifact)))
      yield* refs.finish(current, true)
      const expiresAt = (yield* refs.resolve(ref, owner.sessionID)).expiresAt
      yield* adjust(ReadReferences.TTL_MILLIS - 1)
      expect((yield* refs.resolve(ref, owner.sessionID)).expiresAt).toBe(expiresAt)
      yield* refs.finish(current, true)
      yield* adjust(1)
      expect(failure(yield* refs.resolve(ref, owner.sessionID).pipe(Effect.exit)).reason).toBe("expired")
      yield* refs.cleanup()
      expect(yield* fs.exists(artifact.path)).toBe(false)
    })),
  )

  it.live("refuses malformed and wrong-session references without source disclosure", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const ref = yield* publish(refs, continuation())
      expect(failure(yield* refs.resolve("readref_invalid", owner.sessionID).pipe(Effect.exit)).reason).toBe("malformed")
      const wrong = failure(yield* refs.resolve(ref, "ses_other").pipe(Effect.exit))
      const absent = failure(yield* refs.resolve("readref_" + "0".repeat(32), owner.sessionID).pipe(Effect.exit))
      expect(wrong.reason).toBe("unavailable")
      expect(wrong.message).toBe(absent.message)
      expect(wrong.message).not.toContain(source.canonical)
      expect(wrong.message).not.toContain(source.resource)
    })),
  )

  it.live("waits only for the recipient's pending prompt admission, then discards a failed admission", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const ref = yield* publish(refs, continuation())
      const admission = ReadReferences.invocation({ ...owner, callID: "pending-prompt" }, "prompt-admission")
      const recipient = "ses_pending_recipient"
      yield* inside(admission, refs.share(ref, owner.sessionID, recipient))
      const pending = yield* refs.resolve(ref, recipient).pipe(Effect.forkChild({ startImmediately: true }))
      expect(pending.pollUnsafe()).toBeUndefined()
      expect(failure(yield* refs.resolve(ref, "ses_unrelated").pipe(Effect.exit)).reason).toBe("unavailable")
      yield* refs.finish(admission, false)
      expect(failure(yield* Fiber.await(pending)).reason).toBe("unavailable")
    })),
  )

  it.live("publishes reply grants only on canonical success and preserves prior grants on failed retries", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const ref = yield* publish(refs, continuation())
      const recipient = "ses_reply_recipient"
      const failed = ReadReferences.invocation({ sessionID: recipient, callID: "reply" })
      yield* inside(failed, refs.share(ref, owner.sessionID, recipient))
      expect(failure(yield* refs.resolve(ref, recipient).pipe(Effect.exit)).reason).toBe("unavailable")
      yield* refs.finish(failed, false)
      expect(failure(yield* refs.resolve(ref, recipient).pipe(Effect.exit)).reason).toBe("unavailable")
      const successful = ReadReferences.invocation({ sessionID: recipient, callID: "reply" })
      yield* inside(successful, refs.share(ref, owner.sessionID, recipient))
      yield* refs.finish(successful, true)
      const retry = ReadReferences.invocation({ sessionID: recipient, callID: "reply" })
      yield* inside(retry, refs.share(ref, owner.sessionID, recipient))
      yield* refs.finish(retry, false)
      expect((yield* refs.resolve(ref, recipient)).operation).toEqual(continuation())
    })),
  )

  it.live("validates the original owner of a shared artifact across recipient-owned continuations", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const artifact = yield* inside(current, refs.retain(owner, "shared content"))
      const ref = yield* inside(current, refs.prepare(owner, retained(artifact)))
      yield* refs.finish(current, true)
      const recipient = "ses_recipient"
      const handoff = ReadReferences.invocation({ ...owner, callID: "handoff" })
      yield* inside(handoff, refs.share(ref, owner.sessionID, recipient))
      yield* refs.finish(handoff, true)
      const replay = ReadReferences.invocation({ sessionID: recipient, callID: "replay" })
      const owners: string[] = []
      const validate = (sessionID: string) => Effect.sync(() => { owners.push(sessionID); return true })
      expect(failure(yield* inside(replay, refs.resolve(ref, recipient)).pipe(Effect.exit)).reason).toBe("unavailable")
      yield* inside(replay, refs.resolve(ref, recipient, validate))
      expect(failure(yield* inside(replay, refs.load(artifact)).pipe(Effect.exit)).reason).toBe("unavailable")
      expect(yield* inside(replay, refs.load(artifact, (sessionID, load) => {
        expect(sessionID).toBe(owner.sessionID)
        return load
      }))).toBe("shared content")
      const next = yield* inside(replay, refs.prepare(replay, { ...retained(artifact), position: 1 }))
      yield* refs.finish(replay, true)
      yield* refs.resolve(next, recipient, validate)
      expect(owners).toEqual([owner.sessionID, owner.sessionID])
      expect(failure(yield* refs.resolve(next, recipient, () => Effect.succeed(false)).pipe(Effect.exit)).reason).toBe("unavailable")
      yield* refs.resolve(ref, owner.sessionID, () => Effect.die("ordinary owner needs no handoff validation"))
    })),
  )

  it.live("evicts the oldest active reference when the bounded index fills", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const first = yield* publish(refs, continuation())
      let latest = first
      for (let index = 0; index < ReadReferences.MAX_REFERENCES; index++)
        latest = yield* publish(refs, continuation(index + 3))
      expect(failure(yield* refs.resolve(first, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      expect((yield* refs.resolve(latest, owner.sessionID)).operation.kind).toBe("continue")
    })),
  )

  it.live("keeps a shared artifact until its last live reference is evicted", () =>
    withReferences(({ refs, fs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const text = "\uFEFFfirst 😀\r\nsecond\n"
      const artifact = yield* inside(current, refs.retain(owner, text))
      const first = yield* inside(current, refs.prepare(owner, retained(artifact)))
      yield* refs.finish(current, true)
      const second = yield* publish(refs, { ...retained(artifact), position: 1 })
      for (let index = 0; index < ReadReferences.MAX_REFERENCES - 1; index++)
        yield* publish(refs, continuation(index + 3))
      expect(failure(yield* refs.resolve(first, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      expect((yield* refs.resolve(second, owner.sessionID)).operation.kind).toBe("retained")
      expect(yield* fs.exists(artifact.path)).toBe(true)
      const replay = ReadReferences.invocation({ ...owner, callID: "replay" })
      expect(yield* inside(replay, refs.load(artifact))).toBe(text)
      yield* refs.finish(replay, false)
      yield* publish(refs, continuation(1_000))
      expect(failure(yield* refs.resolve(second, owner.sessionID).pipe(Effect.exit)).reason).toBe("unavailable")
      expect(yield* fs.exists(artifact.path)).toBe(false)
    })),
  )

  it.live("pins an artifact across an invocation while other calls evict old references", () =>
    withReferences(({ refs, fs }) => Effect.gen(function* () {
      const firstCall = ReadReferences.invocation(owner)
      const artifact = yield* inside(firstCall, refs.retain(owner, "shared content"))
      const ref = yield* inside(firstCall, refs.prepare(owner, retained(artifact)))
      yield* refs.finish(firstCall, true)
      const replay = ReadReferences.invocation({ ...owner, callID: "held-replay" })
      yield* inside(replay, refs.resolve(ref, owner.sessionID))
      for (let index = 0; index < ReadReferences.MAX_REFERENCES + 2; index++)
        yield* publish(refs, continuation(index + 3))
      expect(yield* fs.exists(artifact.path)).toBe(true)
      expect(yield* inside(replay, refs.load(artifact))).toBe("shared content")
      const next = yield* inside(replay, refs.prepare(replay, { ...retained(artifact), position: 3 }))
      yield* refs.finish(replay, true)
      expect((yield* refs.resolve(next, owner.sessionID)).operation.kind).toBe("retained")
    })),
  )

  it.live("verifies retained bytes and prevents cross-session artifact loading", () =>
    withReferences(({ refs, fs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const text = "\uFEFFUnicode 😀\r\n\"quoted\"\\\n"
      const artifact = yield* inside(current, refs.retain(owner, text))
      yield* inside(current, refs.prepare(owner, retained(artifact)))
      yield* refs.finish(current, true)
      const replay = ReadReferences.invocation({ ...owner, callID: "replay" })
      expect(yield* inside(replay, refs.load(artifact))).toBe(text)
      yield* fs.writeFileString(artifact.path, text.replace("Unicode", "Changed"))
      expect(failure(yield* inside(replay, refs.load(artifact)).pipe(Effect.exit)).reason).toBe("artifact")
      const other = ReadReferences.invocation({ sessionID: "ses_other", callID: "other" })
      expect(failure(yield* inside(other, refs.load(artifact)).pipe(Effect.exit)).reason).toBe("artifact")
      yield* refs.finish(other, false)
      yield* refs.finish(replay, false)
    })),
  )

  it.live("caps artifact acquisition when it grows after the initial stat", () => {
    const controls: Controls = {}
    return withReferences(({ refs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const artifact = yield* inside(current, refs.retain(owner, "original"))
      yield* inside(current, refs.prepare(owner, retained(artifact)))
      yield* refs.finish(current, true)
      controls.grow = { path: artifact.path, text: "appended after stat" }
      const replay = ReadReferences.invocation({ ...owner, callID: "growing-replay" })
      expect(failure(yield* inside(replay, refs.load(artifact)).pipe(Effect.exit)).reason).toBe("artifact")
      expect(controls.grow).toBeUndefined()
      yield* refs.finish(replay, false)
    }), controls)
  })

  it.live("charges staged content before activation and releases it on failure", () =>
    withReferences(({ root, refs, fs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const text = "x".repeat(ToolOutputStore.MAX_RETAINED_BYTES)
      yield* inside(current, refs.retain(owner, text))
      yield* inside(current, refs.retain(owner, text))
      expect(failure(yield* inside(current, refs.retain(owner, "one byte too many")).pipe(Effect.exit)).reason).toBe("capacity")
      expect((yield* fs.readDirectory(path.join(root, ToolOutputStore.MANAGED_DIRECTORY))).length).toBe(2)
      yield* refs.finish(current, false)
      yield* refs.cleanup()
      expect(yield* fs.readDirectory(path.join(root, ToolOutputStore.MANAGED_DIRECTORY))).toEqual([])
      const next = ReadReferences.invocation({ ...owner, callID: "after-discard" })
      const artifact = yield* inside(next, refs.retain(next, "space recovered"))
      expect(yield* fs.exists(artifact.path)).toBe(true)
      yield* refs.finish(next, false)
    })),
  )

  it.live("cleans a partially created artifact and its reservation after interruption", () =>
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      const controls: Controls = { hold: { entered, release } }
      yield* withReferences(({ root, refs, fs }) => Effect.gen(function* () {
        const current = ReadReferences.invocation(owner)
        const pending = yield* inside(current, refs.retain(owner, "never completely written")).pipe(
          Effect.onExit(() => refs.finish(current, false)), Effect.forkChild,
        )
        yield* Deferred.await(entered)
        expect((yield* fs.readDirectory(path.join(root, ToolOutputStore.MANAGED_DIRECTORY))).length).toBe(1)
        yield* Fiber.interrupt(pending)
        const result = yield* Fiber.await(pending)
        expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true)
        expect(yield* fs.readDirectory(path.join(root, ToolOutputStore.MANAGED_DIRECTORY))).toEqual([])
        controls.hold = undefined
        const next = ReadReferences.invocation({ ...owner, callID: "after-interruption" })
        yield* inside(next, refs.retain(next, "works"))
        yield* refs.finish(next, false)
      }), controls)
    }),
  )

  it.live("commits references without running fallible cleanup after activation", () => {
    const controls: Controls = {}
    return withReferences(({ refs, fs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      const kept = yield* inside(current, refs.retain(owner, "delivered"))
      const unused = yield* inside(current, refs.retain(owner, "never referenced"))
      const ref = yield* inside(current, refs.prepare(owner, retained(kept)))
      controls.removeDefect = true
      controls.removeCalls = 0
      yield* refs.finish(current, true)
      expect(controls.removeCalls).toBe(0)
      expect((yield* refs.resolve(ref, owner.sessionID)).operation.kind).toBe("retained")
      expect(yield* fs.exists(unused.path)).toBe(true)
      controls.removeDefect = false
      yield* refs.cleanup()
      expect(yield* fs.exists(unused.path)).toBe(false)
      expect(yield* fs.exists(kept.path)).toBe(true)
    }), controls)
  })

  it.live("keeps failed partial writes charged until their owned files are actually removed", () => {
    const controls: Controls = { failWrite: true, failRemove: true }
    return withReferences(({ root, refs, fs }) => Effect.gen(function* () {
      const text = "x".repeat(ToolOutputStore.MAX_RETAINED_BYTES)
      for (let index = 0; index < 2; index++) {
        const current = ReadReferences.invocation({ ...owner, callID: "failed-write-" + index })
        expect(failure(yield* inside(current, refs.retain(current, text)).pipe(Effect.exit)).reason).toBe("artifact")
        yield* refs.finish(current, false)
      }
      const entries = yield* fs.readDirectory(path.join(root, ToolOutputStore.MANAGED_DIRECTORY))
      expect(entries).toHaveLength(2)
      for (const entry of entries)
        expect(Number((yield* fs.stat(path.join(root, ToolOutputStore.MANAGED_DIRECTORY, entry))).size)).toBe(1)
      const blocked = ReadReferences.invocation({ ...owner, callID: "over-capacity" })
      expect(failure(yield* inside(blocked, refs.retain(blocked, "cannot bypass reservation")).pipe(Effect.exit)).reason)
        .toBe("capacity")
      yield* refs.finish(blocked, false)
      controls.failRemove = false
      yield* refs.cleanup()
      expect(yield* fs.readDirectory(path.join(root, ToolOutputStore.MANAGED_DIRECTORY))).toEqual([])
      controls.failWrite = false
      const recovered = ReadReferences.invocation({ ...owner, callID: "after-physical-cleanup" })
      const artifact = yield* inside(recovered, refs.retain(recovered, "budget recovered"))
      expect(yield* fs.exists(artifact.path)).toBe(true)
      yield* refs.finish(recovered, false)
      yield* refs.cleanup()
    }), controls)
  })

  it.live("shares immutable evidence without multiplying its metadata charge", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const evidence = { sourceMap: "x".repeat(3 * 1024 * 1024) }
      const first = yield* publish(refs, { ...continuation(), evidence })
      const copied = (yield* refs.resolve(first, owner.sessionID)).operation.evidence
      yield* publish(refs, { ...continuation(3), evidence: copied })
      yield* publish(refs, { ...continuation(4), evidence: copied })
      expect((yield* refs.resolve(first, owner.sessionID)).operation.evidence).toBe(copied)
    })),
  )

  it.live("rejects executable metadata, oversized metadata and unverifiable continuations", () =>
    withReferences(({ refs }) => Effect.gen(function* () {
      const current = ReadReferences.invocation(owner)
      for (const operation of [
        { ...continuation(), evidence: { execute: () => "not data" } },
        { ...continuation(), evidence: "x".repeat(ReadReferences.MAX_OPERATION_BYTES) },
        { ...continuation(), revision: { kind: "unverified" } } as unknown as ReadReferences.Operation,
      ]) {
        expect(failure(yield* inside(current, refs.prepare(owner, operation)).pipe(Effect.exit)).reason)
          .toBe("invalid-operation")
      }
      yield* refs.finish(current, false)
    })),
  )
})

function inside<A, E, R>(current: ReadReferences.Invocation, effect: Effect.Effect<A, E, R>) {
  return effect.pipe(Effect.provideService(ReadReferences.CurrentInvocation, current))
}

function publish(refs: ReadReferences.Interface, operation: ReadReferences.Operation) {
  return Effect.gen(function* () {
    const current = ReadReferences.invocation({ ...owner, callID: "publish" })
    const ref = yield* inside(current, refs.prepare(current, operation))
    yield* refs.finish(current, true)
    return ref
  })
}

function failure<A>(exit: Exit.Exit<A, ReadReferences.ReferenceError>) {
  if (Exit.isSuccess(exit)) throw new Error("Expected a read reference failure")
  const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause))
  if (!(error instanceof ReadReferences.ReferenceError)) throw new Error("Expected a typed read reference failure")
  return error
}

type Controls = {
  failWrite?: boolean
  failRemove?: boolean
  removeDefect?: boolean
  removeCalls?: number
  grow?: { readonly path: string; readonly text: string }
  hold?: { readonly entered: Deferred.Deferred<void>; readonly release: Deferred.Deferred<void> }
}

function withReferences<A, E, R>(
  body: (input: { root: string; refs: ReadReferences.Interface; fs: FSUtil.Interface }) => Effect.Effect<A, E, R>,
  controls?: Controls,
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const filesystem = Layer.effect(FSUtil.Service, Effect.gen(function* () {
        const fs = yield* FSUtil.Service
        return FSUtil.Service.of({
          ...fs,
          remove: (filename, options) => {
            if (controls && path.basename(filename).startsWith("tool_read_")) {
              controls.removeCalls = (controls.removeCalls ?? 0) + 1
              if (controls.removeDefect) return Effect.die(new Error("injected cleanup defect"))
              if (controls.failRemove) return Effect.fail(systemError({
                _tag: "PermissionDenied", module: "FileSystem", method: "remove", pathOrDescriptor: filename,
                cause: new Error("injected cleanup refusal"),
              }))
            }
            return fs.remove(filename, options)
          },
          open: (filename, options) => fs.open(filename, options).pipe(Effect.map((file) => Object.create(file, {
            readAlloc: {
              value: (size: Parameters<typeof file.readAlloc>[0]) => Effect.gen(function* () {
                const growth = controls?.grow?.path === filename ? controls.grow : undefined
                if (growth && controls) {
                  controls.grow = undefined
                  yield* fs.writeFileString(filename, growth.text, { flag: "a" })
                }
                return yield* file.readAlloc(size)
              }),
            },
            writeAll: {
              value: (bytes: Parameters<typeof file.writeAll>[0]) => Effect.gen(function* () {
                const hold = controls?.hold
                if (hold) {
                  yield* Deferred.succeed(hold.entered, undefined)
                  yield* Deferred.await(hold.release)
                }
                if (controls?.failWrite) {
                  yield* file.writeAll(bytes.subarray(0, 1))
                  return yield* Effect.fail(systemError({
                    _tag: "Unknown", module: "FileSystem", method: "writeAll", pathOrDescriptor: filename,
                    cause: new Error("injected partial write failure"),
                  }))
                }
                return yield* file.writeAll(bytes)
              }),
            },
          }) as typeof file)),
        })
      })).pipe(Layer.provide(LayerNode.compile(FSUtil.node)))
      const layer = AppNodeBuilder.build(LayerNode.group([ReadReferences.node, ToolOutputStore.node, FSUtil.node]), [
        [Global.node, Global.layerWith({ data: tmp.path })],
        [Config.node, Layer.empty],
        [FSUtil.node, filesystem],
      ])
      return Effect.gen(function* () {
        return yield* body({ root: tmp.path, refs: yield* ReadReferences.Service, fs: yield* FSUtil.Service })
      }).pipe(Effect.provide(layer))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
