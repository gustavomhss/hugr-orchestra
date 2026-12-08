import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
const [devArg, restoredArg, workArg, receiptArg] = process.argv.slice(2)
const dev=resolve(devArg), restored=resolve(restoredArg), work=resolve(workArg), receipt=resolve(receiptArg)
const expectedDev="df35be4d8466db9eca2dec566b91456891145d2f"
const assert=(x,c)=>{if(!x)throw new Error(c)}
const sha=x=>createHash("sha256").update(x).digest("hex")
const json=x=>JSON.parse(readFileSync(x,"utf8"))
const git=(r,...a)=>execFileSync("git",["-C",r,...a],{encoding:"utf8"}).trim()
const load=async path=>import(pathToFileURL(join(dev,"modules/atlas/packages/adapter-io/dist/src",path)).href)
let stage="pin-check"
try{
assert(git(dev,"rev-parse","HEAD")===expectedDev,"dev-pin")
const original=join(restored,"atlas","staging.json")
const originalBytes=readFileSync(original)
assert(sha(originalBytes)==="886718d6d90f5a583dbab10d9785bed0b18b62763596e12810a8715c9bccc314","historical-staging-hash")
const raw=json(original)
const num=raw.current.reduce((a,[,r])=>a+r.claims.length,0)
assert(raw.current.length===91&&num===272,"historical-population")
stage="read-store"
const {readStoreFiles,pendingFacts}=await load("surface/read-store.js")
const {readOwn}=await load("surface/read-own-memory.js")
const {readSidecarSet}=await load("sidecar.js")
const {prepareWorkspaceOwn}=await load("surface/workspace-own.js")
const root=join(work,"historical-inspection")
mkdirSync(root,{recursive:true})
cpSync(join(restored,"atlas"),join(root,".atlas"),{recursive:true})
const files=readStoreFiles(root)
const observed=pendingFacts(files)
const expected=new Map(raw.current)
let exactFirst=0,distinctSecondary=0
for(const row of observed.candidates){
 const source=expected.get(row.fact.key)
 if(source&&row.fact.claim===source.claims[0])exactFirst++
}
for(const [,r] of raw.current)distinctSecondary+=r.claims.slice(1).length
assert(observed.facts.length===0&&observed.candidates.length===91&&exactFirst===91,"reader-population")
stage="mirror-control"
// Real captured mirror and independently restored numbered sidecars; compare without claiming the capture was stale.
const numbered=readSidecarSet(join(root,".atlas"),"staging")
const nativeCount=numbered.projection?.current.size??null
const control=join(work,"mirror-control",".atlas")
mkdirSync(control,{recursive:true})
// Deliberately stale mirror on a disposable copy only. Numbered content is the unchanged historical staging bytes.
const max=Math.max(raw.gen??0,1)
writeFileSync(join(control,"staging."+max+".json"),originalBytes)
const stale={...raw,current:raw.current.slice(0,1),gen:Math.max(0,max-1)}
writeFileSync(join(control,"staging.json"),JSON.stringify(stale))
const ctrlNative=readSidecarSet(control,"staging")
const ctrlSurface=readStoreFiles(join(work,"mirror-control"))
assert(ctrlNative.projection?.current.size===91&&ctrlSurface.staging.current.length===1,"mirror-control")
stage="own"
const rootOwn=readOwn(dev), moduleOwn=readOwn(join(dev,"modules/atlas"))
const rootCatalog=existsSync(join(dev,"TERRITORY-CATALOG.json"))
const rootSnapshot=existsSync(join(dev,"OWN-SNAPSHOT.json"))
const moduleCatalog=existsSync(join(dev,"modules/atlas/TERRITORY-CATALOG.json"))
assert(rootOwn===null&&!rootCatalog&&!rootSnapshot,"root-own")
assert(moduleOwn?.units.length===1&&moduleOwn.skills.length===1,"module-own")
const snapshot=json(join(dev,"modules/atlas/OWN-SNAPSHOT.json"))
const unit=snapshot.units[0]
const host=prepareWorkspaceOwn({root:dev,projectId:"audit-scratch",scope:"packages/core",mode:"context"})
assert(host.state==="blocked","own-host-refusal")
assert(sha(readFileSync(original))===sha(originalBytes),"original-modified")

// Isolated synthetic negative controls, never imported into the recovered or installed store.
stage="authority-negative-controls"
const {createDiskStore}=await load("store.js")
const {createReadSources}=await load("surface/read-source.js")
const {readReasoning}=await load("surface/read-store.js")
const {withDrift}=await load("surface/read-git.js")
const negative=join(work,"authority-controls")
const atlas=join(negative,".atlas")
mkdirSync(atlas,{recursive:true})
const disk=createDiskStore(join(atlas,"cas"))
const originalFact={kind:"audit-original",payload:"before",freshness:"FRESH"}
const factHash=disk.put(originalFact)
assert(typeof factHash==="string"&&factHash.length===64&&disk.get(factHash)?.kind==="audit-original","native-cas-positive")
const oldAnswer=disk.put({payload:"answer for revision A"})
const newAnswer=disk.put({payload:"answer for revision B"})
const newFact=disk.put({kind:"audit-successor",payload:"after",freshness:"FRESH"})
assert(oldAnswer&&newAnswer&&oldAnswer.slice(0,12)!==newAnswer.slice(0,12)&&newFact!==factHash,"distinct-control-identities")
const baseRow={contentHash:factHash,claims:["claim A"],primaryAnchor:"src/a.ts",family:"audit",tier:"T1",scope:"src",answerRef:oldAnswer}
const nextRow={...baseRow,contentHash:newFact,claims:["claim B"],answerRef:newAnswer}
const wire=(row,gen)=>({gen,current:[["audit-node",row]],cas:[row.contentHash,row.answerRef]})
writeFileSync(join(atlas,"projection.json"),JSON.stringify(wire(baseRow,1)))
writeFileSync(join(atlas,"staging.json"),JSON.stringify(wire(nextRow,2)))
const crossFiles=readStoreFiles(negative)
const cross=pendingFacts(crossFiles)
const promoted=cross.facts[0]?.fact
const crossReason=readReasoning(crossFiles,promoted?.why??"")
assert(cross.facts.length===1&&cross.candidates.length===0&&promoted?.claim==="claim A"&&promoted.hash===factHash,"same-key-revision-control")
assert(promoted.why===newAnswer.slice(0,12)&&crossReason.state==="ok"&&JSON.parse(crossReason.text).payload==="answer for revision B","cross-revision-reasoning")
const casFile=join(atlas,"cas",factHash.slice(0,2),factHash)
writeFileSync(casFile,JSON.stringify({...originalFact,kind:"audit-mutated",payload:"different identity"}))
assert(disk.get(factHash)===undefined,"native-cas-negative")
const captures=createReadSources(negative)
const corrupt=pendingFacts(readStoreFiles(negative,captures)).facts[0]?.fact
const rel=".atlas/cas/"+factHash.slice(0,2)+"/"+factHash
const captured=captures.artifacts().find(x=>x.path===rel)
assert(corrupt?.kind==="audit-mutated"&&corrupt.hash===factHash&&corrupt.storedFreshness==="FRESH"&&captured?.state==="available","inspection-cas-semantic-mismatch")
writeFileSync(casFile,JSON.stringify(originalFact))
assert(disk.get(factHash)?.kind==="audit-original","cas-control-restored")
const driftRoot=join(work,"drift-control")
mkdirSync(driftRoot,{recursive:true})
git(driftRoot,"init","-q")
git(driftRoot,"config","user.name","Atlas Audit")
git(driftRoot,"config","user.email","audit@example.invalid")
const names=["unchanged.ts","dirty.ts","edited.ts","deleted.ts","renamed.ts"]
for(const name of names)writeFileSync(join(driftRoot,name),"export const x = 1\n")
git(driftRoot,"add",".")
git(driftRoot,"commit","-qm","baseline")
const baseRev=git(driftRoot,"rev-parse","HEAD")
writeFileSync(join(driftRoot,"edited.ts"),"export const x = 2\n")
git(driftRoot,"rm","-q","deleted.ts")
git(driftRoot,"mv","renamed.ts","new-name.ts")
git(driftRoot,"add","edited.ts")
git(driftRoot,"commit","-qm","controlled source changes")
writeFileSync(join(driftRoot,"dirty.ts"),"export const x = 3\n")
const driftInputs=names.map(file=>({rev:baseRev,fact:{...promoted,file,storedFreshness:"FRESH"}}))
driftInputs.push({rev:"a".repeat(40),fact:{...promoted,file:"unchanged.ts",storedFreshness:"FRESH"}})
const driftResults=withDrift(driftRoot,driftInputs).map((fact,i)=>({case:i===5?"unknown-revision":fact.file,driftReported:!!fact.drift,storedFreshness:fact.storedFreshness}))
assert(driftResults.map(x=>x.driftReported).join(",")==="false,false,true,false,false,false","drift-control")
const negativeReceipt={status:"PASS_REPRODUCED_SYNTHETIC_AUTHORITY_GAPS",dev:expectedDev,synthetic:true,nativeCas:{positive:true,semanticMutationRejected:true,inspectionReturnedMutatedKind:true,inspectionArtifactState:captured.state,storedFreshness:corrupt.storedFreshness,restored:true},crossRevision:{promotedClaim:"A",promotedContent:"A",reasoningReturned:"B",candidateRows:cross.candidates.length,distinctContentHashes:factHash!==newFact},drift:driftResults,originalUnchanged:sha(readFileSync(original))===sha(originalBytes),modelCalls:0,promoted:false,activated:false}
assert(negativeReceipt.originalUnchanged,"original-modified-after-negative-controls")
writeFileSync(join(resolve(receipt,".."),"authority-controls.json"),JSON.stringify(negativeReceipt,null,2)+"\n",{flag:"wx"})
console.log("ATLAS_AUTHORITY_CONTROLS="+JSON.stringify(negativeReceipt))

const summary={status:"PASS_REPRODUCED_INSPECTION_GAPS_NOT_LIVE_QUALIFICATION",dev:expectedDev,stagingSha256:sha(originalBytes),historicalNodes:raw.current.length,historicalClaimOccurrences:num,inspectionCandidateRows:observed.candidates.length,inspectionPromotedRows:observed.facts.length,exactFirstClaims:exactFirst,secondaryClaimOccurrencesNotIndividuallyReturned:distinctSecondary,actualHistoricalNumberedStagingRows:nativeCount,controlledStaleMirror:{numberedRows:ctrlNative.projection.current.size,mirrorRows:ctrlSurface.staging.current.length,syntheticControl:true},rootOwn:{catalogPresent:rootCatalog,snapshotPresent:rootSnapshot,inspection:rootOwn===null?"ABSENT":"PRESENT",hostState:host.state,hostReason:host.reason},moduleOwn:{catalogPresent:moduleCatalog,snapshot:moduleOwn.snapshot,units:moduleOwn.units.length,skills:moduleOwn.skills.length,sourcePaths:moduleOwn.sourcePaths.length,invariants:unit.pack.invariants.length,gotchas:unit.pack.gotchas.length,advisory:unit.pack.advisory.length,dependencyEdges:unit.pack.edges.dependencies.length,dependentEdges:unit.pack.edges.dependents.length,drill:unit.pack.drill.finer.length},modelCalls:0,promoted:false,activated:false,originalUnchanged:true}
writeFileSync(receipt,JSON.stringify(summary,null,2)+"\n",{flag:"wx"})
console.log("ATLAS_RECOVERED_CONSUMER="+JSON.stringify(summary))
}catch(e){console.error("ATLAS_RECOVERED_CONSUMER=FAIL stage="+stage+" errorType="+e?.name);process.exitCode=1}
