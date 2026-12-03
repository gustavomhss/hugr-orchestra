import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { ReadSymbols } from "../src/tool/read-symbols"

const absent = { documentSymbolSnapshot: () => Effect.succeed([]) }
const inspect = (path: string, text: string) => Effect.runPromise(ReadSymbols.inspect(absent, path, text))
const span = (startLine: number, start: number, endLine: number, end: number) => ({
  start: { line: startLine, character: start },
  end: { line: endLine, character: end },
})

describe("read symbol source spans", () => {
  test("normalizes nested LSP symbols against a synchronized UTF-16 CRLF source", () => {
    const text = "// 😀\r\nclass Box {\r\n  run() { return 1 }\r\n}\r\n"
    const result = ReadSymbols.normalize("/work/a.ts", text, [{
      text,
      symbols: [{
        name: "Box", range: span(1, 0, 3, 1), selectionRange: span(1, 6, 1, 9),
        children: [{
          name: "run", range: span(2, 2, 2, 20), selectionRange: span(2, 2, 2, 5),
        }],
      }],
    }])
    expect(result.complete).toBe(true)
    expect(result.candidates.map((item) => [item.name, item.shortName, item.depth, item.line])).toEqual([
      ["Box", "Box", 0, 2], ["Box.run", "run", 1, 3],
    ])
    expect(text.slice(result.candidates[1].span.start, result.candidates[1].span.end)).toBe("run() { return 1 }")
    expect(result.candidates[1].select).toEqual({ symbol: "Box.run" })
  })

  test("rejects another source snapshot and stale name anchors", () => {
    const text = "const fresh = 1"
    const stale = { name: "stale", range: span(0, 0, 0, 15), selectionRange: span(0, 6, 0, 11) }
    expect(ReadSymbols.normalize("/work/a.ts", text, [{ text: "const stale = 1", symbols: [stale] }])).toMatchObject({
      candidates: [], complete: false, reason: "unverified-symbols",
    })
    expect(ReadSymbols.normalize("/work/a.ts", text, [{ text, symbols: [stale] }])).toMatchObject({
      candidates: [], complete: false,
    })
  })

  test("refuses foreign-file flat symbols, out-of-range children and surrogate splits", () => {
    const text = "class Box { run() {} }\n😀"
    const parent = {
      name: "Box", range: span(0, 0, 0, 21), selectionRange: span(0, 6, 0, 9),
      children: [{ name: "😀", range: span(1, 0, 1, 2), selectionRange: span(1, 0, 1, 2) }],
    }
    const result = ReadSymbols.normalize("/work/a.ts", text, [{ text, symbols: [
      parent,
      { name: "Box", location: { uri: "file:///work/b.ts", range: span(0, 6, 0, 9) } },
      { name: "\ud83d", range: span(1, 0, 1, 1), selectionRange: span(1, 0, 1, 1) },
    ] }])
    expect(result.complete).toBe(false)
    expect(result.candidates.map((item) => item.name)).toEqual(["Box"])
  })

  test("does not treat flat symbol locations as declaration spans", () => {
    const text = "const answer = 42"
    const symbols = [{ name: "answer", containerName: "config", location: {
      uri: "file:///work/a.ts", range: span(0, 6, 0, 12),
    } }]
    const result = ReadSymbols.normalize("/work/a.ts", text, [{ text, symbols }, { text, symbols }])
    expect(result).toMatchObject({ complete: false, reason: "flat-symbol-location", candidates: [] })
  })

  test("a name-only LSP location falls back to a full declaration from the captured source", async () => {
    const text = "export function answer() { return 42 }\n"
    const lsp = {
      documentSymbolSnapshot: () => Effect.succeed([{
        text,
        symbols: [{ name: "answer", location: { uri: "file:///work/a.ts", range: span(0, 16, 0, 22) } }],
      }]),
    }
    const result = await Effect.runPromise(ReadSymbols.inspect(lsp, "/work/a.ts", text))
    expect(result).toMatchObject({ complete: true, basis: "tree-sitter" })
    const candidate = result.candidates.find((item) => item.name === "answer")!
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe("export function answer() { return 42 }")
    expect(await Effect.runPromise(ReadSymbols.inspect(lsp, "/work/a.custom", text))).toMatchObject({
      complete: false, reason: "flat-symbol-location", candidates: [],
    })
  })

  test("reports an incomplete LSP set when its bounded traversal drops entries", () => {
    const text = "x"
    const item = { name: "x", range: span(0, 0, 0, 1), selectionRange: span(0, 0, 0, 1) }
    const result = ReadSymbols.normalize("/work/a.ts", text, [{ text, symbols: Array.from({ length: 4097 }, () => item) }])
    expect(result.complete).toBe(false)
    expect(result.reason).toBe("unverified-symbols")
    expect(result.candidates).toHaveLength(1)
  })

  test("uses a valid captured LSP result without needing a local grammar", async () => {
    const text = "custom"
    const result = await Effect.runPromise(ReadSymbols.inspect({
      documentSymbolSnapshot: (input) => Effect.succeed([{
        text: input.text,
        symbols: [{ name: "custom", range: span(0, 0, 0, 6), selectionRange: span(0, 0, 0, 6) }],
      }]),
    }, "/work/a.custom", text))
    expect(result).toMatchObject({ complete: true, basis: "lsp" })
    expect(result.candidates[0].span).toEqual({ start: 0, end: 6 })
  })

  test("reuses the existing TypeScript grammar with exact UTF-16 declaration spans", async () => {
    const text = '// 😀\r\nexport function picked() { return "é" }; export function other() { return 2 }\r\n' +
      "export namespace Box { export function run() { return 3 } }\r\n"
    const result = await inspect("/work/a.ts", text)
    expect(result).toMatchObject({ complete: true, basis: "tree-sitter" })
    const picked = result.candidates.find((item) => item.name === "picked")!
    expect(text.slice(picked.span.start, picked.span.end)).toBe('export function picked() { return "é" }')
    expect(result.candidates.find((item) => item.name === "Box.run")).toMatchObject({ shortName: "run", depth: 1 })
    expect(text.slice(picked.span.start, picked.span.end)).not.toContain("other")
  })

  test("does not include a neighboring binding from a multi-binding declaration", async () => {
    const text = "export const left = 1, right = 2;\n"
    const result = await inspect("/work/a.ts", text)
    expect(result.complete).toBe(true)
    expect(result.candidates.map((item) => text.slice(item.span.start, item.span.end))).toEqual(["left = 1", "right = 2"])
    const multiline = await inspect("/work/a.ts", "export const left = 1,\n  right = 2;\n")
    expect(multiline.candidates.find((item) => item.name === "right")?.line).toBe(2)
  })

  test("preserves decorated Python and nested method source", async () => {
    const text = "@decorate\nclass Box:\n    def run(self):\n        return '😀'\n\n"
    const result = await inspect("/work/a.py", text)
    expect(result.complete).toBe(true)
    const box = result.candidates.find((item) => item.name === "Box")!
    const run = result.candidates.find((item) => item.name === "Box.run")!
    expect(text.slice(box.span.start, box.span.end)).toStartWith("@decorate\nclass Box:")
    expect(text.slice(run.span.start, run.span.end)).toBe("def run(self):\n        return '😀'")
  })

  test("reads Go and Rust declarations through their existing grammars", async () => {
    for (const [path, text, name] of [
      ["/work/a.go", "package a\n\nfunc Value() int { return 42 }\n", "Value"],
      ["/work/a.rs", "pub fn value() -> u32 { 42 }\n", "value"],
    ]) {
      const result = await inspect(path, text)
      expect(result.complete).toBe(true)
      expect(result.candidates.some((item) => item.shortName === name)).toBe(true)
      const candidate = result.candidates.find((item) => item.shortName === name)!
      expect(text.slice(candidate.span.start, candidate.span.end)).toContain(name)
    }
  })

  test("falls back to the captured source when a server returns stale coordinates", async () => {
    const text = "export function fresh() { return 1 }\n"
    const result = await Effect.runPromise(ReadSymbols.inspect({
      documentSymbolSnapshot: () => Effect.succeed([{
        text: "export function stale() { return 1 }\n",
        symbols: [{ name: "stale", range: span(0, 0, 0, 36), selectionRange: span(0, 16, 0, 21) }],
      }]),
    }, "/work/a.ts", text))
    expect(result).toMatchObject({ complete: true, basis: "tree-sitter" })
    expect(result.candidates.map((item) => item.name)).toEqual(["fresh"])
  })

  test("reports unsupported, oversized and partially parsed sources explicitly", async () => {
    expect(await inspect("/work/a.unknown", "hello")).toMatchObject({
      candidates: [], complete: false, reason: "unsupported-language",
    })
    expect(await inspect("/work/a.ts", "x".repeat(2 * 1024 * 1024 + 1))).toMatchObject({
      candidates: [], complete: false, reason: "too-large",
    })
    expect(await inspect("/work/a.ts", "export function broken( {")).toMatchObject({
      complete: false, reason: "partial-parse",
    })
  })
})
