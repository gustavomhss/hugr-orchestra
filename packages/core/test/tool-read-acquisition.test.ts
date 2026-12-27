import { describe, expect } from "bun:test"
import path from "path"
import { createHash } from "node:crypto"
import { fstat, type BigIntStats } from "node:fs"
import { stat } from "node:fs/promises"
import { Effect, FileSystem, Option } from "effect"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { FSUtil } from "@orchestra/core/fs-util"
import { ReadToolFileSystem } from "@orchestra/core/tool/read-filesystem"
import { ReadEvidence } from "../src/tool/read-evidence"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, LayerNodePlatform.filesystem])))
const fixture = Effect.gen(function* () {
  const fs = yield* FSUtil.Service
  const files = yield* FileSystem.FileSystem
  const directory = yield* files.makeTempDirectoryScoped()
  return { fs, files, directory }
})

describe("ReadToolFileSystem acquisition", () => {
  it.effect("binds the acquired descriptor to the approved identity before reading bytes", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const approved = path.join(directory, "approved.txt")
      const other = path.join(directory, "other.txt")
      yield* files.writeFileString(approved, "approved fixture")
      yield* files.writeFileString(other, "different fixture")
      const canonical = yield* files.realPath(approved)
      const scope = { resource: "approved.txt", identity: yield* fs.physicalIdentity(canonical) }

      const stable = yield* ReadToolFileSystem.read(fs, canonical, scope.resource, {}, undefined, undefined, undefined, scope)
      expect(stable.content).toBe("approved fixture")

      let reads = 0
      const mismatched = FSUtil.Service.of({
        ...fs,
        open: (_file, options) => fs.open(other, options).pipe(Effect.map((opened) => {
          const readAlloc = opened.readAlloc.bind(opened)
          return Object.assign(opened, {
            readAlloc: (size: Parameters<typeof opened.readAlloc>[0]) => Effect.sync(() => { reads++ }).pipe(
              Effect.andThen(readAlloc(size)),
            ),
          })
        })),
      })
      const refused = yield* ReadToolFileSystem.read(mismatched, canonical, scope.resource, {}, undefined, undefined, undefined, scope)
        .pipe(Effect.flip)
      expect(refused).toBeInstanceOf(ReadEvidence.RevisionError)
      expect(refused).toMatchObject({ reason: "source", resource: scope.resource })
      expect(reads).toBe(0)
    }),
  )

  it.effect("matches actual path and opened descriptor witnesses to lossless native stat", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "stable-physical.txt")
      yield* files.writeFileString(input, "stable fixture")
      const canonical = yield* files.realPath(input)
      const rawPath = yield* Effect.promise(() => stat(canonical, { bigint: true }))
      expect(rawPath.ino).not.toBe(0n)
      const identity = yield* fs.physicalIdentity(canonical)
      expect(identity).toEqual({ type: "File", dev: rawPath.dev, ino: rawPath.ino, birthtimeNs: rawPath.birthtimeNs })
      const acquired = yield* ReadToolFileSystem.openFile(fs, canonical, { resource: "stable-physical.txt", identity })
      const rawDescriptor = yield* Effect.promise(() => new Promise<BigIntStats>((resolve, reject) => {
        fstat(acquired.file.fd, { bigint: true }, (error, info) => error ? reject(error) : resolve(info))
      }))
      expect(typeof rawDescriptor.ino).toBe("bigint")
      expect(rawDescriptor.ino).not.toBe(0n)
      const descriptorIdentity = yield* fs.physicalIdentity(acquired.file.fd)
      expect(descriptorIdentity).toEqual({ type: "File", dev: rawDescriptor.dev, ino: rawDescriptor.ino, birthtimeNs: rawDescriptor.birthtimeNs })
      expect(descriptorIdentity).toEqual(identity)
      expect(acquired.physicalIdentity).toEqual(identity)
      const stable = yield* ReadToolFileSystem.read(fs, canonical, "stable-physical.txt", {}, undefined, undefined, undefined,
        { resource: "stable-physical.txt", identity })
      expect(stable.content).toBe("stable fixture")
    }),
  )

  for (const at of ["path", "descriptor"] as const) {
    it.effect("refuses an unknown " + at + " identity before reading any bytes", () =>
      Effect.gen(function* () {
        const { fs, files, directory } = yield* fixture
        const input = path.join(directory, "unknown-identity.txt")
        yield* files.writeFileString(input, "must not read")
        const canonical = yield* files.realPath(input)
        const scope = { resource: "unknown-identity.txt", identity: yield* fs.physicalIdentity(canonical) }
        expect(scope.identity.ino).not.toBe(0n)
        let opens = 0, reads = 0, unknowns = 0
        const missing = FSUtil.Service.of({
          ...fs,
          physicalIdentity: (target) => fs.physicalIdentity(target).pipe(Effect.map((identity) => {
            if ((typeof target === "number") !== (at === "descriptor")) return identity
            unknowns++
            return { ...identity, ino: 0n }
          })),
          open: (file, options) => fs.open(file, options).pipe(Effect.map((opened) => {
            opens++
            const readAlloc = opened.readAlloc.bind(opened)
            return Object.assign(opened, {
              readAlloc: (size: Parameters<typeof opened.readAlloc>[0]) => Effect.sync(() => { reads++ }).pipe(
                Effect.andThen(readAlloc(size)),
              ),
            })
          })),
        })
        const refused = yield* ReadToolFileSystem.read(missing, canonical, scope.resource, {}, undefined, undefined, undefined, scope)
          .pipe(Effect.flip)
        expect(refused).toBeInstanceOf(ReadEvidence.RevisionError)
        expect(refused).toMatchObject({ reason: "source", resource: scope.resource })
        expect(unknowns).toBeGreaterThan(0)
        expect(opens).toBe(at === "path" ? 0 : 1)
        expect(reads).toBe(0)
      }),
    )
  }

  it.effect("checks the expected acquisition before offset, binary and encoding errors", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "changed-source.txt")
      const expected = createHash("sha256").update("first\nsecond\n").digest("hex")
      for (const current of [Buffer.from("short"), Uint8Array.of(0, 1), Uint8Array.of(0x80)]) {
        yield* files.writeFile(input, current)
        const error = yield* ReadToolFileSystem.read(
          fs, input, "changed-source.txt", { offset: 2, limit: 1 }, undefined, "text-lines", expected,
        ).pipe(Effect.flip)
        expect(error).toBeInstanceOf(ReadEvidence.RevisionError)
        expect(error).toMatchObject({ reason: "changed", resource: "changed-source.txt" })
      }
    }),
  )

  it.effect("attests the complete acquired UTF-8 bytes independently from the rendered character count", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "literal.txt")
      const text = "\uFEFFé🌕\r\nlast\n"
      yield* files.writeFileString(input, text)

      const result = yield* ReadToolFileSystem.read(fs, input, "literal.txt")
      const acquisition = ReadToolFileSystem.observation(result)?.acquisition

      expect(acquisition).toEqual({
        source: { canonical: input, resource: "literal.txt", kind: "file" },
        revision: { kind: "sha256", digest: createHash("sha256").update(text).digest("hex") },
        representation: "utf8",
        requested: { offset: 1 },
        acquired: { unit: "bytes", ranges: [{ start: 0, end: Buffer.byteLength(text) }], complete: true },
        content: text,
        units: [{ start: 0, end: text.length, sourceStart: 0, sourceEnd: Buffer.byteLength(text), atomic: false }],
        more: false,
      })
      expect(Object.isFrozen(acquisition)).toBe(true)
      expect(Object.isFrozen(acquisition?.units)).toBe(true)
      expect(ReadToolFileSystem.observation({ ...result })).toBeUndefined()
    }),
  )

  it.effect("anchors normalized selected line bodies after skipped multibyte and CRLF content", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "normalized.txt")
      const prefix = "🌕".repeat(17_000) + "\r\n"
      const body = "é🌕"
      const text = prefix + body + "\r\nlast\n"
      yield* files.writeFileString(input, text)

      const result = yield* ReadToolFileSystem.read(fs, input, "normalized.txt", { offset: 2, limit: 1 })
      const acquisition = ReadToolFileSystem.observation(result)?.acquisition

      expect(result.content).toBe(body)
      expect(acquisition).toMatchObject({
        representation: "text-lines",
        requested: { offset: 2, limit: 1 },
        acquired: { unit: "bytes", ranges: [{ start: 0, end: Buffer.byteLength(text) }], complete: true },
        content: body,
        units: [{
          start: 0, end: body.length,
          sourceStart: Buffer.byteLength(prefix), sourceEnd: Buffer.byteLength(prefix + body), atomic: false,
        }],
        more: true,
      })
    }),
  )

  it.effect("maps each complete JSONL record to its exact raw source fragment", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "fragments.txt")
      const prefix = "skip\r\n"
      const selected = "é🌕\"\\\t".repeat(1_000) + "\r\n"
      const source = Buffer.from(prefix + selected + "last", "utf-8")
      yield* files.writeFile(input, source)

      const result = yield* ReadToolFileSystem.read(fs, input, "fragments.txt", { offset: 2, limit: 1 })
      const acquisition = ReadToolFileSystem.observation(result)?.acquisition
      if (!acquisition) throw new Error("Expected acquisition")

      expect(acquisition.representation).toBe("line-chunks")
      expect(acquisition.units.length).toBeGreaterThan(1)
      expect(acquisition.units[0]?.sourceStart).toBe(Buffer.byteLength(prefix))
      expect(acquisition.units.at(-1)?.sourceEnd).toBe(Buffer.byteLength(prefix + selected))
      let end = Buffer.byteLength(prefix)
      for (const unit of acquisition.units) {
        const record = JSON.parse(acquisition.content.slice(unit.start, unit.end)) as { line: number; text: string }
        expect(unit.atomic).toBe(true)
        expect(unit.sourceStart).toBe(end)
        expect(record.line).toBe(2)
        expect(record.text).toBe(source.subarray(unit.sourceStart, unit.sourceEnd).toString("utf-8"))
        end = unit.sourceEnd
      }
    }),
  )

  it.effect("keeps a prepared text-lines continuation in the same representation for a long next line", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "stable-lines.txt")
      const long = "é🌕".repeat(1_000)
      yield* files.writeFileString(input, "first\n" + long + "\r\nlast")

      const native = yield* ReadToolFileSystem.read(fs, input, "stable-lines.txt", { offset: 2, limit: 1 })
      const prepared = yield* ReadToolFileSystem.read(fs, input, "stable-lines.txt", { offset: 2, limit: 1 }, undefined, "text-lines")

      expect(ReadToolFileSystem.observation(native)?.acquisition?.representation).toBe("line-chunks")
      expect(prepared.content).toBe(long)
      expect(ReadToolFileSystem.observation(prepared)?.acquisition).toMatchObject({
        representation: "text-lines",
        units: [{ start: 0, end: long.length, sourceStart: 6, sourceEnd: 6 + Buffer.byteLength(long), atomic: false }],
        more: true,
      })
    }),
  )

  it.effect("keeps a prepared fragment continuation in JSONL even when the next source line is short", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "stable-fragments.txt")
      yield* files.writeFileString(input, "first\r\nsecond\n")

      const result = yield* ReadToolFileSystem.read(fs, input, "stable-fragments.txt", { offset: 2 }, undefined, "line-chunks")
      const acquisition = ReadToolFileSystem.observation(result)?.acquisition

      expect(acquisition?.representation).toBe("line-chunks")
      expect(JSON.parse(result.content)).toEqual({ line: 2, part: 1, text: "second\n" })
      expect(acquisition?.units).toEqual([{
        start: 0, end: result.content.length, sourceStart: 7, sourceEnd: 14, atomic: true,
      }])
      expect(acquisition?.more).toBe(false)
    }),
  )

  it.effect("records the actual streaming prefix and declines a full-source revision", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const input = path.join(directory, "streaming.txt")
      yield* files.writeFileString(input, "one\n" + "x".repeat(ReadToolFileSystem.MAX_TRACKED_BYTES))
      let bytes = 0
      const observing = FSUtil.Service.of({
        ...fs,
        open: (file, options) => fs.open(file, options).pipe(Effect.map((opened) => {
          const readAlloc = opened.readAlloc.bind(opened)
          return Object.assign(opened, {
            readAlloc: (size: Parameters<typeof opened.readAlloc>[0]) => readAlloc(size).pipe(Effect.map((chunk) => {
              if (Option.isSome(chunk)) bytes += chunk.value.length
              return chunk
            })),
          })
        })),
      })

      const result = yield* ReadToolFileSystem.read(observing, input, "streaming.txt")
      const acquisition = ReadToolFileSystem.observation(result)?.acquisition

      expect(bytes).toBeGreaterThan(4)
      expect(bytes).toBeLessThan(ReadToolFileSystem.MAX_TRACKED_BYTES)
      expect(acquisition).toMatchObject({
        revision: { kind: "unverified" },
        acquired: { unit: "bytes", ranges: [{ start: 0, end: bytes }], complete: false },
        content: "one",
        units: [{ start: 0, end: 3, sourceStart: 0, sourceEnd: 3, atomic: false }],
        more: true,
      })
    }),
  )

  it.effect("binds sorted directory pages and preserves special names", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const canonical = yield* files.realPath(directory)
      yield* fs.ensureDir(path.join(directory, "folder"))
      // Win32 cannot create paths containing a newline. Exercise quoting directly on every platform.
      const newlineName = "a\nname.txt"
      const selectedName = process.platform === "win32" ? "a 🌕 name.txt" : newlineName
      for (const name of [selectedName, "b.txt", "c.txt"])
        yield* files.writeFileString(path.join(directory, name), name)
      const full = yield* ReadToolFileSystem.list(fs, directory)
      const selected = yield* ReadToolFileSystem.list(fs, directory, { offset: 2, limit: 1 })
      const acquisition = ReadToolFileSystem.observation(selected)?.acquisition
      const rendered = process.platform === "win32" ? selectedName : JSON.stringify(newlineName)

      expect(ReadEvidence.directoryText([{ path: newlineName }])).toBe('"a\\nname.txt"')
      expect(acquisition).toEqual({
        source: { canonical, resource: directory, kind: "directory" },
        revision: {
          kind: "sha256",
          digest: createHash("sha256").update(JSON.stringify(full.entries.map((entry) => ({ path: entry.path, type: entry.type })))).digest("hex"),
        },
        representation: "directory-entries",
        requested: { offset: 2, limit: 1 },
        acquired: { unit: "entries", ranges: [{ start: 0, end: 4 }], complete: true },
        content: rendered,
        units: [{ start: 0, end: rendered.length, sourceStart: 1, sourceEnd: 2, atomic: true }],
        more: true,
      })
      if (process.platform !== "win32") expect(JSON.parse(acquisition!.content)).toBe(newlineName)
      expect(acquisition!.content.split("\n")).toHaveLength(1)
      expect(ReadToolFileSystem.observation(selected)?.digest).toBeUndefined()
      expect(acquisition?.revision).toEqual(ReadToolFileSystem.observation(full)?.acquisition?.revision)
      yield* files.writeFileString(path.join(directory, "new.txt"), "new")
      const changed = yield* ReadToolFileSystem.list(fs, directory)
      expect(ReadToolFileSystem.observation(changed)?.acquisition?.revision).not.toEqual(acquisition?.revision)
    }),
  )
})
