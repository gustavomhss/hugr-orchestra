import { expect, test } from "bun:test"
import { lstatSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { ScopedGit, ledgerPath, policyDigest, samePhysicalRoot, validPath, utf8, type Entry } from "./scoped-git"
import { decisionBytes, decisionLocator, prepareScopedDecision, verifyScopedCombination } from "./scoped-contract"
import { deriveGenesisIntents, reconcileGenesis } from "./scoped-genesis"
import { approvalReceipt, eventReceipt, identity, readPull, readRef, rulesetDigest } from "./scoped-owner"
import { readHostedScopedPreview } from "./scoped-host"
import { withBoundedGitFixture } from "./scoped-activation-fixture"

// Real Git on Windows is substantially slower than the generic Bun default.
// Keep the same exact test assertions and a finite per-fixture budget.
const fixtureTest=(name:string,body:()=>void)=>test(name,()=>{
  if(process.platform==="win32")withBoundedGitFixture(body)
  else body()
},process.platform==="win32"?120_000:5_000)

const testMeta={pr:2155,prID:123456,invariants:["WM02","WM08"],reason:"Synthetic exact scope",replacementEvidence:["synthetic evidence only"]}
const rules={id:identity.rulesetID,name:"dev-safety",target:"branch",source:identity.repo,source_type:"Repository",node_id:"synthetic-rule-node",current_user_can_bypass:"never",enforcement:"active",bypass_actors:[],
  conditions:{ref_name:{include:["refs/heads/dev"],exclude:[]}},
  rules:[{type:"non_fast_forward"},{type:"deletion"},{type:"required_status_checks",parameters:{
    strict_required_status_checks_policy:false,do_not_enforce_on_create:false,required_status_checks:[
      {context:"Atlas Genesis freshness",integration_id:15368},{context:"rivet-working-memory-conformance",integration_id:15368}]}}]}
const ruleHash=rulesetDigest(rules)
const target="modules/continuity/src/protected.ts", sibling="modules/continuity/src/other.ts", peer="modules/maestro/coordination/src/v2/tools/atlas.ts"
const required=["AGENTS.md","bun.lock","package.json",".github/workflows/guards.yml",".github/workflows/atlas-freshness.yml",
  "script/guards/rules/protected-paths.toml","script/guards/rivet-working-memory/run.ts","script/guards/rivet-working-memory/contract.ts",
  "script/guards/rivet-working-memory/mutations.json","modules/atlas/harness/gates/genesis_freshness.py"]
function fixture<T>(callback:(f: ReturnType<typeof setup>)=>T) {
  const dir=mkdtempSync(path.join(tmpdir(),"rivet-scoped-git-"))
  try {return callback(setup(dir))} finally {rmSync(dir,{recursive:true,force:true})}
}
function setup(dir: string) {
  const binary=Bun.which("git")
  if (!binary) throw new Error("test requires real Git")
  function run(...args:string[]) {
    const r=Bun.spawnSync([binary!,...args],{cwd:dir,env:{...process.env,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:process.platform==="win32"?"NUL":"/dev/null"}})
    if(r.exitCode!==0)throw new Error("fixture Git failed: "+args[0]+" "+r.stderr.toString())
    return r.stdout.toString().trim()
  }
  function put(file:string,raw:string) {mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});writeFileSync(path.join(dir,file),raw)}
  function stamp(file:string) {return "100644:"+run("hash-object",file)}
  function commit(message:string) {run("add","-A");run("commit","-qm",message);return run("rev-parse","HEAD")}
  function str(rows:unknown) {return JSON.stringify(rows,null,2)+"\n"}
  run("init","-q");run("config","user.email","fixture@example.invalid");run("config","user.name","Fixture");run("config","commit.gpgsign","false")
  for(const file of required)put(file,"policy "+file+"\n")
  put(target,"original\n");put(sibling,"untouched\n");put(peer,"peer predecessor\n")
  const a={decision:"updated",documents:["S4:continuity"],sources:{[target]:stamp(target),[sibling]:stamp(sibling)},note:"historical predecessor"}
  const b={decision:"updated",documents:["S3:atlas"],sources:{[peer]:stamp(peer)},note:"peer predecessor"}
  const prior=str([a,b]);put(ledgerPath,prior);const anchor=commit("anchor")
  put(target,"new protected behavior\n")
  const nextRow={decision:"updated",documents:["S4:continuity"],sources:{[target]:stamp(target)},note:"exact retirement evidence"}
  const ledger=str([{...a,sources:{[sibling]:stamp(sibling)}},b,nextRow]);put(ledgerPath,ledger)
  const draft=commit("technical draft")
  const git=new ScopedGit(dir,binary!)
  const decision=prepareScopedDecision(git,anchor,draft,testMeta,ruleHash)
  const locator=decisionLocator(decision)
  put(locator.path,decisionBytes(decision));run("add","-A");run("commit","--amend","--no-edit","-q")
  const head=run("rev-parse","HEAD")
  function at(ref:string){run("checkout","--detach","--force","-q",ref);run("reset","--hard",ref)}
  function peerBase(changes:Record<string,string>={},ledgerTransform?:(raw:string)=>string,parent=anchor) {
    at(parent)
    for(const [file,value] of Object.entries(changes))put(file,value)
    if(ledgerTransform)put(ledgerPath,ledgerTransform(readFileSync(path.join(dir,ledgerPath),"utf8")))
    return commit("independent peer")
  }
  function virtual(base:string, edit?:(ledger:string)=>string, headRef=head) {
    at(base)
    run("checkout",headRef,"--",target,locator.path)
    const baseLedger=readFileSync(path.join(dir,ledgerPath),"utf8")
    const derived=reconcileGenesis(baseLedger,deriveGenesisIntents(prior,ledger))
    put(ledgerPath,edit?edit(derived):derived)
    run("add","-A")
    const tree=run("write-tree")
    return run("commit-tree",tree,"-p",base,"-p",headRef,"-m","synthetic merge")
  }
  // Construct nonportable Git trees without checking out dangerous DOS paths.
  // Only this disposable fixture disables Git's filesystem portability guard;
  // V2 itself must refuse the raw object before a real checkout.
  function objectCommit(base:string, entries:readonly [string,Entry][], parents=[base]) {
    run("config","core.protectNTFS","false");run("config","core.protectHFS","false")
    run("read-tree",base)
    for(const [file,item] of entries)run("update-index","--add","--cacheinfo",item.mode,item.oid,file)
    return run("commit-tree",run("write-tree"),...parents.flatMap(p=>["-p",p]),"-m","synthetic raw tree")
  }
  function objectVirtual(base:string,headRef=head) {
    const h=git.tree(headRef)
    return objectCommit(base,[target,locator.path,ledgerPath].map(file=>[file,h.get(file)!] as const),[base,headRef])
  }
  function carrier(base:string,priorHead=head,edit?:(raw:string)=>string) {
    const candidate=virtual(base,edit,priorHead)
    return run("commit-tree",run("rev-parse",candidate+"^{tree}"),"-p",priorHead,"-p",base,"-m","synthetic fast-forward carrier")
  }
  const observe=(base:string,virtual:string,headRef=head)=>({base,head:headRef,virtual,pr:testMeta.pr,prID:testMeta.prID})
  return {git,run,put,at,commit,anchor,draft,head,locator,decision,prior,ledger,peerBase,virtual,carrier,objectCommit,objectVirtual,observe,dir,a,b,str}
}

fixtureTest("real Git scope remains exact over independent peer and keeps all peer ledger bytes",()=>fixture(f=>{
  const v0=f.virtual(f.anchor)
  const initial=verifyScopedCombination(f.git,f.observe(f.anchor,v0),ruleHash)
  const next=f.peerBase({[peer]:"independent new peer behavior\n"},raw=>raw.replace("peer predecessor","peer concurrent note"))
  const v1=f.virtual(next)
  const after=verifyScopedCombination(f.git,f.observe(next,v1),ruleHash)
  expect(after.ownerLabel).toBe(initial.ownerLabel)
  expect(after.decisionSHA256).toBe(initial.decisionSHA256)
  expect(after.virtual).not.toBe(initial.virtual)
  expect(after.tech).toBe(1);expect(after.genesis).toBe(1)
  expect(after.productQualification).toBe("REQUIRED_NO_CACHE")
  expect(after.v1).toBe("MANDATORY")
  expect(after.serverAtomicity).toBe("UNPROVEN")
  expect(after.mergeEligible).toBe(false)
  expect(f.git.blob(f.git.tree(v1).get(ledgerPath))).toBe(f.ledger.replace("peer predecessor","peer concurrent note"))
  expect(f.git.tree(v1).get(peer)).toEqual(f.git.tree(next).get(peer))
}))
fixtureTest("no caller manifest may authorize extra technical bytes, even with matching virtual parents",()=>fixture(f=>{
  f.at(f.head);f.put(target,"changed target not in approved record\n");f.run("add","-A");f.run("commit","--amend","--no-edit","-q")
  const forged=f.run("rev-parse","HEAD"),v=f.virtual(f.anchor,undefined,forged)
  expect(()=>verifyScopedCombination(f.git,f.observe(f.anchor,v,forged),ruleHash)).toThrow("Genesis intent is not exact authorized source image")
}))
fixtureTest("conflicting target preimage at live base refuses",()=>fixture(f=>{
  const base=f.peerBase({[target]:"conflicting peer edit\n"}),v=f.virtual(base)
  expect(()=>verifyScopedCombination(f.git,f.observe(base,v),ruleHash)).toThrow("preimage conflict")
}))
fixtureTest("predecessor note same stamp and unrelated ledger rewrite refuse",()=>fixture(f=>{
  const base=f.peerBase({[peer]:"peer\n"},raw=>raw.replace("historical predecessor","peer altered predecessor note"))
  expect(()=>f.virtual(base)).toThrow("Genesis predecessor changed")
  const v=f.virtual(f.anchor,raw=>raw.replace("peer predecessor","unauthorized rewrite"))
  expect(()=>verifyScopedCombination(f.git,f.observe(f.anchor,v),ruleHash)).toThrow("unapproved combination")
}))
fixtureTest("noncanonical decision and append-only decision namespace do not grant authority",()=>fixture(f=>{
  f.at(f.head)
  const raw=readFileSync(path.join(f.dir,f.locator.path),"utf8")
  f.put(f.locator.path,raw.replace('{"anchor":','{"version":2,"anchor":'))
  f.run("add","-A");f.run("commit","--amend","--no-edit","-q")
  const forged=f.run("rev-parse","HEAD"),v=f.virtual(f.anchor,undefined,forged)
  expect(()=>verifyScopedCombination(f.git,f.observe(f.anchor,v,forged),ruleHash)).toThrow("canonical owner record")
}))
fixtureTest("Git raw BOM record at same content address and live BOM ledger are refused",()=>fixture(f=>{
  f.at(f.head)
  const raw=readFileSync(path.join(f.dir,f.locator.path),"utf8")
  f.put(f.locator.path,"\uFEFF"+raw)
  f.run("add","-A");f.run("commit","--amend","--no-edit","-q")
  const forged=f.run("rev-parse","HEAD"),v=f.objectVirtual(f.anchor,forged)
  expect(f.git.tree(forged).get(f.locator.path)?.oid).not.toBe(f.git.tree(f.head).get(f.locator.path)?.oid)
  expect(()=>verifyScopedCombination(f.git,f.observe(f.anchor,v,forged),ruleHash)).toThrow("UTF-8 BOM")
  const b=f.peerBase({[peer]:"independent peer\n"},raw=>"\uFEFF"+raw)
  const v2=f.objectVirtual(b)
  expect(()=>verifyScopedCombination(f.git,f.observe(b,v2),ruleHash)).toThrow("UTF-8 BOM")
  expect(utf8(new TextEncoder().encode("café 🧪"))).toBe("café 🧪")
  expect(()=>utf8(Uint8Array.from([0xc0,0xaf]))).toThrow()
}))
fixtureTest("actual raw Git trees refuse Windows trailing-dot and device aliases before checkout",()=>fixture(f=>{
  const item=f.git.tree(f.anchor).get(peer)!
  for(const names of [["docs/a.md","docs/a.md."],["docs/CON"],["docs/NUL.txt"],["docs/PRN.txt"],["docs/COM1.log"]]) {
    const draft=f.objectCommit(f.anchor,names.map(file=>[file,item] as const))
    expect(names.every(file=>f.git.tree(draft).has(file))).toBe(true)
    expect(()=>prepareScopedDecision(f.git,f.anchor,draft,testMeta,ruleHash)).toThrow("portable scoped path")
  }
  for(const file of ["docs/.git.","docs/.git::$INDEX_ALLOCATION","docs/trailing ","docs/GIT~1","docs/COM¹"]) {
    expect(()=>validPath(file)).toThrow("portable scoped path")
  }
}))
fixtureTest("raw live peer path aliases and ambiguous short name under shared prefix refuse",()=>fixture(f=>{
  const item=f.git.tree(f.anchor).get(peer)!
  for(const [file,error] of [["modules/Continuity/peer.ts","portable component alias"],[target+".","portable component alias"],["modules/contınuity/peer.ts","portable component alias"],
    ["modules/continuity/src/PROTEC~1.TS","ambiguous short-name"]] as const) {
    const b=f.objectCommit(f.anchor,[[file,item]]),v=f.objectVirtual(b)
    expect(()=>verifyScopedCombination(f.git,f.observe(b,v),ruleHash)).toThrow(error)
  }
}))
fixtureTest("real Git graft rewrites presentation but cannot confer ancestry or parent custody",()=>fixture(f=>{
  const old=f.git.parents(f.head)
  const peerBase=f.peerBase({[peer]:"peer branch\n"})
  f.put(".git/info/grafts",f.head+" "+peerBase+"\n")
  expect(f.run("show","-s","--format=%P",f.head)).toBe(peerBase)
  expect(()=>f.git.parents(f.head)).toThrow("Git grafts")
  expect(()=>f.git.checkAncestor(peerBase,f.head)).toThrow("Git grafts")
  rmSync(path.join(f.dir,".git/info/grafts"))
  expect(f.git.parents(f.head)).toEqual(old)
  expect(()=>f.git.checkAncestor(peerBase,f.head)).toThrow("not raw ancestor")
}))
fixtureTest("policy closure includes ordinary rules, Atlas workflow, AGENTS, nested instructions, lock, pins",()=>fixture(f=>{
  const original=f.git.tree(f.anchor)
  for(const file of ["script/guards/rules/protected-paths.toml",".github/workflows/atlas-freshness.yml","AGENTS.md",
    "modules/continuity/AGENTS.md","bun.lock","script/guards/rivet-working-memory/mutations.json",
    "modules/atlas/harness/gates/genesis_freshness.py","packages/core/src/permission.ts","SCRIPT/guards/rules/peer.toml"]) {
    const t=new Map(original)
    t.set(file,{mode:"100644",type:"blob",oid:"f".repeat(40)})
    expect(policyDigest(t)).not.toBe(policyDigest(original))
  }
  for(const file of ["script/guards/rules/protected-paths.toml",".github/workflows/atlas-freshness.yml","AGENTS.md","bun.lock","packages/core/src/permission.ts"]) {
    const base=f.peerBase({[file]:"synthetic policy change\n"}),v=f.virtual(base)
    expect(()=>verifyScopedCombination(f.git,f.observe(base,v),ruleHash)).toThrow("policy/guard/toolchain")
  }
}))
fixtureTest("real object parents, rule identity, wrong PR and same-head virtual rewrite fail closed",()=>fixture(f=>{
  const v=f.virtual(f.anchor),obs=f.observe(f.anchor,v)
  expect(()=>verifyScopedCombination(f.git,{...obs,prID:999},ruleHash)).toThrow("decision identity")
  expect(()=>verifyScopedCombination(f.git,obs,"0".repeat(64))).toThrow("policy binding")
  expect(()=>verifyScopedCombination(f.git,{...obs,virtual:f.head},ruleHash)).toThrow("virtual parents")
  f.at(v);f.put("docs/unauthorized.md","extra");f.run("add","-A")
  const altered=f.run("commit-tree",f.run("write-tree"),"-p",f.anchor,"-p",f.head,"-m","altered virtual")
  expect(()=>verifyScopedCombination(f.git,{...obs,virtual:altered},ruleHash)).toThrow("unapproved combination")
}))
test("ruleset fingerprint refuses bypass, wrong App and unfamiliar queue/config",()=>{
  const altered=structuredClone(rules)
  altered.rules[2]!.parameters!.required_status_checks[0]!.integration_id=1
  expect(()=>rulesetDigest(altered)).toThrow("check identity")
  expect(()=>rulesetDigest({...rules,bypass_actors:[{actor_id:123}]})).toThrow("bypass")
  expect(()=>rulesetDigest({...rules,current_user_can_bypass:"always"})).toThrow("identity/state")
  expect(()=>rulesetDigest({...rules,source:"foreign/repo"})).toThrow("identity/state")
  expect(()=>rulesetDigest({...rules,rules:[...rules.rules,{type:"merge_queue"}]})).toThrow("unknown required")
  expect(rulesetDigest({...rules,rules:[...rules.rules].reverse()})).toBe(ruleHash)
  const strict=structuredClone(rules);strict.rules[2]!.parameters!.strict_required_status_checks_policy=true
  expect(rulesetDigest(strict)).not.toBe(ruleHash)
})
const label="wm2-approved:"+"a".repeat(32)
const actor={id:identity.ownerID,login:identity.owner,type:"User"}
const ev=(id:number,event:string,actorValue:unknown=actor,name=label)=>({id,node_id:"node-"+id,event,
  created_at:"2026-12-30T00:00:0"+id+"Z",actor:actorValue,label:{name}})
const active=[[{id:1,name:label}]]
test("ordered owner transcript authenticates only the latest active owner event; fake IDs, actor and ABA refuse",()=>{
  expect(approvalReceipt(label,active,[[ev(1,"labeled")]]).actorID).toBe(identity.ownerID)
  expect(()=>approvalReceipt(label,active,[[ev(1,"labeled",{...actor,id:777})]])).toThrow("foreign actor")
  expect(()=>approvalReceipt(label,active,[[ev(1,"labeled"),ev(2,"unlabeled")]])).toThrow("revoked")
  expect(()=>approvalReceipt(label,active,[[ev(1,"labeled"),ev(2,"unlabeled"),ev(3,"labeled",{...actor,id:777})]])).toThrow("foreign actor")
  expect(()=>approvalReceipt(label,active,[[ev(1,"labeled"),ev(2,"head_ref_force_pushed"),ev(3,"head_ref_force_pushed")]])).toThrow("ABA")
  expect(()=>approvalReceipt(label,active,[[ev(1,"labeled"),ev(1,"labeled")]])).toThrow("duplicate")
  expect(()=>approvalReceipt(label,active,[[ev(2,"labeled"),ev(1,"labeled")]])).toThrow("reordered")
  expect(()=>approvalReceipt(label,active,[[{...ev(1,"labeled"),id:"1"}]])).toThrow("invalid API identity")
  expect(()=>approvalReceipt(label,active,[[ev(1,"labeled")],[ev(2,"unlabeled")]])).toThrow("paginated")
  expect(()=>approvalReceipt(label,[[]],[[ev(1,"labeled")]])).toThrow("absent")
  const first=Array.from({length:100},(_,i)=>({id:i+1,node_id:"page-"+(i+1),event:"assigned",created_at:new Date(1760000000000+i*1000).toISOString()}))
  const last={...ev(1,"labeled"),id:101,node_id:"page-101",created_at:new Date(1760000100000).toISOString()}
  expect(approvalReceipt(label,active,[first,[last]]).id).toBe(101)
  expect(()=>approvalReceipt(label,active,[first,[{...last,id:100}]])).toThrow("duplicate")
})
test("real adapter rejects fake caller refs and unsupported local/merge-group contexts before any API",()=>{
  expect(()=>readHostedScopedPreview()).toThrow("not a supported hosted")
  const host=path.join(import.meta.dir,"scoped-host.ts")
  const env={...process.env,GITHUB_ACTIONS:"true",CI:"true",GITHUB_EVENT_NAME:"pull_request",GITHUB_REPOSITORY:identity.repo,
    GITHUB_REPOSITORY_ID:String(identity.repoID),GITHUB_REPOSITORY_OWNER_ID:String(identity.ownerID),
    GITHUB_SERVER_URL:"https://github.com",GITHUB_API_URL:"https://api.github.com",WM_BASE:"a".repeat(40)}
  const r=Bun.spawnSync([process.execPath,host],{env})
  expect(r.exitCode).toBe(1)
  expect(r.stderr.toString()).toContain("caller supplied refs")
  expect(r.stdout.toString()).toBe("")
  const q=Bun.spawnSync([process.execPath,host],{env:{...env,GITHUB_EVENT_NAME:"merge_group"}})
  expect(q.exitCode).toBe(1);expect(q.stderr.toString()).toContain("merge_group remains unimplemented")
})
test("API/event receipt rejects fake refs, wrong repo owner, stale virtual or changed head",()=>{
  const repo={id:identity.repoID,full_name:identity.repo,owner:actor}
  const base={repo,ref:"dev",sha:"a".repeat(40)},head={repo,ref:"scoped-governance-v2",sha:"b".repeat(40)}
  const pr={id:123456,node_id:"pr-node",number:2155,base,head,state:"open",merged:false,draft:false,merge_commit_sha:"c".repeat(40)}
  const p=readPull(pr),event={action:"labeled",repository:repo,number:2155,pull_request:pr}
  expect(eventReceipt(event,p,base.sha,head.sha,pr.merge_commit_sha,"refs/pull/2155/merge")).toEqual(p)
  expect(()=>eventReceipt(event,p,"d".repeat(40),head.sha,pr.merge_commit_sha,"refs/pull/2155/merge")).toThrow("live virtual")
  expect(()=>eventReceipt(event,p,base.sha,"d".repeat(40),pr.merge_commit_sha,"refs/pull/2155/merge")).toThrow("live virtual")
  expect(()=>eventReceipt(event,p,base.sha,head.sha,pr.merge_commit_sha,"refs/pull/2156/merge")).toThrow("live virtual")
  expect(()=>readPull({...pr,head:{...head,repo:{...repo,owner:{...actor,id:2}}}})).toThrow("foreign repository")
  expect(()=>readRef({ref:"refs/heads/other",object:{type:"commit",sha:head.sha}},"dev")).toThrow("foreign GitHub ref")
})


fixtureTest("carrier: raw ordered two-hop fast-forward retains one original approval and complete peer bytes",()=>fixture(f=>{
  const initial=verifyScopedCombination(f.git,f.observe(f.anchor,f.virtual(f.anchor)),ruleHash)
  const independent=f.peerBase({[peer]:"independent peer\n"},raw=>raw.replace("peer predecessor","peer changed note"))
  // Same authentic topology as synthetic hosted B: base-first merge of a
  // peer branch which originates at the prior base.
  const base1=f.objectCommit(independent,[],[f.anchor,independent])
  const c1=f.carrier(base1)
  const v1=f.virtual(base1,undefined,c1)
  const after=verifyScopedCombination(f.git,f.observe(base1,v1,c1),ruleHash)
  expect(after.approvalHead).toBe(f.head)
  expect(after.carrierChain).toEqual([{head:c1,prior:f.head,base:base1}])
  expect(after.carrierBase).toBe(base1);expect(after.carrierState).toBe("CURRENT")
  expect(after.ownerLabel).toBe(initial.ownerLabel);expect(after.decisionSHA256).toBe(initial.decisionSHA256)
  expect(f.git.tree(c1)).toEqual(f.git.tree(v1))
  const base2=f.peerBase({"docs/new-peer.md":"different peer\n"},raw=>raw.replace("peer changed note","peer second note"),base1)
  const stale=verifyScopedCombination(f.git,f.observe(base2,f.virtual(base2,undefined,c1),c1),ruleHash)
  expect(stale.carrierState).toBe("NEEDS_CARRIER");expect(stale.carrierBase).toBe(base1)
  const c2=f.carrier(base2,c1), v2=f.virtual(base2,undefined,c2)
  const final=verifyScopedCombination(f.git,f.observe(base2,v2,c2),ruleHash)
  expect(final.carrierChain).toEqual([{head:c1,prior:f.head,base:base1},{head:c2,prior:c1,base:base2}])
  expect(final.approvalHead).toBe(f.head);expect(final.ownerLabel).toBe(initial.ownerLabel)
  expect(final.carrierState).toBe("CURRENT");expect(final.mergeEligible).toBe(false)
  expect(final.productQualification).toBe("REQUIRED_NO_CACHE");expect(final.v1).toBe("MANDATORY")
  expect(f.git.tree(c2)).toEqual(f.git.tree(v2))
  expect(f.git.tree(c2).get("docs/new-peer.md")).toEqual(f.git.tree(base2).get("docs/new-peer.md"))
  expect(f.git.blob(f.git.tree(c2).get(ledgerPath))).toBe(f.ledger.replace("peer predecessor","peer second note"))
  const activeScope=[[{id:1,name:initial.ownerLabel}]], approved=ev(1,"labeled",actor,initial.ownerLabel)
  expect(approvalReceipt(final.ownerLabel,activeScope,[[approved]]).id).toBe(1)
  expect(()=>approvalReceipt(final.ownerLabel,activeScope,[[approved,ev(2,"head_ref_force_pushed")]])).toThrow("ABA")
  expect(()=>approvalReceipt(final.ownerLabel,[[]],[[approved,ev(2,"unlabeled",actor,initial.ownerLabel)]])).toThrow("revoked")
}))
fixtureTest("carrier: final clean tree cannot launder an extra changed intermediate blob or ledger",()=>fixture(f=>{
  const base1=f.peerBase({[peer]:"peer first\n"})
  const first=f.carrier(base1)
  const rogue=f.objectCommit(first,[["docs/unauthorized.md",f.git.tree(first).get(target)!]],[f.head,base1])
  const base2=f.peerBase({"docs/new-peer.md":"second\n"},undefined,base1)
  for(const bad of [rogue,f.carrier(base1,f.head,raw=>raw.replace("peer predecessor","unapproved peer ledger"))]) {
    const c2=f.carrier(base2,bad), v=f.virtual(base2,undefined,c2)
    expect(f.git.tree(v).has("docs/unauthorized.md")).toBe(false)
    expect(()=>verifyScopedCombination(f.git,f.observe(base2,v,c2),ruleHash)).toThrow("unapproved combination")
  }
}))
fixtureTest("carrier: reversed parents, octopus, one-parent extension and repeated base are not a scope anchor",()=>fixture(f=>{
  const base=f.peerBase({[peer]:"peer\n"}),first=f.carrier(base)
  const reversed=f.objectCommit(first,[],[base,f.head])
  const third=f.peerBase({"docs/third.md":"third\n"})
  const octopus=f.objectCommit(first,[],[f.head,base,third])
  const appended=f.objectCommit(first,[],[first])
  const repeated=f.objectCommit(first,[],[first,base])
  for(const c of [reversed,octopus,appended,repeated]) {
    const v=f.objectVirtual(base,c)
    expect(()=>verifyScopedCombination(f.git,f.observe(base,v,c),ruleHash)).toThrow()
  }
}))
fixtureTest("carrier: monotonic first-parent history excludes prior head and unproven side roots",()=>fixture(f=>{
  const base1=f.peerBase({[peer]:"peer\n"}),c1=f.carrier(base1)
  const fork=f.peerBase({"docs/different-fork.md":"fork\n"})
  const backward=f.objectCommit(base1,[],[fork,base1])
  const cb=f.carrier(backward,c1),vb=f.virtual(backward,undefined,cb)
  expect(()=>verifyScopedCombination(f.git,f.observe(backward,vb,cb),ruleHash)).toThrow("not a first-parent advance")
  const polluted=f.objectCommit(f.anchor,[],[f.anchor,f.head])
  const cp=f.carrier(polluted),vp=f.virtual(polluted,undefined,cp)
  expect(()=>verifyScopedCombination(f.git,f.observe(polluted,vp,cp),ruleHash)).toThrow("approved head entered independent base ancestry")
  const orphan=f.objectCommit(f.anchor,[],[])
  const unknown=f.objectCommit(f.anchor,[],[f.anchor,orphan])
  const cu=f.carrier(unknown),vu=f.virtual(unknown,undefined,cu)
  expect(()=>verifyScopedCombination(f.git,f.observe(unknown,vu,cu),ruleHash)).toThrow("no proven boundary")
  const next=f.peerBase({"docs/forward.md":"forward\n"},undefined,base1)
  expect(()=>f.git.checkIndependentAdvance(f.anchor,next,new Set([f.head]),new Set([f.anchor]),1)).toThrow("bounded scope")
}))
fixtureTest("carrier: later restoration cannot erase intermediate policy, protected preimage or predecessor conflict",()=>fixture(f=>{
  for(const [file,changedValue,original,error] of [
    ["AGENTS.md","conflicting policy\n","policy AGENTS.md\n","policy/guard/toolchain"],
    [target,"conflicting target\n","original\n","preimage conflict"]
  ] as const) {
    const b1=f.peerBase({[file]:changedValue}),c1=f.carrier(b1)
    const b2=f.peerBase({[file]:original},undefined,b1),c2=f.carrier(b2,c1),v=f.virtual(b2,undefined,c2)
    expect(()=>verifyScopedCombination(f.git,f.observe(b2,v,c2),ruleHash)).toThrow(error)
  }
  const b1=f.peerBase({},raw=>raw.replace("historical predecessor","peer altered predecessor note"))
  // Manually produce a forged raw carrier with the old ledger; do not ask the
  // actual splicer to manufacture an invalid reconciliation.
  const c1=f.objectCommit(f.head,[],[f.head,b1])
  const b2=f.peerBase({},raw=>raw.replace("peer altered predecessor note","historical predecessor"),b1)
  const c2=f.carrier(b2,c1),v=f.virtual(b2,undefined,c2)
  expect(()=>verifyScopedCombination(f.git,f.observe(b2,v,c2),ruleHash)).toThrow("Genesis predecessor changed")
}))
fixtureTest("carrier: bounded 17-hop history refuses before reconstructing candidate trees",()=>fixture(f=>{
  let b=f.anchor,h=f.head
  for(let i=0;i<17;i++) {
    b=f.objectCommit(b,[],[b])
    h=f.objectCommit(h,[],[h,b])
  }
  const v=f.objectVirtual(b,h)
  expect(()=>verifyScopedCombination(f.git,f.observe(b,v,h),ruleHash)).toThrow("oversized carrier ancestry")
}))

fixtureTest("physical root custody accepts the actual Git directory and refuses nested, foreign or missing inode evidence",()=>{
  const dir=mkdtempSync(path.join(tmpdir(),"rivet-root-identity-")),binary=Bun.which("git")!
  try {
    const repo=path.join(dir,"Repo"),foreign=path.join(dir,"Other"),nested=path.join(repo,"Nested")
    mkdirSync(nested,{recursive:true});mkdirSync(foreign)
    for(const target of [repo,foreign]) {
      const init=Bun.spawnSync([binary,"init","-q",target])
      expect(init.exitCode).toBe(0)
    }
    const git=new ScopedGit(repo,binary)
    const reported=utf8(git.read("rev-parse","--show-toplevel")).trim()
    expect(path.isAbsolute(reported)).toBe(true)
    const expected=lstatSync(realpathSync(repo),{bigint:true}),observed=lstatSync(realpathSync(reported),{bigint:true})
    expect(samePhysicalRoot(expected,observed)).toBe(true)
    expect(samePhysicalRoot(expected,lstatSync(realpathSync(foreign),{bigint:true}))).toBe(false)
    expect(samePhysicalRoot(expected,lstatSync(realpathSync(nested),{bigint:true}))).toBe(false)
    const zero=Object.assign(Object.create(Object.getPrototypeOf(observed)),observed,{ino:0n})
    const wrongDevice=Object.assign(Object.create(Object.getPrototypeOf(observed)),observed,{dev:observed.dev+1n})
    const wrongBirth=Object.assign(Object.create(Object.getPrototypeOf(observed)),observed,{birthtimeNs:observed.birthtimeNs+1n})
    expect(samePhysicalRoot(expected,zero)).toBe(false)
    expect(samePhysicalRoot(expected,wrongDevice)).toBe(false)
    expect(samePhysicalRoot(expected,wrongBirth)).toBe(false)
    const zeroDevice=Object.assign(Object.create(Object.getPrototypeOf(observed)),observed,{dev:0n})
    const zeroBirth=Object.assign(Object.create(Object.getPrototypeOf(observed)),observed,{birthtimeNs:0n})
    expect(samePhysicalRoot(zeroDevice,zeroDevice)).toBe(false)
    expect(samePhysicalRoot(zeroBirth,zeroBirth)).toBe(false)
    expect(()=>new ScopedGit(nested,binary)).toThrow("unexpected repository root")
    if(process.platform==="win32") {
      // Alternate separator spelling is a real OS path, not a fake Git receipt.
      const alias=repo.replaceAll("\\","/")
      const alternate=new ScopedGit(alias,binary)
      expect(samePhysicalRoot(expected,lstatSync(alternate.cwd,{bigint:true}))).toBe(true)
    }
  } finally {rmSync(dir,{recursive:true,force:true})}
})

test("bounded Git fixture preserves actual subprocess results, smaller deadlines and restores on throw",()=>{
  const original=Bun.spawnSync,binary=Bun.which("git")!
  const dir=mkdtempSync(path.join(tmpdir(),"rivet-fixture-bound-"))
  try {
    expect(()=>withBoundedGitFixture(()=>{
      const version=Bun.spawnSync([binary,"--version"],{cwd:dir})
      expect(version.exitCode).toBe(0)
      expect(version.stdout.toString()).toContain("git version")
      const ordinary=Bun.spawnSync([binary,"rev-parse","--verify","missing-fixture-revision"],{cwd:dir})
      expect(typeof ordinary.exitCode).toBe("number")
      expect(ordinary.exitCode).not.toBe(0)
      throw Error("bounded fixture restoration sentinel")
    })).toThrow("bounded fixture restoration sentinel")
    expect(Bun.spawnSync).toBe(original)
    expect(()=>withBoundedGitFixture(()=>{
      // Deliberately swallow the timeout as a generic negative oracle would.
      // The sticky infrastructure witness must still fail the entire fixture.
      expect(()=>{
        const timed=Bun.spawnSync([binary,"-c","alias.rivet-delay=!sleep 1","rivet-delay"],{cwd:dir,timeout:20})
        expect(timed.success).toBe(false)
        expect(timed.exitCode).not.toBe(0)
        if(!timed.success)throw Error("generic refusal")
      }).toThrow()
    })).toThrow("Git fixture infrastructure failure")
    expect(Bun.spawnSync).toBe(original)
    expect(Bun.spawnSync([binary,"--version"],{cwd:dir}).exitCode).toBe(0)
  } finally {rmSync(dir,{recursive:true,force:true})}
})
