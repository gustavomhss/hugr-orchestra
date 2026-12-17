import { createHash } from "node:crypto"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { asNodeKey, id } from "../packages/kernel/src/index.ts"
import type { Hash } from "../packages/contracts/src/index.ts"
import { isRetired } from "../packages/knowledge/src/index.ts"
import { isOwnershipArtifact, isOwnershipManifest, isOwnershipReceipt, isOwnershipReview } from "../packages/knowledge/src/ownership/shape.ts"
import type { CurrentNode, GroundedFact, OwnershipManifest } from "../packages/knowledge/src/index.ts"
import { composeRuntime } from "../packages/adapter-io/src/compose.ts"
import { createDiskStore } from "../packages/adapter-io/src/store.ts"
import { readSidecarSet } from "../packages/adapter-io/src/sidecar.ts"
import { gitSidecarTrust } from "../packages/adapter-io/src/store-provenance.ts"
import { ownershipInput } from "../packages/adapter-io/src/ownership-input.ts"
import { createOwnershipAccess } from "../packages/adapter-io/src/ownership-access.ts"
import { assertEvaluationComposition } from "../packages/adapter-io/src/ownership-evaluation-policy.ts"
import { deriveGroundingAxes } from "../packages/adapter-io/src/grounding-computer.ts"
import { walkFileTree } from "../packages/adapter-io/src/fs.ts"
import { readScipOrEmpty } from "../packages/adapter-io/src/scip.ts"
import { prepareClaimReceipts } from "../packages/adapter-io/src/claim-receipt.ts"
import { decodeNativeUtf8, nativePut, nativeRoot, readNativeFile } from "../packages/adapter-io/src/genesis-native-io.ts"
import { nativeDigest, nativeKeys, nativeRecord, nativeText, validateNativeReadQuery } from "../packages/adapter-io/src/genesis-native-format.ts"
import { generationFence } from "./genesis-generation-fence.ts"

const scope = "genesis-root"
const prefix = "Genesis ROOT generation "
const scopes = ["orchestra.s1", "orchestra.interfaces", "orchestra.s3.agents", "atlas-continuity-rag-genesis", "s5-isolated-20261129"]
const operations = ["generation-status", "generation-stage", "generation-activate", "generation-read", "generation-rollback"]
type Domain = { scope: string; manifest: Hash; candidate: string }
type Selection = { kind: "genesis-root-generation"; version: 1; runtime_revision: string; parent: Hash | null; domains: Domain[] }
type Disk = ReturnType<typeof createDiskStore>

export function runGenesisGeneration(root: string, revision: string, args: string[]) {
  const [operation, requestPath, ...extra] = args
  const binding = operation === "generation-read" && extra.length === 1 && extra[0] === "--request-binding"
  if (!operation || !operations.includes(operation) || !requestPath || (extra.length && !binding)) {
    throw new Error("Usage: orchestra genesis generation-{status,stage,activate,read,rollback} <carrier> <request.json>")
  }
  const sidecar = nativeRoot(join(root, ".atlas"))
  if (decodeNativeUtf8(readNativeFile(sidecar, "genesis-generation", 64)) !== "orchestra-atlas-genesis-generation/v1\n") {
    throw new Error("Genesis generation requires a dedicated carrier with .atlas/genesis-generation")
  }
  const store = createDiskStore(nativeRoot(join(sidecar, "cas")))
  const path = resolve(requestPath)
  const requestBytes = readNativeFile(nativeRoot(dirname(path)), basename(path))
  const request = nativeRecord(JSON.parse(decodeNativeUtf8(requestBytes)), "generation request")
  const trusted = gitSidecarTrust(root)
  const active = () => {
    const state = readSidecarSet(sidecar, "projection", trusted)
    if (state.untrusted || state.unreadable || state.identity !== "current") throw new Error("Genesis carrier projection refused")
    return currentGeneration(store, state.projection?.current.values() ?? [], revision)
  }
  const current = active()
  if (operation === "generation-status") {
    nativeKeys(request, [], "generation status")
    return { kind: "status", generation: current }
  }
  const mounts = parseMounts(request.mounts, root)
  if (operation === "generation-stage") {
    nativeKeys(request, ["mounts", "selection"], "generation stage")
    const selection = parseSelection(request.selection, revision)
    requirePredecessor(selection.parent, current)
    const receipts = inspect(selection, mounts)
    requirePredecessor(current, active())
    return { kind: "staged", generation: nativePut(store, selection), current, scopes: receipts }
  }
  if (operation === "generation-read") {
    nativeKeys(request, ["mounts", ...(request.query === undefined ? [] : ["query"])], "generation read")
    if (!current) throw new Error("No active Genesis generation")
    const selection = readSelection(store, current, revision)
    if (request.query === undefined) {
      const scopes = inspect(selection, mounts)
      const response = { kind: "generation", generation: current, scopes }
      if (!binding) return response
      requirePredecessor(current, active())
      return { ...response, requestBinding: {
        schema: "atlas-generation-request-binding/v1",
        requestSha256: createHash("sha256").update(requestBytes).digest("hex"),
        mounts: scopes.map(({ scope }) => ({ ...mounts.get(scope)! })),
      } }
    }
    if (binding) throw new Error("Request binding requires a full generation read")
    const query = validateNativeReadQuery(request.query)
    if (query.historical) throw new Error("Genesis generation read requires a live query")
    checkMounts(selection, mounts)
    const domain = selection.domains.find((domain) => domain.scope === query.scope)
    if (!domain) throw new Error("Scope is outside the active Genesis generation")
    const donor = openDonor(domain, mounts.get(domain.scope)!)
    const read = donor.ownership.read(query)
    if (read.kind !== "ready" || read.manifest !== domain.manifest) throw new Error("Genesis read refused for " + domain.scope)
    return { kind: "generation-read", generation: current, scope: domain.scope, manifest: domain.manifest, read }
  }

  nativeKeys(request, ["mounts", "generation"], "generation transition")
  const requested = nativeDigest(request.generation, 64, "generation") as Hash
  const selection = readSelection(store, requested, revision)
  if (operation === "generation-activate") {
    if (current === requested) return { kind: "active", generation: current, reused: true, scopes: inspect(selection, mounts) }
    requirePredecessor(selection.parent, current)
    const receipts = inspect(selection, mounts)
    const receipt = emitSelection(root, store, current, requested, revision)
    return { kind: "active", generation: requested, previous: current, scopes: receipts, receipt }
  }

  if (!selection.parent) throw new Error("Genesis generation has no predecessor to restore")
  const restored = readSelection(store, selection.parent, revision)
  const rollback = { ...restored, parent: requested }
  const rolledBack = id(rollback)
  if (current === rolledBack) return { kind: "rolled-back", generation: current, restored: selection.parent, reused: true, scopes: inspect(rollback, mounts) }
  requirePredecessor(requested, current)
  const receipts = inspect(rollback, mounts)
  const receipt = emitSelection(root, store, current, nativePut(store, rollback), revision)
  return { kind: "rolled-back", generation: rolledBack, restored: selection.parent, previous: current, scopes: receipts, receipt }
}

function parseSelection(value: unknown, revision: string): Selection {
  const selection = nativeRecord(value, "generation selection")
  nativeKeys(selection, ["kind", "version", "runtime_revision", "parent", "domains"], "generation selection")
  if (selection.kind !== "genesis-root-generation" || selection.version !== 1 || selection.runtime_revision !== revision ||
      !Array.isArray(selection.domains) || selection.domains.length !== scopes.length) throw new Error("Invalid Genesis selection")
  if (selection.parent !== null) nativeDigest(selection.parent, 64, "generation parent")
  for (const [index, raw] of selection.domains.entries()) {
    const domain = nativeRecord(raw, "generation domain")
    nativeKeys(domain, ["scope", "manifest", "candidate"], "generation domain")
    if (domain.scope !== scopes[index]) throw new Error("Invalid Genesis scope set")
    nativeDigest(domain.manifest, 64, "domain manifest")
    nativeDigest(domain.candidate, 64, "domain candidate")
  }
  return selection as Selection
}

function parseMounts(value: unknown, root: string) {
  if (!Array.isArray(value) || value.length !== scopes.length) throw new Error("Five Genesis mounts required")
  const mounts = new Map<string, Domain & { root: string }>()
  const paths = new Set([root])
  for (const raw of value) {
    const mount = nativeRecord(raw, "generation mount")
    nativeKeys(mount, ["scope", "root", "manifest", "candidate"], "generation mount")
    const scope = nativeText(mount.scope, "mount scope")
    const path = nativeText(mount.root, "mount root")
    if (!isAbsolute(path)) throw new Error("Genesis mounts require absolute paths")
    const directory = nativeRoot(path)
    if (!scopes.includes(scope) || mounts.has(scope) || paths.has(directory)) throw new Error("Genesis mounts must be distinct")
    const manifest = nativeDigest(mount.manifest, 64, "mount manifest") as Hash
    const candidate = nativeDigest(mount.candidate, 64, "mount candidate")
    paths.add(directory)
    mounts.set(scope, { scope, root: directory, manifest, candidate })
  }
  return mounts
}

function checkMounts(selection: Selection, mounts: ReturnType<typeof parseMounts>) {
  for (const domain of selection.domains) {
    const mount = mounts.get(domain.scope)
    if (mount?.manifest !== domain.manifest || mount.candidate !== domain.candidate) {
      throw new Error("Genesis mount does not match selection for " + domain.scope)
    }
  }
}

function openDonor(domain: Domain, mount: Domain & { root: string }) {
  assertEvaluationComposition(mount.root)
  const trusted = gitSidecarTrust(mount.root)
  if (!trusted()) throw new Error("Genesis donor provenance refused for " + domain.scope)
  const disk = createDiskStore(nativeRoot(join(mount.root, ".atlas", "cas")), undefined, trusted)
  const manifest = disk.get(domain.manifest)
  if (!isOwnershipManifest(manifest) || id(manifest) !== domain.manifest || manifest.scope !== domain.scope) {
    throw new Error("Genesis manifest unreadable for " + domain.scope)
  }
  assertCandidate(disk, domain, manifest)
  // Read through the same native ownership gate without composing a runtime that can replay the donor's log.
  const observed = new Map<string, string | undefined>()
  const ownership = createOwnershipAccess({
    access: { store: disk, refusal: undefined, reverified: undefined },
    current: (key) => {
      if (!observed.has(key)) observed.set(key, ownershipInput(mount.root, key))
      return observed.get(key)
    },
  })
  const index = ownership.index(domain.scope, "entry")
  if (index.kind !== "index" || index.manifest !== domain.manifest) throw new Error("Genesis donor unavailable for " + domain.scope)
  return { ownership, index, manifest }
}

function assertCandidate(disk: Disk, domain: Domain, manifest: OwnershipManifest) {
  const candidate = nativeRecord(disk.get(domain.candidate as Hash), "Genesis candidate for " + domain.scope)
  if (candidate.kind !== "genesis-native-candidate" || candidate.version !== 1 || candidate.scope !== domain.scope ||
      !Array.isArray(candidate.entries) || candidate.entries.length !== manifest.entries.length ||
      id(candidate.roots) !== id(manifest.roots)) throw new Error("Genesis candidate does not match " + domain.scope)
  const entries = new Map(candidate.entries.map((value: unknown) => {
    const entry = nativeRecord(value, "candidate artifact")
    return [nativeText(entry.key, "candidate artifact key"), entry] as const
  }))
  for (const row of manifest.entries) {
    const entry = entries.get(row.key)
    const artifact = disk.get(row.artifact)
    if (!entry || !isOwnershipArtifact(artifact) || artifact.key !== row.key) throw new Error("Genesis artifact mismatch: " + row.key)
    const { receipt: receiptHash, ...artifactIdentity } = artifact
    const receipt = disk.get(receiptHash)
    if (id(artifactIdentity) !== id(entry.artifact) || !isOwnershipReceipt(receipt) ||
        receipt.contract !== candidate.contract || id(receipt.inputs) !== id(entry.inputs) ||
        id(receipt.dependencies) !== id(entry.dependencies) || !receipt.reviews.some((hash) => {
          const review = disk.get(hash)
          // The native publisher records the candidate binding in the review's provenance.
          return isOwnershipReview(review) && review.verdict === "pass" &&
            review.contract === candidate.contract && review.inputs === entry.inputs_id &&
            review.result === artifact.result && review.provenance.includes(`; candidate ${domain.candidate}; preserved approval `)
        })) throw new Error("Genesis candidate binding mismatch: " + row.key)
  }
}

function inspect(selection: Selection, mounts: ReturnType<typeof parseMounts>) {
  checkMounts(selection, mounts)
  return selection.domains.map((domain) => {
    const mount = mounts.get(domain.scope)!
    const donor = openDonor(domain, mount)
    for (const entry of donor.manifest.entries) {
      const read = donor.ownership.read({ scope: domain.scope, key: entry.key, maxBytes: Number.MAX_SAFE_INTEGER })
      if (read.kind !== "ready" || read.manifest !== domain.manifest) throw new Error("Genesis artifact unavailable: " + domain.scope + "/" + entry.key)
    }
    return { scope: domain.scope, manifest: domain.manifest, entry: donor.index.key, result: donor.index.result, artifacts: donor.manifest.entries.length }
  })
}

function readSelection(store: Disk, generation: Hash, revision: string) {
  const selection = parseSelection(store.get(generation), revision)
  if (id(selection) !== generation) throw new Error("Genesis selection digest mismatch")
  return selection
}

function currentGeneration(store: Disk, rows: Iterable<CurrentNode>, revision: string) {
  const current = Array.from(rows).filter((row) => row.scope === scope && row.slot === "ownership")
  if (!current.length) return null
  if (current.length !== 1) throw new Error("Ambiguous Genesis carrier")
  const row = current[0]!
  const claims = prepareClaimReceipts(store, row)
  if ("rejected" in claims) throw new Error(claims.rejected)
  const fact = claims.claims.find((entry) => id(entry.fact) === row.contentHash)?.fact
  if (fact?.kind !== "advisory" || isRetired(fact) || !fact.claimNorm.startsWith(prefix) || fact.scope !== scope ||
      fact.predicateSlot !== "ownership" || fact.tier !== row.tier || row.claims.length !== 1) {
    throw new Error("Invalid Genesis carrier claim")
  }
  const generation = nativeDigest(fact.claimNorm.slice(prefix.length), 64, "active generation") as Hash
  readSelection(store, generation, revision)
  return generation
}

function requirePredecessor(expected: Hash | null, observed: Hash | null) {
  if (expected !== observed) throw new Error("Genesis generation predecessor mismatch")
}

function emitSelection(root: string, store: Disk, predecessor: Hash | null, generation: Hash, revision: string) {
  const runtime = composeRuntime(root)
  if (runtime.readRefusal !== undefined) throw new Error("Genesis carrier provenance refused")
  const axes = deriveGroundingAxes(walkFileTree(root), readScipOrEmpty(join(root, ".atlas/index.scip"))).axes
  const fact: GroundedFact = {
    kind: "advisory", id: asNodeKey(generation), tier: "T2", scope, claimNorm: prefix + generation, predicateSlot: "ownership",
    grounding: { entries: [{ anchor: { kind: "repo", qualifiedPath: axes.spatial.key, subtreeHash: axes.spatial.subtreeHash }, path: "." }] },
    freshness: "FRESH", claims: [], authoring: "ADVISORY",
  }
  const at = id({ kind: "genesis-root-activation", generation })
  if (!runtime.check(fact, at).wouldEmit) throw new Error("Genesis generation preflight refused")
  const published = generationFence.run(
    (projection) => currentGeneration(store, projection.current.values(), revision) === predecessor,
    () => runtime.handler.handle("atlas-emit", { node: fact, at, replace: true }),
  )
  if (!published.ok) throw new Error("Genesis governed publication refused")
  const receipt = nativeRecord(published.data, "Genesis generation publication")
  if (receipt.emitted !== true) throw new Error("Genesis governed publication refused: " + String(receipt.rejected))
  if (currentGeneration(store, store.loadProjection()?.current.values() ?? [], revision) !== generation) {
    throw new Error("Genesis generation changed before readback")
  }
  return receipt
}
