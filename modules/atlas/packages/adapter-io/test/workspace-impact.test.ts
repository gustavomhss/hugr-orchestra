// AT2-G02/G03 controlled corpus: real commits, detached checkouts, encoded SCIP and native ownImpact.
// The injected producer is a deterministic test indexer, not evidence that a production SCIP run succeeded.
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { create } from "@bufbuild/protobuf"
import {
  DocumentSchema,
  IndexSchema,
  MetadataSchema,
  OccurrenceSchema,
  serializeSCIP,
  SymbolRole,
  ToolInfoSchema,
} from "@c4312/scip"
import { afterEach, describe, expect, it } from "vitest"
import { runGit } from "../src/run-git.js"
import { compareWorkspaceImpact } from "../src/surface/workspace-impact.js"
import type {
  AtlasImpactIndexRequest,
  AtlasImpactOptions,
  AtlasImpactReport,
  AtlasImpactResult,
} from "../src/surface/types-impact.js"

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const binding = { projectId: "atlas-impact-fixture", accessContextId: "local-project-read" }

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "atlas-impact-corpus-"))
  roots.push(root)
  runGit(root, ["init", "-q"])
  runGit(root, ["config", "user.name", "Atlas test"])
  runGit(root, ["config", "user.email", "atlas@example.test"])
  runGit(root, ["config", "commit.gpgsign", "false"])
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const commit = () => {
    runGit(root, ["add", "-A"])
    runGit(root, ["commit", "-qm", "controlled revision"])
    return runGit(root, ["rev-parse", "HEAD"]).trim()
  }
  const projection = (version: string, removed: boolean) =>
    JSON.stringify({
      gen: version === "a" ? 1 : 2,
      current: [
        [
          "knowledge-only",
          {
            contentHash: version.repeat(64),
            claims: [`Knowledge ${version}`],
            primaryAnchor: "src/k.ts",
            family: "advisory",
          },
        ],
        ...(removed
          ? [
              [
                "removed-fact",
                {
                  contentHash: "c".repeat(64),
                  claims: ["Removed knowledge"],
                  primaryAnchor: "src/old.ts",
                  family: "advisory",
                },
              ],
            ]
          : []),
      ],
      cas: [],
    })
  write("src/a.ts", "export const A = B()\n")
  write("src/b.ts", "export const B = 1\n")
  write("src/c.ts", "export const C = 1\n")
  write("src/k.ts", "export const K = 1\n")
  write("src/old.ts", "export const OLD = 1\n")
  write("src/outside.ts", "export const OUTSIDE = missing()\n")
  write(".atlas/projection.json", projection("a", true))
  const base = commit()
  write("src/a.ts", "export const A = 1\n")
  write("src/b.ts", "export const B = C()\n")
  write("src/c.ts", "export const C = 2\n")
  write(".atlas/projection.json", projection("b", false))
  rmSync(join(root, "src/old.ts"))
  const head = commit()
  return { root, base, head, write, commit }
}

function encoded(request: AtlasImpactIndexRequest, select: (path: string) => boolean = () => true): Uint8Array {
  const files = runGit(request.directory, ["ls-files", "-z"])
    .split("\0")
    .filter((path) => path.endsWith(".ts") && select(path))
  return serializeSCIP(
    create(IndexSchema, {
      metadata: create(MetadataSchema, {
        projectRoot: "file:///controlled-index",
        toolInfo: create(ToolInfoSchema, { name: "scip-typescript", version: "0.4.0" }),
      }),
      documents: files.map((path) => {
        const text = readFileSync(join(request.directory, path), "utf8")
        const name = /export const (\w+)/.exec(text)?.[1] ?? "unknown"
        const references = [...text.matchAll(/= (\w+)\(\)/g)].map((match) => match[1]!)
        return create(DocumentSchema, {
          relativePath: path,
          text,
          occurrences: [
            create(OccurrenceSchema, { symbol: `${name}().`, symbolRoles: SymbolRole.Definition }),
            ...references.map((reference) => create(OccurrenceSchema, { symbol: `${reference}().`, symbolRoles: 0 })),
          ],
        })
      }),
    }),
  )
}

const producer: NonNullable<AtlasImpactOptions["indexRevision"]> = async (request) =>
  request.plans.map((plan) => {
    writeFileSync(join(request.directory, plan.output), encoded(request))
    return { ...plan, exitCode: 0, reason: null, limitations: [] }
  })
function report(result: AtlasImpactResult): AtlasImpactReport {
  expect(result.state).toBe("ok")
  if (result.state !== "ok") throw new Error(result.reason)
  return result
}

describe("Atlas revision impact", () => {
  it("keeps A→B in base and B→C in head without inventing A→B→C", async () => {
    const repo = fixture()
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "one", base: repo.base, head: repo.head, scope: "." },
        { ...binding, indexRevision: producer },
      ),
    )
    const fromC = result.inclusions.filter(
      (item) => item.originRef === "src/c.ts" && item.cause === "reverse-dependency",
    )
    expect(fromC.map((item) => [item.subjectRef, item.revisionSide])).toEqual([["src/b.ts", "head"]])
    expect(
      result.inclusions.some(
        (item) =>
          item.cause === "reverse-dependency" &&
          item.subjectRef === "src/a.ts" &&
          item.originRef === "src/b.ts" &&
          item.revisionSide === "base",
      ),
    ).toBe(true)
    for (const inclusion of result.inclusions) {
      expect(inclusion.manifestId).toBe(result.manifests[inclusion.revisionSide].manifestId)
      expect(inclusion.coverageRef).toBe(inclusion.manifestId)
      if (inclusion.witness.kind !== "path") continue
      expect(inclusion.witness.nodes.at(-1)).toBe(inclusion.originRef)
      const valid = inclusion.revisionSide === "base" ? [["src/a.ts", "src/b.ts"]] : [["src/b.ts", "src/c.ts"]]
      expect(
        inclusion.witness.edges.every((edge) => valid.some(([from, to]) => edge.from === from && edge.to === to)),
      ).toBe(true)
    }
    expect(result.manifests.base.code).toMatchObject({
      revision: repo.base,
      mode: "git-tree",
      workingTreeConsumed: false,
    })
    expect(result.manifests.head.index?.sourceRevision).toBe(repo.head)
    expect(
      runGit(repo.root, ["worktree", "list", "--porcelain"])
        .split("\n")
        .filter((line) => line.startsWith("worktree ")),
    ).toHaveLength(1)
  })

  it("retains removals and separates code consumers, fact versions and native ancestors", async () => {
    const repo = fixture()
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "two", base: repo.base, head: repo.head, scope: "." },
        { ...binding, indexRevision: producer },
      ),
    )
    expect(result.nodes.find((node) => node.id === "src/old.ts")).toMatchObject({ base: true, head: false })
    expect(result.inclusions).toContainEqual(
      expect.objectContaining({ subjectRef: "src/old.ts", cause: "removal", revisionSide: "base" }),
    )
    expect(result.inclusions).toContainEqual(
      expect.objectContaining({
        subjectRef: "removed-fact",
        cause: "knowledge-change",
        revisionSide: "base",
        witness: expect.objectContaining({
          kind: "fact",
          change: "removed",
          version: "c".repeat(64),
          anchor: "src/old.ts",
        }),
      }),
    )
    expect(
      result.facts
        .filter((fact) => fact.id === "knowledge-only")
        .map((fact) => fact.version)
        .sort(),
    ).toEqual(["a".repeat(64), "b".repeat(64)])
    expect(result.inclusions).toContainEqual(
      expect.objectContaining({
        subjectRef: "src",
        cause: "composition-ancestor",
        originRef: "knowledge-only",
        layer: "knowledge",
      }),
    )
    expect(result.inclusions.some((item) => item.subjectRef === "src" && item.cause === "reverse-dependency")).toBe(
      false,
    )
    expect(result.unavailableLayers).toEqual(["context"])
    expect(result.layerReads?.orientation).toMatchObject({ state: "absent", enumerated: true, scanned: 0, matched: 0 })
    expect(result.layerReads?.context).toMatchObject({ state: "unavailable", enumerated: false, scanned: null })
  })

  it("does not promote primitive COMPLETE when an unknown target outside the closure can hide consumers", async () => {
    const repo = fixture()
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "coverage", base: repo.base, head: repo.head, scope: "src/c.ts" },
        { ...binding, indexRevision: producer },
      ),
    )
    expect(result.primitiveCoverage).toBe("COMPLETE")
    expect(result.coverage.comparison.classification).toBe("partial")
    expect(result.coverage.base.reasons).toContain("unresolved-targets-in-universe")
    expect(result.coverage.base.extraction.unresolvedReferences).toBe(1)
    expect(result.coverage.comparison.universe.scope).toBe(".")
    expect(
      result.inclusions.some((item) => item.subjectRef === "src/b.ts" && item.cause === "reverse-dependency"),
    ).toBe(true)
    expect(result.operation.scope).toBe("src/c.ts")
    expect(result.operation.maxDepth).toBeNull()
  })

  it("does not reuse an unattested existing SCIP artifact and refuses unknown revisions", async () => {
    const repo = fixture()
    writeFileSync(join(repo.root, ".atlas/index.scip"), Buffer.from([1, 2, 3]))
    const unknown = await compareWorkspaceImpact(
      repo.root,
      { executionId: "bad", base: "does-not-exist", head: repo.head, scope: "." },
      binding,
    )
    expect(unknown).toEqual({ state: "invalid", reason: "revision-unavailable", revisionSide: "base" })
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "no-index", base: repo.base, head: repo.head, scope: "." },
        binding,
      ),
    )
    expect(result.inclusions.some((item) => item.cause === "reverse-dependency")).toBe(false)
    expect(result.manifests.base.index?.sourceRevision).toBeNull()
    expect(result.coverage.comparison.classification).toBe("partial")
    expect(result.coverage.comparison.reasons).toContain("revision-index-unavailable")
  })

  it("rejects revision mutation by a producer and cleans its own checkout", async () => {
    const repo = fixture()
    const result = await compareWorkspaceImpact(
      repo.root,
      { executionId: "mutated", base: repo.base, head: repo.head, scope: "." },
      {
        ...binding,
        indexRevision: async (request) => {
          writeFileSync(join(request.directory, "src/c.ts"), "changed during extraction\n")
          return producer(request)
        },
      },
    )
    expect(result).toEqual({ state: "unavailable", reason: "revision-mutated-during-indexing", revisionSide: "base" })
    expect(readFileSync(join(repo.root, "src/c.ts"), "utf8")).toBe("export const C = 2\n")
    expect(
      runGit(repo.root, ["worktree", "list", "--porcelain"])
        .split("\n")
        .filter((line) => line.startsWith("worktree ")),
    ).toHaveLength(1)
  })

  it("retains exact commit diffs and limits patch presentation without hiding analysis", async () => {
    const repo = fixture()
    repo.write("src/c.ts", "owner worktree must never enter comparison\n")
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "diff", base: repo.base, head: repo.head, scope: "src/c.ts" },
        binding,
      ),
    )
    expect(result.diffs).toHaveLength(1)
    expect(result.diffs[0]?.patch).toContain("-export const C = 1")
    expect(result.diffs[0]?.patch).toContain("+export const C = 2")
    expect(result.diffs[0]?.patch).not.toContain("owner worktree")
    expect(result.diffPresentation).toMatchObject({
      totalFiles: 1,
      returnedFiles: 1,
      omittedFiles: 0,
      maxFiles: 100,
      maxBytes: 204800,
    })
    expect(result.diffs[0]?.truncated).toBe(false)
  })

  it("preserves analysis identity across execution IDs and presentation-only request fields", async () => {
    const repo = fixture()
    repo.write("src/a.ts", "export const A = B()\n")
    const input = { executionId: "first", base: repo.base, head: repo.commit(), scope: "src/c.ts" }
    const first = report(await compareWorkspaceImpact(repo.root, input, { ...binding, indexRevision: producer }))
    const second = report(
      await compareWorkspaceImpact(
        repo.root,
        { ...input, executionId: "second", ...{ visualFilter: "hide-intermediate", page: 9 } },
        { ...binding, indexRevision: producer },
      ),
    )
    expect(second.resultId).toBe(first.resultId)
    expect(second.inclusions).toEqual(first.inclusions)
    expect(second.operation).toEqual(first.operation)
    expect(
      second.inclusions.find((item) => item.subjectRef === "src/a.ts" && item.witness.kind === "path")?.witness,
    ).toMatchObject({ nodes: ["src/a.ts", "src/b.ts", "src/c.ts"] })
  })

  it("counts an unsupported region outside the known closure and refuses a failed producer's bytes", async () => {
    const repo = fixture()
    repo.write("blind/consumer.rs", "pub fn hidden() {}\n")
    const base = repo.commit()
    repo.write("src/c.ts", "export const C = 3\n")
    const input = { executionId: "holes", base, head: repo.commit(), scope: "src/c.ts" }
    const result = report(await compareWorkspaceImpact(repo.root, input, { ...binding, indexRevision: producer }))
    expect(result.coverage.comparison.extraction.unsupportedFiles).toBe(2)
    expect(result.coverage.comparison.reasons).toContain("unsupported-source-regions")
    expect(result.coverage.comparison.reasons).toContain("unindexed-source-regions")
    const failed = report(
      await compareWorkspaceImpact(repo.root, input, {
        ...binding,
        indexRevision: async (request) => (await producer(request)).map((run) => ({ ...run, exitCode: 1 })),
      }),
    )
    expect(failed.inclusions.some((item) => item.cause === "reverse-dependency")).toBe(false)
    expect(failed.coverage.comparison.extraction.failedArtifacts).toBeGreaterThan(0)
    expect(failed.manifests.head.index?.sourceRevision).toBeNull()
  })

  it("reports the byte cap without truncating changed units or inclusions", async () => {
    const repo = fixture()
    repo.write("src/c.ts", `export const C = '${"x".repeat(220_000)}'\n`)
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "large-patch", base: repo.base, head: repo.commit(), scope: "src/c.ts" },
        binding,
      ),
    )
    expect(result.diffs[0]?.truncated).toBe(true)
    expect(result.diffPresentation.returnedBytes).toBeLessThanOrEqual(204800)
    expect(result.limitations).toContain("diff-byte-limit")
    expect(result.delta.changedUnits).toContain("src/c.ts")
    expect(result.inclusions.some((item) => item.subjectRef === "src/c.ts" && item.cause === "direct-change")).toBe(
      true,
    )
  })

  it("reports omitted patches after the file cap while preserving every changed file", async () => {
    const repo = fixture()
    for (let index = 0; index < 101; index++) repo.write(`extra/file-${index}.ts`, `export const value = ${index}\n`)
    const result = report(
      await compareWorkspaceImpact(
        repo.root,
        { executionId: "many-patches", base: repo.head, head: repo.commit(), scope: "extra" },
        binding,
      ),
    )
    expect(result.diffPresentation).toMatchObject({ totalFiles: 101, returnedFiles: 100, omittedFiles: 1 })
    expect(result.limitations).toContain("diff-file-limit")
    expect(result.delta.changedUnits).toHaveLength(101)
    expect(result.inclusions.filter((item) => item.cause === "direct-change")).toHaveLength(101)
  }, 20_000)
})
