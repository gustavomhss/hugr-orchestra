import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { join } from "node:path"
import { asNodeKey, id } from "../packages/kernel/src/index.ts"
import { composeRuntime } from "../packages/adapter-io/src/compose.ts"
import { createDiskStore } from "../packages/adapter-io/src/store.ts"
import { deriveGroundingAxes } from "../packages/adapter-io/src/grounding-computer.ts"
import { walkFileTree } from "../packages/adapter-io/src/fs.ts"
import { readScipOrEmpty } from "../packages/adapter-io/src/scip.ts"
import { prepareClaimReceipts } from "../packages/adapter-io/src/claim-receipt.ts"
import { ownershipClaim } from "../packages/adapter-io/src/ownership-access.ts"
import { nativeCasDirectory, nativePut, nativeRoot } from "../packages/adapter-io/src/genesis-native-io.ts"
import { nativeDigest, nativeKeys, nativeRecord, nativeText } from "../packages/adapter-io/src/genesis-native-format.ts"
import type { GroundedFact, OwnershipManifest } from "../packages/knowledge/src/index.ts"
import type { Hash } from "../packages/contracts/src/index.ts"

const scope = "genesis-root"
const prefix = "Genesis ROOT generation "
const scopeIds = ["orchestra.s1", "orchestra.interfaces", "orchestra.s3.agents", "atlas-continuity-rag-genesis", "s5-isolated-20261129"]
const sizes = [69, 13, 11, 15, 82]
const runtimeRevision = "34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
type Domain = { scope: string; manifest: Hash; candidate: string }
type Selection = { kind: "genesis-root-generation"; version: 1; runtime_revision: string; parent: Hash | null; domains: Domain[] }
type Mount = Domain & { root: string }
type DonorJob = { args: string[]; check: "index" | "carrier"; selection: Selection; index: number }
const job = workerData as DonorJob | undefined
const [mode, path, mountsFile, value, optionalKey] = job?.args ?? process.argv.slice(2)
if (!path || !mountsFile || !["stage","activate","read","historical","status"].includes(mode ?? "")) throw new Error("genesis-root arguments")
const root = nativeRoot(path)
if ((await Bun.file(join(root,"ROOT.md")).text()).trim() !== "Genesis ROOT isolated activation") throw new Error("root isolation marker required")
const runtime = composeRuntime(root)
if (runtime.readRefusal !== undefined) throw new Error("root read provenance refused")
const store = createDiskStore(nativeCasDirectory(root))
const mounts = await Bun.file(mountsFile).json() as Mount[]
if (!Array.isArray(mounts) || mounts.length !== 5 || new Set(mounts.map(mount => nativeRoot(mount.root))).size !== 5 ||
    mounts.some((mount,index) => mount.scope !== scopeIds[index] || nativeRoot(mount.root) === root)) throw new Error("five isolated domain mounts required")
const domainRuntimes = new Map<string, ReturnType<typeof composeRuntime>>()

function parse(value: unknown): Selection {
  const object = nativeRecord(value,"root selection")
  nativeKeys(object,["kind","version","runtime_revision","parent","domains"],"root selection")
  if (object.kind !== "genesis-root-generation" || object.version !== 1 || object.runtime_revision !== runtimeRevision ||
      !Array.isArray(object.domains) || object.domains.length !== scopeIds.length) throw new Error("root generation shape")
  if (object.parent !== null) nativeDigest(object.parent,64,"root parent")
  for (const [index, value] of object.domains.entries()) {
    const domain = nativeRecord(value,"root domain")
    nativeKeys(domain,["scope","manifest","candidate"],"root domain")
    if (domain.scope !== scopeIds[index]) throw new Error("root scope set")
    nativeDigest(domain.manifest,64,"domain manifest")
    nativeDigest(domain.candidate,64,"domain candidate")
  }
  return object as Selection
}

function carrier(historical?: Hash) {
  const projection = store.loadProjection()
  const rows = [...(projection?.current.values() ?? [])].filter(row => row.scope === scope && row.slot === "ownership")
  if (rows.length === 0) return { generation: null }
  if (rows.length !== 1) throw new Error("root selection ambiguous")
  const prepared = prepareClaimReceipts(store, rows[0]!)
  if ("rejected" in prepared) throw new Error(prepared.rejected)
  const fact = historical
    ? prepared.claims.find(entry => entry.fact.kind === "advisory" && entry.fact.claimNorm === prefix + historical)?.fact
    : prepared.claims.find(entry => id(entry.fact) === rows[0]!.contentHash)?.fact
  if (fact?.kind !== "advisory" || fact.scope !== scope || !fact.claimNorm.startsWith(prefix)) throw new Error("root generation not published")
  const generation = fact.claimNorm.slice(prefix.length) as Hash
  nativeDigest(generation,64,"root generation")
  return { generation }
}

function donor(selection: Domain) {
  const mount = mounts.find(mount => mount.scope === selection.scope && mount.manifest === selection.manifest && mount.candidate === selection.candidate)
  if (!mount) throw new Error("root donor pin unavailable")
  const existing = domainRuntimes.get(mount.root)
  if (existing) return existing
  const instance = composeRuntime(nativeRoot(mount.root))
  if (instance.readRefusal !== undefined) throw new Error("root donor provenance refused")
  domainRuntimes.set(mount.root,instance)
  return instance
}

function availableDonor(domain: Domain, index: number) {
  const mounted = mounts[index]!
  const native = donor(domain)
  const selected = native.ownership.index(domain.scope,"entry")
  if (selected.kind !== "index" || selected.manifest !== domain.manifest) throw new Error("root donor not current: "+domain.scope)
  const manifest = createDiskStore(nativeCasDirectory(nativeRoot(mounted.root))).get(domain.manifest) as OwnershipManifest | undefined
  if (manifest?.kind !== "ownership-manifest" || manifest.scope !== domain.scope || id(manifest) !== domain.manifest ||
      manifest.entries.length !== sizes[index]) throw new Error("root donor manifest unreadable: "+domain.scope)
  return { scope: domain.scope, manifest: domain.manifest, roots: Object.keys(manifest.roots).length, artifacts: manifest.entries.length, entry: selected.key }
}

// Stage and read use the live native indexes. The activation itself only needs to
// prove that the same scoped publications and content-addressed manifests remain selected.
function publishedDonor(domain: Domain, index: number) {
  donor(domain)
  const mount = mounts[index]!
  const authority = createDiskStore(nativeCasDirectory(nativeRoot(mount.root)))
  const projection = authority.loadProjection()
  const claim = ownershipClaim(domain.scope)
  const rows = [...(projection?.current.values() ?? [])].filter(row => row.scope === domain.scope && row.slot === "ownership" && row.claims.includes(claim))
  const current = rows.flatMap(row => {
    const prepared = prepareClaimReceipts(authority,row)
    if ("rejected" in prepared) throw new Error(prepared.rejected)
    return prepared.claims.flatMap(({fact}) => fact.kind === "advisory" && fact.claimNorm === claim && fact.scope === domain.scope && typeof fact.ownership === "string" ? [fact.ownership] : [])
  })
  if (current.length !== 1 || current[0] !== domain.manifest) throw new Error("root donor selection changed: "+domain.scope)
  const manifest = authority.get(domain.manifest) as OwnershipManifest | undefined
  if (manifest?.kind !== "ownership-manifest" || manifest.scope !== domain.scope || id(manifest) !== domain.manifest ||
      manifest.entries.length !== sizes[index]) throw new Error("root donor manifest unreadable: "+domain.scope)
  return {scope:domain.scope,manifest:domain.manifest,artifacts:manifest.entries.length}
}

type DonorResult = ReturnType<typeof availableDonor> | ReturnType<typeof publishedDonor>

function verifyDonor(selection: Selection, index: number, check: DonorJob["check"]): Promise<DonorResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(import.meta.path, {workerData: {args: process.argv.slice(2), selection, index, check} satisfies DonorJob})
    worker.once("message", value => {
      resolve(value as DonorResult)
      void worker.terminate()
    })
    worker.once("error", reject)
    worker.once("exit", code => reject(new Error("root donor worker exited before validation: " + code)))
  })
}

async function verifyFive(selection: Selection, check: DonorJob["check"]) {
  const inflight = new Map<number, DonorResult>()
  await Promise.all([[0], [4, 3], [1, 2]].map(async lane => {
    for (const index of lane) {
      const observed = await verifyDonor(selection, index, check)
      inflight.set(index, observed)
      console.error(JSON.stringify({check, scope: observed.scope, manifest: observed.manifest}))
    }
  }))
  if (inflight.size !== scopeIds.length) throw new Error("five domain validations required")
  return scopeIds.map((_, index) => inflight.get(index)!)
}

if (!isMainThread && job && parentPort) {
  const domain = job.selection.domains[job.index]
  if (!domain) throw new Error("root donor worker requires a known scope")
  parentPort.postMessage(job.check === "index" ? availableDonor(domain, job.index) : publishedDonor(domain, job.index))
  process.exit(0)
}

function requireSelection(generation: Hash) {
  nativeDigest(generation,64,"root generation")
  const object = parse(store.get(generation))
  if (id(object) !== generation) throw new Error("root generation digest mismatch")
  return object
}

if (mode === "stage") {
  const selection = parse(await Bun.file(nativeText(value,"root selection path")).json())
  if (selection.parent !== carrier().generation) throw new Error("root generation predecessor mismatch")
  const scopes = await verifyFive(selection, "index")
  if (selection.parent !== carrier().generation) throw new Error("root generation predecessor mismatch")
  const generation = nativePut(store,selection)
  console.log(JSON.stringify({ kind:"staged",generation,scopes,current:carrier().generation }))
} else if (mode === "activate") {
  const generation = nativeDigest(value,64,"root generation") as Hash
  const selection = requireSelection(generation)
  const current = carrier().generation
  if (current === generation) {
    console.log(JSON.stringify({ kind:"active",generation,reused:true,scopes:await verifyFive(selection, "carrier") }))
  } else {
    if (current !== selection.parent) throw new Error("root generation predecessor mismatch")
    const scopes = await verifyFive(selection, "carrier")
    if (carrier().generation !== current) throw new Error("root generation predecessor mismatch")
    const axes = deriveGroundingAxes(walkFileTree(root),readScipOrEmpty(join(root,".atlas/index.scip"))).axes
    const fact: GroundedFact = {
      kind:"advisory",id:asNodeKey(String(generation)),tier:"T2",scope,claimNorm:prefix+generation,predicateSlot:"ownership",
      grounding:{entries:[{anchor:{kind:"repo",qualifiedPath:axes.spatial.key,subtreeHash:axes.spatial.subtreeHash},path:"."}]},
      freshness:"FRESH",claims:[],authoring:"ADVISORY",
    }
    const at = id({kind:"genesis-root-activation",generation})
    const checked = runtime.check(fact,at)
    if (!checked.wouldEmit) throw new Error("root preflight refused")
    const published = runtime.handler.handle("atlas-emit",{node:fact,at})
    if (!published.ok) throw new Error("root governed activation refused")
    const receipt = nativeRecord(published.data,"root emit receipt")
    if (receipt.emitted !== true || carrier().generation !== generation) throw new Error("root active generation did not read back")
    console.log(JSON.stringify({kind:"active",generation,reused:false,scopes,receipt,check:checked.wouldEmit}))
  }
} else if (mode === "status") {
  const pointer = carrier()
  console.log(JSON.stringify({kind:pointer.generation ? "active" : "hold",...pointer}))
} else {
  const historical = mode === "historical"
  const pointer = carrier(historical ? nativeDigest(value,64,"historical generation") as Hash : undefined)
  if (pointer.generation === null) throw new Error("root generation not published")
  const selection = requireSelection(pointer.generation)
  if ((historical ? optionalKey : value) === "all") {
    console.log(JSON.stringify({ generation:pointer.generation,historical,scopes:await verifyFive(selection, "index") }))
    process.exit(0)
  }
  const domain = selection.domains.find(domain => domain.scope === (historical ? optionalKey : value))
  if (!domain) throw new Error("root domain not selected")
  const observation = donor(domain).ownership.index(domain.scope,"entry")
  if (observation.kind !== "index" || observation.manifest !== domain.manifest) throw new Error("root donor not current")
  console.log(JSON.stringify({generation:pointer.generation,historical,scope:domain.scope,manifest:domain.manifest,entry:observation.key,result:observation.result}))
}
