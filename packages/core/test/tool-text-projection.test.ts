import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { FSUtil } from "@orchestra/core/fs-util"
import { Global } from "@orchestra/core/global"
import { Config } from "@orchestra/core/config"
import { ConfigToolOutput } from "@orchestra/core/config/tool-output"
import { SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ToolTextProjection } from "../src/tool/text-projection"
import { ToolSafetyOutput } from "../src/tool-safety-output"
import { testEffect } from "./lib/effect"
import { tmpdir } from "./fixture/tmpdir"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_text_projection")

const withStore = <A, E, R>(
  limits: { maxLines: number; maxBytes: number },
  body: (store: ToolOutputStore.Interface) => Effect.Effect<A, E, R>,
) => Effect.acquireUseRelease(
  Effect.promise(() => tmpdir()),
  (tmp) => {
    const store = AppNodeBuilder.build(LayerNode.group([ToolOutputStore.node, FSUtil.node]), [
      [Global.node, Global.layerWith({ data: tmp.path })],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({
        entries: () => Effect.succeed([new Config.Document({
          type: "document",
          info: new Config.Info({ tool_output: new ConfigToolOutput.Info({
            max_lines: limits.maxLines, max_bytes: limits.maxBytes,
          }) }),
        })]),
      }))],
    ])
    return Effect.gen(function* () {
      const service = yield* ToolOutputStore.Service
      return yield* body(service)
    }).pipe(Effect.provide(store))
  },
  (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
)

describe("ToolTextProjection", () => {
  test("accepts exact identity and declines unknown or altered carriers", () => {
    const source = "same\nsame\nsame"
    const native = { structured: {}, content: [{ type: "text" as const, text: source }] }
    expect(ToolTextProjection.inspect(native, source)).toEqual([
      { sourceStart: 0, sourceEnd: source.length, targetStart: 0, targetEnd: source.length },
    ])

    const projection = ToolTextProjection.join([
      ToolTextProjection.literal("retained tail: "),
      ToolTextProjection.slice(ToolTextProjection.identity(source), source.length - 4),
    ])
    const output = { structured: {}, content: [{ type: "text" as const, text: projection.text }] }
    ToolTextProjection.record(output, source, projection)
    expect(ToolTextProjection.inspect(output, source)).toEqual([
      { sourceStart: 10, sourceEnd: 14, targetStart: 15, targetEnd: 19 },
    ])
    expect(ToolTextProjection.inspect({ ...output }, source)).toBeUndefined()
    expect(ToolTextProjection.inspect(output, "another source")).toBeUndefined()
    output.content[0].text = "changed"
    expect(ToolTextProjection.inspect(output, source)).toBeUndefined()
  })

  it.live("preserves exact disjoint origins through bounding and the later safety nudge", () => {
    const limits = { maxLines: 24, maxBytes: 1_000 }
    return withStore(limits, (store) => Effect.gen(function* () {
      // Identical source lines make a substring-based map ambiguous.
      const source = Array.from({ length: 120 }, () => "same🌕é".repeat(20)).join("\n")
      const bounded = yield* store.bound({
        sessionID, toolCallID: "call-repeated-lines",
        output: { structured: { source: "fixture" }, content: [{ type: "text", text: source }] },
      })
      const before = ToolTextProjection.inspect(bounded.output, source)
      if (!before) throw new Error("Expected bounded origin spans")
      const final = ToolSafetyOutput.nudge(bounded.output, bounded.outputPaths, limits)
      const spans = ToolTextProjection.inspect(final, source)
      if (!spans) throw new Error("Expected final origin spans")
      const text = ToolTextProjection.aggregate(final)

      expect(bounded.outputPaths).toHaveLength(1)
      expect(text).toContain("Context pressure:")
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(limits.maxBytes)
      expect(text.split("\n").length).toBeLessThanOrEqual(limits.maxLines)
      expect(spans.length).toBeGreaterThanOrEqual(2)
      expect(spans[0]?.sourceStart).toBe(0)
      expect(spans.at(-1)?.sourceEnd).toBe(source.length)
      expect(spans.some((span) => span.sourceStart > source.length / 2)).toBe(true)
      expect(spans.reduce((size, span) => size + span.sourceEnd - span.sourceStart, 0))
        .toBeLessThan(before.reduce((size, span) => size + span.sourceEnd - span.sourceStart, 0))
      for (const span of spans) {
        expect(text.slice(span.targetStart, span.targetEnd)).toBe(source.slice(span.sourceStart, span.sourceEnd))
        expect(text.slice(span.targetStart, span.targetEnd)).not.toContain("Context pressure:")
        expect(text.slice(span.targetStart, span.targetEnd)).not.toContain("output truncated")
        expect(source.charCodeAt(span.sourceStart) >= 0xdc00 && source.charCodeAt(span.sourceStart) <= 0xdfff).toBe(false)
        expect(source.charCodeAt(span.sourceEnd - 1) >= 0xd800 && source.charCodeAt(span.sourceEnd - 1) <= 0xdbff).toBe(false)
      }
    }))
  })

  it.live("keeps the existing line preview and four-line nudge spelling unchanged", () => {
    const limits = { maxLines: 8, maxBytes: 2_000 }
    return withStore(limits, (store) => Effect.gen(function* () {
      const source = Array.from({ length: 20 }, (_, index) => "line " + (index + 1)).join("\n")
      const bounded = yield* store.bound({
        sessionID, toolCallID: "call-lines",
        output: { structured: {}, content: [{ type: "text", text: source }] },
      })
      expect(ToolTextProjection.aggregate(bounded.output)).toBe(
        "line 1\nline 2\n\n... output truncated; full content saved to " + bounded.outputPaths[0] + " ...\n\nline 19\nline 20",
      )
      const hint = "Context pressure: 2000-byte/4-line tool budget exceeded. Read bounded slices from " +
        bounded.outputPaths[0] + "; use existing Session compaction, not full transcript dumps."
      const final = ToolSafetyOutput.nudge(bounded.output, bounded.outputPaths, { maxLines: 4, maxBytes: 2_000 })
      expect(ToolTextProjection.aggregate(final)).toBe(hint + "\n\nline 1")
      expect(ToolTextProjection.inspect(final, source)).toEqual([
        { sourceStart: 0, sourceEnd: 6, targetStart: hint.length + 2, targetEnd: hint.length + 8 },
      ])
    }))
  })

  test("keeps a prepared recovery hint under a two-line budget without claiming source coverage", () => {
    const source = "source data to recover"
    const output = { structured: {}, content: [{ type: "text" as const, text: source }] }
    const hint = 'Output truncated. Recover retained content: read({"ref":"read_ref_fixture"}).'
    const final = ToolSafetyOutput.nudge(output, ["/managed/output"], { maxLines: 2, maxBytes: 512 }, hint)
    expect(ToolTextProjection.aggregate(final)).toBe(hint)
    expect(ToolTextProjection.inspect(final, source)).toEqual([])
  })
})
