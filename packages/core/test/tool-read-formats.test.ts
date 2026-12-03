import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { deflateSync } from "node:zlib"
import path from "node:path"
import { Effect, Schema } from "effect"
import { Workbook } from "exceljs"
import { PDFDocument, StandardFonts } from "pdf-lib"
import { DocumentWork } from "../src/capability/document/work"
import { FSUtil } from "../src/fs-util"
import { GitCli } from "../src/git-cli"
import { LayerNode } from "../src/effect/layer-node"
import { ReadFormats } from "../src/tool/read-formats"
import { ReadFormatDocument } from "../src/tool/read-format-document"
import { ReadFormatGit } from "../src/tool/read-format-git"
import { ReadFormatSelect } from "../src/tool/read-format-select"
import { expectSpawn } from "./fixture/omni-expect"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, GitCli.node])))
const fixture = Effect.gen(function* () {
  const fs = yield* FSUtil.Service
  const git = yield* GitCli.Service
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "orchestra-read-formats-" })
  const read = (name: string, select?: ReadFormats.Select, expected?: string) =>
    ReadFormats.read(fs, git, { path: path.join(root, name), resource: name, select, expected })
  const readGit = (request: ReadFormats.Request) => Effect.gen(function* () {
    const placement = yield* ReadFormats.gitPlacement(fs, request.path)
    return yield* ReadFormats.read(fs, git, { ...request, gitPlacement: placement })
  })
  return { fs, git, root, read, readGit }
})

describe("read format acquisition", () => {
  it.live("CSV preserves quoted multiline strings, duplicate headers and literal formula-looking values", () => Effect.gen(function* () {
    const f = yield* fixture
    const text = '\uFEFFname,name,note\r\n"a,b","=""x""","line1\r\nline2"\r\n"😀",007,"quote ""ok"""\r\n'
    yield* f.fs.writeFileString(path.join(f.root, "data.csv"), text)
    const result = yield* f.read("data.csv", { rows: { from: 1, to: 2 } })
    expect(result.revision.digest).toBe(createHash("sha256").update(text).digest("hex"))
    expect(result.content.split("\n").map((line) => JSON.parse(line))).toEqual([
      { header: ["name", "name", "note"] },
      { row: 1, values: ["a,b", '="x"', "line1\r\nline2"] },
      { row: 2, values: ["😀", "007", 'quote "ok"'] },
    ])
    expect(result.anchors.map((a) => result.content.slice(a.start, a.end)).map((line) => JSON.parse(line).row)).toEqual([1, 2])
    expect(result.next).toBeUndefined()
    expect(result.notice).toContain("not calculated")
  }))

  it.live("CSV row continuations preserve the full source digest and requested end", () => Effect.gen(function* () {
    const f = yield* fixture
    yield* f.fs.writeFileString(path.join(f.root, "data.csv"), "value\n" +
      Array.from({ length: 125 }, (_, i) => String(i + 1)).join("\n"))
    const first = yield* f.read("data.csv", { rows: { from: 1, to: 120 } })
    expect(first.next).toEqual({ rows: { from: 101, to: 120 } })
    const second = yield* f.read("data.csv", first.next, first.revision.digest)
    expect(second.anchors.map((a) => a.label)).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 101)))
    expect(second.next).toBeUndefined()
    expect(second.revision).toEqual(first.revision)
    yield* f.fs.writeFileString(path.join(f.root, "data.csv"), '"malformed')
    const changed = yield* f.read("data.csv", first.next, first.revision.digest).pipe(Effect.flip)
    expect(changed._tag).toBe("ReadTool.RevisionError")
  }))

  it.live("CSV discovery, empty data, malformed quotes and non-UTF8 input are distinct", () => Effect.gen(function* () {
    const f = yield* fixture
    yield* f.fs.writeFileString(path.join(f.root, "data.tsv"), "key\tvalue\none\t\"two\tthree\"\n")
    const outline = yield* f.read("data.tsv", { outline: true })
    expect(JSON.parse(outline.content)).toMatchObject({ header: ["key", "value"], dataRows: 1, delimiter: "\t" })
    expect(outline.choices?.[0]?.select).toEqual({ rows: { from: 1 } })
    yield* f.fs.writeFileString(path.join(f.root, "empty.csv"), "header\n")
    expect((yield* f.read("empty.csv", { rows: { from: 1 } })).anchors).toHaveLength(0)
    expect((yield* f.read("empty.csv", { rows: { from: 2 } }).pipe(Effect.flip)).message).toContain("outside")
    yield* f.fs.writeFileString(path.join(f.root, "bad.csv"), 'header\n"open')
    expect((yield* f.read("bad.csv", { rows: { from: 1 } }).pipe(Effect.flip)).message).toContain("malformed")
    yield* f.fs.writeFile(path.join(f.root, "bad.csv"), new Uint8Array([0xc3, 0x28]))
    expect((yield* f.read("bad.csv", { rows: { from: 1 } }).pipe(Effect.flip)).message).toContain("UTF-8")
  }))

  it.live("log tail keeps CRLF, CR, LF and Unicode literal; rotation cannot masquerade as a continuation", () => Effect.gen(function* () {
    const f = yield* fixture
    const text = "first\r\nsecond\rthird\n😀 last\r\n"
    yield* f.fs.writeFileString(path.join(f.root, "app.log"), text)
    const result = yield* f.read("app.log", { log: { tail: 2 } })
    expect(result.content).toBe("third\n😀 last\r\n")
    expect(result.anchors).toEqual([{ kind: "line", label: "3-4", start: 0, end: result.content.length }])
    yield* f.fs.writeFile(path.join(f.root, "app.log"), new Uint8Array([0xff]))
    expect((yield* f.read("app.log", { log: { tail: 2 } }, result.revision.digest).pipe(Effect.flip))._tag).toBe("ReadTool.RevisionError")
  }))

  it.live("source size and extracted secret output fail before a result is published", () => Effect.gen(function* () {
    const f = yield* fixture
    yield* f.fs.writeFile(path.join(f.root, "large.csv"), new Uint8Array(ReadFormats.MAX_SOURCE_BYTES + 1))
    expect((yield* f.read("large.csv", { rows: { from: 1 } }).pipe(Effect.flip)).message).toContain("4 MiB")
    yield* f.fs.writeFileString(path.join(f.root, "secret.csv"), "key\n" + "ghp_" + "a".repeat(36))
    expect((yield* f.read("secret.csv", { rows: { from: 1 } }).pipe(Effect.flip))._tag).toBe("ToolSafety.Denied")
  }))

  it.live("XLSX discovers sheets and distinguishes formulas from cached zero/false and literal strings", () => Effect.gen(function* () {
    const f = yield* fixture
    const bytes = yield* Effect.promise(async () => {
      const book = new Workbook()
      const sheet = book.addWorksheet("Data")
      sheet.getCell("A1").value = "0007"
      sheet.getCell("B1").value = { formula: "1-1", result: 0 }
      sheet.getCell("C1").value = { formula: "1=2", result: false }
      sheet.getCell("D1").value = { formula: "2+2" }
      book.addWorksheet("Other").getCell("B2").value = "target"
      return new Uint8Array(await book.xlsx.writeBuffer())
    })
    yield* f.fs.writeFile(path.join(f.root, "book.xlsx"), bytes)
    const outline = yield* f.read("book.xlsx", { outline: true })
    expect(outline.choices?.map((choice) => choice.name)).toEqual(["Data (1 rows, 4 columns)", "Other (2 rows, 2 columns)"])
    const result = yield* f.read("book.xlsx", { cells: { sheet: "Data", range: "A1:D1" } })
    const cells = result.content.split("\n").map((line) => JSON.parse(line))
    expect(cells[0]).toMatchObject({ address: "A1", kind: "literal", value: "0007" })
    expect(cells[1]).toMatchObject({ address: "B1", kind: "formula", cached: "0", cachePresent: true, calculation: "not-performed" })
    expect(cells[2]).toMatchObject({ address: "C1", kind: "formula", cached: "false", cachePresent: true })
    expect(cells[3]).toMatchObject({ address: "D1", kind: "formula", cachePresent: false })
    expect(result.anchors.map((anchor) => anchor.label)).toEqual(["Data!A1", "Data!B1", "Data!C1", "Data!D1"])
    expect(result.revision.digest).toBe(createHash("sha256").update(bytes).digest("hex"))
    const other = yield* f.read("book.xlsx", { cells: { sheet: "Other", range: "B2" } })
    expect(JSON.parse(other.content)).toMatchObject({ address: "B2", value: "target" })
  }), 60000)

  it.live("PDF known pages extract bounded text, preserve page anchors and label scanned/blank pages", () => Effect.gen(function* () {
    const f = yield* fixture
    const bytes = yield* Effect.promise(async () => {
      const pdf = await PDFDocument.create()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      pdf.addPage([200, 200]).drawText("First page", { x: 10, y: 100, size: 12, font })
      pdf.addPage([200, 200])
      pdf.addPage([200, 200]).drawText("Third target", { x: 10, y: 100, size: 12, font })
      return pdf.save()
    })
    yield* f.fs.writeFile(path.join(f.root, "book.pdf"), bytes)
    const initial = yield* f.read("book.pdf")
    expect(initial.content).toContain("First page")
    expect(initial.next).toEqual({ pages: { from: 2, to: 3 } })
    const result = yield* f.read("book.pdf", initial.next, initial.revision.digest)
    expect(result.content).toContain("Third target")
    expect(result.content).toContain("no extractable text")
    expect(result.notice).toContain("OCR was not performed")
    expect(result.anchors.map((anchor) => anchor.label)).toEqual(["2", "3"])
    expect(result.next).toBeUndefined()
    const outline = yield* f.read("book.pdf", { outline: true })
    expect(JSON.parse(outline.content)).toEqual({ pages: 3, extraction: "text", ocr: false })
    expect((yield* f.read("book.pdf", { pages: { from: 1, to: 4 } }).pipe(Effect.flip)).message).toContain("exceeds")
    const invalidEnd = yield* DocumentWork.run("pdf", {
      format: "localpdf", source: true, pages: [1, 2, 3], requestedEnd: 4,
    }, [bytes])
    expect(invalidEnd.metadata).toEqual({ pageCount: 3, pages: [], ocr: false })
    expect(invalidEnd.files).toEqual([])
  }), 60000)

  it.live("PDF text beyond the old 16,000-character cap remains recoverable in one retained rendering", () => Effect.gen(function* () {
    const f = yield* fixture
    const bytes = yield* Effect.promise(async () => {
      const pdf = await PDFDocument.create()
      const font = await pdf.embedFont(StandardFonts.Helvetica)
      const page = pdf.addPage([14400, 14400])
      for (let i = 0; i < 350; i++) page.drawText("literal row " + String(i).padStart(3, "0") + " " + "x".repeat(50), { x: 10, y: 14000 - i * 20, size: 10, font })
      return pdf.save()
    })
    yield* f.fs.writeFile(path.join(f.root, "long.pdf"), bytes)
    const result = yield* f.read("long.pdf", { pages: { from: 1 } })
    expect(result.content.length).toBeGreaterThan(16000)
    expect(result.content).toContain("literal row 349")
    expect(result.next).toBeUndefined()
  }), 60000)

  it.live("immutable Git tree navigation reads committed bytes despite a changed working tree", () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture
    const run = (args: string[]) => f.git.run(args, { cwd: f.root, maxOutputBytes: 4096 }).pipe(
      Effect.tap((result) => Effect.sync(() => expect(result.exitCode).toBe(0))),
    )
    yield* run(["init", "-q"])
    yield* f.fs.makeDirectory(path.join(f.root, "src"))
    yield* f.fs.writeFileString(path.join(f.root, "src", "answer.txt"), "committed answer\n")
    yield* f.fs.writeFileString(path.join(f.root, "src", "\uFEFFanswer.txt"), "distinct committed answer\n")
    yield* run(["add", "--", "src"])
    yield* run(["-c", "user.name=Test", "-c", "user.email=test@orchestra.test", "-c", "commit.gpgsign=false", "commit", "-qm", "fixture"])
    yield* run(["-c", "user.name=Test", "-c", "user.email=test@orchestra.test", "-c", "tag.gpgSign=false", "tag", "-a", "fixture-v1", "-m", "fixture"])
    yield* f.fs.writeFileString(path.join(f.root, "src", "answer.txt"), "uncommitted different answer\n")
    const unplaced = yield* ReadFormats.read(f.fs, f.git, {
      path: f.root, resource: ".", select: { git: { revision: "HEAD" } },
    }).pipe(Effect.flip)
    expect(unplaced.message).toContain("requires authorized repository storage")
    const tree = yield* f.readGit({ path: f.root, resource: ".", select: { git: { revision: "HEAD" } } })
    expect(tree.representation).toBe("git-tree")
    expect(tree.choices?.[0]?.name).toBe("src")
    const child = yield* f.readGit({ path: f.root, resource: ".", select: tree.choices![0]!.select })
    const ordinaryChoice = child.choices?.find((choice) => choice.name === "answer.txt")
    const bomChoice = child.choices?.find((choice) => choice.name === "\uFEFFanswer.txt")
    expect(child.content.split("\n").map((line) => JSON.parse(line).name)).toEqual(["answer.txt", "\uFEFFanswer.txt"])
    const blob = yield* f.readGit({ path: f.root, resource: ".", select: ordinaryChoice!.select })
    const bom = yield* f.readGit({ path: f.root, resource: ".", select: bomChoice!.select })
    expect(blob.content).toBe("committed answer\n")
    expect(bom.content).toBe("distinct committed answer\n")
    expect(bom.git?.path).toBe("src/\uFEFFanswer.txt")
    expect(blob.git?.revision).toBe(tree.git?.revision)
    expect(blob.git?.path).toBe("src/answer.txt")
    expect(blob.git?.object).toMatch(/^[a-f0-9]{40}$/)
    const tagged = yield* f.readGit({ path: f.root, resource: ".", select: { git: { revision: "fixture-v1", path: "src/answer.txt" } } })
    expect(tagged.git).toEqual(blob.git)
    for (const revision of ["HEAD~0", "HEAD@{0}", "HEAD:src", blob.git!.revision.slice(0, 12)]) {
      const invalid = yield* f.readGit({ path: f.root, resource: ".", select: { git: { revision } } }).pipe(Effect.flip)
      expect(invalid.message).toContain("full Git commit ID")
    }
    if (process.platform === "win32") {
      const spelling = f.root.replaceAll("\\", "/").replace(/^[A-Z]:/, (drive) => drive.toLowerCase())
      const same = yield* f.readGit({
        path: spelling, resource: ".", select: child.choices![0]!.select,
      })
      expect(same.content).toBe(blob.content)
      expect(same.git).toEqual(blob.git)
    }
    for (const revision of [blob.git!.object, child.git!.object]) {
      const unbound = yield* f.readGit({ path: f.root, resource: ".", select: { git: { revision } } }).pipe(Effect.flip)
      expect(unbound.message).toContain("must resolve to a commit")
    }
    expect(yield* f.fs.readFileString(path.join(f.root, "src", "answer.txt"))).toBe("uncommitted different answer\n")
    for (const nested of ["src", ".git"])
      expect((yield* f.readGit({
        path: path.join(f.root, nested), resource: nested, select: { git: { revision: "HEAD" } },
      }).pipe(Effect.flip)).message).toContain("repository root")
    const bare = path.join(f.root, "bare.git")
    yield* run(["clone", "--bare", "--no-hardlinks", "--", f.root, bare])
    const archived = yield* f.readGit({
      path: bare, resource: "bare.git", select: { git: { revision: blob.git!.revision, path: "src/answer.txt" } },
    })
    expect(archived.content).toBe(blob.content)
    expect(archived.git).toEqual(blob.git)
    expect((yield* f.readGit({
      path: path.join(bare, "objects"), resource: "bare.git/objects", select: { git: { revision: "HEAD" } },
    }).pipe(Effect.flip)).message).toContain("repository root")
    for (const item of [{ kind: "commit", object: blob.git!.revision }, { kind: "tree", object: child.git!.object }]) {
      const raw = (yield* run(["cat-file", item.kind, item.object])).stdout
      const loose = path.join(f.root, ".git", "objects", item.object.slice(0, 2), item.object.slice(2))
      const original = yield* f.fs.readFile(loose)
      const modified = item.kind === "commit" ? Buffer.concat([raw, Buffer.from("\nchanged fixture note\n")]) : Buffer.from(raw)
      if (item.kind === "tree") modified.write("100755", 0, "ascii")
      yield* f.fs.chmod(loose, 0o644)
      yield* f.fs.writeFile(loose, deflateSync(Buffer.concat([Buffer.from(item.kind + " " + modified.length + "\0"), modified])))
      expect((yield* f.readGit({ path: f.root, resource: ".", select: ordinaryChoice!.select })
        .pipe(Effect.flip)).message).toContain("Git " + item.kind + " content does not match its immutable identity")
      yield* f.fs.writeFile(loose, original)
    }
    const object = blob.git!.object
    const forged = Buffer.from("different answer\n", "utf8")
    yield* f.fs.chmod(path.join(f.root, ".git", "objects", object.slice(0, 2), object.slice(2)), 0o644)
    yield* f.fs.writeFile(path.join(f.root, ".git", "objects", object.slice(0, 2), object.slice(2)),
      deflateSync(Buffer.concat([Buffer.from("blob " + forged.length + "\0"), forged])))
    expect((yield* f.readGit({ path: f.root, resource: ".",
      select: ordinaryChoice!.select }).pipe(Effect.flip)).message).toContain("immutable identity")
  }), 60000)

  it.live("immutable Git path verification also supports SHA-256 repositories", () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture
    const run = (args: string[]) => f.git.run(args, { cwd: f.root, maxOutputBytes: 4096 }).pipe(
      Effect.tap((result) => Effect.sync(() => expect(result.exitCode).toBe(0))),
    )
    yield* run(["init", "-q", "--object-format=sha256"])
    yield* f.fs.makeDirectory(path.join(f.root, "doc"))
    yield* f.fs.writeFileString(path.join(f.root, "doc", "answer.txt"), "SHA-256 committed answer\n")
    yield* run(["add", "--", "doc/answer.txt"])
    yield* run(["-c", "user.name=Test", "-c", "user.email=test@orchestra.test", "-c", "commit.gpgsign=false", "commit", "-qm", "fixture"])
    const blob = yield* f.readGit({
      path: f.root, resource: ".", select: { git: { revision: "HEAD", path: "doc/answer.txt" } },
    })
    expect(blob.content).toBe("SHA-256 committed answer\n")
    expect(blob.git?.revision).toMatch(/^[a-f0-9]{64}$/)
    expect(blob.git?.object).toMatch(/^[a-f0-9]{64}$/)
  }), 60000)

  it.live("Git placement preserves a registered linked worktree and refuses unapproved alternate storage", () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture
    const main = path.join(f.root, "main")
    const linked = path.join(f.root, "linked")
    const shared = path.join(f.root, "shared")
    yield* f.fs.makeDirectory(main)
    const run = (args: string[]) => f.git.run(args, { cwd: main, maxOutputBytes: 4096 }).pipe(
      Effect.tap((result) => Effect.sync(() => expect(result.exitCode).toBe(0))),
    )
    yield* run(["init", "-q"])
    yield* f.fs.writeFileString(path.join(main, "answer.txt"), "linked fixture answer\n")
    yield* run(["add", "--", "answer.txt"])
    yield* run(["-c", "user.name=Test", "-c", "user.email=test@orchestra.test", "-c", "commit.gpgsign=false", "commit", "-qm", "fixture"])
    yield* run(["worktree", "add", "-qb", "linked", linked])
    yield* run(["clone", "--shared", "--", main, shared])
    const select = { git: { revision: "HEAD", path: "answer.txt" } }
    const result = yield* f.readGit({ path: linked, resource: "linked", select })
    const commonDir = FSUtil.normalizePath(yield* f.fs.realPath(path.join(main, ".git")))
    expect(result.source.gitCommonDir).toBe(commonDir)
    expect(result.content).toBe("linked fixture answer\n")
    const refused = yield* f.readGit({ path: shared, resource: "shared", select }).pipe(Effect.flip)
    expect(refused.message).toContain("Git alternate object databases")
  }), 60000)
})

test("format selectors remain closed and units/ranges are explicit", () => {
  const decode = Schema.decodeUnknownSync(ReadFormatSelect.Input, { onExcessProperty: "error" })
  expect(() => decode({ cells: { sheet: "Data", range: "A1:C3" }, pages: { from: 1 } })).toThrow()
  expect(() => decode({ rows: { from: 0 } })).toThrow()
  expect(() => decode({ log: { tail: 20, since: "yesterday" } })).toThrow()
  expect(() => ReadFormatDocument.cellRange("C3:A1")).toThrow()
  expect(() => ReadFormatDocument.cellRange("A1:IW1")).toThrow()
  expect(ReadFormatDocument.cellRange("AA3:AB4")).toEqual({ startColumn: 27, startRow: 3, endColumn: 28, endRow: 4 })
})

test("Git access paths cannot escape the separately authorized repository resource", () => {
  for (const value of ["../secret", "/absolute", "a/../secret", "a//b", ".git/config", "C:/outside", "a\\b", "broken\uD800name"])
    expect(() => ReadFormatGit.permissionPath("/repo", value)).toThrow()
  expect(ReadFormatGit.permissionPath("/repo", "src/a.ts")).toBe(path.join("/repo", "src/a.ts"))
})
