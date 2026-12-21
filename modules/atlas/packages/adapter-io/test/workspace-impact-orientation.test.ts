// Real Git revisions and the native Own/Memory producers; no current-HEAD reconstruction or model execution.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { bindSubtree } from "@atlas/grounding"
import { defaultEncoder } from "@atlas/kernel"
import {
  materializeStaticOwnSnapshot,
  parseOwnSnapshot,
  publishTerritoryCatalog,
  staticOwnArtifactPath,
} from "@atlas/retrieval"
import { afterEach, describe, expect, it } from "vitest"
import { createDurableMemory } from "../src/memory-store.js"
import { createDurableOrientation } from "../src/orientation-store.js"
import { runGit } from "../src/run-git.js"
import { inspectCapturedMemoryRecord } from "../src/surface/captured-memory.js"
import { readDigest } from "../src/surface/read-source.js"
import { compareWorkspaceImpact } from "../src/surface/workspace-impact.js"
import type { AtlasImpactReport, AtlasImpactResult } from "../src/surface/types-impact.js"

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const binding = { projectId: "historical-impact", accessContextId: "project-reader" }

function fixture(withOrientation = true) {
  const root = mkdtempSync(join(tmpdir(), "atlas-impact-orientation-"))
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
    runGit(root, ["commit", "-qm", "frozen orientation source"])
    return runGit(root, ["rev-parse", "HEAD"]).trim()
  }
  const source = "export const answer = 1\n"
  write("src/a.ts", source)
  write("src/b.ts", "export const other = 1\n")
  const sourceRevision = commit()
  const projection = (version: string) =>
    JSON.stringify({
      gen: 1,
      current: [
        [
          "reviewed-a",
          {
            contentHash: version.repeat(64),
            claims: ["Keep the source anchored."],
            primaryAnchor: "src/a.ts",
            family: "advisory",
          },
        ],
      ],
      cas: [],
    })
  const memory = {
    owner: "backend",
    kind: "project" as const,
    entry: {
      rule: "Keep the historical source in view.",
      scope: "src/**",
      frecency: 1,
      grounding: {
        kind: "file" as const,
        qualifiedPath: "src/a.ts",
        subtreeHash: bindSubtree(defaultEncoder).subtreeHash(source),
      },
    },
  }
  if (withOrientation) {
    const child = { level: "module", id: "src/a.ts", grounding: runGit(root, ["rev-parse", "HEAD:src/a.ts"]).trim() }
    const unit = (id: string, path: string, facts: boolean) => ({
      unit:
        id === child.id ? child : { level: "module", id, grounding: runGit(root, ["rev-parse", "HEAD:src"]).trim() },
      sourceBlobs: { [path]: runGit(root, ["rev-parse", `HEAD:${path}`]).trim() },
      pack: {
        unit: id,
        invariants: facts
          ? [{ nodeId: "reviewed-a", tier: "T1", claim: "Keep the source anchored.", freshness: "FRESH" }]
          : [],
        shape: { contents: [path], owner: "backend", tier: "T1" },
        edges: { dependencies: [], dependents: [] },
        gotchas: [],
        memory: null,
        drill: { finer: facts ? [] : [child], refresh: { pull: `poke:${id}` }, complement: { pull: `relate:${id}` } },
        grounding: { source: "tree" },
        tokenEstimate: 64,
        manifest: { pointers: [], truncated: false },
        pullReachable: [],
        advisory: [],
        advisoryDropped: 0,
      },
    })
    const content = JSON.stringify({
      schemaVersion: 1,
      snapshot: "reviewed-source",
      sourceRevision,
      units: [unit("src/a.ts", "src/a.ts", true), unit("src", "src/b.ts", false)],
    })
    const snapshot = parseOwnSnapshot(content)
    if (!snapshot) throw new Error("Own fixture must pass its native parser")
    const projected = materializeStaticOwnSnapshot(snapshot)
    write("OWN-SNAPSHOT.json", content)
    for (const file of [...projected.skills, projected.coverage]) write(file.path, file.content)
    write(
      "TERRITORY-CATALOG.json",
      JSON.stringify(
        publishTerritoryCatalog(binding.projectId, [
          { name: "source", owner: "backend", tier: "T1", globs: ["src/**"] },
        ]),
      ),
    )
    createDurableMemory(root).append(memory)
    createDurableMemory(root).append({
      owner: "backend",
      kind: "project",
      entry: {
        rule: "Prose mentioning src/a.ts is not a structural relation.",
        scope: "src/a.ts",
        grounding: "src/a.ts@opaque",
        frecency: 1,
      },
    })
    createDurableOrientation(root).append("state", "Review src/a.ts")
  }
  write(".atlas/projection.json", projection("a"))
  const base = commit()
  write("src/a.ts", "export const answer = 2\n")
  write(".atlas/projection.json", projection("b"))
  const head = commit()
  return { root, base, head, sourceRevision, memory, write, commit }
}

function report(result: AtlasImpactResult): AtlasImpactReport {
  expect(result.state).toBe("ok")
  if (result.state !== "ok") throw new Error(result.reason)
  return result
}
const compare = async (repo: ReturnType<typeof fixture>, head = repo.head, projectId = binding.projectId) =>
  report(
    await compareWorkspaceImpact(
      repo.root,
      { executionId: "historical-orientation", base: repo.base, head, scope: "src/a.ts" },
      { ...binding, projectId },
    ),
  )

describe("historical orientation impact", () => {
  it("joins native Own, explicit drill composition and grounded Memory with immutable side witnesses", async () => {
    const repo = fixture()
    const result = await compare(repo)
    const child = result.orientations!.find((item) => item.nativeId === "src/a.ts" && item.revisionSide === "base")!
    const stale = result.orientations!.find((item) => item.nativeId === "src/a.ts" && item.revisionSide === "head")!
    const parent = result.orientations!.find((item) => item.nativeId === "src" && item.revisionSide === "base")!
    const memory = inspectCapturedMemoryRecord(repo.memory)!
    expect(child).toMatchObject({ kind: "own-pack", status: "verified", sourceRevision: repo.sourceRevision })
    expect(stale).toMatchObject({ status: "hold", version: child.version, sourceRevision: repo.sourceRevision })
    expect(stale.limitations).toContain("historical-own-source-drift:src/a.ts")
    const bytes = readFileSync(join(repo.root, staticOwnArtifactPath("src/a.ts")))
    expect(child.version).toBe(readDigest({ bytes: bytes.toString("hex") }))
    expect(result.inclusions).toContainEqual(
      expect.objectContaining({
        subjectRef: parent.id,
        layer: "orientation",
        originRef: "src/a.ts",
        witness: expect.objectContaining({ kind: "orientation", relation: "pack-composition", sourceRef: "src/a.ts" }),
      }),
    )
    expect(result.inclusions).toContainEqual(
      expect.objectContaining({
        subjectRef: child.id,
        originRef: "reviewed-a",
        originKind: "fact",
        witness: expect.objectContaining({ relation: "fact-reference", sourceVersion: null }),
      }),
    )
    // Inventory retains the opaque records too; only grounded records become impact inclusions.
    expect(result.orientations!.filter((item) => item.kind === "memory-record")).toHaveLength(4)
    expect(
      new Set(result.inclusions.filter((item) => item.subjectKind === "memory-record").map((item) => item.subjectRef))
        .size,
    ).toBe(2)
    expect(result.orientations).toContainEqual(
      expect.objectContaining({
        kind: "memory-record",
        nativeId: memory.eventId,
        version: memory.contentHash,
        status: "parsed",
        revisionSide: "base",
      }),
    )
    for (const inclusion of result.inclusions.filter((item) => item.layer === "orientation")) {
      expect(inclusion.witness.kind).toBe("orientation")
      if (inclusion.witness.kind !== "orientation") continue
      const witness = inclusion.witness
      const via = result.inclusions.find((item) => item.id === witness.viaInclusionId)
      expect(via).toBeDefined()
      expect(via?.revisionSide).toBe(inclusion.revisionSide)
      expect(via?.manifestId).toBe(inclusion.manifestId)
      expect(inclusion.coverageRef).toBe(result.layerReads?.orientation.id)
      expect(inclusion.subjectRef).toBe(inclusion.witness.orientationRef)
    }
    expect(result.layerReads?.orientation).toMatchObject({ state: "partial", enumerated: true, matched: 6 })
    expect(result.layerReads?.orientation.limitations).toContain("base:orientation-labels-without-source-anchors")
    expect(result.hostManifest).toBeNull()
    expect(result.deliveries).toEqual([])
    expect(result.layerReads?.context).toMatchObject({ state: "unavailable", enumerated: false, scanned: null })
  })

  it("keeps historical bytes stable after uncommitted edits and identifies consumed log bytes even when their fold is unchanged", async () => {
    const repo = fixture()
    const original = await compare(repo)
    repo.write(staticOwnArtifactPath("src/a.ts"), "current checkout is not historical evidence\n")
    repo.write("OWN-SNAPSHOT.json", "not a snapshot\n")
    expect((await compare(repo)).resultId).toBe(original.resultId)
    runGit(repo.root, ["restore", "--worktree", "."])
    const path = ".atlas/members/backend/memory/project.jsonl"
    repo.write(path, readFileSync(join(repo.root, path), "utf8") + "\n")
    const changed = await compare(repo, repo.commit())
    expect(changed.manifests.head.memory?.eventIds).toEqual(original.manifests.head.memory?.eventIds)
    expect(changed.manifests.head.memory?.digest).not.toBe(original.manifests.head.memory?.digest)
    expect(changed.resultId).not.toBe(original.resultId)
  })

  it("does not verify edited skill bodies and does not import another project's Own catalog", async () => {
    const repo = fixture()
    const path = staticOwnArtifactPath("src/a.ts")
    repo.write(path, readFileSync(join(repo.root, path), "utf8") + "Unreviewed prose\n")
    const result = await compare(repo, repo.commit())
    const child = result.orientations!.find((item) => item.nativeId === "src/a.ts" && item.revisionSide === "head")!
    expect(child.status).toBe("hold")
    expect(child.limitations).toContain("historical-own-skill-mismatch")
    expect(child.version).not.toBe(
      result.orientations!.find((item) => item.nativeId === child.nativeId && item.revisionSide === "base")?.version,
    )
    const foreign = await compare(repo, repo.head, "another-project")
    expect(foreign.orientations!.some((item) => item.kind === "own-pack")).toBe(false)
    expect(foreign.layerReads?.orientation.limitations).toContain("base:historical-own-project-mismatch")
  })

  it("distinguishes absent records from a rejected log without inferring links from prose", async () => {
    const repo = fixture(false)
    const absent = await compare(repo)
    expect(absent.layerReads?.orientation).toMatchObject({ state: "absent", scanned: 0, matched: 0, enumerated: true })
    repo.write(".atlas/memory.jsonl", "torn record\n")
    const partial = await compare(repo, repo.commit())
    expect(partial.layerReads?.orientation).toMatchObject({ state: "partial", matched: 0 })
    expect(partial.layerReads?.orientation.limitations).toContain("head:historical-memory-records-rejected")
    expect(partial.orientations).toEqual([])
    expect(inspectCapturedMemoryRecord({ ...repo.memory, extra: "not-native" })).toBeUndefined()
    expect(
      inspectCapturedMemoryRecord({ ...repo.memory, entry: { ...repo.memory.entry, frecency: "1" } }),
    ).toBeUndefined()
  })

  it.skipIf(process.platform === "win32")(
    "refuses a tracked Memory symlink without following a different repository's bytes",
    async () => {
      const repo = fixture(false)
      const foreign = fixture()
      symlinkSync(
        join(foreign.root, ".atlas/members/backend/memory/project.jsonl"),
        join(repo.root, ".atlas/memory.jsonl"),
      )
      const result = await compare(repo, repo.commit())
      expect(result.layerReads?.orientation).toMatchObject({ state: "unreadable", enumerated: false, matched: 0 })
      expect(result.manifests.head.memory?.unreadable).toBe(true)
      expect(result.orientations).toEqual([])
    },
  )
})
