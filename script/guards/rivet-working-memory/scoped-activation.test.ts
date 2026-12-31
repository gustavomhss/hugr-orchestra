import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { ScopedGit, canonical, legacyPath, sha256 } from "./scoped-git"
import { identity, strictRulesetDigest } from "./scoped-owner"
import { activationPath, readActivationRecord, verifyActivation } from "./scoped-activation"
import { withBoundedGitFixture,prepareSyntheticActivation,syntheticActivationComparison } from "./scoped-activation-fixture"

// Real Git on Windows is substantially slower than the generic Bun default.
// Keep the same exact test assertions and a finite per-fixture budget.
const fixtureTest=(name:string,body:()=>void)=>test(name,()=>{
  if(process.platform==="win32")withBoundedGitFixture(body)
  else body()
},process.platform==="win32"?120_000:5_000)

const repo={id:identity.repoID,full_name:identity.repo,owner:{id:identity.ownerID,login:identity.owner,type:"User"}}
const pr=2345,prID=666666,cutoff="OWNER_AUTHORIZED_FINAL_REQUEST_AFTER_FRESH_OBSERVATION"
const when=(sec:number)=>"2026-12-30T21:00:"+String(sec).padStart(2,"0")+"Z"
const strictRule={id:identity.rulesetID,name:"dev-safety",target:"branch",source:identity.repo,source_type:"Repository",node_id:"synthetic-rule",
  current_user_can_bypass:"never",enforcement:"active",bypass_actors:[],conditions:{ref_name:{include:["refs/heads/dev"],exclude:[]}},
  rules:[{type:"non_fast_forward"},{type:"deletion"},
    {type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,do_not_enforce_on_create:false,
      required_status_checks:[{context:"Atlas Genesis freshness",integration_id:15368},{context:"rivet-working-memory-conformance",integration_id:15368}]}},
    {type:"pull_request",parameters:{required_approving_review_count:0,dismiss_stale_reviews_on_push:false,required_reviewers:[],
      require_code_owner_review:false,require_last_push_approval:false,required_review_thread_resolution:false,
      require_extra_approval_for_unattributed_changes:true,allowed_merge_methods:["merge","rebase","squash"]}}]}
const ruleset=strictRulesetDigest(strictRule)
type Mutable=Record<string,any> // deliberately adversarial fixture mutations only
function run(git:ScopedGit,...args:string[]) {
  const r=Bun.spawnSync([git.binary,...args],{cwd:git.cwd,env:{...process.env,GIT_CONFIG_GLOBAL:process.platform==="win32"?"NUL":"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}})
  if(r.exitCode!==0)throw new Error("fixture Git failed: "+r.stderr.toString())
  return r.stdout.toString().trim()
}
function put(git:ScopedGit,file:string,raw:string) {
  const p=path.join(git.cwd,file);mkdirSync(path.dirname(p),{recursive:true});writeFileSync(p,raw)
}
function commit(git:ScopedGit,message:string) {run(git,"add","-A");run(git,"commit","-qm",message);return run(git,"rev-parse","HEAD")}
function fixture<T>(fn:(git:ScopedGit,parent:string)=>T) {
  const dir=mkdtempSync(path.join(tmpdir(),"rivet-activation-"))
  try {
    const binary=Bun.which("git")
    if(!binary)throw new Error("fixture needs actual Git")
    const init=Bun.spawnSync([binary,"init","-q",dir])
    if(init.exitCode!==0)throw new Error("fixture Git init")
    const git=new ScopedGit(dir,binary)
    run(git,"config","user.name","Fixture");run(git,"config","user.email","fixture@example.invalid");run(git,"config","commit.gpgsign","false")
    put(git,"README.md","synthetic original dev\n")
    return fn(git,commit(git,"prior base"))
  }finally{rmSync(dir,{recursive:true,force:true})}
}
const clone=<T>(x:T):T=>structuredClone(x)

fixtureTest("strict ruleset alone, or candidate-only activation, is OFF",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  expect(git.tree(f.head).has(activationPath)).toBe(true)
  expect(git.tree(parent).has(activationPath)).toBe(false)
  expect(()=>readActivationRecord(git,parent,ruleset)).toThrow("prior V1 base activation record absent")
  expect(()=>verifyActivation(git,parent,ruleset,f.snapshot)).toThrow("prior V1 base activation record absent")
}))
fixtureTest("synthetic actual-Git historical V1 normal merge, active genuine-shaped prior approval, exact current blob and hygiene",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  expect(git.parents(f.base)).toEqual([f.parent,f.head])
  const a=readActivationRecord(git,f.base,ruleset)
  expect(a).toEqual({...f.record,recordSHA256:f.receipt.recordSHA256})
  const r=verifyActivation(git,f.base,ruleset,f.snapshot)
  expect(r).toEqual(f.receipt);expect(Object.isFrozen(r)).toBe(true);expect(Object.isFrozen(a)).toBe(true)
  put(git,"peer.md","unrelated dev advancement\n");const later=commit(git,"peer")
  const snapshot={...f.snapshot,comparison:syntheticActivationComparison(f.base,later)}
  expect(verifyActivation(git,later,ruleset,snapshot)).toEqual(r)
}))
fixtureTest("historical approval in same second is valid only when event precedes exact normal merge",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset),s:Mutable=clone(f.snapshot)
  s.eventPages[0][0].created_at=when(20)
  expect(verifyActivation(git,f.base,ruleset,s as any)).toEqual(f.receipt)
  const late={...s.eventPages[0].shift(),id:116,node_id:"late-label"}
  s.eventPages[0].push({...late,created_at:when(23)})
  expect(()=>verifyActivation(git,f.base,ruleset,s as any)).toThrow("historical V1 owner approval absent")
}))
fixtureTest("record schema, exact canonical bytes, owner/repo, strict ruleset and cutoff all immutable",()=>{
  const changes=[(x:string)=>x.replace('"version":1','"version":2'),(x:string)=>x.replace('"owner":'+identity.ownerID,'"owner":7'),
    (x:string)=>x.replace('"repository":'+identity.repoID,'"repository":7'),(x:string)=>x.replace('"pr":'+pr,'"pr":0'),
    (x:string)=>x.replace('"prID":'+prID,'"prID":1.5'),(x:string)=>x.replace(cutoff,"ALREADY_ACCEPTED"),
    (x:string)=>x.replace(ruleset,"a".repeat(64)),(x:string)=>x.replace("{",'{ "version":1,'),
    (x:string)=>x.replace("{","{ "), (x:string)=>x.replace("\n","\r\n")]
  for(const recordRaw of changes)fixture((git,parent)=>{
    const f=prepareSyntheticActivation(git,parent,ruleset,{recordRaw})
    expect(()=>readActivationRecord(git,f.base,ruleset)).toThrow()
  })
  fixture((git,parent)=>{
    const f=prepareSyntheticActivation(git,parent,ruleset)
    expect(()=>verifyActivation(git,f.base,"b".repeat(64),f.snapshot)).toThrow("strict ruleset changed")
  })
})
fixtureTest("exact historical PR identity and repository owner, normal merge metadata, base/head parents",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  const changes=[(s:Mutable)=>s.pull.id=9,(s:Mutable)=>s.pull.number=9,(s:Mutable)=>s.pull.merged=false,
    (s:Mutable)=>s.pull.state="open",(s:Mutable)=>s.pull.draft=true,(s:Mutable)=>s.pull.base.ref="main",
    (s:Mutable)=>s.pull.head.repo.id=9,(s:Mutable)=>s.pull.base.repo.owner.id=9,
    (s:Mutable)=>s.pull.base.sha=f.head,(s:Mutable)=>s.pull.head.sha=parent,(s:Mutable)=>s.pull.merge_commit_sha=f.head]
  for(const c of changes){const s:Mutable=clone(f.snapshot);c(s);expect(()=>verifyActivation(git,f.base,ruleset,s as any)).toThrow()}
  const swapped=run(git,"commit-tree",f.tree,"-p",f.head,"-p",parent,"-m","forged parents"),s:Mutable=clone(f.snapshot)
  s.pull.merge_commit_sha=swapped;s.eventPages[0][1].commit_id=swapped
  s.comparison=syntheticActivationComparison(swapped,f.base)
  expect(()=>verifyActivation(git,f.base,ruleset,s as any)).toThrow("exact normal two-parent merge")
}))
fixtureTest("historical pre-parent must lack the record; live record must remain exact historical blob",()=>{
  fixture((git,parent)=>{
    const f=prepareSyntheticActivation(git,parent,ruleset,{preexisting:true})
    expect(()=>verifyActivation(git,f.base,ruleset,f.snapshot)).toThrow("not first introduced")
  })
  fixture((git,parent)=>{
    const f=prepareSyntheticActivation(git,parent,ruleset)
    put(git,activationPath,canonical({...f.record,pr:pr+1})+"\n")
    const changed=commit(git,"changed activation record")
    expect(()=>verifyActivation(git,changed,ruleset,{...f.snapshot,comparison:syntheticActivationComparison(f.base,changed)})).toThrow()
  })
})
fixtureTest("historical decision must bind actual raw binary nondecision diff and exact canonical V1, not a newly labeled substitute",()=>{
  const changes=[(s:string)=>s.replace(/"diffSHA256": "[a-f0-9]{64}"/u,'"diffSHA256": "'+"d".repeat(64)+'"'),
    (s:string)=>s.replace('"version": 1','"version": 2'),(s:string)=>s.replace('"WM02"','"WM99"'),
    (s:string)=>s.replace('"reason": "Synthetic exact V1 activation proposal only"','"reason": ""'),
    (s:string)=>s.replace("{","{\n  \"version\": 1,"),(s:string)=>s.replace("\n","\r\n")]
  for(const decisionRaw of changes)fixture((git,parent)=>{
    const f=prepareSyntheticActivation(git,parent,ruleset,{decisionRaw})
    expect(()=>verifyActivation(git,f.base,ruleset,f.snapshot)).toThrow("historical V1 decision does not bind")
  })
  fixture((git,parent)=>{
    const f=prepareSyntheticActivation(git,parent,ruleset)
    put(git,"docs/activation-evidence-fixture.md","unapproved extra bytes\n")
    run(git,"add","-A");const tree=run(git,"write-tree"),fakeMerge=run(git,"commit-tree",tree,"-p",f.parent,"-p",f.head,"-m","forged integrated bytes")
    const s:Mutable=clone(f.snapshot);s.pull.merge_commit_sha=fakeMerge;s.eventPages[0][1].commit_id=fakeMerge
    s.comparison=syntheticActivationComparison(fakeMerge,fakeMerge)
    expect(()=>verifyActivation(git,fakeMerge,ruleset,s as any)).toThrow("historical V1 decision does not bind")
  })
})
fixtureTest("revoked, wrong actor, duplicate or reordered labels/events, absent/foreign merge event and post-merge relabel all refuse",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  const changes=[(s:Mutable)=>s.labelPages[0]=[],(s:Mutable)=>s.labelPages[0][0].name="wm-approved:"+"a".repeat(32),
    (s:Mutable)=>s.eventPages[0][0].actor.id=9,(s:Mutable)=>s.eventPages[0][0].actor.type="Bot",
    (s:Mutable)=>s.eventPages[0][0].actor.login="other",
    (s:Mutable)=>s.eventPages[0][0].event="unlabeled",(s:Mutable)=>s.eventPages[0][1].commit_id=f.head,
    (s:Mutable)=>s.eventPages[0][1].created_at=when(19),(s:Mutable)=>s.eventPages[0].splice(1,1),
    (s:Mutable)=>s.eventPages[0].push({...s.eventPages[0][0],id:116,node_id:"revoked",event:"unlabeled",created_at:when(23)}),
    (s:Mutable)=>s.eventPages[0].push({...s.eventPages[0][0],id:116,node_id:"relabeled",created_at:when(23)}),
    (s:Mutable)=>s.eventPages[0].push({...s.eventPages[0][3]}),(s:Mutable)=>s.eventPages[0].reverse(),
    (s:Mutable)=>s.labelPages.push(s.labelPages[0]),(s:Mutable)=>s.eventPages.push([])]
  for(const c of changes){const s:Mutable=clone(f.snapshot);c(s);expect(()=>verifyActivation(git,f.base,ruleset,s as any)).toThrow()}
}))
fixtureTest("owner approval invalidated by pre-merge head rewrite or lifecycle; post-merge reopen invalid",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  for(const kind of ["head_ref_force_pushed","head_ref_restored","head_ref_deleted","base_ref_changed","closed","reopened","converted_to_draft","ready_for_review"]){
    const s:Mutable=clone(f.snapshot)
    for(const e of s.eventPages[0].slice(1))e.id++
    s.eventPages[0].splice(1,0,{id:113,node_id:"invalidating",event:kind,created_at:when(15),actor:repo.owner,commit_id:null})
    expect(()=>verifyActivation(git,f.base,ruleset,s as any)).toThrow("invalidated before merge")
  }
  const s:Mutable=clone(f.snapshot);s.eventPages[0].push({id:116,node_id:"reopened",event:"reopened",created_at:when(23),actor:repo.owner,commit_id:null})
  expect(()=>verifyActivation(git,f.base,ruleset,s as any)).toThrow("rewritten after merge")
}))
fixtureTest("authenticated comparison must bind exact merge and exact current base, no diverged/behind/uncertain status",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  put(git,"peer.md","peer update");const later=commit(git,"peer")
  const changes=[(s:Mutable)=>s.comparison.url=s.comparison.url.replace(later,f.head),
    (s:Mutable)=>s.comparison.base_commit.sha=f.head,(s:Mutable)=>s.comparison.merge_base_commit.sha=parent,
    (s:Mutable)=>s.comparison.status="diverged",(s:Mutable)=>s.comparison.status="identical",
    (s:Mutable)=>s.comparison.behind_by=1,(s:Mutable)=>s.comparison.ahead_by=0]
  for(const c of changes){const s:Mutable={...clone(f.snapshot),comparison:syntheticActivationComparison(f.base,later)};c(s);expect(()=>verifyActivation(git,later,ruleset,s as any)).toThrow("authenticated ancestor")}
}))
fixtureTest("live deletion OFF and restoration of old exact record cannot reactivate historic permission (real Git first-parent ABA)",()=>fixture((git,parent)=>{
  const f=prepareSyntheticActivation(git,parent,ruleset)
  rmSync(path.join(git.cwd,activationPath));const removed=commit(git,"disable activation")
  expect(()=>readActivationRecord(git,removed,ruleset)).toThrow("prior V1 base activation record absent")
  put(git,activationPath,f.raw);const resurrected=commit(git,"restore exact old activation bytes")
  expect(git.tree(resurrected).get(activationPath)?.oid).toBe(git.tree(f.base).get(activationPath)?.oid)
  const s={...f.snapshot,comparison:syntheticActivationComparison(f.base,resurrected)}
  expect(()=>verifyActivation(git,resurrected,ruleset,s)).toThrow("rewritten/reintroduced")
  expect(readFileSync(path.join(git.cwd,activationPath),"utf8")).toBe(f.raw)
}))
