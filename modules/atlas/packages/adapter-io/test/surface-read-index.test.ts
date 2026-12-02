// @atlas/adapter-io — test/surface-read-index.test.ts  (the Atlas UI surface: dependents from the code index)
//
// The shared `fix-scip` index: `src/util.ts` defines `greet`, `src/app.ts` references it and an undefined
// `missingHelper`. The one resolved edge folds to `src/util.ts → [src/app.ts]`; the unresolved one contributes nothing.

import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { readCatalogIndex } from "../src/surface/read-catalog-index.js"
import { createReadSources } from "../src/surface/read-source.js"
import { makeFixScip, SYM_GREET } from "./harness/fix-scip.js"

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function storeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "atlas-surface-index-"))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, ".atlas"), { recursive: true })
  return dir
}

function indexedDir() {
  const scip = makeFixScip()
  cleanups.push(scip.cleanup)
  const dir = storeDir()
  const path = join(dir, ".atlas/index.scip")
  copyFileSync(scip.scipPath, path)
  return { dir, path, bytes: readFileSync(path) }
}

const summary = (dir: string) => readCatalogIndex(dir, createReadSources(dir), "summary")

describe("surface catalog index — dependents from .atlas/index.scip", () => {
  it("folds the resolved depends-on edges to file → sorted users, and counts them", () => {
    const scip = makeFixScip()
    cleanups.push(scip.cleanup)
    const dir = storeDir()
    copyFileSync(scip.scipPath, join(dir, ".atlas", "index.scip"))
    const index = readCatalogIndex(dir, createReadSources(dir))
    expect(index.scip).toBe(true)
    expect(index.dependents).toEqual({ "src/util.ts": ["src/app.ts"] })
    expect(index.dependentCount).toEqual({ "src/util.ts": 1 })
    expect(index.source.state).toBe("available")
  })

  it("answers scip false and empty maps when there is no index file", () => {
    const dir = storeDir()
    const index = readCatalogIndex(dir, createReadSources(dir))
    expect(index.scip).toBe(false)
    expect(index.dependents).toEqual({})
    expect(index.dependentCount).toEqual({})
    expect(index.source.state).toBe("missing")
  })

  it("answers scip true and empty maps when the index file is unreadable", () => {
    const dir = storeDir()
    // Keep the corrupt protobuf case from test/scip-corrupt-guard.test.ts on the reader the snapshot uses.
    writeFileSync(join(dir, ".atlas", "index.scip"), Buffer.from("this is not a scip protobuf \x00\xff\xfe garbage", "binary"))
    const index = readCatalogIndex(dir, createReadSources(dir))
    expect(index.scip).toBe(true)
    expect(index.dependents).toEqual({})
    expect(index.dependentCount).toEqual({})
    expect(index.source.state).toBe("unreadable")
  })

  it("reuses an immutable compact generation while verification still receives captured occurrence documents", () => {
    const input = indexedDir()
    const first = summary(input.dir)
    const preserved = JSON.stringify(first)
    const repeated = summary(input.dir)
    expect(repeated.edges).toBe(first.edges)
    expect(repeated.dependents).toBe(first.dependents)
    expect("documents" in repeated).toBe(false)
    expect(repeated.source.extractors).toHaveLength(1)
    expect(Object.isFrozen(repeated.source.extractors[0]?.arguments)).toBe(true)
    expect(Reflect.set(repeated.edges[0]!, "to", "poison.ts")).toBe(false)
    expect(Reflect.set(repeated.dependents["src/util.ts"]!, "0", "poison.ts")).toBe(false)
    expect(summary(input.dir).dependents).toEqual({ "src/util.ts": ["src/app.ts"] })

    const verification = readCatalogIndex(input.dir, createReadSources(input.dir))
    expect(verification.source.digest).toBe(first.source.digest)
    expect(verification.documents).toHaveLength(2)
    expect(verification.documents[0]).toMatchObject({
      relativePath: "src/util.ts", indexer: "atlas-fixture", occurrences: [{ symbol: SYM_GREET, role: "definition" }],
    })
    expect(JSON.stringify(first)).toBe(preserved)
  })

  it("isolates repositories and retains only the most recent compact generation", () => {
    const left = indexedDir()
    const right = indexedDir()
    const first = summary(left.dir)
    const other = summary(right.dir)
    expect(other.source.digest).toBe(first.source.digest)
    expect(other.edges).toEqual(first.edges)
    expect(other.edges).not.toBe(first.edges)
    expect(summary(right.dir).edges).toBe(other.edges)
    const reopened = summary(left.dir)
    expect(reopened.edges).toEqual(first.edges)
    expect(reopened.edges).not.toBe(first.edges)
    expect(reopened.edges).not.toBe(other.edges)
    expect(summary(left.dir).edges).toBe(reopened.edges)
  })

  it("recaptures roots and ordered dump membership before reusing a catalog", () => {
    const input = indexedDir()
    const directory = join(input.dir, ".atlas/index.d")
    mkdirSync(directory)
    writeFileSync(join(directory, "b.scip"), input.bytes)
    writeFileSync(join(directory, "a.scip"), input.bytes)
    const roots = join(directory, "roots.json")
    writeFileSync(roots, JSON.stringify({ "a.scip": "packages/one", "b.scip": "packages/b" }))
    const timestamp = new Date("2026-01-01T00:00:00.000Z")
    utimesSync(roots, timestamp, timestamp)
    const first = summary(input.dir)
    const preserved = JSON.stringify(first)
    expect(first.source.extractors.map((entry) => entry.artifact)).toEqual([
      ".atlas/index.scip", ".atlas/index.d/a.scip", ".atlas/index.d/b.scip",
    ])
    expect(first.files).toContain("packages/one/src/util.ts")
    expect(summary(input.dir).edges).toBe(first.edges)

    const before = statSync(roots)
    writeFileSync(roots, JSON.stringify({ "a.scip": "packages/two", "b.scip": "packages/b" }))
    utimesSync(roots, before.atime, before.mtime)
    expect(statSync(roots).size).toBe(before.size)
    expect(statSync(roots).mtimeMs).toBe(before.mtimeMs)
    const changed = summary(input.dir)
    expect(changed.source.digest).not.toBe(first.source.digest)
    expect(changed.files).not.toContain("packages/one/src/util.ts")
    expect(changed.files).toContain("packages/two/src/util.ts")

    renameSync(join(directory, "a.scip"), join(directory, "z.scip"))
    const renamed = summary(input.dir)
    expect(renamed.source.extractors.map((entry) => [entry.artifact, entry.root])).toEqual([
      [".atlas/index.scip", ""], [".atlas/index.d/b.scip", "packages/b"], [".atlas/index.d/z.scip", ""],
    ])
    expect(renamed.files).not.toContain("packages/two/src/util.ts")
    expect(renamed.source.digest).not.toBe(changed.source.digest)
    rmSync(input.path)
    const withoutLegacy = summary(input.dir)
    expect(withoutLegacy.source.artifacts.find((entry) => entry.path === ".atlas/index.scip")?.state).toBe("missing")
    expect(withoutLegacy.source.extractors.map((entry) => entry.artifact)).toEqual([".atlas/index.d/b.scip", ".atlas/index.d/z.scip"])
    rmSync(join(directory, "b.scip"))
    rmSync(join(directory, "z.scip"))
    const empty = summary(input.dir)
    expect(empty.source.state).toBe("missing")
    expect(empty.source.artifacts.map((entry) => entry.path)).toEqual([".atlas/index.scip"])
    expect(empty.dependents).toEqual({})
    expect(JSON.stringify(first)).toBe(preserved)
  })

  it("does not reuse a prior success for corrupt, non-regular or missing artifacts and permits repair", () => {
    const input = indexedDir()
    const first = summary(input.dir)
    writeFileSync(input.path, Buffer.from([255, 255, 255]))
    const corrupt = summary(input.dir)
    expect(corrupt.source.state).toBe("unreadable")
    expect(corrupt.source.artifacts.find((entry) => entry.path === ".atlas/index.scip")?.state).toBe("invalid")
    expect(corrupt.dependents).toEqual({})
    rmSync(input.path)
    mkdirSync(input.path)
    expect(summary(input.dir).source.artifacts.find((entry) => entry.path === ".atlas/index.scip")?.state).toBe("unreadable")
    rmSync(input.path, { recursive: true })
    expect(summary(input.dir).source.state).toBe("missing")
    writeFileSync(input.path, input.bytes)
    const repaired = summary(input.dir)
    expect(repaired.source.digest).toBe(first.source.digest)
    expect(repaired.dependents).toEqual(first.dependents)
    expect(repaired.edges).not.toBe(first.edges)
    expect(summary(input.dir).edges).toBe(repaired.edges)
  })

  it("preserves partial dumps, invalid roots and failed directory enumeration after a successful capture", () => {
    const input = indexedDir()
    const first = summary(input.dir)
    const directory = join(input.dir, ".atlas/index.d")
    mkdirSync(directory)
    writeFileSync(join(directory, "extra.scip"), Buffer.from([255, 255, 255]))
    const partial = summary(input.dir)
    expect(partial.source.state).toBe("partial")
    expect(partial.failures).toBe(1)
    expect(partial.dependents).toEqual(first.dependents)
    expect(summary(input.dir).edges).not.toBe(partial.edges)

    writeFileSync(join(directory, "extra.scip"), input.bytes)
    const repaired = summary(input.dir)
    expect(repaired.source.state).toBe("available")
    expect(repaired.failures).toBe(0)
    expect(repaired.source.extractors).toHaveLength(2)
    writeFileSync(join(directory, "roots.json"), JSON.stringify({ "extra.scip": 7 }))
    const invalidRoots = summary(input.dir)
    expect(invalidRoots.source.state).toBe("unreadable")
    expect(invalidRoots.dependents).toEqual({})
    expect(invalidRoots.source.artifacts.find((entry) => entry.path.endsWith("roots.json"))?.state).toBe("invalid")
    writeFileSync(join(directory, "roots.json"), JSON.stringify({ "extra.scip": "" }))
    expect(summary(input.dir).source.state).toBe("available")

    rmSync(directory, { recursive: true })
    writeFileSync(directory, "not a directory")
    const unavailableDirectory = summary(input.dir)
    expect(unavailableDirectory.source.state).toBe("partial")
    expect(unavailableDirectory.failures).toBe(1)
    expect(unavailableDirectory.dependents).toEqual(first.dependents)
    expect(unavailableDirectory.source.digest).not.toBe(first.source.digest)
    rmSync(directory)
    expect(summary(input.dir).source.digest).toBe(first.source.digest)
  })
})
