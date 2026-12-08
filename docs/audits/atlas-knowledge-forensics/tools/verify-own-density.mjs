import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { resolve, dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
import { execFileSync } from "node:child_process"
const [devArg, outArg] = process.argv.slice(2)
const dev=resolve(devArg), output=resolve(outArg)
const pin="df35be4d8466db9eca2dec566b91456891145d2f"
const assert=(ok,why)=>{if(!ok)throw Error(why)}
const git=(...args)=>execFileSync("git",["-C",dev,...args],{encoding:"utf8"}).trim()
assert(git("rev-parse","HEAD")===pin,"pin")
const load=async (pkg,path)=>import(pathToFileURL(join(dev,"modules/atlas/packages",pkg,"dist/src",path)).href)
const {createOwn,OWN_CAP,MANIFEST_CAP,FINER_CAP}=await load("retrieval","own.js")
const {exportOwnSnapshot,materializeStaticOwnSnapshot}=await load("retrieval","own-snapshot.js")
const {publishTerritoryCatalog,verifyHostContext}=await load("retrieval","host-context.js")
const {governingGotchas,governingInvariants}=await load("adapter-io","own-bands.js")
const base="modules/atlas/packages/genesis/src/extract.ts"
const blob=git("rev-parse",pin+":"+base)
const anchor={[base]:blob}
const unit={level:"module",id:base,grounding:blob}
const projectId="atlas-audit-scratch"
const catalog=publishTerritoryCatalog(projectId,[{name:"audit",owner:"backend",tier:"T2",globs:["**"]}])
const iv=(id,claim="A controlled invariant.")=>({inv:{nodeId:id,tier:"T1",claim,freshness:"FRESH"},cost:claim.length,ppr:0,hits:0})
const compose=(children,extra=[])=>createOwn({
  role:()=> "Synthetic ownership control, not production knowledge.",
  invariants:()=>[iv("control"),...extra],
  advisory:()=>[],
  terrain:()=>({contents:children.map(c=>c.id),owner:"backend",tier:"T1"}),
  relate:()=>({dependents:[],dependencies:[]}),
  gotchas:()=>[],
  memory:()=>null,
  finer:()=>children,
  manifest:()=>children.map((c,i)=>({pointer:{kind:"pack",name:"own_child_"+String(i).padStart(3,"0"),digest:blob,pull:"atlas own "+c.id,hits:0},cost:16})),
})
const hostComplete=u=>u.truncated===false&&u.pullReachable.length===0&&u.advisoryDropped===0&&u.receipt.graphCoverage==="COMPLETE"
// This is the pinned Maestro loadSkill predicate mirrored for comparison, NOT a live agent/tool execution.
const cases=[]
for(const count of [0,12,13,16,17,64]){
  const children=Array.from({length:count},(_,i)=>({level:"module",id:base+"::synthetic_"+String(i).padStart(3,"0"),grounding:blob}))
  const pack=compose(children).own(unit)
  const included=pack.drill.finer
  const snapshot=exportOwnSnapshot({snapshot:"audit-density-"+count,sourceRevision:pin,units:[
    {unit,sourceBlobs:anchor,pack},
    ...included.map(c=>({unit:c,sourceBlobs:anchor,pack:compose([]).own(c)}))
  ]})
  const rendered=materializeStaticOwnSnapshot(snapshot)
  const verification=verifyHostContext({projectId,catalog,snapshotContent:JSON.stringify(snapshot),files:[...rendered.skills,rendered.coverage],currentBlobs:anchor})
  assert(verification.status==="READY","host verification "+count+" "+JSON.stringify(verification))
  const row=verification.context.units.find(u=>u.unit===unit.id)
  assert(row,"host unit missing")
  assert(pack.shape.contents.length===count&&pack.manifest.pointers.length===Math.min(count,MANIFEST_CAP)&&included.length===Math.min(count,FINER_CAP),"count shape")
  assert(row.truncated===(count>MANIFEST_CAP)&&hostComplete(row)===(count<=MANIFEST_CAP),"host complete contract")
  cases.push({children:count,shapeContents:pack.shape.contents.length,manifestPointers:pack.manifest.pointers.length,drillPointers:included.length,omittedDrill:count-included.length,manifestTruncated:pack.manifest.truncated,hostBoundary:verification.status,graphCoverage:row.receipt.graphCoverage,maestroCompletePredicate:hostComplete(row),tokenEstimate:row.tokenEstimate,renderedSkillBytes:Buffer.byteLength(row.content)})
}
const dense=compose([],Array.from({length:30},(_,i)=>iv("dense-"+i,"X".repeat(100)))).own(unit)
assert(dense.pullReachable.length>0&&dense.tokenEstimate<=OWN_CAP,"fact budget control")
const fact={id:"controlled-gotcha",tier:"T1",kind:"advisory",claimNorm:"controlled gotcha",freshness:"FRESH",predicateSlot:"gotcha"}
const row={node:{nodeKey:"controlled-gotcha",claims:["controlled gotcha"],slot:"gotcha"},fact}
const retained=governingGotchas([row])
const staleControl=governingInvariants([{...row,node:{...row.node,slot:"definition"},fact:{...fact,predicateSlot:"definition"}}],()=> "DRIFTED")
assert(retained.length===1&&retained[0].fact.freshness==="FRESH"&&staleControl.length===1&&staleControl[0].inv.freshness==="DRIFTED","freshness contrast")
const result={status:"PASS_SYNTHETIC_NATIVE_OWN_DENSITY_NOT_AGENT_QUALIFICATION",pin,caps:{OWN_CAP,MANIFEST_CAP,FINER_CAP},cases,dense:{inputInvariants:31,returned:dense.invariants.length,pullReachable:dense.pullReachable.length,estimated:dense.tokenEstimate},gotchaControl:{storedFreshness:retained[0].fact.freshness,invariantWithInjectedDriftOracle:staleControl[0].inv.freshness,liveGotchaOracleInvoked:false},modelCalls:0,productionChanged:false,synthetic:true}
mkdirSync(dirname(output),{recursive:true})
writeFileSync(output,JSON.stringify(result,null,2)+"\n",{flag:"wx"})
console.log("ATLAS_OWN_DENSITY="+JSON.stringify(result))
