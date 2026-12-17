import { createHash } from "node:crypto"
import { id } from "@atlas/kernel"
import type { readGenesisKnowledge } from "./genesis-knowledge.js"
export const sourcePath = "apps/cli/src/commands/handlers/genesis-refresh.ts"
export const sourceKey = "s5.operational.l2-cli"
type Ref = Pick<Awaited<ReturnType<typeof readGenesisKnowledge>>[number], "scope"|"key"|"manifest"|"artifact"|"receipt"|"result">
const h64 = /^[0-9a-f]{64}$/
const h40 = /^[0-9a-f]{40}$/
function fail(): never { throw Error("Unverified Genesis review candidate") }
const object = (v: unknown) => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : fail()
const array = (v: unknown): unknown[] => Array.isArray(v) ? v : fail()
export async function checkCandidate(generation:string, refs:readonly Ref[], readCas:(hash:string)=>Promise<unknown>, source:{head:string;blob:string;bytes:Uint8Array}) {
  if (!h64.test(generation) || !h40.test(source.head) || !h40.test(source.blob)) fail()
  const bytes = Uint8Array.from(source.bytes)
  const blob = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex")
  if (blob !== source.blob) fail()
  const inputVersion = id({kind:"ownership-source", version:1, bytes:Array.from(bytes)})
  const matches = refs.filter(r=>r.key===sourceKey)
  if (matches.length!==1) fail()
  const ref=matches[0]!
  async function read(hash:unknown,kind:string) {
    if (typeof hash!=="string" || !h64.test(hash)) return fail()
    const o=object(await readCas(hash))
    if (o.kind!==kind || o.version!==1 || id(o as Parameters<typeof id>[0])!==hash) fail()
    return o
  }
  const manifest=await read(ref.manifest,"ownership-manifest")
  const entries=array(manifest.entries).map(object).filter(e=>e.key===ref.key)
  if(manifest.scope!==ref.scope || entries.length!==1 || entries[0]!.artifact!==ref.artifact) fail()
  const artifact=await read(ref.artifact,"ownership-artifact")
  if(artifact.key!==ref.key || artifact.scope!==ref.scope || artifact.result!==ref.result || artifact.receipt!==ref.receipt) fail()
  const result=await read(ref.result,"ownership-result")
  if(result.validity!=="supported") fail()
  const receipt=await read(ref.receipt,"ownership-receipt")
  const inputs=array(receipt.inputs)
  const found=inputs.map(object).filter(i=>i.key===`file:${sourcePath}`)
  if(found.length!==1 || found[0]!.version!==inputVersion) fail()
  const dependencies=array(receipt.dependencies)
  const inputsDigest=id({inputs,dependencies} as Parameters<typeof id>[0])
  const contract=typeof receipt.contract==="string"?receipt.contract:fail()
  await read(contract,"ownership-contract")
  const reviews=array(receipt.reviews).map(h=>typeof h==="string"?h:fail())
  if(reviews.length<2 || new Set(reviews).size!==reviews.length) fail()
  const identities=new Set<string>()
  for(const hash of reviews) {
    const r=await read(hash,"ownership-review")
    if(r.verdict!=="pass" || r.result!==ref.result || r.inputs!==inputsDigest || r.contract!==contract || typeof r.reviewer!=="string") return fail()
    const reviewer=r.reviewer.trim().normalize("NFC")
    if(!reviewer || identities.has(reviewer)) fail()
    identities.add(reviewer)
  }
  return {generation,scope:ref.scope,key:ref.key,manifest:ref.manifest,artifact:ref.artifact,result:ref.result,receipt:ref.receipt,reviews,contract,inputsDigest,head:source.head,path:sourcePath,blob,inputVersion}
}
