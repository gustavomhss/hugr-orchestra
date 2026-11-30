import { expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { appendLogbookEntry } from "../src/generated/record-log.js"
import { openSurface, type AtlasSnapshot } from "../src/generated/surface.js"

// AT2-G01 smoke at the bundle the host imports, following surface.test.ts's temporary-file setup.
// These are isolated contract inputs; no mocked read responses or claim of production-store evidence.
const actor = "atlas-boundary@example.invalid"

function repository() {
  const root = mkdtempSync(join(tmpdir(), "atlas-boundary-read-"))
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
  try {
    mkdirSync(join(root, "src"))
    mkdirSync(join(root, "legacy"))
    writeFileSync(join(root, ".gitignore"), ".atlas/\n")
    writeFileSync(join(root, "src/value.ts"), "export const value = 42\n")
    writeFileSync(join(root, "legacy/entry.rb"), "def value\n  42\nend\n")
    git("init", "-q")
    git("config", "user.email", actor)
    git("config", "user.name", "Atlas boundary test")
    git("config", "commit.gpgsign", "false")
    git("add", "--", ".gitignore", "src/value.ts", "legacy/entry.rb")
    git("commit", "-q", "-m", "test(atlas): isolated read contract")
    const head = git("rev-parse", "HEAD")
    const surface = openSurface(root, { projectId: head, accessContextId: "boundary-contract-test" })
    expect(asActor(() => surface.install()).installed).toBe(true)
    return {
      root, head, surface,
      read() {
        const result = surface.snapshot()
        if (result.state !== "ok") throw new Error(`Expected native store, got ${result.state}`)
        return result
      },
      dispose: () => rmSync(root, { recursive: true, force: true }),
    }
  } catch (error) {
    rmSync(root, { recursive: true, force: true })
    throw error
  }
}

function asActor<T>(call: () => T): T {
  const previous = process.env.ATLAS_ACTOR
  process.env.ATLAS_ACTOR = actor
  try { return call() }
  finally {
    if (previous === undefined) delete process.env.ATLAS_ACTOR
    else process.env.ATLAS_ACTOR = previous
  }
}

function changedRead(before: AtlasSnapshot, after: AtlasSnapshot) {
  expect(after.readManifest.code?.revision).toBe(before.readManifest.code?.revision)
  expect(after.readManifest.manifestId).not.toBe(before.readManifest.manifestId)
  expect(after.readOperation.manifestId).toBe(after.readManifest.manifestId)
  expect(after.readOperation.operationDigest).toBe(before.readOperation.operationDigest)
  expect(after.readOperation.cacheKey).not.toBe(before.readOperation.cacheKey)
}

test("bundled catalogue retains tracked files without facts and keeps a repeat read identity", () => {
  const fixture = repository()
  try {
    const first = fixture.read()
    expect(first.facts).toEqual([])
    expect(first.catalog.nodes.filter((node) => node.kind === "file").map((node) => node.id)).toEqual([
      ".gitignore", "legacy/entry.rb", "src/value.ts",
    ])
    expect(first.catalog.nodes.find((node) => node.id === "legacy/entry.rb")).toMatchObject({
      path: "legacy/entry.rb", tracked: true, indexed: false, dependencyId: null,
    })
    expect(first.catalog.manifestId).toBe(first.readManifest.manifestId)
    expect(first.readManifest.code?.revision).toBe(fixture.head)
    expect(first.catalog.coverage.classification).toBe("partial")
    expect(fixture.read().readOperation.cacheKey).toBe(first.readOperation.cacheKey)
  } finally { fixture.dispose() }
})

test("knowledge, policy and native memory each invalidate the bundled read cache at the same HEAD", () => {
  const fixture = repository()
  try {
    const initial = fixture.read()
    const draft = asActor(() => fixture.surface.draft({ anchor: "src/value.ts", slot: "invariant", claim: "value is exported as 42" }))
    if (draft.state !== "ok" || !draft.ok || !draft.data) throw new Error(`Draft refused: ${JSON.stringify(draft)}`)
    const prepared = draft.data.draft
    expect(prepared.rev).toBe(fixture.head)
    const emitted = asActor(() => fixture.surface.emit({ fact: prepared.fact, at: prepared.rev }))
    if (emitted.state !== "ok" || !emitted.ok || !emitted.data?.emitted || emitted.data.id === undefined) {
      throw new Error(`Emit refused: ${JSON.stringify(emitted)}`)
    }
    const knowledge = fixture.read()
    changedRead(initial, knowledge)
    expect(knowledge.readManifest.knowledge?.projection.state).toBe("available")
    expect(knowledge.facts.map((fact) => fact.hash)).toEqual([emitted.data.id])

    // Policy is an administrator-owned input file, not a computed fixture response.
    writeFileSync(join(fixture.root, ".atlas/policy.json"), JSON.stringify({
      t0Heuristic: { keywords: ["boundary-restricted"] }, authz: { scopes: { src: [actor] } },
    }))
    const policy = fixture.read()
    changedRead(knowledge, policy)
    expect(policy.readManifest.policy?.digest).not.toBe(knowledge.readManifest.policy?.digest)
    expect(policy.readManifest.knowledge?.projection.digest).toBe(knowledge.readManifest.knowledge?.projection.digest)

    const appended = appendLogbookEntry(fixture.root, {
      prId: "boundary-test-pr", at: "2026-11-30T00:00:00.000Z", territories: ["src"],
      shipped: "isolated contract input", decisions: "observe a native memory event", tradeoffs: "none",
      risks: "none", openThreads: "none", links: ["src/value.ts"],
    }, { redact: false })
    expect(appended).toEqual({ valid: true, reasons: [] })
    const memory = fixture.read()
    changedRead(policy, memory)
    expect(memory.readManifest.memory?.digest).not.toBe(policy.readManifest.memory?.digest)
    expect(memory.readManifest.memory?.eventIds).toHaveLength(1)
    expect(Object.values(memory.memory).flat().map((record) => record.kind)).toEqual(["logbook"])
    expect(memory.readManifest.policy?.digest).toBe(policy.readManifest.policy?.digest)
    expect(memory.readManifest.code?.revision).toBe(fixture.head)
  } finally { fixture.dispose() }
})

test("missing and unreadable bundled sources remain different gaps, never complete coverage", () => {
  const fixture = repository()
  try {
    const missing = fixture.read()
    expect(missing.readManifest.knowledge?.projection.state).toBe("missing")
    expect(missing.readManifest.index?.state).toBe("missing")
    expect(missing.readManifest.ownership?.verification).toBe("not-performed")
    // A directory at a file path is deterministically unreadable even when CI has elevated permissions.
    mkdirSync(join(fixture.root, ".atlas/projection.json"))
    mkdirSync(join(fixture.root, ".atlas/index.scip"))
    const unreadable = fixture.read()
    changedRead(missing, unreadable)
    expect(unreadable.readManifest.knowledge?.projection.state).toBe("unreadable")
    expect(unreadable.readManifest.index?.state).toBe("unreadable")
    expect(unreadable.readManifest.consistency.limitations).toContain("unreadable:.atlas/projection.json")
    expect(unreadable.catalog.coverage.extraction.failedArtifacts).toBeGreaterThan(0)
    expect(unreadable.catalog.coverage.classification).not.toBe("complete")
    expect(unreadable.catalog.nodes.some((node) => node.id === "legacy/entry.rb")).toBe(true)
  } finally { fixture.dispose() }
})
