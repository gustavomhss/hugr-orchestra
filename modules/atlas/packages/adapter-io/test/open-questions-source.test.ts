import { afterEach, describe, expect, it } from "vitest"
import { join } from "node:path"
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { makeFixRepo } from "./harness/fix-repo.js"
import { makeFixScip } from "./harness/fix-scip.js"
import { upsert, emptyStore } from "@atlas/knowledge"
import type { PredicateSlot } from "@atlas/knowledge"
import type { Tier } from "@atlas/contracts"
import { createDiskStore } from "../src/store.js"
import { interviewOf, openQuestionsOf } from "../src/open-questions-source.js"

describe("open-questions-source", () => {
  let repo: ReturnType<typeof makeFixRepo>
  let scip: ReturnType<typeof makeFixScip> | undefined
  afterEach(() => {
    repo?.cleanup()
    scip?.cleanup()
  })

  it("feeds deriveOpenQuestions from the store", () => {
    repo = makeFixRepo()
    mkdirSync(join(repo.repoPath, ".atlas"), { recursive: true })
    writeFileSync(join(repo.repoPath, ".atlas", "policy.json"), '{"t0Heuristic":{"keywords":[]},"authz":{"scopes":{"packages/b":["alice"]}}}')
    const store = createDiskStore(join(repo.repoPath, ".atlas", "cas"))
    let proj = emptyStore()
    const rows: readonly { nodeKey: string; tier: Tier; claimNorm: string; anchor: string; slot: PredicateSlot; authoring: string }[] = [
      { nodeKey: "k1", tier: "T2", claimNorm: "x holds", anchor: "packages/a/src/x.ts::f", slot: "invariant", authoring: "ADVISORY" },
      { nodeKey: "k2", tier: "T2", claimNorm: "y is retired", anchor: "packages/a/src/y.ts::g", slot: "invariant", authoring: "SUPERSEDED" },
      { nodeKey: "k3", tier: "T2", claimNorm: "b is for z", anchor: "packages/b/src/z.ts", slot: "rationale", authoring: "ADVISORY" },
    ]
    for (const row of rows) {
      const contentHash = store.put({ kind: "advisory", tier: row.tier, claimNorm: row.claimNorm, authoring: row.authoring } as never) as string
      const result = upsert(proj, { nodeKey: row.nodeKey, contentHash, family: "advisory", claimNorm: row.claimNorm, primaryAnchor: row.anchor, slot: row.slot, tier: row.tier })
      proj = result.store
    }
    store.persistProjection(proj)

    const qs = openQuestionsOf(repo.repoPath, new Set())
    expect(qs.filter((q) => q.kind === "tier").map((q) => q.subject)).toEqual(["k1"])
    const tierQ = qs.find((q) => q.kind === "tier")
    expect(tierQ?.site.qualifiedPath).toBe("packages/a/src/x.ts")
    expect(qs.filter((q) => q.kind === "owner").map((q) => q.subject)).toEqual(["packages/a"])
    expect(qs.filter((q) => q.kind === "intent").map((q) => q.subject)).toEqual(["packages/a"])
    for (const q of qs) expect(q.rank).toBe(0)
    expect(openQuestionsOf(repo.repoPath, new Set([tierQ!.id])).some((q) => q.kind === "tier")).toBe(false)
    // interviewOf reads the same store by default: one batch, no review log yet, so nothing is drafted or deferred.
    const interview = interviewOf(repo.repoPath)
    expect([interview.batch.map((q) => q.id).sort(), interview.deferred]).toEqual([qs.map((q) => q.id).sort(), 0])
  })

  it("ranks live questions by indexed dependents and reads the graph again for the next interview", () => {
    repo = makeFixRepo()
    scip = makeFixScip()
    mkdirSync(join(repo.repoPath, ".atlas"), { recursive: true })
    const indexPath = join(repo.repoPath, ".atlas", "index.scip")
    copyFileSync(scip.scipPath, indexPath)
    expect(openQuestionsOf(repo.repoPath, new Set())).toEqual([])

    const store = createDiskStore(join(repo.repoPath, ".atlas", "cas"))
    let projection = emptyStore()
    for (const file of ["src/app.ts", "src/util.ts"]) {
      const claimNorm = `${file} keeps its invariant`
      const contentHash = store.put({ kind: "advisory", tier: "T2", claimNorm, authoring: "ADVISORY" } as never) as string
      projection = upsert(projection, {
        nodeKey: file, contentHash, family: "advisory", claimNorm, primaryAnchor: file, slot: "invariant", tier: "T2",
      }).store
    }
    store.persistProjection(projection)

    // The shared SCIP fixture records app.ts depending on util.ts, so only util's rule has blast.
    const ranked = openQuestionsOf(repo.repoPath, new Set())
    expect(ranked.map((q) => [q.kind, q.subject, q.rank])).toEqual([
      ["tier", "src/util.ts", 3],
      ["tier", "src/app.ts", 0],
    ])
    // The recorded graph still answers the interview even when tracked worktree contents are unavailable.
    rmSync(join(repo.repoPath, "src", "util.ts"), { force: true })
    expect(interviewOf(repo.repoPath).batch).toEqual(ranked)

    rmSync(indexPath)
    const next = interviewOf(repo.repoPath)
    expect(next.batch.map((q) => q.id).sort()).toEqual(ranked.map((q) => q.id).sort())
    expect(next.batch.map((q) => q.rank)).toEqual([0, 0])
    expect(next.deferred).toBe(0)
  })
})
