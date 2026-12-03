import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { CodeIndexTreeSitter } from "../src/research-toolkit/code-index/tree-sitter"
import { ReadSymbols } from "../src/tool/read-symbols"

const absent = { documentSymbolSnapshot: () => Effect.succeed([]) }
const inspect = (path: string, text: string) => Effect.runPromise(ReadSymbols.inspect(absent, path, text))

describe("literal code outlines and attached documentation", () => {
  test("uses a complete local grammar without invoking the language-server provider", async () => {
    const header = "export function local(value: string): number"
    const text = "/** Local declaration docs. */\n" + header + " { return value.length }\n"
    const result = await Effect.runPromise(ReadSymbols.inspect({
      documentSymbolSnapshot: () => { throw new Error("A complete local parse must not query the language server") },
    }, "/work/local.ts", text))
    expect(result).toMatchObject({ complete: true, basis: "tree-sitter" })
    expect(result.candidates).toHaveLength(1)
    expect(result.candidates[0]).toMatchObject({ name: "local", symbolKind: "function", signature: header })
    expect(text.slice(result.candidates[0].span.start, result.candidates[0].span.end)).toBe(text.trimEnd())
  })

  test("still consults synchronized LSP declarations for partial or empty local results", async () => {
    for (const text of [
      "export function target() { return 1 }\nfunction incomplete(",
      "const { target } = source;\n",
    ]) {
      const requests: { file: string; text: string }[] = []
      const result = await Effect.runPromise(ReadSymbols.inspect({
        documentSymbolSnapshot: (input) => Effect.sync(() => {
          requests.push(input)
          return [{ text, symbols: [{
            name: "target", kind: 12,
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: text.split("\n")[0].length } },
            selectionRange: {
              start: { line: 0, character: text.indexOf("target") },
              end: { line: 0, character: text.indexOf("target") + "target".length },
            },
          }] }]
        }),
      }, "/work/fallback.ts", text))
      expect(requests).toEqual([{ file: "/work/fallback.ts", text }])
      expect(result).toMatchObject({ complete: true, basis: "lsp" })
      expect(result.candidates).toHaveLength(1)
      expect(result.candidates[0].name).toBe("target")
      expect(result.candidates[0].signature).toBeUndefined()
    }
  })

  test("leaves a BOM outside a declaration while keeping its first-line documentation and CRLF", async () => {
    const chosen = "/** First declaration docs. */\r\nexport function first(): string { return 'café 😀' }"
    const text = "\uFEFF" + chosen + "\r\n"
    const result = await inspect("/work/bom.ts", text)
    const candidate = result.candidates.find((item) => item.name === "first")!
    expect(candidate.span.start).toBe(1)
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(chosen)
    expect(candidate.signature).toBe("export function first(): string")
  })

  test("keeps a typed object return intact while omitting the implementation", async () => {
    const header = "export async function convert<T extends { id: string }>(\r\n" +
      "  value: T,\r\n): Promise<{ id: string; meta: { ok: boolean } }>"
    const selected = "/** Convert a café record 😀. */\r\n" + header + " {\r\n" +
      "  // BODY_COMMENT stays in the expanded source.\r\n" +
      "  return { id: value.id, meta: { ok: true } };\r\n}"
    const text = "/* Copyright 2026 Example. All rights reserved. */\r\n" + selected +
      "\r\nexport function after() { return 'OUTSIDE' }\r\n"
    const result = await inspect("/work/typed.ts", text)
    expect(result.complete).toBe(true)
    const candidate = result.candidates.find((item) => item.name === "convert")!
    expect(candidate).toMatchObject({
      symbolKind: "function", signature: header, signatureTruncated: false,
      signatureBytes: Buffer.byteLength(header, "utf8"),
    })
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(selected)
    expect(candidate.signature).not.toContain("BODY_COMMENT")
    expect(candidate.signature).not.toContain("return {")
  })

  test("reads an exported TSX arrow without exposing its expression or a same-line neighbor", async () => {
    const header = "export const panel = (title: string): { rendered: JSX.Element } =>"
    const selected = "/** Render panel content. */\n" + header +
      " ({ rendered: <section>{title}</section> });"
    const text = selected + " export const neighbor = () => 'OUTSIDE';\n"
    const result = await inspect("/work/panel.tsx", text)
    expect(result.complete).toBe(true)
    const candidate = result.candidates.find((item) => item.name === "panel")!
    expect(candidate.signature).toBe(header)
    expect(candidate.signature).not.toContain("<section>")
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(selected)
  })

  test("retains class and nested-function hierarchy with literal modifiers", async () => {
    const text = "export class Box {\n" +
      "  /** Run with a typed result. */\n" +
      "  public async run(value: string): Promise<{ value: string }> {\n" +
      "    function nested(): number { return 7 }\n" +
      "    return { value };\n  }\n}\n"
    const result = await inspect("/work/box.ts", text)
    expect(result.complete).toBe(true)
    expect(result.candidates.find((item) => item.name === "Box")).toMatchObject({
      depth: 0, symbolKind: "class", signature: "export class Box",
    })
    const method = result.candidates.find((item) => item.name === "Box.run")!
    expect(method).toMatchObject({
      depth: 1, symbolKind: "method", signature: "public async run(value: string): Promise<{ value: string }>",
    })
    expect(text.slice(method.span.start, method.span.end)).toStartWith("/** Run with a typed result. */\n  public async run")
    expect(result.candidates.find((item) => item.name === "Box.run.nested")).toMatchObject({
      depth: 2, symbolKind: "function", signature: "function nested(): number",
    })
  })

  test("preserves Python comments, decorators, async, annotations and internal documentation", async () => {
    const header = '@audit("café 😀")\r\nasync def run(value: str) -> dict[str, str]:'
    const selected = "# run keeps its source documentation.\r\n" + header + "\r\n" +
      '    """BODY_DOCSTRING is part of the implementation."""\r\n' +
      "    # BODY_COMMENT\r\n    return {'value': value}"
    const text = "# SPDX-License-Identifier: MIT\r\n" + selected + "\r\n\r\ndef later():\r\n    pass\r\n"
    const result = await inspect("/work/worker.py", text)
    expect(result.complete).toBe(true)
    const candidate = result.candidates.find((item) => item.name === "run")!
    expect(candidate.signature).toBe(header)
    expect(candidate.signature).not.toContain("BODY_DOCSTRING")
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(selected)
  })

  test("associates Go documentation and keeps anonymous result types in the header", async () => {
    const header = "func Value() struct{ Number int }"
    const selected = "// Value returns a count.\n" + header + " {\n" +
      "  // BODY_COMMENT\n  return struct{ Number int }{Number: 42}\n}"
    const text = "package values\n\n" + selected + "\n"
    const result = await inspect("/work/value.go", text)
    expect(result.complete).toBe(true)
    const candidate = result.candidates.find((item) => item.shortName === "Value")!
    expect(candidate.signature).toBe(header)
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(selected)
  })

  test("preserves Rust outer docs and attributes without putting docs in the header", async () => {
    const header = "#[inline]\npub fn value() -> u32"
    const selected = "/// value returns a count.\n" + header + " {\n  // BODY_COMMENT\n  42\n}"
    const text = "//! Module documentation remains outside the function.\n" + selected + "\n"
    const result = await inspect("/work/value.rs", text)
    expect(result.complete).toBe(true)
    const candidate = result.candidates.find((item) => item.shortName === "value")!
    expect(candidate.signature).toBe(header)
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(selected)
  })

  test("leaves banners, detached docs and a previous declaration's trailing comment outside", async () => {
    for (const prefix of [
      "/* Module-wide utility banner */\n",
      "/** MIT License */\n",
      "/** Module banner */\n",
      "/** @fileoverview Utilities for the module. */\n",
      "// ===== MODULE UTILITIES =====\n",
      "/** Detached documentation. */\n\n",
      "export function earlier() {} // trailing comment belongs to earlier\n",
    ]) {
      const chosen = "export function chosen() { return 1 }"
      const text = prefix + chosen + "\n"
      const result = await inspect("/work/banners.ts", text)
      const candidate = result.candidates.find((item) => item.name === "chosen")!
      expect(text.slice(candidate.span.start, candidate.span.end)).toBe(chosen)
    }
  })

  test("does not merge an adjacent declaration's documentation into a multi-binding selection", async () => {
    const text = "/** Shared declaration docs. */\nexport const left = () => 1, right = () => 2;\n"
    const result = await inspect("/work/bindings.ts", text)
    const left = result.candidates.find((item) => item.name === "left")!
    const right = result.candidates.find((item) => item.name === "right")!
    expect(text.slice(left.span.start, left.span.end)).toBe("left = () => 1")
    expect(text.slice(right.span.start, right.span.end)).toBe("right = () => 2")
    expect(left.signature).toBe("left = () =>")
    expect(right.signature).toBe("right = () =>")
  })

  test("marks a bounded Unicode header without inserting text into the literal prefix", async () => {
    const header = 'export function long(value: "' + "😀é".repeat(180) + '"): string'
    const text = header + ' { return "BODY_SENTINEL" }\n'
    const result = await inspect("/work/long.ts", text)
    const candidate = result.candidates.find((item) => item.name === "long")!
    expect(candidate.signatureTruncated).toBe(true)
    expect(candidate.signatureBytes).toBe(Buffer.byteLength(header, "utf8"))
    expect(Buffer.byteLength(candidate.signature!, "utf8")).toBeLessThanOrEqual(CodeIndexTreeSitter.MAX_READ_SIGNATURE_BYTES)
    expect(header.startsWith(candidate.signature!)).toBe(true)
    expect(candidate.signature).not.toEndWith("\ud83d")
    expect(text.slice(candidate.span.start, candidate.span.end)).toContain("BODY_SENTINEL")
  })

  test("prefers captured grammar headers over LSP detail strings and narrower server ranges", async () => {
    const declaration = "export function target(): { count: number } { return { count: 7 } }"
    const text = "/** Target docs. */\n" + declaration + "\n"
    const result = await Effect.runPromise(ReadSymbols.inspect({
      documentSymbolSnapshot: () => Effect.succeed([{
        text,
        symbols: [{
          name: "target", kind: 12, detail: "INVENTED_HEADER_AND_BODY",
          range: { start: { line: 1, character: 0 }, end: { line: 1, character: declaration.length } },
          selectionRange: { start: { line: 1, character: 16 }, end: { line: 1, character: 22 } },
        }],
      }]),
    }, "/work/lsp.ts", text))
    expect(result.basis).toBe("tree-sitter")
    const candidate = result.candidates.find((item) => item.name === "target")!
    expect(candidate.signature).toBe("export function target(): { count: number }")
    expect(text.slice(candidate.span.start, candidate.span.end)).toBe(text.trimEnd())
  })

  test("keeps LSP-only declarations usable without inventing a source signature", async () => {
    const text = "custom"
    const result = await Effect.runPromise(ReadSymbols.inspect({
      documentSymbolSnapshot: () => Effect.succeed([{
        text,
        symbols: [{
          name: "custom", kind: 12, detail: "fabricated signature",
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 6 } },
          selectionRange: { start: { line: 0, character: 0 }, end: { line: 0, character: 6 } },
        }],
      }]),
    }, "/work/lsp.custom", text))
    expect(result).toMatchObject({ complete: true, basis: "lsp" })
    expect(result.candidates[0]).toMatchObject({ symbolKind: "function", span: { start: 0, end: 6 } })
    expect(result.candidates[0].signature).toBeUndefined()
  })

  test("read enrichment does not change the persisted code-index definition shape", async () => {
    const text = "/** Index parity. */\nexport function value(): number { return 42 }\n"
    const before = await Effect.runPromise(CodeIndexTreeSitter.extract("value.ts", text, "typescript"))
    const enriched = await Effect.runPromise(CodeIndexTreeSitter.read("value.ts", text, "typescript"))
    const after = await Effect.runPromise(CodeIndexTreeSitter.extract("value.ts", text, "typescript"))
    expect(after).toEqual(before)
    expect(before.definitions[0]).not.toHaveProperty("signature")
    expect(before.definitions[0]).not.toHaveProperty("start")
    expect(enriched.definitions[0]).toMatchObject({ signature: "export function value(): number", start: 0 })
  })
})
