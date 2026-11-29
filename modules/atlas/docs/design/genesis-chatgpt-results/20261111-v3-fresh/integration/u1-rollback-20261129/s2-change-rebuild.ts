import { isDeepStrictEqual } from "node:util"
import { join } from "node:path"
import { asNodeKey, id } from "@atlas/kernel"
import type { Hash } from "@atlas/contracts"
import { isOwnershipArtifact, isOwnershipBody, isOwnershipManifest, isOwnershipReceipt, isOwnershipResult } from "../packages/knowledge/src/ownership/shape.js"
import type { GroundedFact, OwnershipBody, OwnershipArtifact, OwnershipReceipt, OwnershipResult } from "@atlas/knowledge"
import { composeRuntime } from "../packages/adapter-io/src/compose.js"
import { walkFileTree } from "../packages/adapter-io/src/fs.js"
import { validateNativeBinding } from "../packages/adapter-io/src/genesis-native-binding.js"
import { nativeReferencePath, nativeRecord } from "../packages/adapter-io/src/genesis-native-format.js"
import { nativeBody, nativeCasDirectory, nativePut, nativeRoot, nativeSha256, readNativeFile, decodeNativeUtf8 } from "../packages/adapter-io/src/genesis-native-io.js"
import { prepareNativePackage } from "../packages/adapter-io/src/genesis-native.js"
import type { PreparedNativePackage } from "../packages/adapter-io/src/genesis-native.js"
import { deriveGroundingAxes } from "../packages/adapter-io/src/grounding-computer.js"
import { ownershipClaim } from "../packages/adapter-io/src/ownership-access.js"
import { observeOwnershipInput, ownershipInputMaxBytes } from "../packages/adapter-io/src/ownership-input.js"
import { rebuildOwnershipUpdate } from "../packages/adapter-io/src/ownership-rebuild.js"
import { readScipOrEmpty } from "../packages/adapter-io/src/scip.js"
import { createDiskStore } from "../packages/adapter-io/src/store.js"

const scope = "orchestra.interfaces"
const baselineRef = "96f735525c18d4d77f43af003cd9f9bbbc2766f3ee78b147bf2fecd422e9cdd2" as Hash
const source = "file:apps/desktop/src/main/owned-serve.ts"
const changedBodies = ["s2.l1.desktop-web", "s2.l2.desktop-web", "s2.l3.desktop-web"]
const affected = ["s2.l1.desktop-web","s2.l2.desktop-web","s2.l3.app-session","s2.l3.design-tui","s2.l3.desktop-web","s2.l4.app-session","s2.l4.design-tui","s2.l4.desktop-web","s2.l4.entry"]
const [corpus, preparedFile, approvalPath] = process.argv.slice(2)
if (!corpus || !preparedFile || !approvalPath) throw new Error("corpus, prepared target and exact approval path required")
const root = nativeRoot(corpus)
const prepared = await Bun.file(preparedFile).json() as PreparedNativePackage
const fresh = prepareNativePackage(root, prepared.candidate.transport.path)
if (!isDeepStrictEqual(prepared, fresh) || fresh.candidate.scope !== scope) throw new Error("S2 target drift")
const store = createDiskStore(nativeCasDirectory(root))
const baseline = store.get(baselineRef)
if (!isOwnershipManifest(baseline) || baseline.scope !== scope || baseline.entries.length !== 13)
  throw new Error("S2 original Atlas manifest missing")
const runtime = composeRuntime(root)
const stale = runtime.ownership.read({scope, key:"s2.l1.desktop-web", maxBytes:120_000})
if (stale.kind !== "hold" || stale.reason !== "ownership-input-changed" || !stale.evidence.includes(source))
  throw new Error("The old S2 read did not refuse the actual U1 drift")
const previous = runtime.ownership.read({scope, key:"s2.l1.desktop-web", historical:true, maxBytes:120_000})
if (previous.kind !== "ready" || previous.manifest !== baselineRef || !previous.historical || !previous.body.includes("120-second ceiling"))
  throw new Error("Historical S2 baseline not retained")

const approvalBytes = readNativeFile(root, approvalPath)
const binding = validateNativeBinding(JSON.parse(decodeNativeUtf8(approvalBytes)),fresh)
const approvalRef = nativeBody(store,approvalBytes)
const target = fresh.candidate
const entries = new Map(target.entries.map(entry => [entry.key, entry]))
const reviews = new Map(target.entries.map(entry => [entry.key, [] as Hash[]]))
for (const decision of binding.decisions) {
  const request = readNativeFile(root,nativeReferencePath(decision.request_ref))
  const response = readNativeFile(root,nativeReferencePath(decision.response_ref))
  if (nativeSha256(request)!==decision.request_ref.sha256 || nativeSha256(response)!==decision.response_ref.sha256)
    throw new Error("S2 review evidence drift")
  const raw = nativeRecord(JSON.parse(decodeNativeUtf8(response)),"S2 review response")
  if (!Array.isArray(raw.decisions) || raw.decisions.length !== 1) throw new Error("Expected one reviewed donor")
  const verdict = nativeRecord(raw.decisions[0],"S2 verdict")
  if (verdict.candidate_id !== fresh.candidate_id || verdict.semantic_delta_verdict !== "PASS" ||
      !Array.isArray(verdict.semantic_entries) || verdict.semantic_entries.length !== changedBodies.length)
    throw new Error("Exact semantic evidence for changed S2 bodies missing")
  const actual = new Set(verdict.semantic_entries.map(value => {
    const row = nativeRecord(value,"S2 semantic verdict")
    if (typeof row.key !== "string" || !changedBodies.includes(row.key) || row.verdict!=="PASS" || row.result!==entries.get(row.key)?.artifact.result)
      throw new Error("S2 semantic verdict mismatch")
    return row.key
  }))
  if (actual.size!==changedBodies.length) throw new Error("Duplicate S2 semantic verdict")
  const requestRef = nativeBody(store,request)
  const responseRef = nativeBody(store,response)
  for (const entry of target.entries) {
    reviews.get(entry.key)!.push(nativePut(store,{
      kind:"ownership-review",version:1,reviewer:decision.reviewer,contract:target.contract,inputs:entry.inputs_id,
      result:entry.artifact.result,criteria:target.criteria,verdict:"pass",
      provenance:`Exact reviewed S2 U1 runtime binding ${decision.decision_id}; candidate ${fresh.candidate_id}; approval ${approvalRef}; request ${requestRef}; response ${responseRef}.`,
    }))
  }
}

function load<T>(ref: Hash, valid: (value: unknown) => value is T): T {
  const value=store.get(ref)
  if (!valid(value) || id(value)!==ref) throw new Error("S2 CAS object mismatch: "+ref)
  return value
}

function body(ref: Hash): OwnershipBody { return load(ref,isOwnershipBody) }
function result(ref: Hash): OwnershipResult { return load(ref,isOwnershipResult) }
function artifact(ref: Hash): OwnershipArtifact { return load(ref,isOwnershipArtifact) }
function receipt(ref: Hash): OwnershipReceipt { return load(ref,isOwnershipReceipt) }

const specs = JSON.parse(decodeNativeUtf8(readNativeFile(root,target.transport.path)))
const recipes = new Map(target.entries.map(entry => {
  const spec = specs.artifacts.find((value: { key:string }) => value.key===entry.key)
  const recipeInputKey="file:"+nativeReferencePath(spec.recipe_ref)
  const recipeVersion=entry.inputs.find(input => input.key===recipeInputKey)?.version
  if (!recipeVersion || entry.inputs.some(input=>!input.key.startsWith("file:"))) throw new Error("S2 recipe not bound")
  const accepted=result(entry.artifact.result)
  const acceptedBody=decodeNativeUtf8(Uint8Array.from(body(accepted.body).bytes))
  return [entry.key,{
    key:entry.key,recipeInputKey,recipeVersion,declaredInputs:entry.inputs.map(input=>input.key),
    required:entry.dependencies.map(dependency=>dependency.key),
    run: (input: import("../packages/adapter-io/src/ownership-rebuild.js").OwnershipRecipeInput) => {
      for(const expected of entry.inputs){
        const observation=input.captured.get(expected.key)
        const bytes=input.bytes.get(expected.key)
        if(observation?.kind!=="present" || observation.version!==expected.version || !bytes ||
           String(id({kind:"ownership-source",version:1,bytes:Array.from(bytes)}))!==expected.version) throw new Error("S2 recipe input drift")
      }
      if (!isDeepStrictEqual([...input.dependencies].map(([key,result])=>({key,result})),entry.dependencies))
        throw new Error("S2 recipe dependency drift")
      return {body:acceptedBody,authorityBasis:accepted.authority.basis,validity:accepted.validity,gaps:accepted.gaps,evidence:accepted.evidence}
    },
  }]
}))
const rebuilt=rebuildOwnershipUpdate({
  store,manifest:baselineRef,scope,contract:target.contract,recipes,
  observe:key=>observeOwnershipInput(root,key),
  readCapturedBytes:key=>readNativeFile(root,key.slice(5),ownershipInputMaxBytes),
  listMembers:()=>{throw new Error("S2 U1 uses file inputs only")},
  evaluate:input=>{
    const expected=entries.get(input.key)
    if (input.scope===scope && expected?.artifact.result===input.result &&
       expected.inputs_id===id({inputs:input.inputs,dependencies:input.dependencies}) &&
       isDeepStrictEqual(expected.inputs,input.inputs) && isDeepStrictEqual(expected.dependencies,input.dependencies))
      return {kind:"ready",reviews:reviews.get(input.key)!}
    return {kind:"hold",reason:"ownership-review",evidence:[input.key,"s2-exact-target-mismatch"]}
  },
})
if (rebuilt.kind!=="candidate" || !isDeepStrictEqual([...rebuilt.affected].sort(),affected) ||
    !isDeepStrictEqual([...rebuilt.calls].sort(),affected)) throw new Error("S2 changed rebuild failed: "+JSON.stringify(rebuilt))
const after=load(rebuilt.manifest,isOwnershipManifest)
const untouched:string[]=[]
const changed:string[]=[]
for (const row of after.entries) {
  const prior=baseline.entries.find(e=>e.key===row.key)
  const expected=entries.get(row.key)
  if (!prior || !expected) throw new Error("S2 rebuild lost an entry")
  const afterArtifact=artifact(row.artifact)
  const afterReceipt=receipt(afterArtifact.receipt)
  if (afterArtifact.result!==expected.artifact.result || !isDeepStrictEqual(afterReceipt.inputs,expected.inputs) ||
      !isDeepStrictEqual(afterReceipt.dependencies,expected.dependencies)) throw new Error("S2 rebuilt vector differs from reviewed target")
  if (prior.artifact===row.artifact) untouched.push(row.key)
  if (artifact(prior.artifact).result!==afterArtifact.result) changed.push(row.key)
}
if (untouched.length!==4 || !isDeepStrictEqual(changed,changedBodies)) throw new Error("S2 rebuild changed the wrong dependencies")

const axes=deriveGroundingAxes(walkFileTree(root),readScipOrEmpty(join(root,".atlas/index.scip"))).axes
const fact:GroundedFact={
  kind:"advisory",id:asNodeKey(String(id({ownership:rebuilt.manifest}))),tier:"T2",scope,
  claimNorm:ownershipClaim(scope),predicateSlot:"ownership",ownership:rebuilt.manifest,
  grounding:{entries:[{anchor:{kind:"repo",qualifiedPath:axes.spatial.key,subtreeHash:axes.spatial.subtreeHash},path:"."}]},
  freshness:"FRESH",claims:[],authoring:"ADVISORY",
}
const at=id({kind:"genesis-root-s2-u1-activation",candidate:fresh.candidate_id})
const check=runtime.check(fact,at)
if (!check.wouldEmit) throw new Error("S2 governed preflight refused: "+JSON.stringify(check))
const emitted=runtime.handler.handle("atlas-emit",{node:fact,at,replace:true})
if (!emitted.ok || nativeRecord(emitted.data,"S2 emit").emitted!==true) throw new Error("S2 governed publication refused")
const reopened=composeRuntime(root)
const readback=target.entries.map(entry=>{
  const read=reopened.ownership.read({scope,key:entry.key,maxBytes:120_000})
  if (read.kind!=="ready" || read.manifest!==rebuilt.manifest || read.result!==entry.artifact.result || read.historical)
    throw new Error("S2 governed readback did not verify: "+entry.key)
  return {key:entry.key,result:read.result,receipt:read.receipt,body_sha256:nativeSha256(new TextEncoder().encode(read.body))}
})
console.log(JSON.stringify({
  state:"PASS_S2_ORDINARY_U1_CHANGED_REBUILD",candidate_id:fresh.candidate_id,baseline:baselineRef,manifest:rebuilt.manifest,
  stale_read:stale,historical_timeout_seconds:120,current_timeout_seconds:150,rebuilt:rebuilt.calls,preserved_artifacts:untouched,changed_bodies:changed,
  governed_preflight:true,emission:emitted.data,readback,
}))
