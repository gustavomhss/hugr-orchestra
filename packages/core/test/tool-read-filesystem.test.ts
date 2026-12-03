import { describe, expect } from "bun:test"
import path from "path"
import { createHash } from "node:crypto"
import { Effect, FileSystem, Option } from "effect"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { FSUtil } from "@orchestra/core/fs-util"
import { ReadToolFileSystem } from "@orchestra/core/tool/read-filesystem"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, LayerNodePlatform.filesystem])))
const fixture = Effect.gen(function* () {
  const fs = yield* FSUtil.Service
  const files = yield* FileSystem.FileSystem
  const directory = yield* files.makeTempDirectoryScoped()
  return { fs, files, directory }
})


function fragments(result: { content: string }) {
  expect(result).toMatchObject({ representation: "line-chunks" })
  return result.content.split("\n").map((record) => {
    expect(record.length).toBeLessThan(2_000)
    const parsed = JSON.parse(record) as { line: number; part: number; text: string }
    expect(typeof parsed.text).toBe("string")
    return parsed
  })
}

describe("ReadToolFileSystem", () => {
  it.effect("fails with a typed filesystem error when a resolved file disappears", () =>
    Effect.gen(function* () {
      const { fs, directory } = yield* fixture
      const file = path.join(directory, "missing.txt")

      const error = yield* ReadToolFileSystem.read(fs, file, "missing.txt").pipe(Effect.flip)

      expect(error).toMatchObject({ _tag: "PlatformError" })
    }),
  )

  it.effect("fails when a file becomes the wrong path kind", () =>
    Effect.gen(function* () {
      const { fs, directory } = yield* fixture

      const error = yield* ReadToolFileSystem.read(fs, directory, "folder").pipe(Effect.flip)

      expect(error).toBeInstanceOf(ReadToolFileSystem.PathKindError)
    }),
  )

  it.effect("fails with a typed filesystem error when directory listing fails", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "file.txt")
      yield* files.writeFileString(file, "hello")

      const error = yield* ReadToolFileSystem.list(fs, file).pipe(Effect.flip)

      expect(error).toBeInstanceOf(FSUtil.FileSystemError)
      if (error instanceof FSUtil.FileSystemError) expect(error.method).toBe("readDirectoryEntries")
    }),
  )

  it.effect("reports binary and malformed UTF-8 content as typed errors", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const binary = path.join(directory, "archive.dat")
      const malformed = path.join(directory, "malformed.txt")
      yield* files.writeFile(binary, Uint8Array.of(0, 1, 2, 3))
      const malformedContent = new Uint8Array(64 * 1024 + 1).fill(97)
      malformedContent[64 * 1024] = 0x80
      yield* files.writeFile(malformed, malformedContent)

      const binaryError = yield* ReadToolFileSystem.read(fs, binary, "archive.dat").pipe(Effect.flip)
      const malformedError = yield* ReadToolFileSystem.read(fs, malformed, "malformed.txt").pipe(Effect.flip)

      expect(binaryError).toBeInstanceOf(ReadToolFileSystem.BinaryFileError)
      expect(binaryError.message).toBe("Cannot read binary file: archive.dat")
      expect(malformedError).toBeInstanceOf(ReadToolFileSystem.MalformedUtf8Error)
    }),
  )

  it.effect("reports out-of-range pagination as a typed error", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "short.txt")
      yield* files.writeFileString(file, "one\n")

      const error = yield* ReadToolFileSystem.read(fs, file, "short.txt", { offset: 2 }).pipe(Effect.flip)

      expect(error).toBeInstanceOf(ReadToolFileSystem.OffsetOutOfRangeError)
      expect(error.message).toBe("Offset 2 is out of range")
    }),
  )

  it.effect("validates only the requested page within a tracked acquisition", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const prefix = new TextEncoder().encode("one\n")
      for (const [name, trailing] of [
        ["malformed.txt", 0x80],
        ["nul.txt", 0],
      ] as const) {
        const file = path.join(directory, name)
        yield* files.writeFile(file, Uint8Array.from([...prefix, trailing]))

        const result = yield* ReadToolFileSystem.read(fs, file, name, { limit: 1 })

        expect(result).toMatchObject({ type: "text-page", content: "one", truncated: true, next: 2 })
      }
    }),
  )

  it.effect("preserves the media ingestion limit message", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "oversized.png")
      yield* files.writeFile(file, Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
      yield* files.truncate(file, ReadToolFileSystem.MAX_MEDIA_INGEST_BYTES + 1)

      const error = yield* ReadToolFileSystem.read(fs, file, "oversized.png").pipe(Effect.flip)

      expect(error).toBeInstanceOf(ReadToolFileSystem.MediaIngestLimitError)
      expect(error.message).toBe(
        `Media exceeds ${ReadToolFileSystem.MAX_MEDIA_INGEST_BYTES} byte ingestion limit: oversized.png`,
      )
    }),
  )
  it.effect("recovers long source lines including CRLF without reporting omitted characters as complete", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "long-lines.txt")
      const selected = "\"\\\t🌕".repeat(1_000) + "\r\n"
      yield* files.writeFileString(file, "skip\n" + selected + "last\n")

      const result = yield* ReadToolFileSystem.read(fs, file, "long-lines.txt", { offset: 2, limit: 1 })
      const recovered = fragments(result)

      expect(result).toMatchObject({ type: "text-page", offset: 2, truncated: true, next: 3 })
      expect(recovered.every((part, index) => part.line === 2 && part.part === index + 1)).toBe(true)
      expect(recovered.map((part) => part.text).join("")).toBe(selected)
    }),
  )

  it.effect("keeps an entire oversized first line in replayable records across a UTF-8 chunk boundary", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "utf8-boundary.txt")
      const selected = "a".repeat(64 * 1024 - 1) + "🌕\r\n"
      yield* files.writeFileString(file, selected + "last")

      const result = yield* ReadToolFileSystem.read(fs, file, "utf8-boundary.txt")
      const recovered = fragments(result)

      expect(result).toMatchObject({ type: "text-page", offset: 1, truncated: true, next: 2 })
      expect(recovered.map((part) => part.text).join("")).toBe(selected)
      expect(result.content).not.toContain("\uFFFD")
    }),
  )

  it.effect("replays the final long line and its BOM without requiring another source line", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "one-line.txt")
      const source = "\uFEFF" + "🌕\"\\".repeat(12_000)
      yield* files.writeFileString(file, source)

      const result = yield* ReadToolFileSystem.read(fs, file, "one-line.txt")
      const recovered = fragments(result)

      expect(result).toMatchObject({ type: "text-page", truncated: false })
      expect("next" in result && result.next !== undefined).toBe(false)
      expect(recovered.map((part) => part.text).join("")).toBe(source)
      expect(ReadToolFileSystem.observation(result)).toMatchObject({
        digest: createHash("sha256").update(source).digest("hex"),
      })
    }),
  )

  it.effect("ordinary offset pages preserve their existing line output", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "ordinary.txt")
      yield* files.writeFileString(file, "first\r\nsecond\nthird")

      const result = yield* ReadToolFileSystem.read(fs, file, "ordinary.txt", { offset: 2, limit: 1 })

      expect(result).toMatchObject({
        type: "text-page", content: "second", offset: 2, truncated: true, next: 3,
      })
      expect("representation" in result && result.representation !== undefined).toBe(false)
    }),
  )

  it.effect("hashes the acquired bytes even when the source changes immediately after EOF", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "changing.txt")
      const original = "the acquired revision\n"
      yield* files.writeFileString(file, original)
      let changed = false
      const changing = FSUtil.Service.of({
        ...fs,
        open: (input, options) => fs.open(input, options).pipe(
          Effect.map((opened) => {
            // Preserve the real File handle: stat and other members live on its prototype.
            const readAlloc = opened.readAlloc.bind(opened)
            return Object.assign(opened, {
              readAlloc: (size: Parameters<typeof opened.readAlloc>[0]) => readAlloc(size).pipe(
                Effect.tap((chunk) => {
                  if (!Option.isNone(chunk) || changed) return Effect.void
                  changed = true
                  return files.writeFileString(file, "a different current revision\n")
                }),
              ),
            })
          }),
        ),
      })

      const result = yield* ReadToolFileSystem.read(changing, file, "changing.txt")

      expect(result.content).toBe(original)
      expect(ReadToolFileSystem.observation(result)).toMatchObject({
        digest: createHash("sha256").update(original).digest("hex"),
      })
      expect(yield* files.readFileString(file)).toBe("a different current revision\n")
      expect(ReadToolFileSystem.observation({ ...result })).toBeUndefined()
    }),
  )

  it.effect("uses actual acquired size when a stat-small file grows before reading", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "growing-page.txt")
      const grown = "x".repeat(ReadToolFileSystem.MAX_READ_BYTES + 1)
      yield* files.writeFileString(file, "small")
      let changed = false
      const growing = FSUtil.Service.of({
        ...fs,
        open: (input, options) => fs.open(input, options).pipe(
          Effect.map((opened) => {
            const readAlloc = opened.readAlloc.bind(opened)
            return Object.assign(opened, {
              readAlloc: (size: Parameters<typeof opened.readAlloc>[0]) => Effect.suspend(() => {
                if (changed) return readAlloc(size)
                changed = true
                return files.writeFileString(file, grown).pipe(Effect.andThen(readAlloc(size)))
              }),
            })
          }),
        ),
      })

      const result = yield* ReadToolFileSystem.read(growing, file, "growing-page.txt")

      expect(result).toMatchObject({ type: "text-page", truncated: false })
      expect(fragments(result).map((part) => part.text).join("")).toBe(grown)
      expect(ReadToolFileSystem.observation(result)).toMatchObject({
        digest: createHash("sha256").update(grown).digest("hex"),
      })
    }),
  )

  it.effect("refuses a tracked acquisition that grows beyond its running byte cap", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "unbounded-growth.txt")
      yield* files.writeFileString(file, "small")
      let changed = false
      const growing = FSUtil.Service.of({
        ...fs,
        open: (input, options) => fs.open(input, options).pipe(
          Effect.map((opened) => {
            const readAlloc = opened.readAlloc.bind(opened)
            return Object.assign(opened, {
              readAlloc: (size: Parameters<typeof opened.readAlloc>[0]) => Effect.suspend(() => {
                if (changed) return readAlloc(size)
                changed = true
                return files.truncate(file, ReadToolFileSystem.MAX_TRACKED_BYTES + 1)
                  .pipe(Effect.andThen(readAlloc(size)))
              }),
            })
          }),
        ),
      })

      const error = yield* ReadToolFileSystem.read(growing, file, "unbounded-growth.txt").pipe(Effect.flip)

      expect(error).toBeInstanceOf(ReadToolFileSystem.ReadAcquisitionLimitError)
      expect(error.message).toContain(String(ReadToolFileSystem.MAX_TRACKED_BYTES))
      expect(error.message).toContain("no partial read was returned")
    }),
  )

  it.effect("keeps large sources streaming and explicitly untracked", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "untracked.txt")
      yield* files.writeFileString(file, "one\n" + "x".repeat(ReadToolFileSystem.MAX_TRACKED_BYTES))

      const result = yield* ReadToolFileSystem.read(fs, file, "untracked.txt")

      expect(result).toMatchObject({ type: "text-page", content: "one", truncated: true, next: 2 })
      expect(ReadToolFileSystem.observation(result)).toMatchObject({ digest: undefined })
    }),
  )

  it.effect("refuses an individual source line beyond the finite replay cap", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "oversized-line.txt")
      yield* files.writeFileString(file, "x".repeat(ReadToolFileSystem.MAX_TRACKED_BYTES + 1))

      const error = yield* ReadToolFileSystem.read(fs, file, "oversized-line.txt").pipe(Effect.flip)

      expect(error).toBeInstanceOf(ReadToolFileSystem.ReadAcquisitionLimitError)
    }),
  )

  for (const [maxBytes, maximumRecordBytes] of [[512, 256], [1_000, 500]] as const) {
    it.effect("keeps Unicode recovery records readable within a " + maxBytes + "-byte budget", () =>
      Effect.gen(function* () {
        const { fs, files, directory } = yield* fixture
        const sourcePath = path.join(directory, "budgeted-source.txt")
        const artifact = path.join(directory, "managed-fragments.txt")
        const source = "🌕é\"\\".repeat(250) + "\r\n"
        const limits = { maxLines: 2, maxBytes }
        yield* files.writeFileString(sourcePath, source)

        const result = yield* ReadToolFileSystem.read(fs, sourcePath, "budgeted-source.txt", { limit: 1 }, limits)
        const recovered = fragments(result)
        expect(recovered.map((part) => part.text).join("")).toBe(source)
        for (const record of result.content.split("\n"))
          expect(Buffer.byteLength(record, "utf-8")).toBeLessThanOrEqual(maximumRecordBytes)

        // This is the textual body retained by the existing managed output store, not a second recovery mechanism.
        yield* files.writeFileString(artifact, result.content)
        const rows: string[] = []
        for (let offset = 1; offset <= recovered.length; offset++) {
          const page = yield* ReadToolFileSystem.read(fs, artifact, "managed-fragments.txt", { offset, limit: 1 }, limits)
          expect("representation" in page && page.representation !== undefined).toBe(false)
          expect(Buffer.byteLength(page.content, "utf-8")).toBeLessThanOrEqual(maximumRecordBytes)
          expect(page).toMatchObject({
            type: "text-page", offset, truncated: offset < recovered.length,
          })
          if (offset < recovered.length) expect(page).toMatchObject({ next: offset + 1 })
          rows.push(page.content)
        }
        expect(rows.join("\n")).toBe(result.content)
        expect(rows.map((row) => (JSON.parse(row) as { text: string }).text).join("")).toBe(source)
      }),
    )
  }

  it.effect("pages byte-small text when its complete line count exceeds the output budget", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "many-lines.txt")
      yield* files.writeFileString(file, "one\ntwo\nthree")

      const result = yield* ReadToolFileSystem.read(
        fs, file, "many-lines.txt", {}, { maxLines: 2, maxBytes: 1_000 },
      )

      expect(result).toMatchObject({ type: "text-page", content: "one", truncated: true, next: 2 })
    }),
  )

  it.effect("still returns an entire tiny file under a budget too small for pagination", () =>
    Effect.gen(function* () {
      const { fs, files, directory } = yield* fixture
      const file = path.join(directory, "tiny.txt")
      yield* files.writeFileString(file, "hello")

      const result = yield* ReadToolFileSystem.read(fs, file, "tiny.txt", {}, { maxLines: 1, maxBytes: 32 })

      expect(result).toMatchObject({ encoding: "utf8", content: "hello" })
    }),
  )

  for (const limits of [{ maxLines: 1, maxBytes: 1_000 }, { maxLines: 2, maxBytes: 511 }]) {
    it.effect("refuses paged output without a usable line and byte recovery budget " + JSON.stringify(limits), () =>
      Effect.gen(function* () {
        const { fs, files, directory } = yield* fixture
        const file = path.join(directory, "too-small-budget.txt")
        yield* files.writeFileString(file, "one\ntwo")

        const error = yield* ReadToolFileSystem.read(
          fs, file, "too-small-budget.txt", { limit: 1 }, limits,
        ).pipe(Effect.flip)

        expect(error).toBeInstanceOf(ReadToolFileSystem.ReadOutputBudgetError)
        expect(error.message).toBe(new ReadToolFileSystem.ReadOutputBudgetError({
          resource: "too-small-budget.txt", ...limits,
        }).message)
      }),
    )
  }

})
