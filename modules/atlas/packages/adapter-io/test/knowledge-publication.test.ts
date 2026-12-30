import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { asNodeKey, asSubtreeHash, id } from "@atlas/kernel"
import type { Candidate, CurrentNode } from "@atlas/knowledge"
import { nodeKey, primaryAnchorId, upsert } from "@atlas/knowledge"
import { knowledgeEvent } from "../src/knowledge-entry.js"
import { readKnowledge, withKnowledgeLog } from "../src/knowledge-log.js"
import { KnowledgePublicationError, recoverKnowledgeExports } from "../src/knowledge-publication.js"
import { replayKnowledge } from "../src/knowledge-replay.js"
import { blobPath, knowledgeShardPath } from "../src/layout.js"
import { migrateLayout } from "../src/migrate-layout.js"
import { runGit } from "../src/run-git.js"
import { composeRuntime } from "../src/compose.js"
import { createDiskStore, rehydrateProjection } from "../src/store.js"
import type { DiskStore } from "../src/store.js"

let repo: string
beforeEach(() => { repo = mkdtempSync(join(tmpdir(), "atlas-export-")) })
afterEach(() => rmSync(repo, { recursive: true, force: true }))
const at = "2026-11-28T20:00:00.000Z"
const interrupted = () => { throw new Error("interrupted after commit") }
const disk = () => createDiskStore(join(repo, ".atlas", "cas"))
const writer = (store: DiskStore, afterCommit?: () => void) => withKnowledgeLog(store, {
  repoPath: repo, seat: "backend", source: { card: "C-1", attempt: "a2", commit: "original" }, now: () => at,
  ...(afterCommit === undefined ? {} : { afterCommit }),
})

function fact(site: string) {
  return {
    kind: "advisory" as const, id: asNodeKey(`src/${site}.ts`), tier: "T2" as const,
    claimNorm: site, seal: "proven" as const,
    grounding: { entries: [{ path: `src/${site}.ts`, anchor: { kind: "file" as const,
      qualifiedPath: `src/${site}.ts`, subtreeHash: asSubtreeHash(id({ fixture: site })) } }] },
    freshness: "FRESH" as const, claims: [], authoring: "ADVISORY" as const,
    predicateSlot: "dependency" as const, scope: "svc",
  }
}

function emit(store: DiskStore, site: string): CurrentNode {
  const value = fact(site)
  const contentHash = store.put(value)
  const view = { ...value, slot: value.predicateSlot } as unknown as Candidate
  const key = String(nodeKey(view))
  const result = store.commitProjection((projection) => {
    const next = upsert(projection, { nodeKey: key, family: "advisory", contentHash,
      claimNorm: value.claimNorm, primaryAnchor: String(primaryAnchorId(view)), slot: value.predicateSlot,
      scope: value.scope, tier: value.tier, seal: value.seal }).store
    const row = next.current.get(key)
    if (row === undefined) throw new Error("fixture did not produce its canonical row")
    return { out: row, next }
  })
  if (!result.settled) throw new Error(`fixture commit refused: ${result.refusal}`)
  return result.out
}

function pending(store = disk()) {
  const result = store.commitProjection((_projection, events) => ({ out: events }))
  if (!result.settled) throw new Error(`fixture read refused: ${result.refusal}`)
  return result.out
}

function replayClone(expected: number) {
  const clone = createDiskStore(join(repo, "clone", "cas"))
  const result = replayKnowledge(repo, clone, { t0Heuristic: { keywords: [] }, authz: { scopes: { svc: ["backend"] } } }, () => true)
  expect(result.applied).toBe(expected)
  expect(result.missing).toBe(0)
  expect(rehydrateProjection(clone).current.size).toBe(expected)
}

function foreignProjection() {
  return readdirSync(join(repo, ".atlas")).filter((name) => /^projection(?:\.\d+)?\.json$/.test(name)).map((name) => {
    const path = join(repo, ".atlas", name)
    const wire = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>
    const bytes = JSON.stringify({ ...wire, identity: "atlas-identity-legacy-fixture" })
    writeFileSync(path, bytes)
    return { path, bytes }
  })
}

describe("recoverable knowledge publication", () => {
  it("recovers the exact committed event after restart, preserving original actor, source and timestamp", () => {
    expect(() => emit(writer(disk(), interrupted), "committed")).toThrow("interrupted after commit")
    const retained = pending()
    expect(retained).toHaveLength(1)
    expect(rehydrateProjection(disk()).current.size).toBe(1)
    expect(readKnowledge(repo).rows.size).toBe(0)
    expect(retained[0]?.payload).toMatchObject({ seat: "backend", at,
      source: { card: "C-1", attempt: "a2", commit: "original" } })

    expect(recoverKnowledgeExports(repo, disk())).toEqual({ status: "exported", exported: 1, pending: 0 })
    expect(pending()).toHaveLength(0)
    expect(readKnowledge(repo).lines).toEqual(retained.map((event) => event.payload))
    expect(knowledgeEvent(readKnowledge(repo).lines[0]!).id).toBe(retained[0]?.id)
    expect(recoverKnowledgeExports(repo, disk())).toEqual({ status: "exported", exported: 0, pending: 0 })
    replayClone(1)
  })

  it("retains export intentions across unrelated writes and generation pruning", () => {
    const store = disk()
    expect(() => emit(writer(store, interrupted), "retained")).toThrow()
    const original = pending(store)
    Array.from({ length: 10 }).forEach(() => store.commitProjection((projection) => ({
      out: undefined, next: { ...projection, cas: new Set(projection.cas) },
    })))
    expect(pending(disk())).toEqual(original)
    recoverKnowledgeExports(repo, disk())
    replayClone(1)
  })

  it("refuses a failed blob publication before the event, then repairs a partial existing blob", () => {
    const path = blobPath(repo, id(fact("blob")))
    mkdirSync(path, { recursive: true })
    expect(() => emit(writer(disk()), "blob")).toThrow(KnowledgePublicationError)
    expect(pending()).toHaveLength(1)
    expect(readKnowledge(repo).rows.size).toBe(0)
    rmSync(path, { recursive: true })
    writeFileSync(path, '{"kind":')

    expect(recoverKnowledgeExports(repo, disk()).status).toBe("exported")
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(fact("blob"))
    expect(readKnowledge(repo).rejected).toBe(0)
    replayClone(1)
  })

  it("retains an event after log failure and separates recovery from an interrupted trailing line", () => {
    const preview = emit(createDiskStore(join(repo, "preview", "cas")), "log")
    const path = knowledgeShardPath(repo, "backend", preview.nodeKey)
    mkdirSync(path, { recursive: true })
    expect(() => emit(writer(disk()), "log")).toThrow(KnowledgePublicationError)
    expect(pending()).toHaveLength(1)
    expect(JSON.parse(readFileSync(blobPath(repo, preview.contentHash), "utf8"))).toEqual(fact("log"))
    rmSync(path, { recursive: true })
    writeFileSync(path, '{"id":"unfinished')

    recoverKnowledgeExports(repo, disk())
    expect(readKnowledge(repo).lines).toHaveLength(1)
    expect(readKnowledge(repo).rejected).toBe(1)
    expect(pending()).toHaveLength(0)
    replayClone(1)
  })

  it("exports independent events while retaining a failed blob's exact intention", () => {
    const store = disk()
    expect(() => emit(writer(store, interrupted), "blocked")).toThrow()
    expect(() => emit(writer(store, interrupted), "healthy")).toThrow()
    const blocked = blobPath(repo, id(fact("blocked")))
    mkdirSync(blocked, { recursive: true })
    let failure: unknown
    try { recoverKnowledgeExports(repo, disk()) } catch (error) { failure = error }
    expect(failure).toBeInstanceOf(KnowledgePublicationError)
    expect(failure).toMatchObject({ status: "committed-pending-export", phase: "publish", pending: 1 })
    expect(pending()).toHaveLength(1)
    expect(pending()[0]?.contentHash).toBe(id(fact("blocked")))
    expect(readKnowledge(repo).lines).toHaveLength(1)
    expect(readKnowledge(repo).lines[0]?.row.contentHash).toBe(id(fact("healthy")))
    rmSync(blocked, { recursive: true })
    recoverKnowledgeExports(repo, disk())
    replayClone(2)
  })

  it("deduplicates a recovery after the event was appended but acknowledgement failed", () => {
    const store = disk()
    const failing: DiskStore = { ...store, commitProjection(decide) {
      return store.commitProjection((projection, events) => {
        const decision = decide(projection, events)
        if (events.length > 0 && decision.knowledgeExports?.length === 0) throw new Error("acknowledgement interrupted")
        return decision
      })
    } }
    expect(() => emit(writer(failing), "ack")).toThrow("committed locally")
    const original = pending()
    expect(original).toHaveLength(1)
    expect(readKnowledge(repo).lines).toHaveLength(1)
    recoverKnowledgeExports(repo, disk())
    expect(readKnowledge(repo).lines).toEqual(original.map((event) => event.payload))
    expect(pending()).toHaveLength(0)
    replayClone(1)
  })

  it("does not acknowledge a concurrent writer's event when its own acknowledgement loses CAS", () => {
    const store = disk()
    expect(() => emit(writer(store, interrupted), "first")).toThrow()
    let intervened = false
    const racing: DiskStore = { ...store, commitProjection(decide) {
      return store.commitProjection((projection, events) => {
        const decision = decide(projection, events)
        if (!intervened && decision.knowledgeExports !== undefined) {
          intervened = true
          expect(() => emit(writer(store, interrupted), "second")).toThrow()
        }
        return decision
      })
    } }
    expect(recoverKnowledgeExports(repo, racing)).toEqual({ status: "pending", exported: 1, pending: 1 })
    expect(pending()).toHaveLength(1)
    expect(pending()[0]?.payload.row.contentHash).toBe(id(fact("second")))
    expect(readKnowledge(repo).rows.size).toBe(1)
    recoverKnowledgeExports(repo, disk())
    expect(readKnowledge(repo).rows.size).toBe(2)
    replayClone(2)
  })

  it("keeps timestamp and provenance stable when the governed commit retries", () => {
    const store = disk()
    let attempts = 0
    let clocks = 0
    const racing: DiskStore = { ...store, commitProjection(decide) {
      return store.commitProjection((projection, events) => {
        const decision = decide(projection, events)
        if (decision.knowledgeExports?.length && attempts++ === 0)
          store.commitProjection((current) => ({ out: undefined, next: { ...current } }))
        return decision
      })
    } }
    const logged = withKnowledgeLog(racing, { repoPath: repo, seat: "backend", source: { card: "C-1" },
      now: () => { clocks += 1; return at } })
    emit(logged, "retry")
    expect(attempts).toBe(2)
    expect(clocks).toBe(1)
    expect(readKnowledge(repo).lines).toHaveLength(1)
    expect(readKnowledge(repo).lines[0]).toMatchObject({ seat: "backend", at, source: { card: "C-1" } })
  })

  it("does not export a refused decision or let staging create publication intentions", () => {
    const store = disk()
    expect(writer(store).commitProjection(() => ({ out: "refused" }))).toEqual({ settled: true, out: "refused" })
    expect(pending()).toHaveLength(0)
    expect(readKnowledge(repo).rows.size).toBe(0)
    expect(() => store.commitStaging((projection) => ({ out: undefined, next: projection, knowledgeExports: [] })))
      .toThrow("staging cannot publish knowledge export intentions")
  })

  it("exports legacy rows without rewriting their unknown identity schema", () => {
    emit(disk(), "legacy")
    writeFileSync(join(repo, ".atlas", "policy.json"), JSON.stringify({
      t0Heuristic: { keywords: [] }, authz: { scopes: { svc: ["backend"] } },
    }))
    const held = foreignProjection()
    expect(migrateLayout(repo).knowledge).toBe(1)
    held.forEach((file) => expect(readFileSync(file.path, "utf8")).toBe(file.bytes))
    expect(readKnowledge(repo).lines[0]).toMatchObject({ seat: "backend", source: { migrated: true } })
    replayClone(1)
  })

  it("refuses to replace a known pending event's provenance during old-schema migration", () => {
    expect(() => emit(writer(disk(), interrupted), "known")).toThrow()
    const held = foreignProjection()
    expect(() => migrateLayout(repo)).toThrow("restore the store's identity schema")
    held.forEach((file) => expect(readFileSync(file.path, "utf8")).toBe(file.bytes))
    expect(readKnowledge(repo).lines).toHaveLength(0)
  })
})

it("Own preparation reads already held rows without recovering pending publication", () => {
  mkdirSync(join(repo, "src"))
  writeFileSync(join(repo, "src", "committed.ts"), "export const answer = 42\n")
  runGit(repo, ["init"])
  runGit(repo, ["add", "src"])
  runGit(repo, ["-c", "user.name=Own", "-c", "user.email=own@test.invalid", "commit", "-m", "Fixture"])
  expect(() => emit(writer(disk(), interrupted), "committed")).toThrow("interrupted after commit")
  const before = pending()
  expect(before).toHaveLength(1)
  const preparation = composeRuntime(repo, { purpose: "own-preparation" })
  expect(preparation.readRefusal).toBeUndefined()
  expect(Object.keys(preparation)).toEqual(["own"])
  expect(preparation.own("src/committed.ts").pack.advisory).toEqual([expect.objectContaining({ claim: "committed" })])
  expect(pending()).toEqual(before)
  expect(readKnowledge(repo).rows.size).toBe(0)
  composeRuntime(repo)
  expect(pending()).toHaveLength(0)
})
