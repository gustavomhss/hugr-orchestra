// @atlas/adapter-io — test/context-log.test.ts  (a session's committed context-continuity archive)

import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { contextFileProofs, exportContext, readContext, readContextChunk, readContextSelection, scrubText } from "../src/context-log.js"
import { blobPath, contextLogPath } from "../src/layout.js"

let repo: string
beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "atlas-context-")))
})
afterEach(() => rmSync(repo, { recursive: true, force: true }))

const chunk = (markdown: string) => ({
  id: createHash("sha256").update(markdown).digest("hex"),
  title: "tool output",
  first: "msg_1",
  last: "msg_2",
  bytes: Buffer.byteLength(markdown),
  markdown,
})

function privateUnavailable(): boolean {
  if (process.platform !== "win32") return false
  expect(() => exportContext(repo, "backend", "ses_1", { references: [chunk("private")], masks: [] },
    { commit: true, at: "2026-10-28T10:00:00.000Z" })).toThrow(/unavailable on this platform/)
  return true
}

describe("context log", () => {
  it("exports once, folds masks, and serves a committed chunk only from its exact session", () => {
    if (privateUnavailable()) return
    const a = chunk("# chunk a\n")
    const b = chunk("# chunk b\n")
    const opts = { commit: true, at: "2026-10-28T10:00:00.000Z" }
    expect(exportContext(repo, "backend", "ses_1", { references: [a], masks: [["call_1", a.id]] }, opts).appended).toBe(3)
    expect(exportContext(repo, "backend", "ses_1", { references: [a], masks: [["call_1", a.id]] }, opts).appended).toBe(0)
    exportContext(repo, "backend", "ses_1", { references: [a, b], masks: [["call_2", b.id]] }, {
      ...opts,
      at: "2026-10-28T11:00:00.000Z",
    })

    const read = readContext(repo, "backend", "ses_1")
    expect(read).toMatchObject({ seat: "backend", rejected: 0, masks: [["call_2", b.id]] })
    expect(read.references.map((ref) => ref.id)).toEqual([a.id, b.id])
    expect(readContextChunk(repo, "backend", "ses_1", b.id)).toMatchObject({ session: "ses_1", markdown: b.markdown })
    expect(readContextChunk(repo, "jimmy", "ses_1", b.id)).toBeUndefined()
    expect(readContextChunk(repo, "backend", "ses_2", b.id)).toBeUndefined()
    expect(readContextChunk(repo, "backend", "ses_1", "../" + b.id)).toBeUndefined()
  })

  it("never commits chunks on a public repository, and refuses a chunk that does not match its id", () => {
    const a = chunk("# public\n")
    exportContext(repo, "backend", "ses_1", { references: [a], masks: [] }, { commit: false, at: "2026-10-28T10:00:00.000Z" })
    expect(existsSync(blobPath(repo, a.id))).toBe(false)
    expect(readContext(repo, "backend", "ses_1").references).toHaveLength(1)
    expect(readContextChunk(repo, "backend", "ses_1", a.id)).toBeUndefined()
    expect(() =>
      exportContext(repo, "backend", "ses_1", { references: [{ ...a, markdown: "edited" }], masks: [] }, {
        commit: false,
        at: "2026-10-28T10:00:00.000Z",
      }),
    ).toThrow(/does not match/)
  })

  it("rejects a line copied from another session and an edited blob", () => {
    if (privateUnavailable()) return
    const a = chunk("# a\n")
    const opts = { commit: true, at: "2026-10-28T10:00:00.000Z" }
    exportContext(repo, "backend", "ses_1", { references: [a], masks: [] }, opts)
    exportContext(repo, "backend", "ses_2", { references: [], masks: [] }, opts)
    writeFileSync(
      contextLogPath(repo, "backend", "ses_2"),
      readFileSync(contextLogPath(repo, "backend", "ses_2"), "utf8") + readFileSync(contextLogPath(repo, "backend", "ses_1"), "utf8"),
    )
    expect(readContext(repo, "backend", "ses_2").rejected).toBe(2)
    expect(readContextChunk(repo, "backend", "ses_2", a.id)).toBeUndefined()
    writeFileSync(blobPath(repo, a.id), "other")
    expect(readContextChunk(repo, "backend", "ses_1", a.id)).toBeUndefined()
  })

  it("rejects inconsistent, duplicate, incomplete or over-bound context before writing anything", () => {
    if (privateUnavailable()) return
    const good = chunk("# valid\n")
    const opts = { commit: true, at: "2026-10-28T10:00:00.000Z" }
    const bad = chunk("x".repeat(128 * 1024 + 1))
    for (const archive of [
      { references: [good, good], masks: [] },
      { references: [good], masks: [["call", good.id], ["call", good.id]] },
      { references: [good], masks: [["call", "f".repeat(64)]] },
      { references: [good, bad], masks: [] },
      { references: [{ ...good, bytes: good.bytes + 1 }], masks: [] },
      { references: [chunk("AKIA" + "IOSFODNN7EXAMPLE")], masks: [] },
      { references: Array.from({ length: 65 }, (_, n) => chunk(String(n))), masks: [] },
    ] as const) {
      expect(() => exportContext(repo, "backend", "ses_1", archive, opts)).toThrow()
      expect(existsSync(contextLogPath(repo, "backend", "ses_1"))).toBe(false)
      expect(existsSync(blobPath(repo, good.id))).toBe(false)
    }
  })

  it("exact duplicate or corrupt log and invalid incumbent blob refuse new writes", () => {
    if (privateUnavailable()) return
    const a = chunk("# archived\n"), b = chunk("# new\n")
    const opts = { commit: true, at: "2026-10-28T10:00:00.000Z" }
    exportContext(repo, "backend", "ses_1", { references: [a], masks: [] }, opts)
    const log = contextLogPath(repo, "backend", "ses_1")
    const original = readFileSync(log, "utf8")
    writeFileSync(log, original + original)
    expect(readContext(repo, "backend", "ses_1")).toEqual({ references: [], masks: [], rejected: 2 })
    expect(readContextChunk(repo, "backend", "ses_1", a.id)).toBeUndefined()
    expect(() => exportContext(repo, "backend", "ses_1", { references: [a, b], masks: [] }, opts)).toThrow()
    expect(existsSync(blobPath(repo, b.id))).toBe(false)
    writeFileSync(log, original)
    writeFileSync(blobPath(repo, a.id), "corrupted bytes")
    expect(() => exportContext(repo, "backend", "ses_1", { references: [a, b], masks: [] }, opts)).toThrow()
    expect(readFileSync(log, "utf8")).toBe(original)
    expect(existsSync(blobPath(repo, b.id))).toBe(false)
    writeFileSync(log, "x".repeat(256 * 1024 + 1))
    expect(readContext(repo, "backend", "ses_1").rejected).toBeGreaterThan(0)
    expect(readContextChunk(repo, "backend", "ses_1", a.id)).toBeUndefined()
  })

  it.skipIf(process.platform === "win32")("rejects symlinked records and body paths without following them", () => {
    const a = chunk("# actual\n")
    const opts = { commit: true, at: "2026-10-28T10:00:00.000Z" }
    exportContext(repo, "backend", "ses_1", { references: [a], masks: [] }, opts)
    const real = contextLogPath(repo, "backend", "ses_1")
    const linked = contextLogPath(repo, "jimmy", "ses_1")
    mkdirSync(dirname(linked), { recursive: true })
    symlinkSync(real, linked)
    expect(readContext(repo, "jimmy", "ses_1").rejected).toBeGreaterThan(0)
    expect(readContextChunk(repo, "jimmy", "ses_1", a.id)).toBeUndefined()
    expect(() => exportContext(repo, "jimmy", "ses_1", { references: [a], masks: [] }, opts)).toThrow()
    const blob = blobPath(repo, a.id)
    const external = join(repo, "other")
    writeFileSync(external, a.markdown)
    rmSync(blob)
    symlinkSync(external, blob)
    expect(readContextChunk(repo, "backend", "ses_1", a.id)).toBeUndefined()
    expect(() => exportContext(repo, "backend", "ses_1", { references: [a], masks: [] }, opts)).toThrow()
  })

  it("proves exact Git objects for the complete publication including idempotent retained blobs and selected origin reads", () => {
    if (privateUnavailable()) return
    const a = chunk("# one\n"), b = chunk("# two\n")
    const opts = { commit: true as const, at: "2026-10-28T10:00:00.000Z" }
    const archive = { references: [a, b], masks: [["call_1", a.id]] as const }
    const first = exportContext(repo, "backend", "ses_1", archive, opts)
    expect(first.files).toHaveLength(3)
    const names = first.files.map((file) => file.path)
    expect(names).toContain(".atlas/members/backend/context/ses_1.jsonl")
    for (const file of first.files) {
      const bytes = readFileSync(join(repo, file.path))
      const prefix = `blob ${bytes.length}\0`
      expect(file.bytes).toBe(bytes.length)
      expect(file.gitSHA1).toBe(createHash("sha1").update(prefix).update(bytes).digest("hex"))
      expect(file.gitSHA256).toBe(createHash("sha256").update(prefix).update(bytes).digest("hex"))
    }
    expect(exportContext(repo, "backend", "ses_1", archive, opts)).toEqual({ appended: 0,
      files: contextFileProofs(repo, "backend", "ses_1", readContext(repo, "backend", "ses_1").references.map((ref) => ref.id)) })
    const selected = contextFileProofs(repo, "backend", "ses_1", [b.id])
    expect(selected).toHaveLength(2)
    expect(selected?.[0]).toEqual(first.files[0])
    expect(selected?.[1]?.path).toBe(`.atlas/blobs/${b.id.slice(0, 2)}/${b.id}`)
    expect(contextFileProofs(repo, "backend", "ses_1", [b.id, b.id])).toBeUndefined()
    expect(contextFileProofs(repo, "backend", "ses_2", [b.id])).toBeUndefined()
    const log = contextLogPath(repo, "backend", "ses_1")
    writeFileSync(log, readFileSync(log, "utf8") + "{malformed}\n")
    expect(readContext(repo, "backend", "ses_1")).toEqual({ references: [], masks: [], rejected: 1 })
    expect(contextFileProofs(repo, "backend", "ses_1", [b.id])).toBeUndefined()
  })

  it("captures selected bodies and exact Git proofs from the same bounded log snapshot", () => {
    if (privateUnavailable()) return
    for (const count of [4, 16, 64]) {
      const session = `ses_${count}`
      const references = Array.from({ length: count }, (_, n) => chunk(`# ${session} record ${n}\n`))
      const all = exportContext(repo, "backend", session, { references, masks: [] },
        { commit: true, at: "2026-10-28T10:00:00.000Z" })
      const expected = readContext(repo, "backend", session)
      const orderedProofs = [all.files[0]!, ...expected.references.map((ref) =>
        all.files.find((file) => file.path.endsWith("/" + ref.id))!)]
      const selected = readContextSelection(repo, "backend", session, (refs) => refs.map((ref) => ref.id))
      expect(selected?.archive).toEqual(expected)
      expect(selected?.files).toEqual(orderedProofs)
      expect(selected?.chunks).toEqual(expected.references.map((ref) => readContextChunk(repo, "backend", session, ref.id)))
      // Select a strict checkpoint prefix. Missing/corrupt unselected bodies
      // are not opened; the complete committed log still participates in proof.
      const unselected = expected.references.at(-1)!
      writeFileSync(blobPath(repo, unselected.id), "unselected body unavailable")
      const prefix = readContextSelection(repo, "backend", session, (refs) => refs.slice(0, -1).map((ref) => ref.id))
      expect(prefix?.chunks).toHaveLength(count - 1)
      expect(prefix?.files).toEqual(orderedProofs.slice(0, -1))
      expect(readContextSelection(repo, "backend", session, (refs) => refs.map((ref) => ref.id))).toBeUndefined()
      expect(readContextSelection(repo, "backend", session, () => [unselected.id, unselected.id])).toBeUndefined()
      expect(readContextSelection(repo, "backend", session, () => ["f".repeat(64)])).toBeUndefined()
      expect(readContextSelection(repo, "backend", session, () => undefined)).toBeUndefined()
      // A changed log must never be combined with captured bodies/proofs,
      // even if the appended bytes do not alter the interpreted references.
      const log = contextLogPath(repo, "backend", session)
      expect(readContextSelection(repo, "backend", session, (refs) => {
        writeFileSync(log, readFileSync(log, "utf8") + "\n")
        return [refs[0]!.id]
      })).toBeUndefined()
    }
  })

  it("scrubs credential shapes before text is hashed", () => {
    const secret = "AKIA" + "IOSFODNN7EXAMPLE"
    expect(scrubText(`key ${secret}`)).not.toContain(secret)
    expect(scrubText("plain text")).toBe("plain text")
  })
})
