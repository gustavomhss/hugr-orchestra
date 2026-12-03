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
import { ReadTool } from "@orchestra/core/tool/read"
import { ReadToolFileSystem } from "@orchestra/core/tool/read-filesystem"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_output")
const fragments = "JSONL source fragments: concatenate each record's decoded text in order.\n"
const Fragment = Schema.Struct({ line: PositiveInt, part: PositiveInt, text: Schema.String })
const Continuation = Schema.Struct({ path: Schema.String, offset: PositiveInt })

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
          expect(nativeText(settled)).toBe(source)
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
        expect(continuation.input).toEqual({ path: "long.txt", offset: 2 })
        const acquired = decodeFragments(continuation.body, 1)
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

  it.live("honors a small configured line budget without losing the source continuation inside its artifact", () =>
    withTools(
      ({ root, registry, store }) =>
        Effect.gen(function* () {
          expect(yield* store.limits()).toEqual({ maxLines: 6, maxBytes: ToolOutputStore.MAX_BYTES })
          const lines = Array.from({ length: 17 }, (_, index) => "line " + (index + 1) + ' "quoted" \\ literal')
          const source = lines.join("\n")
          yield* Effect.promise(() => Bun.write(path.join(root, "lines.txt"), source))

          const settled = yield* settleTool(registry, call({ path: "lines.txt", limit: 12 }, "limited-source"))
          expect(settled.output?.structured).toMatchObject({
            type: "text-page", offset: 1, truncated: true, next: 13,
          })
          const artifact = managedArtifact(settled, root)
          expectBudget(nativeText(settled), 6)

          // Two content lines leave room for the artifact's own continuation within the six-line budget.
          const recovered = yield* recoverArtifact(registry, artifact, 2, 6)
          expect(recovered).toBe(yield* Effect.promise(() => Bun.file(artifact).text()))
          const continuation = splitContinuation(recovered)
          expect(continuation.body).toBe(lines.slice(0, 12).join("\n"))
          expect(continuation.input).toEqual({ path: "lines.txt", offset: 13 })

          const resumed = yield* settleTool(registry, call(continuation.input, "limited-resume"))
          expect(resumed.outputPaths ?? []).toEqual([])
          expect(resumed.output?.structured).toMatchObject({ offset: 13, truncated: false })
          expectBudget(nativeText(resumed), 6)
          expect(continuation.body + "\n" + nativeText(resumed)).toBe(source)
        }),
      new Config.Info({ tool_output: new ConfigToolOutput.Info({ max_lines: 6 }) }),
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

function expectBudget(text: string, maxLines: number) {
  expect(text.split("\n").length).toBeLessThanOrEqual(maxLines)
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(ToolOutputStore.MAX_BYTES)
}

function managedArtifact(settled: ToolRegistry.Settlement, root: string) {
  expect(settled.outputPaths).toHaveLength(1)
  const artifact = settled.outputPaths?.[0]
  if (!artifact) throw new Error("Expected a managed output artifact")
  expect(path.dirname(artifact)).toBe(path.join(root, "state", ToolOutputStore.MANAGED_DIRECTORY))
  expect(nativeText(settled)).toContain(artifact)
  return artifact
}

function splitContinuation(text: string) {
  const match = /\n\nContinue reading source: read\((\{[^\n]+\})\)$/.exec(text)
  if (!match?.[1]) throw new Error("Expected a visible, executable read continuation")
  return {
    body: text.slice(0, match.index),
    input: Schema.decodeUnknownSync(Continuation)(JSON.parse(match[1])),
  }
}

function decodeFragments(text: string, sourceLine: number) {
  expect(text.startsWith(fragments)).toBe(true)
  return text.slice(fragments.length).split("\n").map((record, index) => {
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
) {
  return Effect.gen(function* () {
    const contents: string[] = []
    let offset = 1
    for (let pageIndex = 0; pageIndex < 128; pageIndex++) {
      const settled = yield* settleTool(registry, call(
        { path: artifact, offset, limit }, "artifact-" + pageIndex,
      ))
      // An artifact of escaped fragments must not recursively become more escaped fragments or another artifact.
      expect(settled.outputPaths ?? []).toEqual([])
      const page = Schema.decodeUnknownSync(ReadToolFileSystem.TextPage)(settled.output?.structured)
      expect(page.offset).toBe(offset)
      expect(page.representation).toBeUndefined()
      const visible = nativeText(settled)
      expectBudget(visible, maxLines)
      if (!page.truncated) {
        expect(visible).toBe(page.content)
        contents.push(visible)
        return contents.join("\n")
      }
      const continuation = splitContinuation(visible)
      expect(continuation.body).toBe(page.content)
      expect(continuation.input).toEqual({ path: artifact, offset: page.next })
      expect(continuation.input.offset).toBeGreaterThan(offset)
      contents.push(continuation.body)
      offset = continuation.input.offset
    }
    throw new Error("Artifact recovery did not terminate within the fixture's bounded page count")
  })
}

function withTools<A, E, R>(
  body: (services: {
    root: string
    registry: ToolRegistry.Interface
    store: ToolOutputStore.Interface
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
      })
    }).pipe(Effect.provide(AppNodeBuilder.build(
      // Acquisition, projection, settlement, retention and recovery all use the real services.
      LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, LocationMutation.node, ReadTool.node]),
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
