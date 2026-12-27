import { createHash } from "node:crypto"
import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Config } from "@orchestra/core/config"
import { Global } from "@orchestra/core/global"
import type { ReadEvidence } from "../src/tool/read-evidence"
import { ReadReferences } from "../src/tool/read-references"
import type { ReadSelect } from "../src/tool/read-select"
import { ReadStructure } from "../src/tool/read-structure"
import { ReadSymbols } from "../src/tool/read-symbols"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)
const owner = { sessionID: "ses_outline_rich", callID: "outline-rich" }
const absent = { documentSymbolSnapshot: () => Effect.succeed([]) }
const symbols: ReadSymbols.Interface = { inspect: (path, text) => ReadSymbols.inspect(absent, path, text) }

describe("rich outline pages and revision-bound expansion", () => {
  it.live("shows literal headers, kinds and hierarchy without revealing bodies", () => withReferences((refs) => Effect.gen(function* () {
    const source = "export class Box {\n" +
      "  /** Perform one operation. */\n" +
      "  run(value: string): { ok: boolean } {\n" +
      "    // BODY_COMMENT\n    return { ok: value === 'BODY_SENTINEL' };\n  }\n}\n"
    const result = yield* render(refs, source, { select: { outline: true } })
    const page = Schema.decodeUnknownSync(ReadStructure.Page)(result.body)
    expect(page.candidates?.map((entry) => [entry.name, entry.kind, entry.depth, entry.signature])).toEqual([
      ["Box", "class", 0, "export class Box"],
      ["Box.run", "method", 1, "run(value: string): { ok: boolean }"],
      ["Box.run.ok", "property", 2, "ok: boolean"],
    ])
    expect(page.content).toContain('"depth":1')
    expect(page.content).toContain('"signature":')
    expect(page.content).not.toContain("BODY_SENTINEL")
    expect(page.content).not.toContain("BODY_COMMENT")
    expect(result.notice).toContain("512 UTF-8 bytes")
    const candidate = page.candidates?.find((entry) => entry.name === "Box.run")!
    const resolved = yield* refs.resolve(candidate.ref, owner.sessionID)
    expect(resolved.operation.revision).toEqual({
      kind: "sha256", digest: createHash("sha256").update(source).digest("hex"),
    })
    if (resolved.operation.kind !== "span") throw new Error("Expected a selected source span")
    const expanded = yield* render(refs, source, { operation: resolved.operation })
    expect(expanded.body.content).toBe("/** Perform one operation. */\n" +
      "  run(value: string): { ok: boolean } {\n" +
      "    // BODY_COMMENT\n    return { ok: value === 'BODY_SENTINEL' };\n  }")
    const property = page.candidates?.find((entry) => entry.name === "Box.run.ok")!
    const propertyReference = yield* refs.resolve(property.ref, owner.sessionID)
    if (propertyReference.operation.kind !== "span") throw new Error("Expected a property-signature span")
    const propertySource = yield* render(refs, source, { operation: propertyReference.operation })
    expect(propertySource.body.content).toBe("ok: boolean")
  })))

  it.live("fits long Unicode headers into a small page and expands the entire original source", () => withReferences((refs) => Effect.gen(function* () {
    const header = 'export function long(value: "' + "😀é".repeat(180) + '"): string'
    const chosen = "/** Preserve this documentation. */\r\n" + header +
      ' {\r\n  // BODY_COMMENT\r\n  return "BODY_SENTINEL";\r\n}'
    const source = chosen + "\r\nexport function next() { return 1 }\r\n"
    const first = yield* render(refs, source, { select: { outline: true }, maximum: { maxLines: 3, maxBytes: 512 } })
    const candidate = first.body.candidates?.[0]!
    expect(candidate.name).toBe("long")
    expect(candidate.signatureTruncated).toBe(true)
    expect(candidate.signatureBytes).toBe(Buffer.byteLength(header, "utf8"))
    expect(header.startsWith(candidate.signature!)).toBe(true)
    expect(Buffer.byteLength(first.body.content, "utf8")).toBeLessThanOrEqual(256)
    expect(first.body.content).not.toContain("BODY_SENTINEL")
    expect(first.next).toBeDefined()
    const fragments: string[] = []
    let ref: string | undefined = candidate.ref
    for (let page = 0; ref && page < 32; page++) {
      const resolved: ReadReferences.Resolved = yield* refs.resolve(ref, owner.sessionID)
      if (resolved.operation.kind !== "span") throw new Error("Expected a selected source continuation")
      const expanded: Effect.Success<ReturnType<typeof render>> = yield* render(refs, source, {
        operation: resolved.operation, maximum: { maxLines: 2, maxBytes: 512 },
      })
      expect(expanded.body.encoding).toBe("json-fragment")
      fragments.push(expanded.body.content)
      ref = expanded.next
    }
    expect(ref).toBeUndefined()
    expect(fragments.join("")).toBe(chosen)
    const continued = yield* refs.resolve(first.next!, owner.sessionID)
    if (continued.operation.kind !== "outline") throw new Error("Expected a separate outline continuation")
    const second = yield* render(refs, source, { operation: continued.operation, maximum: { maxLines: 3, maxBytes: 512 } })
    expect(second.body.candidates?.map((entry) => entry.name)).toEqual(["next"])
  })))

  it.live("keeps overloads ambiguous and lets each supplied ref select its exact declaration", () => withReferences((refs) => Effect.gen(function* () {
    const first = "export function choose(value: string): string;"
    const second = "export function choose(value: number): number;"
    const implementation = "export function choose(value: string | number): string | number { return value }"
    const source = [first, second, implementation, ""].join("\n")
    const result = yield* render(refs, source, { select: { symbol: "choose" } })
    expect(result.body.representation).toBe("candidates")
    expect(result.notice).toContain("Ambiguous symbol")
    const candidates = result.body.candidates!
    expect(candidates).toHaveLength(3)
    expect(candidates.map((entry) => entry.signature)).toEqual([
      first, second, "export function choose(value: string | number): string | number",
    ])
    for (const [index, candidate] of candidates.entries()) {
      const resolved = yield* refs.resolve(candidate.ref, owner.sessionID)
      if (resolved.operation.kind !== "span") throw new Error("Expected an overload source span")
      const expanded = yield* render(refs, source, { operation: resolved.operation })
      expect(expanded.body.content).toBe([first, second, implementation][index])
    }
  })))

  it.live("paginates the same frozen outline metadata without repeating symbol discovery", () => withReferences((refs) => Effect.gen(function* () {
    const source = "export function one() { return 1 }\nexport function two() { return 2 }\nexport function three() { return 3 }\n"
    const inspected: string[] = []
    const provider: ReadSymbols.Interface = {
      inspect: (path, text) => Effect.gen(function* () {
        inspected.push(text)
        return yield* symbols.inspect(path, text)
      }),
    }
    const first = yield* render(refs, source, { select: { outline: true }, limit: 1, symbols: provider })
    const names = first.body.candidates!.map((entry) => entry.name)
    let next = first.next
    for (let page = 0; next && page < 3; page++) {
      const resolved = yield* refs.resolve(next, owner.sessionID)
      if (resolved.operation.kind !== "outline") throw new Error("Expected outline metadata")
      expect(Object.isFrozen(resolved.operation.entries)).toBe(true)
      const continued = yield* render(refs, source, { operation: resolved.operation, symbols: provider })
      names.push(...continued.body.candidates!.map((entry) => entry.name))
      expect(continued.body.candidates!.every((entry) => entry.signature?.startsWith("export function"))).toBe(true)
      next = continued.next
    }
    expect(next).toBeUndefined()
    expect(names).toEqual(["one", "two", "three"])
    expect(inspected).toEqual([source])
  })))

  it.live("marks an LSP-only header unavailable instead of showing synthesized detail or a body", () => withReferences((refs) => Effect.gen(function* () {
    const source = "custom"
    const result = yield* render(refs, source, {
      path: "/work/demo.custom", select: { outline: true },
      symbols: { inspect: (path, text) => ReadSymbols.inspect({
        documentSymbolSnapshot: () => Effect.succeed([{
          text,
          symbols: [{
            name: "custom", kind: 12, detail: "FABRICATED_SOURCE",
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 6 } },
            selectionRange: { start: { line: 0, character: 0 }, end: { line: 0, character: 6 } },
          }],
        }]),
      }, path, text) },
    })
    expect(result.body.candidates?.[0]).toMatchObject({ name: "custom", kind: "function", signatureUnavailable: true })
    expect(result.body.candidates?.[0].signature).toBeUndefined()
    expect(result.body.content).not.toContain("FABRICATED_SOURCE")
  })))

  it.live("keeps non-code structural entries independent of code-header metadata", () => withReferences((refs) => Effect.gen(function* () {
    const source = "# First\ntext\n## Second\nmore\n"
    const result = yield* render(refs, source, { path: "/work/guide.md", select: { outline: true } })
    expect(result.body.candidates?.map((entry) => [entry.name, entry.depth])).toEqual([["First", 1], ["Second", 2]])
    expect(result.body.content).not.toContain("signature")
    expect(result.body.candidates?.[0].kind).toBeUndefined()
  })))
})

function render(refs: ReadReferences.Interface, text: string, input: {
  readonly path?: string
  readonly select?: ReadSelect.Structural
  readonly operation?: ReadReferences.SpanOperation | ReadReferences.OutlineOperation
  readonly limit?: number
  readonly maximum?: { readonly maxLines: number; readonly maxBytes: number }
  readonly symbols?: ReadSymbols.Interface
}) {
  const path = input.path ?? "/work/demo.ts"
  const acquisition: ReadEvidence.Acquisition = {
    source: { canonical: path, resource: path, kind: "file" },
    revision: { kind: "sha256", digest: createHash("sha256").update(text).digest("hex") },
    representation: "utf8", requested: { offset: 1 }, content: text,
    acquired: { unit: "bytes", ranges: [{ start: 0, end: Buffer.byteLength(text, "utf8") }], complete: true },
    units: [{ start: 0, end: text.length, sourceStart: 0, sourceEnd: Buffer.byteLength(text, "utf8"), atomic: false }],
    more: false,
  }
  const current = ReadReferences.invocation(owner)
  return ReadStructure.render({
    path, acquisition, select: input.select, operation: input.operation, limit: input.limit,
    maximum: input.maximum ?? { maxLines: 100, maxBytes: 16 * 1024 },
    owner, references: refs, symbols: input.symbols ?? symbols,
  }).pipe(
    Effect.provideService(ReadReferences.CurrentInvocation, current),
    Effect.onExit((exit) => refs.finish(current, exit._tag === "Success")),
  )
}

function withReferences<A, E, R>(body: (refs: ReadReferences.Interface) => Effect.Effect<A, E, R>) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => Effect.gen(function* () {
      const refs = yield* ReadReferences.Service
      return yield* body(refs)
    }).pipe(Effect.provide(AppNodeBuilder.build(ReadReferences.node, [
      [Global.node, Global.layerWith({ data: tmp.path })],
      [Config.node, Layer.empty],
    ]))),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
