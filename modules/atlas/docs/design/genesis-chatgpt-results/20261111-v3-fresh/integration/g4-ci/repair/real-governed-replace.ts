import { deepStrictEqual, ok, strictEqual } from "node:assert"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { asNodeKey, id } from "@atlas/kernel"
import type { Hash } from "@atlas/contracts"
import type { GroundedFact } from "@atlas/knowledge"
import type { CurrentNode } from "@atlas/knowledge"
import { nativeCasDirectory, nativePut } from "../packages/adapter-io/src/genesis-native-io.ts"
import { composeRuntime } from "../packages/adapter-io/src/compose.ts"
import { createDiskStore } from "../packages/adapter-io/src/store.ts"
import { deriveGroundingAxes } from "../packages/adapter-io/src/grounding-computer.ts"
import { walkFileTree } from "../packages/adapter-io/src/fs.ts"
import { readScipOrEmpty } from "../packages/adapter-io/src/scip.ts"
import { genPath, generations } from "../packages/adapter-io/src/sidecar.ts"
import { IDENTITY_SCHEMA } from "../packages/adapter-io/src/identity-schema.ts"
import { prepareClaimReceipts } from "../packages/adapter-io/src/claim-receipt.ts"

const scope = "genesis-root"
const prefix = "Genesis ROOT generation "
const actor = "isolated-ci-root"
process.env.ATLAS_ACTOR = actor
const root = await mkdtemp(join(tmpdir(), "genesis-replace-"))
const sidecar = join(root, ".atlas")
await mkdir(sidecar)
await writeFile(join(root, "ROOT.md"), "Genesis ROOT isolated activation\n")
await writeFile(join(sidecar, "policy.json"), JSON.stringify({
  t0Heuristic: { keywords: ["auth","payments","secrets","kms","crypto","billing"] },
  authz: { scopes: { [scope]: [actor] }, anchors: { ".": scope } },
}))
const runtime = composeRuntime(root)
strictEqual(runtime.readRefusal, undefined)
const store = createDiskStore(nativeCasDirectory(root))
const axes = deriveGroundingAxes(walkFileTree(root), readScipOrEmpty(join(sidecar, "index.scip"))).axes

function activate(parent: Hash | null, marker: string) {
  const generation = nativePut(store, { kind: "genesis-root-ci-selection", version: 1, marker, parent })
  const fact: GroundedFact = {
    kind: "advisory", id: asNodeKey(generation), tier: "T2", scope,
    claimNorm: prefix + generation, predicateSlot: "ownership",
    grounding: { entries: [{ anchor: { kind: "repo", qualifiedPath: axes.spatial.key, subtreeHash: axes.spatial.subtreeHash }, path: "." }] },
    freshness: "FRESH", claims: [], authoring: "ADVISORY",
  }
  const at = id({ kind: "genesis-root-ci-activation", generation })
  strictEqual(runtime.check(fact, at).wouldEmit, true)
  const verdict = runtime.handler.handle("atlas-emit", { node: fact, at, replace: true })
  ok(verdict.ok, JSON.stringify(verdict))
  const result = verdict.data as { emitted: boolean; id: Hash; nodeKey: string }
  strictEqual(result.emitted, true)
  return { generation, ...result }
}
function checkClaim(row: CurrentNode, generation: Hash) {
  deepStrictEqual(row.claims, [prefix + generation])
  const checked = prepareClaimReceipts(store, row)
  ok(!("rejected" in checked), JSON.stringify(checked))
  strictEqual(checked.claims.length, 1)
  const approved = checked.claims[0]?.fact
  ok(approved?.kind === "advisory")
  strictEqual(approved.scope, scope)
  strictEqual(approved.claimNorm, prefix + generation)
  strictEqual(id(approved), row.contentHash)
}
const first = activate(null, "before")
const firstPaths = generations(sidecar, "projection")
strictEqual(firstPaths.length, 1)
const firstVersion = firstPaths[0]!
const firstBytes = await Bun.file(genPath(sidecar, "projection", firstVersion)).text()
const next = activate(first.generation, "after")
strictEqual(first.nodeKey, next.nodeKey)
ok(first.id !== next.id && first.generation !== next.generation)
strictEqual(store.loadProjection()?.current.size, 1)
const active = store.loadProjection()?.current.get(next.nodeKey)
ok(active)
checkClaim(active, next.generation)
deepStrictEqual(store.get(next.generation), {
  kind: "genesis-root-ci-selection", version: 1, marker: "after", parent: first.generation,
})

const versions = generations(sidecar, "projection")
strictEqual(versions.length, 2)
const previousBytes = await Bun.file(genPath(sidecar, "projection", firstVersion)).text()
strictEqual(previousBytes, firstBytes)
const previous = JSON.parse(previousBytes) as {
  identity: string; gen: number; cas: string[]; current: [string, CurrentNode][]
}
strictEqual(previous.identity, IDENTITY_SCHEMA)
strictEqual(previous.gen, firstVersion)
strictEqual(previous.current.length, 1)
const [nodeKey, historical] = previous.current[0]!
strictEqual(nodeKey, first.nodeKey)
strictEqual(historical.contentHash, first.id)
ok(previous.cas.includes(historical.contentHash))
checkClaim(historical, first.generation)

console.log(JSON.stringify({
  schema: "genesis-governed-replace-fixture/v1",
  result: "PASS",
  commits: [{ generation: first.generation, cas: first.id }, { generation: next.generation, cas: next.id }],
  active_claim_count: active.claims.length,
  generations: versions,
  historical_sidecar_preserved: true,
  scope: "Synthetic isolated source through real compose, governed emit, projection and CAS receipt readers",
}))
