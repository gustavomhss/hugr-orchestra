import { createHash } from "node:crypto"
import { id } from "@atlas/kernel"
import { expect, test } from "vitest"
import { sourceKey as key, sourcePath as path, checkCandidate } from "../src/genesis-own-check.js"
const scope="synthetic"
const generation="f".repeat(64)
const blobId=(b:Uint8Array)=>createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex")
function fixture(opt:{sameReviewer?:boolean;wrongBinding?:boolean;duplicateInput?:boolean}={}) {
  const objects=new Map<string,unknown>()
  const put=(v:Parameters<typeof id>[0])=>{const h=id(v);objects.set(h,v);return h}
  const bytes=new TextEncoder().encode("synthetic source")
  const source={head:"a".repeat(40),blob:blobId(bytes),bytes}
  const entry={key:`file:${path}`,version:id({kind:"ownership-source",version:1,bytes:Array.from(bytes)})}
  const inputs=opt.duplicateInput?[entry,entry]:[entry],dependencies:string[]=[]
  const contract=put({kind:"ownership-contract",version:1,criteria:[]})
  const result=put({kind:"ownership-result",version:1,validity:"supported",evidence:["DO-NOT-EMIT"],body:"b".repeat(64)})
  const review=(i:number)=>put({kind:"ownership-review",version:1,reviewer:i===1&&!opt.sameReviewer?"r-b":"r-a",contract,result,verdict:"pass",inputs:opt.wrongBinding&&i===1?"c".repeat(64):id({inputs,dependencies}),provenance:`DO-NOT-EMIT-${i}`})
  const receipt=put({kind:"ownership-receipt",version:1,contract,inputs,dependencies,reviews:[review(0),review(1)]})
  const artifact=put({kind:"ownership-artifact",version:1,scope,key,result,receipt})
  const manifest=put({kind:"ownership-manifest",version:1,scope,entries:[{key,artifact}]})
  return {source,refs:[{scope,key,manifest,artifact,result,receipt}],read:async(h:string)=>objects.get(h)}
}
test("reviews a committed input without publishing private text",async()=>{
  const {source,refs,read}=fixture()
  const value=await checkCandidate(generation,refs,read,source)
  expect(value).toMatchObject({generation,blob:source.blob,result:refs[0]!.result})
  expect(JSON.stringify(value)).not.toContain("DO-NOT-EMIT")
})
test.each([["same reviewer",{sameReviewer:true}],["wrong binding",{wrongBinding:true}],["duplicate input",{duplicateInput:true}]] as const)("rejects malformed receipt: %s",async (_id,opt)=>{
  const {source,refs,read}=fixture(opt)
  await expect(checkCandidate(generation,refs,read,source)).rejects.toThrow("Unverified")
})
test("rejects drift and ambiguous refs",async()=>{
  const {source,refs,read}=fixture(),bytes=new TextEncoder().encode("changed")
  await expect(checkCandidate(generation,refs,read,{...source,blob:blobId(bytes),bytes})).rejects.toThrow("Unverified")
  await expect(checkCandidate(generation,[...refs,...refs],read,source)).rejects.toThrow("Unverified")
})
