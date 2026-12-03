import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect } from "bun:test"
import { Deferred, Effect, Exit, Fiber, Layer } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { FileMutation } from "@orchestra/core/file-mutation"
import { Image } from "@orchestra/core/image"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { FileReads } from "../src/tool/file-reads"
import { ReadTool } from "@orchestra/core/tool/read"
import { ReadToolFileSystem } from "@orchestra/core/tool/read-filesystem"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { WriteTool } from "@orchestra/core/tool/write"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { executeTool, settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_observation")
const original = new TextEncoder().encode("original\n")
const changed = new TextEncoder().encode("changed outside this session\n")
const latest = new TextEncoder().encode("newer successful observation\n")

type Controls = {
  failBound?: string
  failImage?: boolean
  replaceAfterRead?: Uint8Array
  hold?: {
    readonly callID: string
    readonly entered: Deferred.Deferred<void>
    readonly release: Deferred.Deferred<void>
  }
}

const permission = Layer.succeed(
  PermissionV2.Service,
  PermissionV2.Service.of({
    evaluate: () => Effect.die("unused"),
    authorize: () => Effect.die("unused"),
    askExplicit: () => Effect.die("unused"),
    assert: () => Effect.void,
    ask: () => Effect.die("unused"),
    reply: () => Effect.die("unused"),
    cancelSession: () => Effect.void,
    get: () => Effect.die("unused"),
    forSession: () => Effect.die("unused"),
    list: () => Effect.die("unused"),
  }),
)

const call = (name: string, input: unknown, id: string) => ({
  sessionID,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name, input },
})

describe("read observation commits at canonical settlement", () => {
  for (const failure of ["offset", "retention", "normalization"] as const) {
    it.live("preserves the prior overwrite guard after a failed " + failure + " reread", () =>
      Effect.gen(function* () {
        const tmp = yield* temporary()
        const target = path.join(tmp.path, "tracked.txt")
        const controls: Controls = {}
        yield* Effect.promise(() => fs.writeFile(target, original))

        yield* withTools(tmp.path, controls, ({ registry, reads }) =>
          Effect.gen(function* () {
            expect((yield* executeTool(registry, call("read", { path: "tracked.txt" }, "initial"))).type).not.toBe("error")
            const next = failure === "normalization"
              ? Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
              : changed
            yield* Effect.promise(() => fs.writeFile(target, next))
            controls.failBound = failure === "retention" ? "failed" : undefined
            controls.failImage = failure === "normalization"

            const result = yield* settleTool(registry, call(
              "read",
              { path: "tracked.txt", ...(failure === "offset" ? { offset: 999_999 } : {}) },
              "failed",
            )).pipe(Effect.exit)
            if (failure === "retention") expect(Exit.isFailure(result)).toBe(true)
            if (failure !== "retention") {
              expect(Exit.isSuccess(result)).toBe(true)
              if (Exit.isSuccess(result)) expect(result.value.result.type).toBe("error")
            }

            const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
            expect(guard?.(original)).toBe(true)
            expect(guard?.(next)).toBe(false)
            expect(yield* executeTool(registry, call(
              "write", { path: "tracked.txt", content: "must not replace external work" }, "overwrite",
            ))).toMatchObject({
              type: "error",
              value: "tracked.txt changed since you last read it. Read it again before overwriting it, or use edit.",
            })
            expect(yield* Effect.promise(() => fs.readFile(target))).toEqual(Buffer.from(next))
          }),
        )
      }),
    )
  }

  it.live("commits the producer's acquired bytes even when the path changes before settlement", () =>
    Effect.gen(function* () {
      const tmp = yield* temporary()
      const target = path.join(tmp.path, "tracked.txt")
      const controls: Controls = { replaceAfterRead: changed }
      yield* Effect.promise(() => fs.writeFile(target, original))

      yield* withTools(tmp.path, controls, ({ registry, reads }) =>
        Effect.gen(function* () {
          const result = yield* settleTool(registry, call("read", { path: "tracked.txt" }, "acquired"))
          expect(result.output?.structured).toMatchObject({ content: "original\n" })
          expect(yield* Effect.promise(() => fs.readFile(target))).toEqual(Buffer.from(changed))
          const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
          expect(guard?.(original)).toBe(true)
          expect(guard?.(changed)).toBe(false)
          expect((yield* executeTool(registry, call(
            "write", { path: "tracked.txt", content: "stale replacement" }, "overwrite",
          ))).type).toBe("error")
        }),
      )
    }),
  )

  it.live("discards an interrupted candidate before it can advance the overwrite guard", () =>
    Effect.gen(function* () {
      const tmp = yield* temporary()
      const target = path.join(tmp.path, "tracked.txt")
      const controls: Controls = {}
      yield* Effect.promise(() => fs.writeFile(target, original))

      yield* withTools(tmp.path, controls, ({ registry, reads }) =>
        Effect.gen(function* () {
          yield* executeTool(registry, call("read", { path: "tracked.txt" }, "initial"))
          yield* Effect.promise(() => fs.writeFile(target, changed))
          const entered = yield* Deferred.make<void>()
          const release = yield* Deferred.make<void>()
          controls.hold = { callID: "held", entered, release }
          const pending = yield* settleTool(registry, call("read", { path: "tracked.txt" }, "held")).pipe(Effect.forkChild)
          yield* Deferred.await(entered)
          yield* Fiber.interrupt(pending)
          expect(Exit.isFailure(yield* Fiber.await(pending))).toBe(true)
          const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
          expect(guard?.(original)).toBe(true)
          expect(guard?.(changed)).toBe(false)
          expect((yield* executeTool(registry, call(
            "write", { path: "tracked.txt", content: "stale replacement" }, "overwrite",
          ))).type).toBe("error")
        }),
      )
    }),
  )

  it.live("a failed older invocation cannot roll back a newer successful read", () =>
    Effect.gen(function* () {
      const tmp = yield* temporary()
      const target = path.join(tmp.path, "tracked.txt")
      const controls: Controls = {}
      yield* Effect.promise(() => fs.writeFile(target, original))

      yield* withTools(tmp.path, controls, ({ registry, reads }) =>
        Effect.gen(function* () {
          yield* executeTool(registry, call("read", { path: "tracked.txt" }, "initial"))
          yield* Effect.promise(() => fs.writeFile(target, changed))
          const entered = yield* Deferred.make<void>()
          const release = yield* Deferred.make<void>()
          controls.hold = { callID: "older", entered, release }
          const pending = yield* settleTool(registry, call("read", { path: "tracked.txt" }, "older"))
            .pipe(Effect.exit, Effect.forkChild)
          yield* Deferred.await(entered)

          yield* Effect.promise(() => fs.writeFile(target, latest))
          expect((yield* executeTool(registry, call("read", { path: "tracked.txt" }, "newer"))).type).not.toBe("error")
          controls.failBound = "older"
          yield* Deferred.succeed(release, undefined)
          expect(Exit.isFailure(yield* Fiber.join(pending))).toBe(true)

          const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
          expect(guard?.(latest)).toBe(true)
          expect(guard?.(changed)).toBe(false)
          expect((yield* executeTool(registry, call(
            "write", { path: "tracked.txt", content: "valid replacement" }, "overwrite",
          ))).type).not.toBe("error")
          expect(yield* Effect.promise(() => fs.readFile(target, "utf8"))).toBe("valid replacement")
        }),
      )
    }),
  )
})

function temporary() {
  return Effect.acquireRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}

function withTools<A, E, R>(
  directory: string,
  controls: Controls,
  body: (services: { registry: ToolRegistry.Interface; reads: FileReads.Interface }) => Effect.Effect<A, E, R>,
) {
  // Real acquisition, digest, registry and write paths; faults are injected only at the tested external boundaries.
  const outputs = Layer.effect(
    ToolOutputStore.Service,
    Effect.gen(function* () {
      const real = yield* ToolOutputStore.Service
      return ToolOutputStore.Service.of({
        ...real,
        bound: (input) => Effect.gen(function* () {
          const hold = controls.hold?.callID === input.toolCallID ? controls.hold : undefined
          if (hold) {
            yield* Deferred.succeed(hold.entered, undefined)
            yield* Deferred.await(hold.release)
          }
          if (controls.failBound === input.toolCallID)
            return yield* Effect.fail(new ToolOutputStore.StorageError({
              operation: "write", cause: new Error("injected retention failure"),
            }))
          return yield* real.bound(input)
        }),
      })
    }),
  ).pipe(Layer.provide(LayerNode.compile(ToolOutputStore.nodeWithoutConfig)))
  const reader = Layer.effect(
    ReadToolFileSystem.Service,
    Effect.gen(function* () {
      const real = yield* ReadToolFileSystem.Service
      return ReadToolFileSystem.Service.of({
        ...real,
        read: (input, resource, page) => real.read(input, resource, page).pipe(
          Effect.tap(() => Effect.suspend(() => {
            const next = controls.replaceAfterRead
            controls.replaceAfterRead = undefined
            return next === undefined ? Effect.void : Effect.promise(() => fs.writeFile(input, next))
          })),
        ),
      })
    }),
  ).pipe(Layer.provide(LayerNode.compile(ReadToolFileSystem.node)))
  return Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const reads = yield* FileReads.Service
    return yield* body({ registry, reads })
  }).pipe(
    Effect.provide(AppNodeBuilder.build(
      LayerNode.group([
        ToolRegistry.node,
        ToolRegistry.toolsNode,
        LocationMutation.node,
        FileMutation.node,
        FileReads.node,
        ReadTool.node,
        WriteTool.node,
      ]),
      [
        [Location.node, Layer.succeed(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(directory) })),
        )],
        [PermissionV2.node, permission],
        [ToolOutputStore.node, outputs],
        [ReadToolFileSystem.node, reader],
        [Image.node, Layer.succeed(
          Image.Service,
          Image.Service.of({
            normalize: (resource, content) => controls.failImage
              ? Effect.fail(new Image.DecodeError({ resource }))
              : Effect.succeed(content),
          }),
        )],
      ],
    )),
  )
}
