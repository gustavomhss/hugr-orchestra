import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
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
import { ReadChanges } from "../src/tool/read-changes"
import { ReadBaselines } from "../src/tool/read-baselines"
import { ReadStructure } from "../src/tool/read-structure"
import { ReadSymbols } from "../src/tool/read-symbols"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_changes")
const Receipt = Schema.Struct({
  representation: Schema.String,
  revision: Schema.Struct({ kind: Schema.Literal("sha256"), digest: Schema.String }),
  baseline: ReadBaselines.Receipt.pipe(Schema.optional),
  changes: ReadChanges.Receipt.pipe(Schema.optional),
  delivered: Schema.Struct({
    verified: Schema.Boolean, complete: Schema.Boolean,
    ranges: Schema.Array(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  }),
  replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  next: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
})
const Delta = Schema.Struct({
  unit: Schema.Literal("utf16"),
  patches: Schema.Array(Schema.Struct({
    start: Schema.Number, end: Schema.Number, text: Schema.String, removed: Schema.String,
  })),
})
type Limits = { maxLines: number; maxBytes: number }
type Controls = {
  denyRead?: boolean
  failRetain?: boolean
  inspect?: ReadSymbols.Interface["inspect"]
  limits?: Limits
  shrinkAtBound?: { callID: string; limits: Limits }
}
const call = (input: unknown, id: string) => ({
  sessionID, ...toolIdentity, call: { type: "tool-call" as const, id, name: "read", input },
})

describe("explicit retained read comparisons", () => {
  it.live("publishes a compact baseline on an ordinary read and reconstructs Unicode insertion/deletion", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const before = "start 😀\r\nold body\nlast\n"
      const after = "start 😃\r\nnew body\ninserted\nlast\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "source.txt"), before))
      const first = yield* settleTool(registry, call({ path: "source.txt" }, "base"))
      const base = baseline(first)
      expect(base.scope).toEqual({ kind: "file" })
      expect(nativeText(first)).toContain("Baseline file: " + base.id)
      expect(nativeText(first).endsWith(before)).toBe(true)
      yield* Effect.promise(() => Bun.write(path.join(root, "source.txt"), after))
      const changed = yield* settleTool(registry, call({ path: "source.txt", select: { since: base.id } }, "diff"))
      expect(reconstruct(before, delta(changed))).toBe(after)
      expect(receipt(changed).changes).toMatchObject({
        beforeLength: before.length, afterLength: after.length, unchanged: false, missing: false,
        before: { kind: "sha256", digest: createHash("sha256").update(before).digest("hex") },
        after: { kind: "sha256", digest: createHash("sha256").update(after).digest("hex") },
      })
      expect(receipt(changed).delivered.ranges).toEqual([])
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("treats a fully acquired empty positional read as an empty file baseline", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "empty.txt"), ""))
      const first = yield* settleTool(registry, call({ path: "empty.txt", offset: 1, limit: 1 }, "empty-base"))
      const base = baseline(first)
      expect(base.scope).toEqual({ kind: "file" })
      const unchanged = yield* settleTool(registry, call({ path: "empty.txt", select: { since: base.id } }, "empty-same"))
      expect(delta(unchanged).patches).toEqual([])
      expect(receipt(unchanged).changes).toMatchObject({ unchanged: true, missing: false, beforeLength: 0, afterLength: 0 })
      yield* Effect.promise(() => Bun.write(path.join(root, "empty.txt"), "new\r\ncontent"))
      const inserted = yield* settleTool(registry, call({ path: "empty.txt", select: { since: base.id } }, "empty-filled"))
      expect(reconstruct("", delta(inserted))).toBe("new\r\ncontent")
      expect(receipt(inserted).changes).toMatchObject({ unchanged: false, missing: false })
    })),
  )

  it.live("compares only the declared positional line window", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "lines.txt"), "outside\r\none\r\ntwo\r\nafter\r\n"))
      const first = yield* settleTool(registry, call({ path: "lines.txt", offset: 2, limit: 2 }, "line-base"))
      const base = baseline(first)
      expect(base.scope).toEqual({ kind: "lines", offset: 2, count: 2, normalization: "lf" })
      yield* Effect.promise(() => Bun.write(path.join(root, "lines.txt"), "changed outside\nnew one\ntwo\nchanged after\n"))
      const changed = yield* settleTool(registry, call({ path: "lines.txt", select: { since: base.id } }, "line-diff"))
      expect(reconstruct("one\ntwo", delta(changed))).toBe("new one\ntwo")
      expect(nativeText(changed)).toContain("positions")
      expect(nativeText(changed)).not.toContain("changed outside")
      expect(nativeText(changed)).not.toContain("changed after")
    })),
  )

  it.live("re-resolves a section moved by preceding edits without widening the scope", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const section = "# Target\nold\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "guide.md"), "# Before\nfirst\n" + section + "# After\nlast\n"))
      const first = yield* settleTool(registry, call({ path: "guide.md", select: { heading: "Target" } }, "section-base"))
      const base = baseline(first)
      expect(base.scope.kind).toBe("selection")
      yield* Effect.promise(() => Bun.write(path.join(root, "guide.md"),
        "# Intro\nextra\n# Before\nfirst\n# Target\nnew\n# After\nlast\n"))
      const changed = yield* settleTool(registry, call({ path: "guide.md", select: { since: base.id } }, "section-diff"))
      expect(reconstruct(section, delta(changed))).toBe("# Target\nnew\n")
      expect(nativeText(changed)).not.toContain("extra")
      expect(receipt(changed).changes?.scope.kind).toBe("selection")
    })),
  )

  it.live("preserves a literal carriage return before a positional line terminator", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const file = path.join(root, "carriage-return.txt")
      yield* Effect.promise(() => Bun.write(file, "outside\ninitial\r\r\noutside"))
      const first = yield* settleTool(registry, call({ path: "carriage-return.txt", offset: 2, limit: 1 }, "cr-base"))
      const input = { path: "carriage-return.txt", select: { since: baseline(first).id } }
      const unchanged = yield* settleTool(registry, call(input, "cr-same"))
      expect(receipt(unchanged).changes?.unchanged).toBe(true)
      expect(delta(unchanged).patches).toEqual([])

      yield* Effect.promise(() => Bun.write(file, "outside\nedited\r\r\noutside"))
      const changed = delta(yield* settleTool(registry, call(input, "cr-diff")))
      expect(reconstruct("initial\r", changed)).toBe("edited\r")
    })),
  )

  it.live("reports an unchanged selection separately from a changed whole-source fingerprint", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "object.json"), '{"target":null,"other":1}'))
      const first = yield* settleTool(registry, call({ path: "object.json", select: { pointer: "/target" } }, "null-base"))
      yield* Effect.promise(() => Bun.write(path.join(root, "object.json"), '{"target":null,"other":2}'))
      const changed = yield* settleTool(registry, call({
        path: "object.json", select: { since: baseline(first).id },
      }, "null-diff"))
      expect(delta(changed).patches).toEqual([])
      const info = receipt(changed).changes
      expect(info?.unchanged).toBe(true)
      expect(info?.before.digest).not.toBe(info?.after.digest)
      expect(info?.scope.kind).toBe("selection")
    })),
  )

  it.live("represents deletion of a selected value without confusing it with unchanged empty content", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "delete.json"), '{"target":"old","other":1}'))
      const first = yield* settleTool(registry, call({ path: "delete.json", select: { pointer: "/target" } }, "delete-base"))
      yield* Effect.promise(() => Bun.write(path.join(root, "delete.json"), '{"other":1}'))
      const changed = yield* settleTool(registry, call({
        path: "delete.json", select: { since: baseline(first).id },
      }, "delete-diff"))
      expect(reconstruct('"old"', delta(changed))).toBe("")
      expect(receipt(changed).changes).toMatchObject({ missing: true, unchanged: false, afterLength: 0 })
    })),
  )

  it.live("refuses a newly ambiguous section with an explicit fresh-selection recovery", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "duplicate.md"), "# Target\nold\n"))
      const first = yield* settleTool(registry, call({ path: "duplicate.md", select: { heading: "Target" } }, "ambiguous-base"))
      yield* Effect.promise(() => Bun.write(path.join(root, "duplicate.md"), "# Target\nold\n# Target\nother\n"))
      const changed = yield* settleTool(registry, call({
        path: "duplicate.md", select: { since: baseline(first).id },
      }, "ambiguous-diff"))
      expect(changed.result.type).toBe("error")
      expect(String(changed.result.value)).toMatch(/ambiguous.*read the selection/i)
    })),
  )

  it.live("compares the chosen heading span at its original revision", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const file = path.join(root, "candidates.md")
      const left = "# Target\nleft\n"
      const right = "# Target\nlonger right\n"
      yield* Effect.promise(() => Bun.write(file, left + right))
      const listed = yield* settleTool(registry, call({
        path: "candidates.md", select: { heading: "Target" },
      }, "candidate-list"))
      const candidate = Schema.decodeUnknownSync(ReadStructure.Page)(listed.output?.structured).candidates?.[1]
      if (!candidate) throw new Error("Expected the second heading candidate")
      const chosen = yield* settleTool(registry, call({ ref: candidate.ref }, "candidate-choice"))
      const base = baseline(chosen)
      expect(base.scope).toEqual({
        kind: "selection", select: { heading: "Target" }, start: left.length, end: left.length + right.length,
      })

      const input = { path: "candidates.md", select: { since: base.id } }
      const unchanged = yield* settleTool(registry, call(input, "candidate-same"))
      expect(receipt(unchanged).changes).toMatchObject({
        unchanged: true, scope: base.scope, beforeLength: right.length, afterLength: right.length,
      })
      expect(delta(unchanged).patches).toEqual([])

      yield* Effect.promise(() => Bun.write(file, left + right + "edited\n"))
      const ambiguous = yield* settleTool(registry, call(input, "candidate-diff"))
      expect(ambiguous.result.type).toBe("error")
      expect(String(ambiguous.result.value)).toMatch(/ambiguous.*read the selection/i)
    })),
  )

  it.live("reports a deleted source without inventing an empty-file revision", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "gone.txt"), "old source"))
      const first = yield* settleTool(registry, call({ path: "gone.txt" }, "gone-base"))
      yield* Effect.promise(() => fs.rm(path.join(root, "gone.txt")))
      const changed = yield* settleTool(registry, call({
        path: "gone.txt", select: { since: baseline(first).id },
      }, "gone-diff"))
      expect(changed.result.type).toBe("error")
      expect(String(changed.result.value)).toMatch(/current source is missing.*no live file revision/)
      expect(changed.output).toBeUndefined()
    })),
  )

  it.live("omits an unavailable optional baseline while preserving an ordinary successful read", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      controls.failRetain = true
      yield* Effect.promise(() => Bun.write(path.join(root, "available.txt"), "available content"))
      const settled = yield* settleTool(registry, call({ path: "available.txt" }, "retention-unavailable"))
      expect(nativeText(settled)).toBe("available content")
      expect(receipt(settled).baseline).toBeUndefined()
      expect(receipt(settled).delivered.complete).toBe(true)
      expect(settled.outputPaths ?? []).toEqual([])
    })),
  )

  it.live("rejects missing baselines, mixed selector variants, and baseline IDs used as ready refs", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "input.txt"), "source"))
      const first = yield* settleTool(registry, call({ path: "input.txt" }, "input-base"))
      for (const [index, input] of [
        { path: "input.txt", select: { since: "readbase_" + "0".repeat(32) } },
        { path: "input.txt", select: { since: baseline(first).id, heading: "X" } },
        { ref: baseline(first).id },
      ].entries()) {
        const failed = yield* settleTool(registry, call(input, "invalid-" + index))
        expect(failed.result.type).toBe("error")
      }
    })),
  )

  it.live("reauthorizes retained comparison bytes and refuses another source or session", () =>
    withTools(({ root, registry, controls, requests }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "private.txt"), "SECRET BASELINE"))
      yield* Effect.promise(() => Bun.write(path.join(root, "other.txt"), "other"))
      const first = yield* settleTool(registry, call({ path: "private.txt" }, "private-base"))
      const base = baseline(first)
      const other = yield* settleTool(registry, call({ path: "other.txt", select: { since: base.id } }, "other-source"))
      expect(other.result.type).toBe("error")
      expect(String(other.result.value)).toContain("another source")
      const session = yield* settleTool(registry, {
        ...call({ path: "private.txt", select: { since: base.id } }, "other-session"),
        sessionID: SessionV2.ID.make("ses_unrelated"),
      })
      expect(session.result.type).toBe("error")
      controls.denyRead = true
      const denied = yield* settleTool(registry, call({ path: "private.txt", select: { since: base.id } }, "denied"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).not.toContain("SECRET BASELINE")
      expect(requests.at(-1)?.action).toBe("read")
    })),
  )

  it.live("recovers a bounded large diff from retained bytes after a second live edit", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const before = "before\n" + "a".repeat(3_000)
      const after = "after\n" + '😀"\\'.repeat(1_000)
      yield* Effect.promise(() => Bun.write(path.join(root, "large.txt"), before))
      const first = yield* settleTool(registry, call({ path: "large.txt" }, "large-base"))
      yield* Effect.promise(() => Bun.write(path.join(root, "large.txt"), after))
      controls.shrinkAtBound = { callID: "large-diff", limits: { maxLines: 2, maxBytes: 768 } }
      const changed = yield* settleTool(registry, call({
        path: "large.txt", select: { since: baseline(first).id },
      }, "large-diff"))
      let ref: string | undefined = receipt(changed).replay?.ref
      expect(ref).toBeDefined()
      expect(receipt(changed).delivered.complete).toBe(false)
      yield* Effect.promise(() => Bun.write(path.join(root, "large.txt"), "unrelated current"))
      const fragments: string[] = []
      for (let index = 0; ref && index < 200; index++) {
        const recovered: ToolRegistry.Settlement = yield* settleTool(registry, call({ ref }, "recover-" + index))
        const page = Schema.decodeUnknownSync(Schema.Struct({ content: Schema.String }))(recovered.output?.structured)
        fragments.push(page.content)
        ref = receipt(recovered).next?.ref
      }
      expect(ref).toBeUndefined()
      expect(reconstruct(before, Schema.decodeUnknownSync(Delta)(JSON.parse(fragments.join(""))))).toBe(after)
    })),
  )

  it.live("keeps replacement endpoints outside UTF-16 surrogate pairs", () => Effect.sync(() => {
    for (const [before, after] of [
      ["😀", "😃"], ["a😀b", "aX😀b"], ["a😀b", "ab"], ["", "😀"], ["😀", ""],
      ["a\r\nb", "a\nb"], ["same", "same"],
    ]) {
      const value = ReadChanges.patch(before!, after!)
      expect(before!.slice(0, value.start) + value.text + before!.slice(value.end)).toBe(after)
      expect(value.removed).toBe(before!.slice(value.start, value.end))
      expect(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(value.text))).toBe(value.text)
      expect(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(value.removed))).toBe(value.removed)
    }
  }))
})

function receipt(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(Schema.Struct({ read: Receipt }))(settled.output?.structured).read
}
function baseline(settled: ToolRegistry.Settlement) {
  const value = receipt(settled).baseline
  if (!value) throw new Error("Expected retained comparison baseline")
  expect(value.id).toMatch(/^readbase_[a-f0-9]{32}$/)
  return value
}
function delta(settled: ToolRegistry.Settlement) {
  const page = Schema.decodeUnknownSync(ReadChanges.Page)(settled.output?.structured)
  return Schema.decodeUnknownSync(Delta)(JSON.parse(page.content))
}
function reconstruct(before: string, change: typeof Delta.Type) {
  return [...change.patches].reverse().reduce((text, patch) =>
    text.slice(0, patch.start) + patch.text + text.slice(patch.end), before)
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
    requests: PermissionV2.AssertInput[]
    indexCalls: { path: string; text: string }[]
    controls: Controls
  }) => Effect.Effect<A, E, R>,
  controls: Controls = {},
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const requests: PermissionV2.AssertInput[] = []
      const indexCalls: { path: string; text: string }[] = []
      const replacements: LayerNode.Replacements = [
        [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
        [Location.node, Layer.succeed(Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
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
        [ReadSymbols.node, Layer.succeed(ReadSymbols.Service, ReadSymbols.Service.of({
          inspect: (file, text) => Effect.suspend(() => {
            indexCalls.push({ path: file, text })
            return controls.inspect ? controls.inspect(file, text)
              : Effect.succeed({ candidates: [], complete: true, basis: "tree-sitter" as const })
          }),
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
          retain: (text, retention) => controls.failRetain
            ? Effect.fail(new ToolOutputStore.StorageError({ operation: "write", cause: new Error("fixture storage unavailable") }))
            : real.retain(text, retention),
          bound: (input) => Effect.gen(function* () {
            if (controls.shrinkAtBound?.callID === input.toolCallID)
              controls.limits = controls.shrinkAtBound.limits
            return yield* real.bound(input)
          }),
        })
      })).pipe(Layer.provide(AppNodeBuilder.build(ToolOutputStore.node, replacements)))
      return Effect.gen(function* () {
        return yield* body({
          root: tmp.path,
          registry: yield* ToolRegistry.Service,
          reads: yield* FileReads.Service,
          requests,
          indexCalls,
          controls,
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
      )))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
