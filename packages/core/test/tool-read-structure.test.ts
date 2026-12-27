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
import { ReadSymbols } from "../src/tool/read-symbols"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_structure")
const SelectionPage = Schema.Struct({
  type: Schema.Literal("selection-page"),
  representation: Schema.Literals(["source-span", "outline", "candidates"]),
  content: Schema.String,
  encoding: Schema.Literal("json-fragment").pipe(Schema.optional),
  start: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
  candidates: Schema.Array(Schema.Struct({
    name: Schema.String,
    line: Schema.Number,
    depth: Schema.Number,
    ref: Schema.String,
  })).pipe(Schema.optional),
})
const RetainedPage = Schema.Struct({
  type: Schema.Literal("retained-page"),
  encoding: Schema.Literal("json-fragment"),
  content: Schema.String,
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
})
const Receipt = Schema.Struct({
  representation: Schema.String,
  revision: Schema.Struct({ kind: Schema.Literal("sha256"), digest: Schema.String }),
  requested: Schema.Struct({ select: Schema.Unknown }),
  delivered: Schema.Struct({
    verified: Schema.Boolean,
    unit: Schema.Literal("bytes"),
    ranges: Schema.Array(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
    complete: Schema.Boolean,
  }),
  next: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
})
type Limits = { maxLines: number; maxBytes: number }
type Controls = {
  denyRead?: boolean
  inspect?: ReadSymbols.Interface["inspect"]
  limits?: Limits
  shrinkAtBound?: { callID: string; limits: Limits }
}

const call = (input: unknown, id: string) => ({
  sessionID,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name: "read", input },
})

describe("structural read through canonical settlement", () => {
  it.live("keeps ordinary reads independent of structural indexing", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const source = "export function ordinary() { return 'unchanged'; }\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "ordinary.ts"), source))
      const settled = yield* settleTool(registry, call({ path: "ordinary.ts" }, "ordinary"))
      expect(nativeText(settled)).toMatch(/^Baseline file: readbase_[a-f0-9]{32}\n/)
      expect(nativeText(settled).slice(nativeText(settled).indexOf("\n") + 1)).toBe(source)
      expect(settled.outputPaths ?? []).toEqual([])
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("returns a literal Markdown section with exact Unicode and CRLF source coverage", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const prefix = "\uFEFFIntro café 😀\r\n\r\n# Top\r\nopening\r\n"
      const chosen = "## Target\r\nfirst 😀\r\n### Child\r\nchild\r\n"
      const suffix = "## After\r\noutside\r\n"
      const source = prefix + chosen + suffix
      yield* Effect.promise(() => Bun.write(path.join(root, "guide.md"), source))
      const settled = yield* settleTool(registry, call({
        path: "guide.md", select: { heading: "Target" },
      }, "heading"))
      const page = selection(settled)
      expect(page.representation).toBe("source-span")
      expect(page.content).toBe(chosen)
      expect(page.start).toBe(prefix.length)
      expect(page.end).toBe(prefix.length + chosen.length)
      expect(nativeText(settled)).toContain(chosen)
      expect(nativeText(settled)).not.toContain("outside")
      expect(receipt(settled).requested.select).toEqual({ heading: "Target" })
      expect(receipt(settled).revision).toEqual({
        kind: "sha256", digest: createHash("sha256").update(source).digest("hex"),
      })
      expect(receipt(settled).delivered).toEqual({
        verified: true, unit: "bytes", complete: true,
        ranges: [{ start: Buffer.byteLength(prefix), end: Buffer.byteLength(prefix + chosen) }],
      })
      expect(receipt(settled).next).toBeUndefined()
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("distinguishes a literal JSON null, a missing pointer and the valid empty root pointer", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const source = ' \r\n{ "a/b": { "~key": [17, null, {"z":true}] }, "spare": false }\r\n'
      yield* Effect.promise(() => Bun.write(path.join(root, "values.json"), source))
      const selected = yield* settleTool(registry, call({
        path: "values.json", select: { pointer: "/a~1b/~0key/1" },
      }, "json-null"))
      expect(selection(selected).content).toBe("null")
      expect(receipt(selected).requested.select).toEqual({ pointer: "/a~1b/~0key/1" })
      expect(receipt(selected).delivered.ranges).toEqual([{
        start: Buffer.byteLength(source.slice(0, source.indexOf("null"))),
        end: Buffer.byteLength(source.slice(0, source.indexOf("null") + 4)),
      }])
      const missing = yield* settleTool(registry, call({
        path: "values.json", select: { pointer: "/a~1b/~0key/9" },
      }, "json-missing"))
      expect(missing.result.type).toBe("error")
      expect(String(missing.result.value)).toMatch(/missing|not found|does not exist|cannot find/i)
      expect(missing.output).toBeUndefined()
      const rootValue = yield* settleTool(registry, call({
        path: "values.json", select: { pointer: "" },
      }, "json-root"))
      expect(selection(rootValue).content).toBe(source.trim())
      expect(receipt(rootValue).requested.select).toEqual({ pointer: "" })
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("rejects nested conflicting or unknown selectors before source authorization", () =>
    withTools(({ root, registry, requests, indexCalls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "guide.md"), "# A\nbody\n"))
      for (const [index, input] of [
        { path: "guide.md", select: { heading: "A", pointer: "/a" } },
        { path: "guide.md", select: { symbol: "a", outline: true } },
        { path: "guide.md", select: { heading: "A", typo: true } },
        { path: "guide.md", select: { outline: false } },
        { path: "guide.md", select: {} },
        { path: "guide.md", select: { heading: "A" }, offset: 1 },
        { ref: "readref_" + "0".repeat(32), select: { heading: "A" } },
        { path: "guide.md", select: { pointer: 0 } },
        { path: "guide.md", selet: { heading: "A" } },
      ].entries()) {
        const settled = yield* settleTool(registry, call(input, "invalid-select-" + index))
        expect(settled.result.type).toBe("error")
        expect(String(settled.result.value)).toMatch(/select|input|ref|offset/i)
        expect(settled.output).toBeUndefined()
      }
      expect(requests).toEqual([])
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("returns explicit duplicate-heading candidates whose refs select the exact intended span", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const first = "# Duplicate\nleft\n"
      const second = "# Duplicate\nright\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "duplicates.md"), first + second))
      const ambiguity = yield* settleTool(registry, call({
        path: "duplicates.md", select: { heading: "Duplicate" },
      }, "duplicates"))
      const page = selection(ambiguity)
      expect(page.representation).toBe("candidates")
      expect(page.candidates?.map((candidate) => candidate.line)).toEqual([1, 3])
      expect(receipt(ambiguity).delivered.ranges).toEqual([])
      const candidates = page.candidates
      if (!candidates || candidates.length !== 2) throw new Error("Expected two explicit heading candidates")
      const left = yield* settleTool(registry, call({ ref: candidates[0]!.ref }, "left"))
      const right = yield* settleTool(registry, call({ ref: candidates[1]!.ref }, "right"))
      expect(selection(left).content).toBe(first)
      expect(selection(right).content).toBe(second)
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("keeps a selected continuation inside its literal section and preserves its line endings", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const prefix = "# Outside\nintro\n"
      const chosen = "# Chosen\nline 1\r\nline 2 😀\nline 3\n"
      const suffix = "# After\nDO NOT LEAK\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "selected.md"), prefix + chosen + suffix))
      let input: { path: string; select: { heading: string }; limit: number } | { ref: string } = {
        path: "selected.md", select: { heading: "Chosen" }, limit: 1,
      }
      const parts: string[] = []
      let position = prefix.length
      let complete = false
      for (let index = 0; index < 12; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call(input, "section-part-" + index))
        const page = selection(settled)
        expect(page.start).toBe(position)
        expect(page.end).toBeGreaterThan(page.start)
        expect(page.end - page.start).toBe(page.content.length)
        expect(page.end).toBeLessThanOrEqual(prefix.length + chosen.length)
        expect(nativeText(settled)).toContain(page.content)
        expect(nativeText(settled)).not.toContain("DO NOT LEAK")
        expect(receipt(settled).requested.select).toEqual({ heading: "Chosen" })
        parts.push(page.content)
        position = page.end
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (!next) {
          complete = true
          break
        }
        expect(nativeText(settled)).toContain(JSON.stringify({ ref: next.ref }))
        input = { ref: next.ref }
      }
      expect(complete).toBe(true)
      expect(position).toBe(prefix.length + chosen.length)
      expect(parts.join("")).toBe(chosen)
    })),
  )

  it.live("counts CR-only source lines without crossing the selected section", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const chosen = "# Chosen\rfirst\rsecond\r"
      yield* Effect.promise(() => Bun.write(path.join(root, "carriage.md"), chosen + "# After\rhidden\r"))
      let input: { path: string; select: { heading: string }; limit: number } | { ref: string } = {
        path: "carriage.md", select: { heading: "Chosen" }, limit: 1,
      }
      const parts: string[] = []
      for (let index = 0; index < 5; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call(input, "carriage-" + index))
        const page = selection(settled)
        parts.push(page.content)
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (!next) break
        input = { ref: next.ref }
      }
      expect(parts).toEqual(["# Chosen\r", "first\r", "second\r"])
      expect(parts.join("")).toBe(chosen)
    })),
  )

  it.live("reconstructs a selected JSON literal across two-line Unicode byte cuts", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const token = JSON.stringify('😀é"\\\r\n'.repeat(90))
      const prefix = '{"payload": '
      const source = prefix + token + ', "outside":"DO NOT LEAK"}'
      yield* Effect.promise(() => Bun.write(path.join(root, "small.json"), source))
      let input: { path: string; select: { pointer: string }; limit: number } | { ref: string } = {
        path: "small.json", select: { pointer: "/payload" }, limit: 1,
      }
      const parts: string[] = []
      let position = prefix.length
      let complete = false
      for (let index = 0; index < 128; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call(input, "byte-cut-" + index))
        const page = selection(settled)
        const text = nativeText(settled)
        expect(page.encoding).toBe("json-fragment")
        expect(page.start).toBe(position)
        expect(page.end).toBeGreaterThan(page.start)
        expect(page.end).toBe(page.start + page.content.length)
        expect(page.total).toBe(prefix.length + token.length)
        expect(JSON.parse(text.split("\n").at(-1)!).text).toBe(page.content)
        expect(Buffer.byteLength(text)).toBeLessThanOrEqual(512)
        expect(text.split("\n").length).toBeLessThanOrEqual(2)
        expect(settled.outputPaths ?? []).toEqual([])
        expect(receipt(settled).requested.select).toEqual({ pointer: "/payload" })
        expect(receipt(settled).delivered.verified).toBe(true)
        expect(receipt(settled).delivered.ranges).toEqual([{
          start: Buffer.byteLength(source.slice(0, page.start)),
          end: Buffer.byteLength(source.slice(0, page.end)),
        }])
        parts.push(page.content)
        position = page.end
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (!next) {
          complete = true
          break
        }
        input = { ref: next.ref }
      }
      expect(complete).toBe(true)
      expect(parts.length).toBeGreaterThan(1)
      expect(parts.join("")).toBe(token)
      expect(position).toBe(prefix.length + token.length)
    }), { limits: { maxLines: 2, maxBytes: 512 } }),
  )

  it.live("recovers the exact selected rendering after budget reduction and source mutation", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const target = path.join(root, "retained.md")
      const chosen = "# Chosen\n" + '😀é"\\'.repeat(400) + "\r\ninside end\n"
      const source = "# Before\noutside\n" + chosen + "# After\nDO NOT LEAK\n"
      yield* Effect.promise(() => Bun.write(target, source))
      const initial = yield* settleTool(registry, call({
        path: "retained.md", select: { heading: "Chosen" },
      }, "retain-selection"))
      expect(selection(initial).content).toBe(chosen)
      const initialReceipt = receipt(initial)
      const replay = initialReceipt.replay
      if (!replay) throw new Error("Expected retained recovery after the budget changed")
      expect(initial.outputPaths?.length).toBe(1)
      expect(initialReceipt.next).toBeUndefined()
      yield* Effect.promise(() => Bun.write(target, "The source has changed completely.\n"))
      let ref = replay.ref
      let position = 0
      let complete = false
      const parts: string[] = []
      for (let index = 0; index < 64; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call({ ref }, "retained-selection-" + index))
        const page = Schema.decodeUnknownSync(RetainedPage)(settled.output?.structured)
        const text = nativeText(settled)
        expect(page.position).toBe(position)
        expect(page.end).toBeGreaterThan(page.position)
        expect(page.end).toBe(page.position + page.content.length)
        expect(page.total).toBe(chosen.length)
        expect(JSON.parse(text.split("\n").at(-1)!).text).toBe(page.content)
        expect(Buffer.byteLength(text)).toBeLessThanOrEqual(768)
        expect(text.split("\n").length).toBeLessThanOrEqual(2)
        expect(settled.outputPaths ?? []).toEqual([])
        expect(receipt(settled).representation).toBe("source-span")
        expect(receipt(settled).requested.select).toEqual({ heading: "Chosen" })
        expect(receipt(settled).revision).toEqual(initialReceipt.revision)
        parts.push(page.content)
        position = page.end
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (page.end === page.total) {
          expect(next).toBeUndefined()
          complete = true
          break
        }
        if (!next) throw new Error("Expected retained continuation before the selected body ended")
        ref = next.ref
      }
      expect(complete).toBe(true)
      expect(parts.length).toBeGreaterThan(1)
      expect(parts.join("")).toBe(chosen)
    }), { shrinkAtBound: { callID: "retain-selection", limits: { maxLines: 2, maxBytes: 768 } } }),
  )

  it.live("refuses a stale selected continuation before returning new source bytes or advancing the guard", () =>
    withTools(({ root, registry, reads }) => Effect.gen(function* () {
      const target = path.join(root, "stale.md")
      const original = "# Chosen\nold first\nold second\n# After\noutside\n"
      const changed = "# Completely different\n"
      yield* Effect.promise(() => Bun.write(target, original))
      const initial = yield* settleTool(registry, call({
        path: "stale.md", select: { heading: "Chosen" }, limit: 1,
      }, "selection-before-change"))
      const next = nextRef(initial)
      yield* Effect.promise(() => Bun.write(target, changed))
      const resumed = yield* settleTool(registry, call({ ref: next }, "selection-after-change"))
      expect(resumed.result.type).toBe("error")
      expect(String(resumed.result.value)).toMatch(/changed|revision|stale/i)
      expect(String(resumed.result.value)).toMatch(/read|restart/i)
      expect(String(resumed.result.value)).not.toContain("Completely different")
      const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
      expect(guard?.(Buffer.from(original))).toBe(true)
      expect(guard?.(Buffer.from(changed))).toBe(false)
    })),
  )

  it.live("reauthorizes the original source when following an ambiguity candidate", () =>
    withTools(({ root, registry, requests, controls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "protected.md"), "# Same\nleft\n# Same\nright\n"))
      const ambiguity = yield* settleTool(registry, call({
        path: "protected.md", select: { heading: "Same" },
      }, "protected-candidates"))
      const candidate = selection(ambiguity).candidates?.[0]
      if (!candidate) throw new Error("Expected a prepared candidate")
      const before = requests.length
      controls.denyRead = true
      const denied = yield* settleTool(registry, call({ ref: candidate.ref }, "denied-candidate"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).toContain("permission rules deny")
      expect(requests.slice(before)).toContainEqual(expect.objectContaining({
        action: "read", resources: ["protected.md"],
      }))
      expect(denied.output).toBeUndefined()
    })),
  )

  it.live("selects a known symbol in one index request and emits its literal source span", () => {
    const prefix = "const before = 1;\n"
    const chosen = "function target() {\n  return '😀';\n}\n"
    const source = prefix + chosen + "const after = 2;\n"
    return withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const target = path.join(root, "symbols.ts")
      yield* Effect.promise(() => Bun.write(target, source))
      const settled = yield* settleTool(registry, call({
        path: "symbols.ts", select: { symbol: "target" },
      }, "known-symbol"))
      expect(selection(settled).content).toBe(chosen)
      expect(receipt(settled).requested.select).toEqual({ symbol: "target" })
      expect(receipt(settled).delivered.ranges).toEqual([{
        start: Buffer.byteLength(prefix), end: Buffer.byteLength(prefix + chosen),
      }])
      expect(indexCalls).toEqual([{
        path: yield* Effect.promise(() => fs.realpath(target)), text: source,
      }])
    }), {
      inspect: () => Effect.succeed({
        candidates: [{
          name: "target", shortName: "target", span: { start: prefix.length, end: prefix.length + chosen.length },
          line: 2, depth: 0, select: { symbol: "target" },
        }],
        complete: true,
        basis: "lsp",
      }),
    })
  })

  it.live("checks source permission before requesting symbol information", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "denied.ts"), "function hidden() {}\n"))
      const denied = yield* settleTool(registry, call({
        path: "denied.ts", select: { symbol: "hidden" },
      }, "denied-symbol"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).toContain("permission rules deny")
      expect(indexCalls).toEqual([])
    }), { denyRead: true }),
  )

  it.live("paginates an explicit outline without claiming its generated lines are source bytes", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const names = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]
      yield* Effect.promise(() => Bun.write(path.join(root, "outline.md"),
        names.map((name) => "# " + name + "\nbody one\nbody two\nbody three\n").join("")))
      let input: { path: string; select: { outline: true }; limit: number } | { ref: string } = {
        path: "outline.md", select: { outline: true }, limit: 2,
      }
      const found: string[] = []
      let complete = false
      for (let index = 0; index < 8; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call(input, "outline-" + index))
        const page = selection(settled)
        expect(page.representation).toBe("outline")
        expect(page.candidates?.length ?? 0).toBeGreaterThan(0)
        expect(page.candidates?.length ?? 0).toBeLessThanOrEqual(2)
        expect(receipt(settled).requested.select).toEqual({ outline: true })
        expect(receipt(settled).delivered.ranges).toEqual([])
        found.push(...(page.candidates ?? []).map((candidate) => candidate.name))
        if (index === 1) {
          const candidate = page.candidates?.[0]
          if (!candidate) throw new Error("Expected a second-page outline candidate")
          const selected = yield* settleTool(registry, call({ ref: candidate.ref }, "outline-candidate"))
          expect(selection(selected).content).toBe("# Gamma\nbody one\n")
          expect(receipt(selected).requested.select).toEqual({ heading: "Gamma" })
          expect(receipt(selected).next).toBeDefined()
        }
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (!next) {
          complete = true
          break
        }
        input = { ref: next.ref }
      }
      expect(complete).toBe(true)
      expect(found).toEqual(names)
      expect(indexCalls).toEqual([])
    })),
  )

  it.live("automatically gives a substantial code file a body-free outline with revision-bound expansion", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const prefix = Array.from({ length: 180 }, (_, i) => "// Context " + i).join("\n") + "\n"
      const parts = ["alpha", "beta", "gamma"].map((name) =>
        "export function " + name + "() { return '" + name.toUpperCase() + "_BODY' }\n")
      const source = prefix + parts.join("")
      const target = path.join(root, "large.ts")
      yield* Effect.promise(() => Bun.write(target, source))
      const initial = yield* settleTool(registry, call({ path: "large.ts" }, "auto-outline"))
      const page = selection(initial)
      expect(page.representation).toBe("outline")
      expect(page.total).toBe(3)
      expect(page.content).not.toContain("ALPHA_BODY")
      // Payload-only comparison; this does not claim lower total tokens or better task outcomes.
      expect(Buffer.byteLength(page.content, "utf8")).toBeLessThan(Buffer.byteLength(source, "utf8") / 3)
      expect(nativeText(initial)).toContain("offset:1")
      expect(indexCalls).toHaveLength(1)
      const first = page.candidates?.[0]
      if (!first) throw new Error("Expected expandable source")
      const expanded = yield* settleTool(registry, call({ ref: first.ref }, "auto-expand"))
      expect(selection(expanded).content).toBe(parts[0])
      expect(receipt(expanded).revision.digest).toBe(createHash("sha256").update(source).digest("hex"))
      const literal = yield* settleTool(registry, call({ path: "large.ts", offset: 1 }, "auto-literal"))
      const literalText = nativeText(literal)
      // The literal page keeps its ordinary contract and now also opens with the baseline receipt line.
      expect(literalText).toMatch(/^Baseline lines 1–183 \(positions\): readbase_[a-f0-9]{32}\n/)
      expect(literalText.slice(literalText.indexOf("\n") + 1)).toBe(source.trimEnd())
      expect(indexCalls).toHaveLength(1)
    }), {
      inspect: (_file, text) => Effect.succeed({
        complete: true, basis: "tree-sitter" as const,
        candidates: ["alpha", "beta", "gamma"].map((name) => {
          const start = text.indexOf("export function " + name)
          const end = text.indexOf("\n", start) + 1
          return { name, shortName: name, line: 181, depth: 0, symbolKind: "function",
            span: { start, end }, select: { symbol: name } }
        }),
      }),
    }),
  )

  it.live("auto-outlines a single class with multiple methods, not only top-level functions", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const prefix = Array.from({ length: 180 }, (_, i) => "// Context " + i).join("\n") + "\n"
      const implementation = "export class Service {\n  a() { return 'A_BODY' }\n" +
        "  b() { return 'B_BODY' }\n  c() { return 'C_BODY' }\n}\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "class.ts"), prefix + implementation))
      const result = yield* settleTool(registry, call({ path: "class.ts" }, "auto-class"))
      expect(selection(result).representation).toBe("outline")
      expect(selection(result).total).toBe(4)
      expect(nativeText(result)).not.toContain("A_BODY")
    }), {
      inspect: (_file, text) => Effect.succeed({
        complete: true, basis: "tree-sitter" as const,
        candidates: ["Service", "Service.a", "Service.b", "Service.c"].map((name) => {
          const signature = name === "Service" ? "export class Service" : name.split(".")[1] + "()"
          const start = text.indexOf(signature)
          return { name, shortName: name.split(".").at(-1)!, symbolKind: name === "Service" ? "class" : "method",
            line: 181, depth: name === "Service" ? 0 : 1,
            span: { start, end: name === "Service" ? text.length : text.indexOf("\n", start) },
            select: { symbol: name } }
        }),
      }),
    }),
  )

  it.live("keeps small, ambiguous, non-code and unstructured reads literal", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const source = Array.from({ length: 180 }, (_, i) => "// Context " + i).join("\n") + "\n" +
        "export function only() { return 1 }\n"
      yield* Effect.promise(() => Bun.write(path.join(root, "single.ts"), source))
      const single = yield* settleTool(registry, call({ path: "single.ts" }, "auto-single"))
      const singleText = nativeText(single)
      expect(singleText).toMatch(/^Baseline file: readbase_[a-f0-9]{32}\n/)
      expect(singleText.slice(singleText.indexOf("\n") + 1)).toBe(source)
      yield* Effect.promise(() => Bun.write(path.join(root, "notes.txt"), source))
      const notes = yield* settleTool(registry, call({ path: "notes.txt" }, "auto-notes"))
      const notesText = nativeText(notes)
      expect(notesText).toMatch(/^Baseline file: readbase_[a-f0-9]{32}\n/)
      expect(notesText.slice(notesText.indexOf("\n") + 1)).toBe(source)
      expect(indexCalls).toHaveLength(1)
      yield* Effect.promise(() => Bun.write(path.join(root, "small.ts"),
        "export function one() { return 1 }\nexport function two() { return 2 }\n"))
      const small = yield* settleTool(registry, call({ path: "small.ts" }, "auto-small"))
      expect(nativeText(small)).toContain("export function one()")
      expect(indexCalls).toHaveLength(1)
    }), {
      inspect: () => Effect.succeed({ complete: true, basis: "tree-sitter" as const,
        candidates: [{ name: "only", shortName: "only", line: 181, depth: 0,
          span: { start: 0, end: 1 }, select: { symbol: "only" } }],
      }),
    }),
  )

})

function selection(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(SelectionPage)(settled.output?.structured)
}

function receipt(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(Schema.Struct({ read: Receipt }))(settled.output?.structured).read
}

function nextRef(settled: ToolRegistry.Settlement) {
  const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
  if (!next) throw new Error("Expected a prepared selection continuation")
  expect(next.ref).toMatch(/^readref_[a-f0-9]{32}$/)
  expect(nativeText(settled)).toContain(JSON.stringify({ ref: next.ref }))
  return next.ref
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
