// AT2-G01: exercise the real read boundary at fixed HEAD. These controlled repositories are test corpus,
// not evidence that a production store or a host-verified Own snapshot exists.
import { copyFileSync, mkdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { deserializeSCIP, serializeSCIP } from "@c4312/scip"
import { afterEach, describe, expect, it, vi } from "vitest"
import { nodeHashOfPath } from "@atlas/index"
import { runGit } from "../src/run-git.js"
import { readScip } from "../src/scip.js"
import { openSurface } from "../src/surface/index.js"
import { identifyReadManifest, identifyReadOperation, readDigest } from "../src/surface/read-source.js"
import type { AtlasReadOperation } from "../src/surface/types-read.js"
import { makeFixRepo, TRACKED_PATHS } from "./harness/fix-repo.js"
import { makeFixScip } from "./harness/fix-scip.js"

// Observe the existing Git seam while preserving real commands and outputs, as in git-history-memo.test.ts.
vi.mock("../src/run-git.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/run-git.js")>()
  return { ...actual, runGit: vi.fn(actual.runGit) }
})

const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.clearAllMocks()
})
const options = { projectId: "project-atlas-read", accessContextId: "local-project-read" }
const operation: AtlasReadOperation = {
  kind: "dependency-path",
  scope: "src",
  granularity: "file",
  relations: ["depends-on"],
  direction: "dependents",
  maxDepth: null,
  quantifier: "some-path",
  predicates: { target: "src/util.ts" },
  policy: { unresolved: "report" },
}

function repo() {
  const fixture = makeFixRepo()
  cleanups.push(fixture.cleanup)
  mkdirSync(join(fixture.repoPath, ".atlas"), { recursive: true })
  return fixture.repoPath
}

function snapshot(path: string) {
  const result = openSurface(path, options).snapshot()
  if (result.state !== "ok") throw new Error("expected materialized test store")
  return result
}

describe("surface ReadManifest — fixed HEAD and native identity", () => {
  it("enumerates tracked files without facts, preserving unknown dependency coverage", () => {
    const path = repo()
    const first = snapshot(path)
    expect(first.facts).toEqual([])
    expect(first.catalog.nodes.filter((node) => node.kind === "file").map((node) => node.id)).toEqual(TRACKED_PATHS)
    expect(first.catalog.nodes.find((node) => node.id === "legacy/report.rb")).toMatchObject({ path: "legacy/report.rb", tracked: true, indexed: false, dependencyId: null })
    expect(first.catalog.coverage).toMatchObject({ classification: "partial", universe: { enumerated: true }, extraction: { trackedFiles: 5, indexedFiles: 0, unsupportedFiles: null, sourceRevisionKnown: false } })
    expect(first.readManifest.index?.state).toBe("missing")
    expect(first.readManifest.knowledge?.projection).toMatchObject({ state: "missing", generation: null, digest: null })
    expect(first.readManifest.projectId).toBe(options.projectId)
    expect(first.catalog.manifestId).toBe(first.readManifest.manifestId)
    expect(first.readOperation.manifestId).toBe(first.readManifest.manifestId)
    expect(first.readOperation.operation).toMatchObject({ kind: "snapshot", scope: ".", direction: "none", policy: { readMode: "inspection" } })
    expect(first.readOperation.cacheKey).toBe(identifyReadOperation(first.readManifest, first.readOperation.operation).cacheKey)
    const stageArgs = ["ls-files", "--stage", "-z"]
    const stageReads = vi.mocked(runGit).mock.calls.filter((call) =>
      call[0] === path && call[1].length === stageArgs.length && call[1].every((arg, index) => arg === stageArgs[index]))
    expect(stageReads).toHaveLength(2)
    expect(first.readManifest.code?.trackedDigest).toBe(readDigest(runGit(path, stageArgs)))
    expect(JSON.stringify(snapshot(path))).toBe(JSON.stringify(first))
  })

  it("identifies the consumed Git index separately from unconsumed source working-tree bytes", () => {
    const path = repo()
    const first = snapshot(path)
    writeFileSync(join(path, "src/util.ts"), "export const changed = true\n")
    expect(snapshot(path).readManifest.manifestId).toBe(first.readManifest.manifestId)
    runGit(path, ["add", "--", "src/util.ts"])
    const staged = snapshot(path)
    expect(staged.readManifest.code?.revision).toBe(first.readManifest.code?.revision)
    expect(staged.readManifest.code?.trackedDigest).not.toBe(first.readManifest.code?.trackedDigest)
    expect(staged.readManifest.code?.workingTreeConsumed).toBe(false)
    expect(staged.readManifest.consistency.limitations).toContain("git-index-not-bound-to-head")
  })

  it.each(["index", "HEAD", "unavailable"] as const)("detects changed Git state during one snapshot read (%s)", async (change) => {
    const path = repo()
    const first = snapshot(path)
    expect(first.readManifest.consistency.limitations).not.toContain("git-state-changed-during-read")
    expect(first.readManifest.consistency.limitations).not.toContain("git-index-not-bound-to-head")
    const actual = await vi.importActual<typeof import("../src/run-git.js")>("../src/run-git.js")
    const spy = vi.mocked(runGit)
    const observed = { mutations: 0 }
    spy.mockImplementation((directory, args, options) => {
      const output = actual.runGit(directory, args, options)
      // trackedStore runs after the initial code/domain reads and before the final Git witness.
      // Mutate actual Git state only after that real read succeeds; do not replace any read output.
      if (directory !== path || observed.mutations !== 0 || args.length !== 4 ||
          args[0] !== "ls-files" || args[1] !== "-z" || args[2] !== "--" || args[3] !== ".atlas") return output
      observed.mutations++
      if (change === "index") {
        writeFileSync(join(path, "src/util.ts"), "export const changedDuringRead = true\n")
        actual.runGit(path, ["add", "--", "src/util.ts"])
      }
      if (change === "HEAD") actual.runGit(path, ["commit", "--allow-empty", "-q", "-m", "advance during snapshot read"])
      if (change === "unavailable") renameSync(join(path, ".git"), join(path, ".git-unavailable"))
      return output
    })
    try {
      const during = snapshot(path)
      expect(observed.mutations).toBe(1)
      expect(during.readManifest.consistency.limitations.filter((reason) => reason === "git-state-changed-during-read")).toHaveLength(1)
      expect(during.readManifest.code).toEqual(first.readManifest.code)
      expect(during.head).toBe(first.head)
      expect(during.catalog.nodes).toEqual(first.catalog.nodes)
      expect(during.catalog.edges).toEqual(first.catalog.edges)
      const { manifestId, ...identity } = during.readManifest
      expect(manifestId).not.toBe(first.readManifest.manifestId)
      // Only the newly observed instability changes this controlled read's public identity.
      expect(identifyReadManifest({
        ...identity,
        consistency: {
          ...identity.consistency,
          limitations: identity.consistency.limitations.filter((reason) => reason !== "git-state-changed-during-read"),
        },
      })).toEqual(first.readManifest)
      const after = snapshot(path)
      expect(after.readManifest.consistency.limitations).not.toContain("git-state-changed-during-read")
      if (change === "index") {
        expect(after.readManifest.code?.revision).toBe(first.readManifest.code?.revision)
        expect(after.readManifest.code?.tree).toBe(first.readManifest.code?.tree)
        expect(after.readManifest.code?.trackedDigest).not.toBe(first.readManifest.code?.trackedDigest)
        expect(after.readManifest.consistency.limitations).toContain("git-index-not-bound-to-head")
      }
      if (change === "HEAD") {
        expect(after.readManifest.code?.revision).not.toBe(first.readManifest.code?.revision)
        expect(after.readManifest.code?.tree).toBe(first.readManifest.code?.tree)
        expect(after.readManifest.code?.trackedDigest).toBe(first.readManifest.code?.trackedDigest)
        expect(after.readManifest.consistency.limitations).not.toContain("git-index-not-bound-to-head")
      }
      if (change === "unavailable") {
        expect(after.readManifest.code).toEqual({
          revision: null, tree: null, trackedDigest: null, mode: "git-index", enumeration: "unavailable", workingTreeConsumed: false,
        })
        expect(after.readManifest.consistency.limitations).toContain("git-index-not-bound-to-head")
      }
    } finally {
      spy.mockImplementation(actual.runGit)
    }
  })

  it("changes identity for consumed projection bytes without readdressing a native fact", () => {
    const path = repo()
    const fullHead = runGit(path, ["rev-parse", "HEAD"]).trim()
    const projection = (claim: string) => ({
      gen: 7,
      builtAt: fullHead,
      current: [["native-fact-key", { nodeKey: "native-fact-key", family: "advisory", contentHash: "a".repeat(64), claims: [claim], primaryAnchor: "src/util.ts" }]],
      cas: ["a".repeat(64)],
    })
    writeFileSync(join(path, ".atlas/projection.json"), JSON.stringify(projection("First observation")))
    const first = snapshot(path)
    const preserved = JSON.stringify(first)
    writeFileSync(join(path, ".atlas/projection.json"), JSON.stringify(projection("Changed observation")))
    const second = snapshot(path)
    expect(second.readManifest.code?.revision).toBe(fullHead)
    expect(second.readManifest.manifestId).not.toBe(first.readManifest.manifestId)
    expect(second.readOperation.operationDigest).toBe(first.readOperation.operationDigest)
    expect(second.readOperation.cacheKey).not.toBe(first.readOperation.cacheKey)
    expect(second.readManifest.knowledge?.projection.generation).toBe(7)
    expect(second.facts[0]?.key).toBe(first.facts[0]?.key)
    expect(second.facts[0]?.hash).toBe(first.facts[0]?.hash)
    expect(JSON.stringify(first)).toBe(preserved)
    expect(identifyReadOperation(second.readManifest, operation).cacheKey).not.toBe(identifyReadOperation(first.readManifest, operation).cacheKey)
  })

  it("keeps native Own snapshot identity while observing changed published bytes without claiming host verification", () => {
    const path = repo()
    copyFileSync(fileURLToPath(new URL("../../../OWN-SNAPSHOT.json", import.meta.url)), join(path, "OWN-SNAPSHOT.json"))
    const directory = join(path, ".orchestra/skills/own/controlled")
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, "SKILL.md"), "First published text\n")
    const first = snapshot(path)
    expect(first.own?.status).toBe("READY")
    writeFileSync(join(directory, "SKILL.md"), "Changed published text\n")
    const second = snapshot(path)
    expect(second.readManifest.code?.revision).toBe(first.readManifest.code?.revision)
    expect(second.own?.snapshot).toBe(first.own?.snapshot)
    expect(second.readManifest.manifestId).not.toBe(first.readManifest.manifestId)
    expect(second.readManifest.ownership?.verification).toBe("not-performed")
    expect(second.readManifest.consistency.state).toBe("mixed")
  })

  it("reads changed SCIP bytes at equal mtime and size, keeping edge identities and gaps", () => {
    const path = repo()
    const fixture = makeFixScip()
    cleanups.push(fixture.cleanup)
    const indexPath = join(path, ".atlas/index.scip")
    copyFileSync(fixture.scipPath, indexPath)
    readScip(indexPath) // Prime the existing general reader's mtime/size memo.
    const first = snapshot(path)
    const oldStat = statSync(indexPath)
    const replacement = deserializeSCIP(readFileSync(indexPath))
    replacement.documents[0]!.relativePath = "src/help.ts"
    writeFileSync(indexPath, serializeSCIP(replacement))
    utimesSync(indexPath, oldStat.atime, oldStat.mtime)
    expect(statSync(indexPath).size).toBe(oldStat.size)
    const second = snapshot(path)
    expect(second.readManifest.code?.revision).toBe(first.readManifest.code?.revision)
    expect(second.readManifest.index?.digest).not.toBe(first.readManifest.index?.digest)
    expect(second.readManifest.manifestId).not.toBe(first.readManifest.manifestId)
    expect(second.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([{ from: "src/app.ts", to: "src/help.ts", relation: "depends-on", source: "code-index" }])
    expect(second.catalog.nodes.find((node) => node.id === "src/help.ts")).toMatchObject({ tracked: false, indexed: true, dependencyId: String(nodeHashOfPath("src/help.ts")) })
    expect(second.catalog.coverage.extraction.unresolvedReferences).toBe(1)
    expect(second.catalog.coverage.classification).toBe("partial")
    expect(second.readManifest.index?.sourceRevision).toBeNull()
  })

  it("keeps corruption distinct from a missing index or an empty dependency result", () => {
    const path = repo()
    const missing = snapshot(path)
    writeFileSync(join(path, ".atlas/index.scip"), Buffer.from([255, 255, 255]))
    const corrupt = snapshot(path)
    expect(missing.readManifest.index?.state).toBe("missing")
    expect(corrupt.readManifest.index?.state).toBe("unreadable")
    expect(corrupt.catalog.coverage.extraction.failedArtifacts).toBeGreaterThan(0)
    expect(corrupt.readManifest.manifestId).not.toBe(missing.readManifest.manifestId)
    expect(corrupt.catalog.coverage.classification).not.toBe("complete")
  })

  it("does not choose a path when two native paths share the kernel's normalized dependency hash", () => {
    const path = repo()
    const fixture = makeFixScip()
    cleanups.push(fixture.cleanup)
    const input = deserializeSCIP(readFileSync(fixture.scipPath))
    input.documents[0]!.relativePath = "src/caf\u00e9.ts"
    input.documents.push({ ...input.documents[0]!, relativePath: "src/cafe\u0301.ts" })
    writeFileSync(join(path, ".atlas/index.scip"), serializeSCIP(input))
    const result = snapshot(path)
    expect(nodeHashOfPath("src/caf\u00e9.ts")).toBe(nodeHashOfPath("src/cafe\u0301.ts"))
    expect(result.catalog.nodes.some((node) => node.id === "src/caf\u00e9.ts")).toBe(true)
    expect(result.catalog.nodes.some((node) => node.id === "src/cafe\u0301.ts")).toBe(true)
    expect(result.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([])
    expect(result.catalog.coverage.reasons).toContain("ambiguous-native-dependency-identity")
  })

  it("resolves direct territory assignment with native specificity and declaration order", () => {
    const path = repo()
    writeFileSync(join(path, "TERRITORY-CATALOG.json"), JSON.stringify({ projectId: options.projectId, catalogVersion: "controlled-v1", territories: [
      { name: "broad", owner: "backend", tier: "T2", globs: ["src/**"] },
      { name: "specific", owner: "jimmy", tier: "T1", globs: ["src/util.ts"] },
      { name: "later-tie", owner: "archie", tier: "T0", globs: ["src/util.ts"] },
    ] }))
    const result = snapshot(path)
    expect(result.catalog.nodes.find((node) => node.id === "src/util.ts")?.territoryIndex).toBe(1)
    expect(result.catalog.nodes.find((node) => node.id === "src/app.ts")?.territoryIndex).toBe(0)
    expect(result.catalog.nodes.find((node) => node.id === "api/service.py")?.territoryIndex).toBeNull()
    const other = openSurface(path, { ...options, projectId: "other-project" }).snapshot()
    if (other.state !== "ok") throw new Error("expected store")
    expect(other.catalog.nodes.every((node) => node.territoryIndex === null)).toBe(true)
    expect(other.readManifest.consistency.limitations).toContain("territory-project-identity-unavailable-or-mismatched")
  })
})

describe("read operation identity — no semantic erasure", () => {
  it("preserves reserved fact fields and distinct native Unicode paths in read identity", () => {
    expect(readDigest({ status: "available" })).not.toBe(readDigest({ status: "missing" }))
    expect(readDigest({ grounding: "a", freshness: "fresh" })).not.toBe(readDigest({ grounding: "b", freshness: "stale" }))
    expect(readDigest({ path: "caf\u00e9.ts" })).not.toBe(readDigest({ path: "cafe\u0301.ts" }))
    expect(readDigest({ a: 1, b: 2 })).toBe(readDigest({ b: 2, a: 1 }))
  })

  it("normalizes relation sets but distinguishes direction, depth, predicates and policy", () => {
    const manifest = identifyReadManifest({ schemaVersion: 1, canonicalization: "atlas-read-tuples-v1", projectId: options.projectId, observationDigest: "captured-code", consistency: { state: "coherent", sources: ["code"], limitations: [] } })
    const first = identifyReadOperation(manifest, operation, { requireCoherent: true })
    const presentation = { ...operation, label: "A renamed question", observedAt: "2099-01-01", viewport: { x: 200 } }
    expect(identifyReadOperation(manifest, presentation).cacheKey).toBe(first.cacheKey)
    expect(Object.isFrozen(first.operation.predicates)).toBe(true)
    expect(Object.isFrozen(manifest.consistency)).toBe(true)
    expect(identifyReadOperation(manifest, { ...operation, relations: ["depends-on", "depends-on"] }).cacheKey).toBe(first.cacheKey)
    for (const change of [
      { direction: "dependencies" },
      { maxDepth: 2 },
      { scope: "api" },
      { quantifier: "all-paths" },
      { predicates: { target: "src/app.ts" } },
      { policy: { unresolved: "refuse" } },
    ]) expect(identifyReadOperation(manifest, { ...operation, ...change }).cacheKey).not.toBe(first.cacheKey)
    expect(() => identifyReadOperation({ ...manifest, consistency: { ...manifest.consistency, state: "mixed" } }, operation, { requireCoherent: true })).toThrow("mixed-read-manifest")
    expect(() => identifyReadOperation(manifest, { ...operation, maxDepth: -1 })).toThrow("invalid-read-operation")
  })
})
