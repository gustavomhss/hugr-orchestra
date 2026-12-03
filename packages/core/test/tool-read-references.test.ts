import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect } from "bun:test"
import { Deferred, Effect, Exit, Fiber, Layer, Schema } from "effect"
import { Config } from "@orchestra/core/config"
import { ConfigToolOutput } from "@orchestra/core/config/tool-output"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { FileReads } from "../src/tool/file-reads"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_references")
const otherSession = SessionV2.ID.make("ses_read_references_other")
const Range = Schema.Struct({ start: Schema.Number, end: Schema.Number })
const Coverage = Schema.Struct({
  unit: Schema.Literals(["bytes", "entries"]),
  ranges: Schema.Array(Range),
  complete: Schema.Boolean,
})
const Receipt = Schema.Struct({
  source: Schema.Struct({ canonical: Schema.String, resource: Schema.String, kind: Schema.Literals(["file", "directory"]) }),
  revision: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("sha256"), digest: Schema.String }),
    Schema.Struct({ kind: Schema.Literal("unverified") }),
  ]),
  representation: Schema.Literals(["utf8", "text-lines", "line-chunks", "directory-entries"]),
  requested: Schema.Struct({ offset: Schema.Number, limit: Schema.Number.pipe(Schema.optional) }),
  acquired: Coverage,
  delivered: Schema.Struct({ ...Coverage.fields, verified: Schema.Boolean }),
  next: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
})
const RetainedPage = Schema.Struct({
  type: Schema.Literal("retained-page"),
  encoding: Schema.Literal("json-fragment"),
  content: Schema.String,
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
})
type Limits = { maxLines: number; maxBytes: number }
type Controls = {
  aliasRoot?: boolean
  limits?: Limits
  denyRead?: boolean
  failBound?: string
  shrinkAtBound?: { callID: string; limits: Limits }
  hold?: {
    callID: string
    entered: Deferred.Deferred<void>
    release: Deferred.Deferred<void>
  }
}

const call = (input: unknown, id: string, owner = sessionID) => ({
  sessionID: owner,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name: "read", input },
})

describe("prepared read references through canonical settlement", () => {
  it.live("keeps ordinary source bytes literal alongside a baseline ID and exact delivery receipt", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const source = "\uFEFFalpha\r\nbeta 😀\n"
      const target = path.join(root, "plain.txt")
      yield* Effect.promise(() => Bun.write(target, source))
      const settled = yield* settleTool(registry, call({ path: "plain.txt" }, "plain"))
      expect(nativeText(settled)).toMatch(/^Baseline file: readbase_[a-f0-9]{32}\n/)
      expect(nativeText(settled).slice(nativeText(settled).indexOf("\n") + 1)).toBe(source)
      expect(settled.outputPaths ?? []).toEqual([])
      const read = receipt(settled)
      expect(read.source).toEqual({
        canonical: yield* Effect.promise(() => fs.realpath(target)),
        resource: "plain.txt",
        kind: "file",
      })
      expect(read.revision).toEqual({ kind: "sha256", digest: createHash("sha256").update(source).digest("hex") })
      expect(read.representation).toBe("utf8")
      expect(read.acquired).toEqual({
        unit: "bytes", ranges: [{ start: 0, end: Buffer.byteLength(source) }], complete: true,
      })
      expect(read.delivered).toEqual({
        unit: "bytes", ranges: [{ start: 0, end: Buffer.byteLength(source) }], complete: true, verified: true,
      })
      expect(read.next).toBeUndefined()
      expect(read.replay).toBeUndefined()
    })),
  )

  it.live("keeps internal reference authorization stable when the Location root is a symlink", () =>
    withTools(({ root, registry, requests }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "aliased.txt"), "first\nsecond"))
      const initial = yield* settleTool(registry, call({ path: "aliased.txt", limit: 1 }, "alias-first"))
      const resumed = yield* settleTool(registry, call({ ref: nextRef(initial) }, "alias-second"))
      expect(resumed.result.type).toBe("text")
      expect(nativeText(resumed)).toMatch(/^Baseline lines 2–2 \(positions\): readbase_[a-f0-9]{32}\nsecond$/)
      expect(receipt(resumed).source).toEqual(receipt(initial).source)
      expect(requests.map((request) => ({ action: request.action, resources: request.resources }))).toEqual([
        { action: "read", resources: ["aliased.txt"] },
        { action: "read", resources: ["aliased.txt"] },
      ])
    }), { aliasRoot: true }),
  )

  it.live("rejects conflicting source forms before source authorization", () =>
    withTools(({ root, registry, requests }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "plain.txt"), "source"))
      const ref = "readref_" + "0".repeat(32)
      for (const [index, input] of [
        {},
        { path: "plain.txt", ref },
        { ref, offset: 1 },
        { ref, limit: 1 },
      ].entries()) {
        const result = yield* settleTool(registry, call(input, "invalid-" + index))
        expect(result.result.type).toBe("error")
        expect(String(result.result.value)).toMatch(/path|ref|input/i)
        expect(result.output).toBeUndefined()
      }
      expect(requests).toEqual([])
    })),
  )

  it.live("continues the same source revision without changing the requested line limit", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "pages.txt"), "first\nsecond\nthird"))
      const first = yield* settleTool(registry, call({ path: "pages.txt", limit: 1 }, "first"))
      const initial = receipt(first)
      const second = yield* settleTool(registry, call({ ref: nextRef(first) }, "second"))
      expect(receipt(second).revision).toEqual(initial.revision)
      expect(receipt(second).source).toEqual(initial.source)
      expect(receipt(second).requested).toEqual({ offset: 2, limit: 1 })
      expect(second.output?.structured).toMatchObject({ content: "second", offset: 2 })
      expect(nativeText(second)).toContain("second")
      expect(nativeText(second)).not.toContain("third")
      const third = yield* settleTool(registry, call({ ref: nextRef(second) }, "third"))
      expect(receipt(third).revision).toEqual(initial.revision)
      expect(receipt(third).requested).toEqual({ offset: 3, limit: 1 })
      expect(third.output?.structured).toMatchObject({ content: "third", offset: 3 })
      expect(receipt(third).next).toBeUndefined()
    })),
  )

  it.live("refuses mixed-revision continuation without advancing the overwrite guard", () =>
    withTools(({ root, registry, reads }) => Effect.gen(function* () {
      const target = path.join(root, "changed.txt")
      const original = "first\noriginal second"
      const changed = "first\nreplacement second"
      yield* Effect.promise(() => Bun.write(target, original))
      const first = yield* settleTool(registry, call({ path: "changed.txt", limit: 1 }, "before-change"))
      yield* Effect.promise(() => Bun.write(target, changed))
      const resumed = yield* settleTool(registry, call({ ref: nextRef(first) }, "after-change"))
      expect(resumed.result.type).toBe("error")
      expect(String(resumed.result.value)).toMatch(/changed|revision|stale/i)
      expect(String(resumed.result.value)).toMatch(/read|restart/i)
      expect(String(resumed.result.value)).not.toContain("replacement second")
      expect(resumed.output).toBeUndefined()
      const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
      expect(guard?.(Buffer.from(original))).toBe(true)
      expect(guard?.(Buffer.from(changed))).toBe(false)
    })),
  )

  it.live("keeps unknown and wrong-session references from disclosing their source", () =>
    withTools(({ root, registry, requests }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "private-source.txt"), "first\nsecret-tail"))
      const initial = yield* settleTool(registry, call({ path: "private-source.txt", limit: 1 }, "private"))
      const before = requests.length
      for (const [index, input] of [
        { ref: nextRef(initial) },
        { ref: "readref_" + "0".repeat(32) },
        { ref: "../../private-source.txt" },
      ].entries()) {
        const result = yield* settleTool(registry, call(input, "foreign-" + index, otherSession))
        expect(result.result.type).toBe("error")
        expect(String(result.result.value)).not.toContain("private-source.txt")
        expect(String(result.result.value)).not.toContain("secret-tail")
        expect(result.output).toBeUndefined()
      }
      expect(requests.length).toBe(before)
    })),
  )

  it.live("reauthorizes the original source before replaying retained content", () =>
    withTools(({ root, registry, requests, controls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "protected.txt"), "x".repeat(9_000)))
      const initial = yield* settleTool(registry, call({ path: "protected.txt", limit: 1 }, "protected"))
      const ref = replayRef(initial)
      const before = requests.length
      controls.denyRead = true
      const denied = yield* settleTool(registry, call({ ref }, "denied-replay"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).toContain("permission rules deny")
      expect(requests.slice(before)).toContainEqual(expect.objectContaining({
        action: "read", resources: ["protected.txt"],
      }))
      expect(requests.slice(before).some((request) =>
        request.resources.some((resource) => resource.includes(ToolOutputStore.MANAGED_DIRECTORY)))).toBe(false)
      expect(denied.output).toBeUndefined()
    }), { limits: { maxLines: 12, maxBytes: 2_048 } }),
  )

  it.live("replays the exact retained rendering after source mutation and a smaller current budget", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const target = path.join(root, "retained.txt")
      const source = "\uFEFF" + '😀é"\\'.repeat(700) + "\r\ntail"
      yield* Effect.promise(() => Bun.write(target, source))
      const initial = yield* settleTool(registry, call({ path: "retained.txt", limit: 1 }, "retained-source"))
      const expected = Schema.decodeUnknownSync(Schema.Struct({ content: Schema.String }))(initial.output?.structured).content
      const originalRevision = receipt(initial).revision
      let ref = replayRef(initial)
      yield* Effect.promise(() => Bun.write(target, "completely different current source"))
      controls.limits = { maxLines: 2, maxBytes: 768 }
      const parts: string[] = []
      let position = 0
      let complete = false
      for (let index = 0; index < 128; index++) {
        const settled = yield* settleTool(registry, call({ ref }, "replay-" + index))
        const page = Schema.decodeUnknownSync(RetainedPage)(settled.output?.structured)
        expect(page.position).toBe(position)
        expect(page.end).toBeGreaterThan(page.position)
        expect(page.end).toBe(page.position + page.content.length)
        expect(page.total).toBe(expected.length)
        expect(receipt(settled).revision).toEqual(originalRevision)
        expect(JSON.parse(nativeText(settled).split("\n").at(-1)!).text).toBe(page.content)
        expect(Buffer.byteLength(nativeText(settled))).toBeLessThanOrEqual(768)
        expect(nativeText(settled).split("\n").length).toBeLessThanOrEqual(2)
        expect(settled.outputPaths ?? []).toEqual([])
        parts.push(page.content)
        position = page.end
        if (page.end === page.total) {
          complete = true
          // Source continuation still verifies the source; retaining the page cannot make new bytes look old.
          const sourceContinuation = receipt(settled).next
          expect(sourceContinuation).toBeDefined()
          if (!sourceContinuation) throw new Error("Expected the original next source page")
          const changed = yield* settleTool(registry, call({ ref: sourceContinuation.ref }, "source-after-replay"))
          expect(changed.result.type).toBe("error")
          expect(String(changed.result.value)).toMatch(/changed|revision|stale/i)
          break
        }
        ref = nextRef(settled)
      }
      expect(complete).toBe(true)
      expect(parts.join("")).toBe(expected)
    }), { limits: { maxLines: 12, maxBytes: 4_096 } }),
  )

  it.live("reports disjoint emitted bytes after actual bounding and nudge even when source lines repeat", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const source = "repeated\n".repeat(80)
      yield* Effect.promise(() => Bun.write(path.join(root, "coverage.txt"), source))
      const settled = yield* settleTool(registry, call({ path: "coverage.txt" }, "shrink-coverage"))
      const read = receipt(settled)
      expect(read.delivered.verified).toBe(true)
      expect(read.delivered.complete).toBe(false)
      expect(read.delivered.unit).toBe("bytes")
      expect(read.delivered.ranges.length).toBeGreaterThanOrEqual(2)
      expect(read.delivered.ranges[0]?.start).toBe(0)
      expect(read.delivered.ranges.at(-1)?.start).toBeGreaterThan(Buffer.byteLength(source) / 2)
      const represented = read.delivered.ranges.map((range, index) => {
        expect(range.start).toBeGreaterThanOrEqual(index ? read.delivered.ranges[index - 1]!.end : 0)
        expect(range.end).toBeGreaterThan(range.start)
        expect(range.end).toBeLessThanOrEqual(Buffer.byteLength(source))
        return Buffer.from(source).subarray(range.start, range.end).toString("utf8")
      }).join("")
      expect(represented.match(/repeated/g)?.length ?? 0).toBe(nativeText(settled).match(/repeated/g)?.length ?? 0)
      expect(represented.length).toBeLessThan(source.length)
      expect(read.replay).toBeDefined()
      expect(Buffer.byteLength(nativeText(settled))).toBeLessThanOrEqual(1_024)
      expect(nativeText(settled).split("\n").length).toBeLessThanOrEqual(12)
    }), { shrinkAtBound: { callID: "shrink-coverage", limits: { maxLines: 12, maxBytes: 1_024 } } }),
  )

  it.live("does not activate prepared references after a late output-retention failure", () =>
    withTools(({ root, registry, controls, capturedRefs }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "failed.txt"), "first\nsecond"))
      const failed = yield* settleTool(registry, call({ path: "failed.txt", limit: 1 }, "fail-bound")).pipe(Effect.exit)
      expect(Exit.isFailure(failed)).toBe(true)
      expect(capturedRefs.length).toBeGreaterThan(0)
      controls.failBound = undefined
      for (const [index, ref] of capturedRefs.entries()) {
        const replay = yield* settleTool(registry, call({ ref }, "discarded-" + index))
        expect(replay.result.type).toBe("error")
        expect(replay.output).toBeUndefined()
      }
    }), { failBound: "fail-bound" }),
  )

  it.live("does not activate prepared references from an interrupted settlement", () =>
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      return yield* withTools(({ root, registry, capturedRefs }) => Effect.gen(function* () {
        yield* Effect.promise(() => Bun.write(path.join(root, "interrupted.txt"), "first\nsecond"))
        const pending = yield* settleTool(registry, call({ path: "interrupted.txt", limit: 1 }, "held"))
          .pipe(Effect.forkChild)
        yield* Deferred.await(entered)
        yield* Fiber.interrupt(pending)
        expect(Exit.isFailure(yield* Fiber.await(pending))).toBe(true)
        expect(capturedRefs.length).toBeGreaterThan(0)
        for (const [index, ref] of capturedRefs.entries()) {
          const replay = yield* settleTool(registry, call({ ref }, "interrupted-ref-" + index))
          expect(replay.result.type).toBe("error")
          expect(replay.output).toBeUndefined()
        }
      }), { hold: { callID: "held", entered, release } })
    }),
  )
})

function receipt(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(Schema.Struct({ read: Receipt }))(settled.output?.structured).read
}

function nextRef(settled: ToolRegistry.Settlement) {
  const next = receipt(settled).next
  if (!next) throw new Error("Expected a prepared next read")
  expect(next.ref).toMatch(/^readref_[a-f0-9]{32}$/)
  expect(nativeText(settled)).toContain(JSON.stringify({ ref: next.ref }))
  return next.ref
}

function replayRef(settled: ToolRegistry.Settlement) {
  const replay = receipt(settled).replay
  if (!replay) throw new Error("Expected exact retained-rendering recovery")
  expect(replay.ref).toMatch(/^readref_[a-f0-9]{32}$/)
  expect(nativeText(settled)).toContain(JSON.stringify({ ref: replay.ref }))
  return replay.ref
}

function nativeText(settled: ToolRegistry.Settlement) {
  if (settled.result.type !== "text" || typeof settled.result.value !== "string")
    throw new Error("Expected native read text; got " + settled.result.type + ": " + String(settled.result.value))
  return settled.result.value
}

function withTools<A, E, R>(
  body: (services: {
    root: string
    registry: ToolRegistry.Interface
    reads: FileReads.Interface
    controls: Controls
    requests: PermissionV2.AssertInput[]
    capturedRefs: string[]
  }) => Effect.Effect<A, E, R>,
  controls: Controls = {},
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const requests: PermissionV2.AssertInput[] = []
      const capturedRefs: string[] = []
      const replacements: LayerNode.Replacements = [
        [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
        [Location.node, Layer.succeed(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(controls.aliasRoot ? path.join(tmp.path, "alias") : tmp.path) })),
        )],
        [Config.node, Layer.succeed(Config.Service, Config.Service.of({
          entries: () => Effect.sync(() => [new Config.Document({
            type: "document",
            info: new Config.Info({
              ...(controls.limits ? { tool_output: new ConfigToolOutput.Info({
                max_lines: controls.limits.maxLines, max_bytes: controls.limits.maxBytes,
              }) } : {}),
            }),
          })]),
        }))],
        [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
          evaluate: () => Effect.die("unused"),
          authorize: () => Effect.die("unused"),
          askExplicit: () => Effect.die("unused"),
          assert: (input) => Effect.gen(function* () {
            requests.push(input)
            if (controls.denyRead && input.action === "read")
              return yield* Effect.fail(new PermissionV2.BlockedError({
                rules: [{ action: "read", resource: "*", effect: "deny" }],
              }))
          }),
          ask: () => Effect.die("unused"),
          reply: () => Effect.die("unused"),
          cancelSession: () => Effect.void,
          get: () => Effect.die("unused"),
          forSession: () => Effect.die("unused"),
          list: () => Effect.die("unused"),
        }))],
      ]
      const outputs = Layer.effect(ToolOutputStore.Service, Effect.gen(function* () {
        const real = yield* ToolOutputStore.Service
        return ToolOutputStore.Service.of({
          ...real,
          bound: (input) => Effect.gen(function* () {
            const hold = controls.hold?.callID === input.toolCallID ? controls.hold : undefined
            if (hold || controls.failBound === input.toolCallID) {
              const text = input.output.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("")
              capturedRefs.push(...Array.from(text.matchAll(/"ref":"(readref_[a-f0-9]{32})"/g), (match) => match[1]!))
            }
            if (hold) {
              yield* Deferred.succeed(hold.entered, undefined)
              yield* Deferred.await(hold.release)
            }
            if (controls.failBound === input.toolCallID)
              return yield* Effect.fail(new ToolOutputStore.StorageError({
                operation: "write", cause: new Error("injected retention failure"),
              }))
            if (controls.shrinkAtBound?.callID === input.toolCallID)
              controls.limits = controls.shrinkAtBound.limits
            return yield* real.bound(input)
          }),
        })
      })).pipe(Layer.provide(AppNodeBuilder.build(ToolOutputStore.node, replacements)))
      const alias = controls.aliasRoot
        ? Effect.promise(() => fs.symlink(tmp.path, path.join(tmp.path, "alias"), "dir"))
        : Effect.void
      return alias.pipe(Effect.andThen(Effect.gen(function* () {
        return yield* body({
          root: tmp.path,
          registry: yield* ToolRegistry.Service,
          reads: yield* FileReads.Service,
          controls,
          requests,
          capturedRefs,
        })
      }).pipe(Effect.provide(AppNodeBuilder.build(
        LayerNode.group([
          ToolRegistry.node,
          ToolRegistry.toolsNode,
          ToolOutputStore.node,
          FileReads.node,
          LocationMutation.node,
          ReadTool.node,
        ]),
        [...replacements, [ToolOutputStore.node, outputs]],
      )))))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
