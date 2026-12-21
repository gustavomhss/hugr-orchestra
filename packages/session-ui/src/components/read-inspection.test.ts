import { describe, expect, test } from "bun:test"
import { ReadInspection } from "./read-inspection"

const ref = "readref_" + "a".repeat(32)
const base = "readbase_" + "b".repeat(32)
const receipt = {
  source: { canonical: "/workspace/a.ts", resource: "a.ts", kind: "file" },
  revision: { kind: "sha256", digest: "c".repeat(64) },
  representation: "source-span", requested: { offset: 1, select: { symbol: "Target" } },
  scope: { unit: "utf16", start: 100, end: 500 },
  acquired: { unit: "bytes", ranges: [{ start: 0, end: 800 }], complete: true },
  delivered: { unit: "bytes", ranges: [{ start: 100, end: 160 }, { start: 460, end: 500 }], complete: false, verified: true },
  fragment: { unit: "utf16", start: 0, end: 400 },
  more: true, next: { ref }, replay: { ref },
}

describe("read inspection uses settled scope and final delivery", () => {
  test("keeps disjoint delivery and selected scope separate", () => {
    const state = ReadInspection.inspect(receipt, "completed")
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.scope).toEqual({ unit: "utf16", start: 100, end: 500 })
    expect(state.receipt.delivered.ranges).toEqual([{ start: 100, end: 160 }, { start: 460, end: 500 }])
    expect(ReadInspection.ranges(state.receipt.delivered.ranges)).toBe("[100, 160), [460, 500)")
    expect(state.receipt.delivered.complete).toBe(false)
    expect(state.receipt.more).toBe(true)
    expect(state.receipt.next).toBe(ref)
    expect(state.receipt.replay).toBe(ref)
    expect(state.receipt).not.toHaveProperty("contextPresent")
  })

  test("a complete page can still require continuation", () => {
    const state = ReadInspection.inspect({ ...receipt, delivered: { ...receipt.delivered, complete: true } }, "completed")
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.delivered.complete).toBe(true)
    expect(state.receipt.more).toBe(true)
  })

  test("malformed source revisions, invalid coordinates and missing attestations fail closed", () => {
    for (const value of [
      {}, undefined, null, { ...receipt, revision: { kind: "sha256", digest: "newest" } },
      { ...receipt, delivered: { ...receipt.delivered, verified: undefined } },
      { ...receipt, acquired: { ...receipt.acquired, ranges: [{ start: -1, end: 8 }] } },
      { ...receipt, delivered: { ...receipt.delivered, ranges: [{ start: 30, end: 20 }] } },
      { ...receipt, scope: { unit: "bytes", start: 0, end: 4 } },
      { ...receipt, fragment: { unit: "utf16", start: 0, end: Infinity } },
      { ...receipt, requested: { offset: 0 } },
      { ...receipt, rendering: { unit: "utf16", start: 50, end: 60, total: 59 } },
      { ...receipt, visibleRendering: [{ start: 0, end: 10 }] },
      { ...receipt, rendering: { unit: "utf16", start: 50, end: 60, total: 90 }, visibleRendering: [{ start: 49, end: 60 }] },
    ]) expect(ReadInspection.inspect(value, "completed")).toEqual({ kind: "unavailable" })
  })

  test("loading and terminal failures cannot reuse old successful evidence", () => {
    expect(ReadInspection.inspect(receipt, "running")).toEqual({ kind: "loading" })
    expect(ReadInspection.inspect(receipt, "pending")).toEqual({ kind: "loading" })
    expect(ReadInspection.inspect(receipt, "error", "Read reference expired. Restart with a path read.")).toEqual({ kind: "expired" })
    expect(ReadInspection.inspect(receipt, "error",
      "Cannot compare read baseline: expired. Read the path or selection again to obtain a new baseline ID.",
    )).toEqual({ kind: "baselineExpired" })
    expect(ReadInspection.inspect(receipt, "error", "The source changed since this reference. Restart.")).toEqual({ kind: "conflict" })
    expect(ReadInspection.inspect(receipt, "error", "Read denied")).toEqual({ kind: "failed" })
  })

  test("does not turn malformed IDs into a recoverable action", () => {
    const state = ReadInspection.inspect({ ...receipt, next: { ref: "javascript:alert(1)" }, replay: { ref: base } }, "completed")
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.next).toBeUndefined()
    expect(state.receipt.replay).toBeUndefined()
  })

  test("displays a scoped comparison without relabeling it whole-file equality", () => {
    const scope = { kind: "selection", select: { symbol: "Target" }, start: 100, end: 500 }
    const state = ReadInspection.inspect({
      ...receipt, baseline: { id: base, scope },
      changes: { baseline: base, before: receipt.revision, after: receipt.revision, scope,
        unchanged: true, missing: false, beforeLength: 400, afterLength: 400 },
    })
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.changes?.scope).toContain('"selection"')
    expect(state.receipt.changes?.scope).toContain('"Target"')
    expect(state.receipt.changes?.unchanged).toBe(true)
    expect(state.receipt.baseline?.id).toBe(base)
  })

  test("transformed rendering anchors never manufacture literal source-byte coverage", () => {
    const state = ReadInspection.inspect({
      ...receipt, representation: "pdf-text", delivered: { ...receipt.delivered, ranges: [] },
      anchors: [{ kind: "page", label: "2", start: 0, end: 300 }],
      rendering: { unit: "utf16", start: 100, end: 250, total: 300 },
      visibleRendering: [{ start: 100, end: 120 }, { start: 230, end: 250 }],
      extraction: "Extracted text; page 2; no OCR",
      git: { revision: "d".repeat(40), object: "e".repeat(40), kind: "blob", path: "docs/source.pdf" },
    })
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.anchors).toEqual([{ kind: "page", label: "2", start: 0, end: 300 }])
    expect(state.receipt.delivered.ranges).toEqual([])
    expect(state.receipt.rendering).toEqual({ unit: "utf16", start: 100, end: 250, total: 300 })
    expect(state.receipt.visibleRendering).toEqual([{ start: 100, end: 120 }, { start: 230, end: 250 }])
    expect(state.receipt.extraction).toContain("no OCR")
    expect(state.receipt.git?.object).toBe("e".repeat(40))
  })

  test("keeps a bounded prefix of large acquired anchor lists and reports the omitted count", () => {
    const anchors = Array.from({ length: 10_000 }, (_, index) => ({
      kind: "cell", label: "B" + (index + 1), start: index, end: index + 1,
    }))
    const state = ReadInspection.inspect({ ...receipt, anchors })
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.anchors).toEqual(anchors.slice(0, 64))
    expect(state.receipt.omittedAnchors).toBe(9_936)
  })

  test("bounds malformed cyclic metadata without executing values", () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    circular.callback = () => { throw new Error("not executable") }
    const state = ReadInspection.inspect({ ...receipt, requested: { offset: 1, select: circular } })
    if (state.kind !== "receipt") throw new Error("expected receipt")
    expect(state.receipt.requested).toContain("…")
    expect(state.receipt.requested.length).toBeLessThan(1_000)
  })
})
