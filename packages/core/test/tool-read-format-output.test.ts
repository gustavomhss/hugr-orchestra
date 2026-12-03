import { createHash } from "node:crypto"
import { deflateSync } from "node:zlib"
import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { Workbook } from "exceljs"
import { PDFDocument, StandardFonts } from "pdf-lib"
import { Config } from "@orchestra/core/config"
import { ConfigToolOutput } from "@orchestra/core/config/tool-output"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { GitCli } from "@orchestra/core/git-cli"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { FileReads } from "../src/tool/file-reads"
import { ReadSymbols } from "../src/tool/read-symbols"
import { ReadFormats } from "../src/tool/read-formats"
import { ReadReferences } from "../src/tool/read-references"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./fixture/location"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_read_format_output")
const FormatPage = Schema.Struct({
  type: Schema.Literal("format-page"),
  representation: Schema.String,
  content: Schema.String,
  encoding: Schema.Literal("json-fragment").pipe(Schema.optional),
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
  choices: Schema.Array(Schema.Struct({ name: Schema.String, ref: Schema.String })).pipe(Schema.optional),
})
const RetainedPage = Schema.Struct({
  type: Schema.Literal("retained-page"), encoding: Schema.Literal("json-fragment"),
  content: Schema.String, position: Schema.Number, end: Schema.Number, total: Schema.Number,
})
const Receipt = Schema.Struct({
  representation: Schema.String,
  revision: Schema.Struct({ kind: Schema.Literal("sha256"), digest: Schema.String }),
  delivered: Schema.Struct({
    verified: Schema.Boolean, complete: Schema.Boolean,
    ranges: Schema.Array(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  }),
  next: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  git: Schema.Struct({ revision: Schema.String, object: Schema.String, kind: Schema.String, path: Schema.String }).pipe(Schema.optional),
})
type Limits = { maxLines: number; maxBytes: number }
type Controls = {
  formats?: ReadFormats.Interface
  denyRead?: boolean
  denyResource?: RegExp
  denyExternal?: RegExp
  limits?: Limits
  shrinkAtBound?: { callID: string; limits: Limits }
}
const call = (input: unknown, id: string) => ({
  sessionID, ...toolIdentity, call: { type: "tool-call" as const, id, name: "read", input },
})

describe("format reading through the canonical leaf and settlement", () => {
  it.live("lists a directory with a document suffix through an ordinary path read", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const directory = path.join(root, "report.pdf")
      yield* Effect.promise(async () => {
        await fs.mkdir(directory)
        await Bun.write(path.join(directory, "entry.txt"), "entry")
      })
      const result = yield* settleTool(registry, call({ path: "report.pdf" }, "directory-suffix"))
      expect(nativeText(result)).toContain("entry.txt")
      expect(receipt(result).representation).toBe("directory-entries")
    })),
  )

  it.live("keeps ordinary CSV literal and preserves line offsets beside explicit record selection", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const source = 'name,note\r\nAlice,"first\r\nsecond"\r\nBob,plain\r\n'
      yield* Effect.promise(() => Bun.write(path.join(root, "table.csv"), source))
      const ordinary = yield* settleTool(registry, call({ path: "table.csv" }, "csv-literal"))
      const body = Schema.decodeUnknownSync(Schema.Struct({ content: Schema.String, encoding: Schema.Literal("utf8") }))(ordinary.output?.structured)
      expect(body.content).toBe(source)
      expect(nativeText(ordinary).endsWith(source)).toBe(true)
      expect(nativeText(ordinary)).not.toContain("Normalized CSV")
      const line = yield* settleTool(registry, call({ path: "table.csv", offset: 2, limit: 1 }, "csv-line"))
      expect(Schema.decodeUnknownSync(Schema.Struct({ type: Schema.Literal("text-page"), content: Schema.String }))(line.output?.structured).content).toBe('Alice,"first')
      const record = yield* settleTool(registry, call({ path: "table.csv", select: { rows: { from: 1, to: 1 } } }, "csv-row"))
      expect(format(record).content.split("\n").map((text) => JSON.parse(text))).toEqual([
        { header: ["name", "note"] }, { row: 1, values: ["Alice", "first\r\nsecond"] },
      ])
      expect(receipt(record).revision.digest).toBe(createHash("sha256").update(source).digest("hex"))
      expect(receipt(record).delivered.ranges).toEqual([])
      expect(receipt(record).delivered.verified).toBe(true)
    })),
  )

  it.live("continues CSV data rows with a repeated header and an unchanged source revision", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const source = "value\n" + Array.from({ length: 125 }, (_, i) => String(i + 1)).join("\n")
      yield* Effect.promise(() => Bun.write(path.join(root, "many.csv"), source))
      const first = yield* settleTool(registry, call({ path: "many.csv", select: { rows: { from: 1, to: 125 } } }, "csv-first"))
      const firstRecords = format(first).content.split("\n").map((line) => JSON.parse(line))
      expect(firstRecords[0]).toEqual({ header: ["value"] })
      expect(firstRecords.slice(1).map((record) => record.row)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1))
      const second = yield* settleTool(registry, call({ ref: nextRef(first) }, "csv-next"))
      const secondRecords = format(second).content.split("\n").map((line) => JSON.parse(line))
      expect(secondRecords[0]).toEqual({ header: ["value"] })
      expect(secondRecords.slice(1).map((record) => record.row)).toEqual(Array.from({ length: 25 }, (_, i) => i + 101))
      expect(receipt(second).revision).toEqual(receipt(first).revision)
      expect(receipt(second).next).toBeUndefined()
      expect(receipt(second).delivered.ranges).toEqual([])
    })),
  )

  it.live("reconstructs normalized quoted CSV through tiny Unicode-safe prepared fragments", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const value = '😀é"\\\r\n'.repeat(60)
      const quoted = '"' + value.replaceAll('"', '""') + '"'
      yield* Effect.promise(() => Bun.write(path.join(root, "tiny.csv"), "payload\n" + quoted + "\n"))
      const expected = JSON.stringify({ header: ["payload"] }) + "\n" + JSON.stringify({ row: 1, values: [value] })
      let input: { path: string; select: { rows: { from: number; to: number } } } | { ref: string } = {
        path: "tiny.csv", select: { rows: { from: 1, to: 1 } },
      }
      const chunks: string[] = []
      let position = 0
      let complete = false
      for (let index = 0; index < 64; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call(input, "csv-tiny-" + index))
        const page = format(settled)
        const text = nativeText(settled)
        expect(page.encoding).toBe("json-fragment")
        expect(page.position).toBe(position)
        expect(page.end).toBe(page.position + page.content.length)
        expect(page.end).toBeGreaterThan(page.position)
        expect(page.total).toBe(expected.length)
        expect(JSON.parse(text.split("\n").at(-1)!).text).toBe(page.content)
        expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(512)
        expect(text.split("\n").length).toBeLessThanOrEqual(2)
        expect(settled.outputPaths ?? []).toEqual([])
        expect(receipt(settled).delivered.ranges).toEqual([])
        chunks.push(page.content)
        position = page.end
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (!next) { complete = true; break }
        input = { ref: next.ref }
      }
      expect(complete).toBe(true)
      expect(chunks.length).toBeGreaterThan(1)
      expect(chunks.join("")).toBe(expected)
    }), { limits: { maxLines: 2, maxBytes: 512 } }),
  )

  it.live("rejects a changed CSV before decoding or advancing a source continuation", () =>
    withTools(({ root, registry, controls, requests }) => Effect.gen(function* () {
      const target = path.join(root, "changing.csv")
      yield* Effect.promise(() => Bun.write(target, "header\n" + Array.from({ length: 120 }, (_, i) => String(i)).join("\n")))
      const first = yield* settleTool(registry, call({ path: "changing.csv", select: { rows: { from: 1 } } }, "csv-stale-first"))
      const ref = nextRef(first)
      const before = requests.length
      controls.denyRead = true
      const denied = yield* settleTool(registry, call({ ref }, "csv-denied"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).toContain("permission rules deny")
      expect(requests.slice(before)).toContainEqual(expect.objectContaining({ action: "read", resources: ["changing.csv"] }))
      controls.denyRead = false
      yield* Effect.promise(() => Bun.write(target, new Uint8Array([0xff])))
      const changed = yield* settleTool(registry, call({ ref }, "csv-stale"))
      expect(changed.result.type).toBe("error")
      expect(String(changed.result.value)).toMatch(/changed|revision/i)
      expect(String(changed.result.value)).not.toContain("UTF-8")
      expect(changed.output).toBeUndefined()
    })),
  )

  it.live("replays exact normalized bytes after late bounding and a live source replacement", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const target = path.join(root, "retained.csv")
      const value = '😀é"\\'.repeat(150)
      yield* Effect.promise(() => Bun.write(target, 'payload\n"' + value.replaceAll('"', '""') + '"\n'))
      const first = yield* settleTool(registry, call({ path: "retained.csv", select: { rows: { from: 1, to: 1 } } }, "format-retain"))
      const expected = format(first).content
      const replay = receipt(first).replay
      if (!replay) throw new Error("Expected retained rendering after a late output limit change")
      expect(first.outputPaths?.length).toBe(1)
      yield* Effect.promise(() => Bun.write(target, "replacement,new\nunrelated,data\n"))
      let ref = replay.ref
      let position = 0
      let complete = false
      const chunks: string[] = []
      for (let index = 0; index < 64; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call({ ref }, "format-replay-" + index))
        const page = Schema.decodeUnknownSync(RetainedPage)(settled.output?.structured)
        expect(page.position).toBe(position)
        expect(page.end).toBe(page.position + page.content.length)
        expect(page.total).toBe(expected.length)
        expect(receipt(settled).revision).toEqual(receipt(first).revision)
        expect(receipt(settled).delivered.ranges).toEqual([])
        expect(Buffer.byteLength(nativeText(settled), "utf8")).toBeLessThanOrEqual(768)
        expect(settled.outputPaths ?? []).toEqual([])
        chunks.push(page.content)
        position = page.end
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (page.end === page.total) {
          expect(next).toBeUndefined()
          complete = true
          break
        }
        if (!next) throw new Error("Retained format replay stopped before the rendering ended")
        ref = next.ref
      }
      expect(complete).toBe(true)
      expect(chunks.join("")).toBe(expected)
    }), { shrinkAtBound: { callID: "format-retain", limits: { maxLines: 2, maxBytes: 768 } } }),
  )

  it.live("reads XLSX previews, explicit cells and sheet refs with formula/cache provenance", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const data = yield* Effect.promise(async () => {
        const book = new Workbook()
        const sheet = book.addWorksheet("Data")
        sheet.getCell("A1").value = "0007"
        sheet.getCell("B1").value = { formula: "1-1", result: 0 }
        sheet.getCell("C1").value = { formula: "2+2" }
        book.addWorksheet("Other").getCell("B2").value = "other target"
        return new Uint8Array(await book.xlsx.writeBuffer())
      })
      yield* Effect.promise(() => Bun.write(path.join(root, "book.xlsx"), data))
      const initial = yield* settleTool(registry, call({ path: "book.xlsx" }, "xlsx-preview"))
      expect(format(initial).representation).toBe("sheet-cells")
      expect(nativeText(initial)).toContain("preview")
      const selected = yield* settleTool(registry, call({
        path: "book.xlsx", select: { cells: { sheet: "Data", range: "A1:C1" } },
      }, "xlsx-known"))
      const cells = format(selected).content.split("\n").map((line) => JSON.parse(line))
      expect(cells[0]).toMatchObject({ kind: "literal", value: "0007" })
      expect(cells[1]).toMatchObject({ kind: "formula", cached: "0", cachePresent: true, calculation: "not-performed" })
      expect(cells[2]).toMatchObject({ kind: "formula", cachePresent: false })
      expect(receipt(selected).delivered.ranges).toEqual([])
      const outline = yield* settleTool(registry, call({ path: "book.xlsx", select: { outline: true } }, "xlsx-outline"))
      const other = format(outline).choices?.find((choice) => choice.name.startsWith("Other"))
      if (!other) throw new Error("Expected a prepared Other-sheet reference")
      expect(nativeText(outline)).toContain(other.ref)
      const followed = yield* settleTool(registry, call({ ref: other.ref }, "xlsx-other"))
      expect(format(followed).content).toContain("other target")
      expect(receipt(followed).revision).toEqual(receipt(outline).revision)
    })), 60000,
  )

  it.live("reads PDF pages through default continuation, a known page and an outline ref", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const bytes = yield* Effect.promise(async () => {
        const pdf = await PDFDocument.create()
        const font = await pdf.embedFont(StandardFonts.Helvetica)
        pdf.addPage([200, 200]).drawText("Page one target", { x: 10, y: 100, size: 12, font })
        pdf.addPage([200, 200])
        pdf.addPage([200, 200]).drawText("Page three target", { x: 10, y: 100, size: 12, font })
        return pdf.save()
      })
      yield* Effect.promise(() => Bun.write(path.join(root, "book.pdf"), bytes))
      const first = yield* settleTool(registry, call({ path: "book.pdf" }, "pdf-default"))
      expect(format(first).content).toContain("Page one target")
      expect(format(first).content).not.toContain("Page three target")
      const rest = yield* settleTool(registry, call({ ref: nextRef(first) }, "pdf-rest"))
      expect(format(rest).content).toContain("Page three target")
      expect(format(rest).content).toContain("no extractable text")
      expect(nativeText(rest)).toContain("OCR")
      expect(receipt(rest).delivered.ranges).toEqual([])
      const known = yield* settleTool(registry, call({ path: "book.pdf", select: { pages: { from: 3 } } }, "pdf-known"))
      expect(format(known).content).toContain("Page three target")
      expect(receipt(known).next).toBeUndefined()
      const outline = yield* settleTool(registry, call({ path: "book.pdf", select: { outline: true } }, "pdf-outline"))
      const choice = format(outline).choices?.[0]
      if (!choice) throw new Error("Expected prepared first-page reference")
      const followed = yield* settleTool(registry, call({ ref: choice.ref }, "pdf-choice"))
      expect(format(followed).content).toContain("Page one target")
    })), 60000,
  )

  it.live("authorizes repository and child paths before any Git query, including prepared choices", () =>
    withTools(({ root, registry, git, gitCalls, controls, requests }) => Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const repository = path.join(root, "repo")
      yield* Effect.promise(() => fs.mkdir(repository))
      yield* setupGit(git, repository, "private.txt", "private committed\n")
      const beforeRoot = gitCalls.length
      controls.denyRead = true
      const deniedRoot = yield* settleTool(registry, call({ path: "repo", select: { git: { revision: "HEAD" } } }, "git-deny-root"))
      expect(deniedRoot.result.type).toBe("error")
      expect(gitCalls.length).toBe(beforeRoot)
      controls.denyRead = false
      controls.denyResource = /(^|\/)private\.txt$/
      const beforeChild = gitCalls.length
      const deniedChild = yield* settleTool(registry, call({ path: "repo",
        select: { git: { revision: "HEAD", path: "private.txt" } } }, "git-deny-child"))
      expect(deniedChild.result.type).toBe("error")
      expect(String(deniedChild.result.value)).toContain("permission rules deny")
      expect(gitCalls.length).toBe(beforeChild)
      expect(requests.some((request) => request.action === "read" &&
        request.resources.some((resource) => resource.replaceAll("\\", "/").endsWith("private.txt")))).toBe(true)
      // Immutable path authority cannot be replaced by a mutable working-tree symlink target.
      yield* Effect.promise(async () => {
        await fs.unlink(path.join(repository, "private.txt"))
        await fs.writeFile(path.join(repository, "public.txt"), "allowed working-tree bytes")
        await fs.symlink("public.txt", path.join(repository, "private.txt"), "file")
      })
      const beforeAlias = gitCalls.length
      const deniedAlias = yield* settleTool(registry, call({ path: "repo",
        select: { git: { revision: "HEAD", path: "private.txt" } } }, "git-deny-path-alias"))
      expect(deniedAlias.result.type).toBe("error")
      expect(String(deniedAlias.result.value)).toContain("permission rules deny")
      expect(gitCalls.length).toBe(beforeAlias)
      controls.denyResource = undefined
      const tree = yield* settleTool(registry, call({ path: "repo", select: { git: { revision: "HEAD" } } }, "git-tree"))
      const choice = format(tree).choices?.find((item) => item.name === "private.txt")
      if (!choice) throw new Error("Expected committed child navigation")
      controls.denyResource = /(^|\/)private\.txt$/
      const beforeReplay = gitCalls.length
      const deniedReplay = yield* settleTool(registry, call({ ref: choice.ref }, "git-deny-ref"))
      expect(deniedReplay.result.type).toBe("error")
      expect(String(deniedReplay.result.value)).toContain("permission rules deny")
      expect(gitCalls.length).toBe(beforeReplay)
    })), 60000,
  )

  it.live("authorizes linked Git storage before starting Git and keeps its replay scope", () =>
    withTools(({ root, registry, git, gitCalls, controls, requests }) => Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()), (external) => Effect.gen(function* () {
        expectSpawn(import.meta.path)
        const content = "committed linked contents\n".repeat(80)
        yield* setupGit(git, external.path, "linked.txt", content)
        yield* runGit(git, external.path, ["worktree", "add", "-q", "--detach", path.join(root, "linked"), "HEAD"])
        const tree = yield* settleTool(registry, call({ path: "linked", select: { git: { revision: "HEAD" } } }, "linked-tree"))
        const choice = format(tree).choices?.find((item) => item.name === "linked.txt")
        if (!choice) throw new Error("Expected committed child navigation")
        const read = yield* settleTool(registry, call({ ref: choice.ref }, "linked-read"))
        expect(format(read).content).toBe(content)
        controls.denyResource = /\/\.git$/
        const before = gitCalls.length
        const denied = yield* settleTool(registry, call({ ref: choice.ref }, "linked-deny"))
        expect(denied.result.type).toBe("error")
        expect(String(denied.result.value)).toContain("permission rules deny")
        expect(requests.at(-1)?.resources[0]).toMatch(controls.denyResource)
        expect(gitCalls.length).toBe(before)
        controls.denyResource = undefined
        const retained = yield* settleTool(registry, call({ ref: choice.ref }, "linked-retain"))
        const replay = receipt(retained).replay
        if (!replay) throw new Error("Expected retained Git rendering")
        yield* Effect.promise(() => fs.rename(path.join(external.path, ".git"), path.join(external.path, "moved")))
        controls.denyExternal = /\/\.git\/\*$/
        const beforeReplay = gitCalls.length
        const deniedReplay = yield* settleTool(registry, call({ ref: replay.ref }, "linked-deny-retained"))
        expect(deniedReplay.result.type).toBe("error")
        expect(String(deniedReplay.result.value)).toContain("permission rules deny")
        expect(requests.at(-1)?.action).toBe("external_directory")
        expect(requests.at(-1)?.resources[0]).toMatch(controls.denyExternal)
        expect(gitCalls.length).toBe(beforeReplay)
      }), (external) => Effect.promise(() => external[Symbol.asyncDispose]()),
    ), { shrinkAtBound: { callID: "linked-retain", limits: { maxLines: 2, maxBytes: 768 } } }), 60000,
  )

  it.live("pins Git child refs across HEAD movement, rejects corrupt objects and leaves overwrite guards intact", () =>
    withTools(({ root, registry, git, reads }) => Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const repository = path.join(root, "repo")
      const target = path.join(repository, "answer.txt")
      yield* Effect.promise(() => fs.mkdir(repository))
      yield* setupGit(git, repository, "answer.txt", "old committed\n")
      const tree = yield* settleTool(registry, call({ path: "repo", select: { git: { revision: "HEAD" } } }, "git-before-head"))
      const choice = format(tree).choices?.find((item) => item.name === "answer.txt")
      if (!choice) throw new Error("Expected prepared answer blob")
      yield* Effect.promise(() => Bun.write(target, "new committed\n"))
      yield* runGit(git, repository, ["add", "--", "answer.txt"])
      yield* runGit(git, repository, ["-c", "user.name=Test", "-c", "user.email=test@orchestra.test",
        "-c", "commit.gpgsign=false", "commit", "-qm", "next"])
      yield* Effect.promise(() => Bun.write(target, "live working copy\n"))
      const ordinary = yield* settleTool(registry, call({ path: "repo/answer.txt" }, "git-live-baseline"))
      expect(nativeText(ordinary).endsWith("live working copy\n")).toBe(true)
      const followed = yield* settleTool(registry, call({ ref: choice.ref }, "git-old-blob"))
      expect(format(followed).content).toBe("old committed\n")
      expect(receipt(followed).git?.revision).toBe(receipt(tree).git?.revision)
      const guard = yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target)))
      expect(guard?.(Buffer.from("live working copy\n"))).toBe(true)
      expect(guard?.(Buffer.from("old committed\n"))).toBe(false)
      const object = receipt(followed).git?.object
      if (!object) throw new Error("Expected selected immutable object identity")
      const loose = path.join(repository, ".git", "objects", object.slice(0, 2), object.slice(2))
      const forged = Buffer.from("bad committed\n")
      yield* Effect.promise(async () => {
        await fs.chmod(loose, 0o644)
        await fs.writeFile(loose, deflateSync(Buffer.concat([Buffer.from("blob " + forged.length + "\0"), forged])))
      })
      const corrupt = yield* settleTool(registry, call({ ref: choice.ref }, "git-corrupt"))
      expect(corrupt.result.type).toBe("error")
      expect(String(corrupt.result.value)).toContain("immutable identity")
      expect(corrupt.output).toBeUndefined()
      expect((yield* reads.unchanged(sessionID, yield* Effect.promise(() => fs.realpath(target))))?.(Buffer.from("live working copy\n"))).toBe(true)
    })), 60000,
  )

  it.live("binds paged log tails to the captured revision and refuses rotation", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const target = path.join(root, "app.log")
      yield* Effect.promise(() => Bun.write(target, "first\r\nsecond\rthird\nfourth 😀\r\n"))
      const first = yield* settleTool(registry, call({ path: "app.log", select: { log: { tail: 2 } }, limit: 1 }, "log-tail"))
      expect(format(first).content).toBe("third\n")
      const ref = nextRef(first)
      yield* Effect.promise(() => Bun.write(target, "rotated source\n"))
      const changed = yield* settleTool(registry, call({ ref }, "log-rotated"))
      expect(changed.result.type).toBe("error")
      expect(String(changed.result.value)).toMatch(/changed|revision/i)
      expect(String(changed.result.value)).not.toContain("rotated source")
      expect(changed.output).toBeUndefined()
    })),
  )

  it.live("defers invisible choices beyond 256 real continuations and emits complete actionable refs", () => {
    // The extractor is deterministic here; the leaf, registry, output bound and reference store are real.
    const content = "x".repeat(256 * 300) + "😀\r\n"
    return withTools(({ root, registry, controls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "navigation.xlsx"), "fixture"))
      let input: { path: string } | { ref: string } = { path: "navigation.xlsx" }
      let position = 0
      let pages = 0
      let choice: { readonly name: string; readonly ref: string } | undefined
      const chunks: string[] = []
      for (let index = 0; index < 512; index++) {
        const settled: ToolRegistry.Settlement = yield* settleTool(registry, call(input, "navigation-page-" + index))
        const body = format(settled)
        expect(body.position).toBe(position)
        expect(body.end).toBe(body.position + body.content.length)
        expect(body.end).toBeGreaterThan(body.position)
        expect(body.content).not.toContain("pending_")
        expect(body.content.endsWith("\r")).toBe(false)
        expect(Buffer.byteLength(nativeText(settled), "utf8")).toBeLessThanOrEqual(512)
        expect(settled.outputPaths ?? []).toEqual([])
        if (index < 256) expect(body.choices).toBeUndefined()
        for (const visible of body.choices ?? []) {
          expect(body.content).toContain("read(" + JSON.stringify({ ref: visible.ref }) + ")")
          choice = visible
        }
        chunks.push(body.content)
        position = body.end
        pages++
        const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
        if (!next) break
        input = { ref: next.ref }
      }
      expect(pages).toBeGreaterThan(256)
      if (!choice) throw new Error("Expected a newly visible actionable choice after the long rendering")
      const expected = content + "\n" + JSON.stringify("Target") + ": read(" + JSON.stringify({ ref: choice.ref }) + ")"
      expect(chunks.join("")).toBe(expected)
      expect(position).toBe(expected.length)
      controls.denyRead = true
      const denied = yield* settleTool(registry, call({ ref: choice.ref }, "navigation-denied"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).toContain("permission rules deny")
      controls.denyRead = false
      const followed = yield* settleTool(registry, call({ ref: choice.ref }, "navigation-followed"))
      expect(format(followed).content).toBe("resolved target")
    }), { limits: { maxLines: 2, maxBytes: 512 }, formats: formatFixture(content) })
  }, 60000)

  it.live("prepares visible navigation for an explicitly shared recipient without granting nested refs", () =>
    withTools(({ root, registry, references, controls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "navigation.xlsx"), "fixture"))
      const child = SessionV2.ID.make("ses_read_format_recipient")
      const forChild = (input: unknown, id: string) => ({ ...call(input, id), sessionID: child })
      const first = yield* settleTool(registry, call({ path: "navigation.xlsx" }, "navigation-parent"))
      const firstPage = format(first)
      expect(firstPage.choices).toBeUndefined()
      expect(firstPage.content).not.toContain("readref_")
      expect(firstPage.content).not.toContain("pending_")
      const outer = nextRef(first)
      yield* shareReference(references, outer, child, "share-unseen-navigation")
      const recipient = yield* settleTool(registry, forChild({ ref: outer }, "navigation-recipient"))
      const recipientChoice = format(recipient).choices?.[0]
      if (!recipientChoice) throw new Error("Expected a recipient-owned navigation choice")
      expect(format(recipient).content).toContain("read(" + JSON.stringify({ ref: recipientChoice.ref }) + ")")
      expect((yield* references.resolve(recipientChoice.ref, sessionID).pipe(Effect.exit))._tag).toBe("Failure")
      expect(format(yield* settleTool(registry, forChild({ ref: recipientChoice.ref }, "recipient-follow"))).content).toBe("resolved target")

      // A legacy/prefilled outer operation can carry an ID owned by the sender. Only the newly
      // visible action is regenerated; the precise outer handoff never grants the sender's child ID.
      const resolved = yield* references.resolve(outer, sessionID)
      if (resolved.operation.kind !== "format") throw new Error("Expected a format operation")
      const selected = { cells: { sheet: "Target", range: "A1" } }
      const parentChoice = yield* publishReference(references, {
        ...resolved.operation, select: selected, position: 0, choices: undefined, navigation: undefined,
        requested: { ...resolved.operation.requested, select: selected },
      }, "publish-parent-choice")
      const prefilled = yield* publishReference(references, {
        ...resolved.operation, choices: [{ name: "Target", ref: parentChoice }],
      }, "publish-prefilled-navigation")
      yield* shareReference(references, prefilled, child, "share-prefilled-navigation")
      const fresh = yield* settleTool(registry, forChild({ ref: prefilled }, "recipient-prefilled"))
      const choice = format(fresh).choices?.[0]
      if (!choice) throw new Error("Expected a newly prepared recipient choice")
      expect(choice.ref).not.toBe(parentChoice)
      expect(format(fresh).content).toContain("read(" + JSON.stringify({ ref: choice.ref }) + ")")
      expect((yield* references.resolve(parentChoice, child).pipe(Effect.exit))._tag).toBe("Failure")
      controls.denyRead = true
      const denied = yield* settleTool(registry, forChild({ ref: choice.ref }, "recipient-denied"))
      expect(denied.result.type).toBe("error")
      expect(String(denied.result.value)).toContain("permission rules deny")
      controls.denyRead = false
      expect(format(yield* settleTool(registry, forChild({ ref: choice.ref }, "recipient-authorized"))).content).toBe("resolved target")
    }), { limits: { maxLines: 2, maxBytes: 512 }, formats: formatFixture("p".repeat(200)) }),
  )

  it.live("preserves essential XLSX provenance under long Unicode names and a two-line budget", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const sheetName = "界".repeat(31)
      const bytes = yield* Effect.promise(async () => {
        const book = new Workbook()
        const sheet = book.addWorksheet(sheetName)
        sheet.getCell("A1").value = "x".repeat(700)
        sheet.getCell("B1").value = { formula: "1-1", result: 0 }
        return new Uint8Array(await book.xlsx.writeBuffer())
      })
      yield* Effect.promise(() => Bun.write(path.join(root, "unicode.xlsx"), bytes))
      for (const [index, input] of [
        { path: "unicode.xlsx" },
        { path: "unicode.xlsx", select: { cells: { sheet: sheetName, range: "A1:B1" } } },
      ].entries()) {
        const settled = yield* settleTool(registry, call(input, "unicode-notice-" + index))
        const text = nativeText(settled)
        expect(text).toContain(index === 0 ? "preview" : "selected cells")
        expect(text).toContain("formulas/cache separate")
        expect(text).toContain("no recalculation")
        expect(text).toContain("JSON fragment")
        expect(text).toContain(JSON.stringify({ ref: nextRef(settled) }))
        expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(512)
        expect(text.split("\n").length).toBeLessThanOrEqual(2)
        expect(settled.outputPaths ?? []).toEqual([])
        const anchors = Schema.decodeUnknownSync(Schema.Struct({
          read: Schema.Struct({ anchors: Schema.Array(Schema.Struct({ label: Schema.String })) }),
        }))(settled.output?.structured).read.anchors
        expect(anchors[0]?.label).toBe(sheetName + "!A1")
      }
    }), { limits: { maxLines: 2, maxBytes: 512 } }), 60000,
  )

  it.live("rejects mixed format selectors and select-plus-offset before authorization", () =>
    withTools(({ root, registry, requests, gitCalls }) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(root, "data.csv"), "header\nvalue\n"))
      for (const [index, input] of [
        { path: "data.csv", select: { rows: { from: 1 }, pages: { from: 1 } } },
        { path: "data.csv", select: { rows: { from: 1 } }, offset: 2 },
        { path: "data.csv", select: { rows: { from: 0 } } },
        { path: "data.csv", select: { cells: { sheet: "Data", range: "A1", unknown: true } } },
        { path: "data.csv", select: { log: { tail: 2, since: "yesterday" } } },
        { ref: "readref_" + "0".repeat(32), select: { pages: { from: 1 } } },
      ].entries()) {
        const settled = yield* settleTool(registry, call(input, "format-invalid-" + index))
        expect(settled.result.type).toBe("error")
        expect(settled.output).toBeUndefined()
      }
      expect(requests).toEqual([])
      expect(gitCalls).toEqual([])
    })),
  )
})

function format(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(FormatPage)(settled.output?.structured)
}
function receipt(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(Schema.Struct({ read: Receipt }))(settled.output?.structured).read
}
function nextRef(settled: ToolRegistry.Settlement) {
  const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
  if (!next) throw new Error("Expected a prepared format continuation")
  expect(next.ref).toMatch(/^readref_[a-f0-9]{32}$/)
  expect(nativeText(settled)).toContain(JSON.stringify({ ref: next.ref }))
  return next.ref
}
const runGit = (git: GitCli.Interface, cwd: string, args: string[]) => git.run(args, { cwd, maxOutputBytes: 4096 }).pipe(
  Effect.tap((result) => Effect.sync(() => expect(result.exitCode).toBe(0))),
)
const setupGit = Effect.fn("read-format-test.setupGit")(function* (git: GitCli.Interface, cwd: string, file: string, text: string) {
  yield* runGit(git, cwd, ["init", "-q"])
  yield* Effect.promise(() => Bun.write(path.join(cwd, file), text))
  yield* runGit(git, cwd, ["add", "--", file])
  yield* runGit(git, cwd, ["-c", "user.name=Test", "-c", "user.email=test@orchestra.test",
    "-c", "commit.gpgsign=false", "commit", "-qm", "fixture"])
})

function nativeText(settled: ToolRegistry.Settlement) {
  if (settled.result.type !== "text" || typeof settled.result.value !== "string")
    throw new Error("Expected native read text; got " + settled.result.type + ": " + String(settled.result.value))
  return settled.result.value
}

// Only expensive extraction is replaced for navigation-lifetime tests. Source authorization,
// source-operation validation, canonical settlement and the bounded reference table stay real.
function formatFixture(content: string): ReadFormats.Interface {
  return ReadFormats.Service.of({
    gitPlacement: () => Effect.die(new Error("Unexpected Git placement")),
    read: (request) => {
      const selected = request.select !== undefined && "cells" in request.select
      return Effect.succeed({
        source: { canonical: request.path, resource: request.resource, kind: "file" as const },
        revision: { kind: "sha256" as const, digest: createHash("sha256").update("fixture").digest("hex") },
        acquired: { unit: "bytes" as const, ranges: [{ start: 0, end: 7 }], complete: true as const },
        representation: "sheet-cells" as const,
        content: selected ? "resolved target" : content,
        anchors: [],
        notice: "Deterministic first-sheet preview for navigation lifetime testing.",
        ...(selected ? {} : { choices: [{ name: "Target", select: { cells: { sheet: "Target", range: "A1" } } }] }),
      })
    },
  })
}

const publishReference = Effect.fn("read-format-test.publishReference")(function* (
  references: ReadReferences.Interface, operation: ReadReferences.Operation, callID: string,
) {
  const current = ReadReferences.invocation({ sessionID, callID })
  const ref = yield* references.prepare(current, operation).pipe(Effect.provideService(ReadReferences.CurrentInvocation, current))
  yield* references.finish(current, true)
  return ref
})

const shareReference = Effect.fn("read-format-test.shareReference")(function* (
  references: ReadReferences.Interface, ref: string, recipient: string, callID: string,
) {
  const current = ReadReferences.invocation({ sessionID, callID })
  yield* references.share(ref, sessionID, recipient).pipe(Effect.provideService(ReadReferences.CurrentInvocation, current))
  yield* references.finish(current, true)
})


function withTools<A, E, R>(
  body: (services: {
    root: string
    registry: ToolRegistry.Interface
    reads: FileReads.Interface
    references: ReadReferences.Interface
    requests: PermissionV2.AssertInput[]
    git: GitCli.Interface
    gitCalls: string[][]
    controls: Controls
  }) => Effect.Effect<A, E, R>,
  controls: Controls = {},
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const requests: PermissionV2.AssertInput[] = []
      const gitCalls: string[][] = []
      const formatReplacements: LayerNode.Replacements = controls.formats
        ? [[ReadFormats.node, Layer.succeed(ReadFormats.Service, controls.formats)]] : []
      const replacements: LayerNode.Replacements = [
        ...formatReplacements,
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
          inspect: () => Effect.succeed({ candidates: [], complete: true, basis: "tree-sitter" as const }),
        }))],
        [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
          evaluate: () => Effect.die("unused"),
          authorize: () => Effect.die("unused"),
          askExplicit: () => Effect.die("unused"),
          assert: (input) => Effect.gen(function* () {
            requests.push(input)
            const deny = input.action === "read" ? controls.denyResource :
              input.action === "external_directory" ? controls.denyExternal : undefined
            if (input.action === "read" && controls.denyRead ||
              deny && input.resources.some((resource) => deny.test(resource.replaceAll("\\", "/"))))
              return yield* Effect.fail(new PermissionV2.BlockedError({
                rules: [{ action: input.action, resource: "*", effect: "deny" }],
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
      const countedGit = Layer.effect(GitCli.Service, Effect.gen(function* () {
        const real = yield* GitCli.Service
        return GitCli.Service.of({
          ...real,
          run: (args, options) => {
            gitCalls.push([...args])
            return real.run(args, options)
          },
        })
      })).pipe(Layer.provide(AppNodeBuilder.build(GitCli.node, replacements)))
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
          references: yield* ReadReferences.Service,
          requests,
          git: yield* GitCli.Service,
          gitCalls,
          controls,
        })
      }).pipe(Effect.provide(AppNodeBuilder.build(
        LayerNode.group([
          ToolRegistry.node,
          ToolRegistry.toolsNode,
          ToolOutputStore.node,
          FileReads.node,
          ReadReferences.node,
          LocationMutation.node,
          ReadTool.node,
          GitCli.node,
        ]),
        [...replacements, [ToolOutputStore.node, outputs], [GitCli.node, countedGit]],
      )))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
