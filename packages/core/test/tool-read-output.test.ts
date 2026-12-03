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
import { AbsolutePath, PositiveInt } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { FileReads } from "../src/tool/file-reads"
import { ReadTool } from "@orchestra/core/tool/read"
import { ReadToolFileSystem } from "@orchestra/core/tool/read-filesystem"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_output")
const fragments = "JSONL source fragments: concatenate each record's decoded text in order."
const Fragment = Schema.Struct({ line: PositiveInt, part: PositiveInt, text: Schema.String })
const Continuation = Schema.Union([
  Schema.Struct({ path: Schema.String, offset: PositiveInt }),
  Schema.Struct({ ref: Schema.String }),
])
type ReadInput = { path: string; offset?: number; limit?: number } | { ref: string }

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

const call = (input: unknown, id: string) => ({
  sessionID,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name: "read", input },
})

describe("read output recovery through canonical settlement", () => {
  it.live("keeps whole and paged UTF-8 native without JSON escape inflation", () =>
    withTools(({ root, registry }) =>
      Effect.gen(function* () {
        const source = Array.from({ length: 40 }, () => '"\\'.repeat(500)).join("\n")
        expect(Buffer.byteLength(source)).toBeLessThan(ToolOutputStore.MAX_BYTES)
        expect(Buffer.byteLength(JSON.stringify(source))).toBeGreaterThan(ToolOutputStore.MAX_BYTES)
        yield* Effect.promise(() => Bun.write(path.join(root, "escaped.txt"), source))

        for (const [id, input] of [
          ["whole", { path: "escaped.txt" }],
          ["page", { path: "escaped.txt", offset: 1, limit: 40 }],
        ] as const) {
          const settled = yield* settleTool(registry, call(input, id))
          expect(withoutBaseline(nativeText(settled))).toBe(source)
          expect(settled.outputPaths ?? []).toEqual([])
          expect(settled.output?.structured).toMatchObject({ content: source })
          expect(settled.output?.structured).toMatchObject(
            id === "whole" ? { encoding: "utf8" } : { type: "text-page", offset: 1, truncated: false },
          )
        }
      }),
    ),
  )

  it.live("recovers long Unicode lines and CRLF losslessly from the managed artifact, then resumes the source", () =>
    withTools(({ root, registry }) =>
      Effect.gen(function* () {
        const first = "\uFEFF" + '😀é"\\'.repeat(9_000) + "\r\n"
        const last = 'tail 😀"\\'.repeat(400) + "\r\n"
        const source = first + last
        yield* Effect.promise(() => Bun.write(path.join(root, "long.txt"), source))

        const settled = yield* settleTool(registry, call({ path: "long.txt", limit: 1 }, "long-source"))
        expect(settled.output?.structured).toMatchObject({
          type: "text-page", representation: "line-chunks", offset: 1, truncated: true, next: 2,
        })
        const artifact = managedArtifact(settled, root)
        expectBudget(nativeText(settled), ToolOutputStore.MAX_LINES)

        // Recover only through read(path, offset, limit), including its model-facing text.
        const recovered = yield* recoverArtifact(registry, artifact, 7)
        expect(recovered).toBe(yield* Effect.promise(() => Bun.file(artifact).text()))
        const continuation = splitContinuation(recovered)
        expectContinuation(continuation.input, "long.txt", 2)
        const acquired = decodeFragments(recovered, 1)
        expect(Buffer.from(acquired)).toEqual(Buffer.from(first))

        const resumed = yield* settleTool(registry, call(continuation.input, "long-resume"))
        expect(resumed.outputPaths ?? []).toEqual([])
        expect(resumed.output?.structured).toMatchObject({
          type: "text-page", representation: "line-chunks", offset: 2, truncated: false,
        })
        expect(Buffer.from(acquired + decodeFragments(nativeText(resumed), 2))).toEqual(Buffer.from(source))
      }),
    ),
  )

  it.live("pages the source within a small configured line budget and preserves visible continuation", () =>
    withTools(
      ({ root, registry, store }) =>
        Effect.gen(function* () {
          expect(yield* store.limits()).toEqual({ maxLines: 6, maxBytes: ToolOutputStore.MAX_BYTES })
          const lines = Array.from({ length: 17 }, (_, index) => "line " + (index + 1) + ' "quoted" \\ literal')
          const source = lines.join("\n")
          yield* Effect.promise(() => Bun.write(path.join(root, "lines.txt"), source))

          const recovered: string[] = []
          let input: ReadInput = { path: "lines.txt", limit: 12 }
          for (let index = 0; index < 17; index++) {
            const settled = yield* settleTool(registry, call(input, "limited-source-" + index))
            expect(settled.outputPaths ?? []).toEqual([])
            const page = Schema.decodeUnknownSync(ReadToolFileSystem.TextPage)(settled.output?.structured)
            const visible = nativeText(settled)
            expectBudget(visible, 6)
            if (!page.truncated) {
              expect(withoutBaseline(visible)).toBe(page.content)
              recovered.push(withoutBaseline(visible))
              break
            }
            const next = page.next
            if (next === undefined) throw new Error("Truncated source page omitted its continuation offset")
            const continuation = splitContinuation(visible)
            expect(continuation.body).toBe(page.content)
            expectContinuation(continuation.input, "lines.txt", next)
            expect(next).toBeGreaterThan(page.offset)
            recovered.push(continuation.body)
            input = continuation.input
          }
          expect(recovered.length).toBeGreaterThan(1)
          expect(recovered.join("\n")).toBe(source)
        }),
      new Config.Info({ tool_output: new ConfigToolOutput.Info({ max_lines: 6 }) }),
    ),
  )

  it.live("recovers Unicode fragments under a two-line 1000-byte budget without recursive artifacts", () =>
    withTools(
      ({ root, registry, store }) =>
        Effect.gen(function* () {
          expect(yield* store.limits()).toEqual({ maxLines: 2, maxBytes: 1_000 })
          // This source line is below the old character threshold, but exceeds the effective byte budget.
          const first = '😀é"\\'.repeat(250) + "\r\n"
          const last = "tail"
          expect(first.length).toBeLessThan(2_000)
          expect(Buffer.byteLength(first)).toBeGreaterThan(1_000)
          yield* Effect.promise(() => Bun.write(path.join(root, "small-budget.txt"), first + last))

          const settled = yield* settleTool(registry, call({ path: "small-budget.txt", limit: 1 }, "small-budget"))
          expect(settled.output?.structured).toMatchObject({
            type: "text-page", representation: "line-chunks", offset: 1, truncated: true, next: 2,
          })
          const artifact = managedArtifact(settled, root)
          expectBudget(nativeText(settled), 2, 1_000)

          const recovered = yield* recoverArtifact(registry, artifact, 1, 2, 1_000)
          expect(recovered).toBe(yield* Effect.promise(() => Bun.file(artifact).text()))
          const continuation = splitContinuation(recovered)
          expectContinuation(continuation.input, "small-budget.txt", 2)
          const acquired = decodeFragments(recovered, 1)
          expect(Buffer.from(acquired)).toEqual(Buffer.from(first))

          const resumed = yield* settleTool(registry, call(continuation.input, "small-budget-resume"))
          expect(resumed.outputPaths ?? []).toEqual([])
          expectBudget(nativeText(resumed), 2, 1_000)
          const tail = Schema.decodeUnknownSync(ReadToolFileSystem.TextPage)(resumed.output?.structured)
          expect(tail.representation).toBe("line-chunks")
          expect(Buffer.from(acquired + decodeFragments(nativeText(resumed), 2))).toEqual(Buffer.from(first + last))
        }),
      new Config.Info({ tool_output: new ConfigToolOutput.Info({ max_lines: 2, max_bytes: 1_000 }) }),
    ),
  )

  it.live("refuses an impractical one-line recovery budget without committing a read baseline", () =>
    withTools(
      ({ root, registry, reads }) =>
        Effect.gen(function* () {
          const target = path.join(root, "impractical.txt")
          yield* Effect.promise(() => Bun.write(target, "x".repeat(1_500)))
          const settled = yield* settleTool(registry, call({ path: "impractical.txt", limit: 1 }, "impractical"))
          expect(settled.result).toEqual({
            type: "error",
            value: new ReadToolFileSystem.ReadOutputBudgetError({
              resource: "impractical.txt", maxLines: 1, maxBytes: 1_000,
            }).message,
          })
          expect(settled.outputPaths ?? []).toEqual([])
          expect(yield* reads.unchanged(sessionID, target)).toBeUndefined()
        }),
      new Config.Info({ tool_output: new ConfigToolOutput.Info({ max_lines: 1, max_bytes: 1_000 }) }),
    ),
  )
})

function nativeText(settled: ToolRegistry.Settlement) {
  const result = settled.result
  if (result.type !== "text" || typeof result.value !== "string")
    throw new Error("Expected one native text result, received " + result.type)
  expect(settled.output?.content).toEqual([{ type: "text", text: result.value }])
  return result.value
}

function expectBudget(text: string, maxLines: number, maxBytes = ToolOutputStore.MAX_BYTES) {
  expect(text.split("\n").length).toBeLessThanOrEqual(maxLines)
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(maxBytes)
}

function managedArtifact(settled: ToolRegistry.Settlement, root: string) {
  expect(settled.outputPaths).toHaveLength(1)
  const artifact = settled.outputPaths?.[0]
  if (!artifact) throw new Error("Expected a managed output artifact")
  expect(path.dirname(artifact)).toBe(path.join(root, "state", ToolOutputStore.MANAGED_DIRECTORY))
  const replay = Schema.decodeUnknownSync(Schema.Struct({
    read: Schema.Struct({
      replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
    }).pipe(Schema.optional),
  }))(settled.output?.structured).read?.replay
  expect(nativeText(settled)).toContain(replay ? JSON.stringify({ ref: replay.ref }) : artifact)
  return artifact
}

function withoutBaseline(text: string) {
  if (!text.startsWith("Baseline ")) return text
  const boundary = text.indexOf("\n")
  expect(text.slice(0, boundary)).toMatch(/^Baseline (file|lines \d+–\d+ \(positions\)): readbase_[a-f0-9]{32}$/)
  return text.slice(boundary + 1)
}

function splitContinuation(text: string) {
  const boundary = text.indexOf("\n")
  const header = boundary < 0 ? "" : text.slice(0, boundary)
  const match = /\bread\((\{[^\n]+\})\)/.exec(header)
  if (!match?.[1]) throw new Error("Expected a visible, executable read continuation in the metadata line")
  return {
    body: text.slice(boundary + 1),
    input: Schema.decodeUnknownSync(Continuation)(JSON.parse(match[1])),
  }
}

function expectContinuation(input: typeof Continuation.Type, path: string, offset: number) {
  if ("ref" in input) {
    expect(input.ref).toMatch(/^readref_[a-f0-9]{32}$/)
    return
  }
  expect(input).toEqual({ path, offset })
}

function decodeFragments(text: string, sourceLine: number) {
  const boundary = text.indexOf("\n")
  expect(boundary).toBeGreaterThan(0)
  expect(text.slice(0, boundary).startsWith(fragments)).toBe(true)
  return text.slice(boundary + 1).split("\n").map((record, index) => {
    expect(record.length).toBeLessThan(2_000)
    const fragment = Schema.decodeUnknownSync(Fragment)(JSON.parse(record))
    expect(fragment.line).toBe(sourceLine)
    expect(fragment.part).toBe(index + 1)
    return fragment.text
  }).join("")
}

function recoverArtifact(
  registry: ToolRegistry.Interface,
  artifact: string,
  limit: number,
  maxLines = ToolOutputStore.MAX_LINES,
  maxBytes = ToolOutputStore.MAX_BYTES,
) {
  return Effect.gen(function* () {
    const contents: string[] = []
    let offset = 1
    let input: ReadInput = { path: artifact, offset, limit }
    for (let pageIndex = 0; pageIndex < 128; pageIndex++) {
      const settled = yield* settleTool(registry, call(input, "artifact-" + pageIndex))
      // An artifact of escaped fragments must not recursively become more escaped fragments or another artifact.
      expect(settled.outputPaths ?? []).toEqual([])
      const page = Schema.decodeUnknownSync(ReadToolFileSystem.TextPage)(settled.output?.structured)
      expect(page.offset).toBe(offset)
      expect(page.representation).toBeUndefined()
      const visible = nativeText(settled)
      expectBudget(visible, maxLines, maxBytes)
      if (!page.truncated) {
        expect(withoutBaseline(visible)).toBe(page.content)
        contents.push(withoutBaseline(visible))
        return contents.join("\n")
      }
      const next = page.next
      if (next === undefined) throw new Error("Truncated artifact page omitted its continuation offset")
      const continuation = splitContinuation(visible)
      expect(continuation.body).toBe(page.content)
      expectContinuation(continuation.input, artifact, next)
      expect(next).toBeGreaterThan(offset)
      contents.push(continuation.body)
      offset = next
      input = continuation.input
    }
    throw new Error("Artifact recovery did not terminate within the fixture's bounded page count")
  })
}

function withTools<A, E, R>(
  body: (services: {
    root: string
    registry: ToolRegistry.Interface
    store: ToolOutputStore.Interface
    reads: FileReads.Interface
  }) => Effect.Effect<A, E, R>,
  info = new Config.Info({}),
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => Effect.gen(function* () {
      return yield* body({
        root: tmp.path,
        registry: yield* ToolRegistry.Service,
        store: yield* ToolOutputStore.Service,
        reads: yield* FileReads.Service,
      })
    }).pipe(Effect.provide(AppNodeBuilder.build(
      // Acquisition, projection, settlement, retention and recovery all use the real services.
      LayerNode.group([
        ToolRegistry.node,
        ToolRegistry.toolsNode,
        ToolOutputStore.node,
        FileReads.node,
        LocationMutation.node,
        ReadTool.node,
      ]),
      [
        [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
        [Location.node, Layer.succeed(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })),
        )],
        [PermissionV2.node, permission],
        [Config.node, Layer.succeed(
          Config.Service,
          Config.Service.of({
            entries: () => Effect.succeed([new Config.Document({ type: "document", info })]),
          }),
        )],
      ],
    ))),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
