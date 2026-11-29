// Compiled process fixture. Each kill happens at an actual adapter boundary; it never changes production I/O.
import { mkdirSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { asNodeKey, asSubtreeHash, id } from "@atlas/kernel"
import { nodeKey, primaryAnchorId, upsert } from "@atlas/knowledge"
import type { Candidate } from "@atlas/knowledge"
import type { DiskStore } from "../../adapter-io/src/store.js"

// This fixture is executed from dist/test by the existing process harness, never through a TS loader.
const adapter = join(dirname(fileURLToPath(import.meta.url)), "../../../adapter-io/dist/src")
const { createDiskStore, rehydrateProjection } = await import(pathToFileURL(join(adapter, "store.js")).href) as typeof import("../../adapter-io/src/store.js")
const { withKnowledgeLog, readKnowledge } = await import(pathToFileURL(join(adapter, "knowledge-log.js")).href) as typeof import("../../adapter-io/src/knowledge-log.js")
const { KnowledgePublicationError, recoverKnowledgeExports } = await import(pathToFileURL(join(adapter, "knowledge-publication.js")).href) as typeof import("../../adapter-io/src/knowledge-publication.js")
const { replayKnowledge } = await import(pathToFileURL(join(adapter, "knowledge-replay.js")).href) as typeof import("../../adapter-io/src/knowledge-replay.js")
const { knowledgeShardPath } = await import(pathToFileURL(join(adapter, "layout.js")).href) as typeof import("../../adapter-io/src/layout.js")

const repo = process.argv[2]
const phase = process.argv[3]
if (repo === undefined || phase === undefined) throw new Error("crash fixture requires its repository and boundary")
const raw = createDiskStore(join(repo, ".atlas", "cas"))
const fact = {
  kind: "advisory" as const, id: asNodeKey("src/crash.ts"), tier: "T2" as const,
  claimNorm: "preserve this outcome", seal: "proven" as const,
  grounding: { entries: [{ path: "src/crash.ts", anchor: { kind: "file" as const,
    qualifiedPath: "src/crash.ts", subtreeHash: asSubtreeHash(id({ fixture: "crash" })) } }] },
  freshness: "FRESH" as const, claims: [], authoring: "ADVISORY" as const,
  predicateSlot: "dependency" as const, scope: "svc",
}
const candidate = { ...fact, slot: fact.predicateSlot } as unknown as Candidate
const key = String(nodeKey(candidate))

if (phase === "inspect") {
  const pending = raw.commitProjection((_projection, events) => ({ out: events.length }))
  if (!pending.settled) throw new Error("fixture could not inspect the pending ledger")
  process.stdout.write(JSON.stringify({ rows: rehydrateProjection(raw).current.size, pending: pending.out }))
} else if (phase === "recover") {
  if (process.argv[4] === "blob") rmSync(knowledgeShardPath(repo, "backend", key), { recursive: true })
  const recovered = recoverKnowledgeExports(repo, raw)
  const clone = createDiskStore(join(repo, "clone", "cas"))
  const replayed = replayKnowledge(repo, clone, {
    t0Heuristic: { keywords: [] }, authz: { scopes: { svc: ["backend"] } },
  }, () => true)
  process.stdout.write(JSON.stringify({ recovered, replayed, entries: readKnowledge(repo).lines }))
} else {
  const hash = raw.put(fact)
  if (phase === "cas") kill()
  if (phase === "blob") mkdirSync(knowledgeShardPath(repo, "backend", key), { recursive: true })
  const store: DiskStore = { ...raw, commitProjection(decide) {
    return raw.commitProjection((projection, events) => {
      const decision = decide(projection, events)
      if (phase === "log" && events.length > 0 && decision.knowledgeExports?.length === 0) kill()
      return decision
    })
  } }
  const logged = withKnowledgeLog(store, {
    repoPath: repo, seat: "backend", source: { card: "C-crash", attempt: "a1" },
    now: () => "2026-11-28T20:00:00.000Z",
    afterCommit: () => { if (phase === "committed") kill() },
  })
  try {
    const result = logged.commitProjection((projection) => ({ out: undefined, next: upsert(projection, {
      nodeKey: key, family: "advisory", contentHash: hash, claimNorm: fact.claimNorm,
      primaryAnchor: String(primaryAnchorId(candidate)), slot: fact.predicateSlot,
      scope: fact.scope, tier: fact.tier, seal: fact.seal,
    }).store }))
    if (!result.settled) throw new Error(`fixture commit refused: ${result.refusal}`)
    if (phase === "acknowledged") kill()
    throw new Error(`fixture did not reach its kill boundary: ${phase}`)
  } catch (error) {
    if (phase === "blob" && error instanceof KnowledgePublicationError && error.phase === "publish") kill()
    throw error
  }
}

function kill(): never {
  process.kill(process.pid, "SIGKILL")
  process.exit(99)
}
