import { expect, test } from "bun:test"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { canonical, ledgerPath, ScopedGit,sha256 } from "./scoped-git"
import { prepareScopedDecision, decisionBytes, decisionLocator, verifyScopedCombination } from "./scoped-contract"
import { approvalReceipt, identity, rulesetDigest } from "./scoped-owner"
import { verifyScopedMergeRequest } from "./scoped-merge-request"
import { withBoundedGitFixture,prepareSyntheticActivation } from "./scoped-activation-fixture"
import { ordinaryAuthorization } from "./scoped-ordinary"
import manifest from "./mutations.json"

// Real Git on Windows is substantially slower than the generic Bun default.
// Keep the same exact test assertions and a finite per-fixture budget.
const fixtureTest=(name:string,body:()=>void)=>test(name,()=>{
  if(process.platform==="win32")withBoundedGitFixture(body)
  else body()
},process.platform==="win32"?120_000:5_000)

const repo={id:identity.repoID,full_name:identity.repo,owner:{id:identity.ownerID,login:identity.owner,type:"User"},default_branch:identity.ref}
const branch="wm-fixture", number=2155,id=987987
const api="https://api.github.com/repos/"+identity.repo,web="https://github.com/"+identity.repo
const day="2026-12-30T22:",stamp=(s:string)=>day+s+"Z"
const guardName="rivet-working-memory-conformance",atlasName="Atlas Genesis freshness"
const guards={id:395644667,path:".github/workflows/guards.yml",name:"guards",state:"active"}
const atlas={id:454457389,path:".github/workflows/atlas-freshness.yml",name:atlasName,state:"active"}
const rule={id:identity.rulesetID,name:"dev-safety",target:"branch",source:identity.repo,source_type:"Repository",node_id:"fixture-rule",current_user_can_bypass:"never",
  enforcement:"active",bypass_actors:[],conditions:{ref_name:{include:["refs/heads/dev"],exclude:[]}},rules:[
    {type:"non_fast_forward"},{type:"deletion"},
    {type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,do_not_enforce_on_create:false,
      required_status_checks:[{context:atlasName,integration_id:15368},{context:guardName,integration_id:15368}]}},
    {type:"pull_request",parameters:{dismiss_stale_reviews_on_push:false,require_code_owner_review:false,require_last_push_approval:false,
      required_approving_review_count:0,required_reviewers:[],required_review_thread_resolution:false,require_extra_approval_for_unattributed_changes:true,allowed_merge_methods:["merge","rebase","squash"]}}
  ]}
const required=["AGENTS.md","bun.lock","package.json",guards.path,atlas.path,
  "script/guards/rules/protected-paths.toml","script/guards/rivet-working-memory/run.ts","script/guards/rivet-working-memory/contract.ts",
  "script/guards/rivet-working-memory/mutations.json","modules/atlas/harness/gates/genesis_freshness.py"]
const page=<T>(key:string,a:T[])=>[{total_count:a.length,[key]:a}]
const clone=<T>(x:T):T=>structuredClone(x)
type Mutable = Record<string,any> // fixture mutation only; production boundary accepts unknown
function fixture<T>(fn:(f:ReturnType<typeof setup>)=>T, changeAuthority:boolean|"lock"|"ordinary"|"inactive"=false) {
  const dir=mkdtempSync(path.join(tmpdir(),"scoped-merge-proof-"))
  try{return fn(setup(dir,changeAuthority))}finally{rmSync(dir,{recursive:true,force:true})}
}
function setup(dir:string,changeAuthority:boolean|"lock"|"ordinary"|"inactive") {
  const gitBinary=Bun.which("git")
  if(!gitBinary)throw new Error("fixture requires real Git")
  const run=(...args:string[])=>{
    const result=Bun.spawnSync([gitBinary,...args],{cwd:dir,env:{...process.env,GIT_CONFIG_GLOBAL:process.platform==="win32"?"NUL":"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}})
    if(result.exitCode!==0)throw new Error("fixture Git failed: "+result.stderr.toString())
    return result.stdout.toString().trim()
  }
  const put=(file:string,contents:string)=>{mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});writeFileSync(path.join(dir,file),contents)}
  const commit=(msg:string)=>{run("add","-A");run("commit","-qm",msg);return run("rev-parse","HEAD")}
  run("init","-q");run("config","user.name","Fixture");run("config","user.email","fixture@example.invalid");run("config","commit.gpgSign","false")
  for(const f of required)put(f,"synthetic authority workflow/policy bytes: "+f+"\n")
  put("modules/continuity/src/behavior.ts","original\n");put(ledgerPath,"[]\n")
  put("script/guards/rules/protected-paths.toml",readFileSync(path.join(import.meta.dir,"../rules/protected-paths.toml"),"utf8"))
  put("script/guards/rivet-working-memory/contract.ts",readFileSync(path.join(import.meta.dir,"contract.ts"),"utf8"))
  const parent=commit("base"),ruleset=rulesetDigest(rule),git=new ScopedGit(dir,gitBinary)
  const activation=changeAuthority==="inactive"?null:prepareSyntheticActivation(git,parent,ruleset)
  const base=activation?.base??parent
  put("modules/continuity/src/behavior.ts","new exact behavior\n")
  if(changeAuthority==="lock")put("bun.lock","authorized but changed frozen lock\n")
  else if(changeAuthority===true)put(guards.path,"authorized but changed authority workflow bytes\n")
  else if(changeAuthority==="ordinary"){
    const f="script/guards/rivet-working-memory/contract.ts",raw=readFileSync(path.join(dir,f),"utf8")
    const line='      { file: "test/working-memory-projection.test.ts", suite: "", name: "native guarded quote-only projection preserves canonical receipt across cold and warm live delegation overlay" }'
    put(f,raw.replace(line,'      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "new literal scoped operator fixture case" },\n'+line))
  }
  const draft=commit("draft")
  const decision=prepareScopedDecision(git,base,draft,{pr:number,prID:id,invariants:["WM02"],reason:"synthetic scope",replacementEvidence:["fixture only"]},ruleset)
  const locator=decisionLocator(decision)
  put(locator.path,decisionBytes(decision));run("add","-A");run("commit","--amend","--no-edit","-q")
  const head=run("rev-parse","HEAD"),virtual=run("commit-tree",run("rev-parse",head+"^{tree}"),"-p",base,"-p",head,"-m","synthetic merge")
  const proof=verifyScopedCombination(git,{base,head,virtual,pr:number,prID:id},ruleset)
  const h={ref:branch,sha:head,repo},b={ref:identity.ref,sha:base,repo},p={number,id,base:b,head:h}
  const ref=(name:string,sha:string)=>({ref:name,object:{sha,type:"commit"}})
  const labels=[[{id:111,name:locator.label}]]
  const events=[[{id:112,node_id:"fixture-owner-approval",event:"labeled",created_at:stamp("02:00"),actor:repo.owner,label:{name:locator.label}}]]
  if(changeAuthority==="ordinary"){
    const label="guardrail-approved:protected-paths"
    labels[0]!.unshift({id:110,name:label})
    events[0]!.unshift({id:111,node_id:"ordinary-owner",event:"labeled",created_at:stamp("01:50"),actor:repo.owner,label:{name:label}})
  }
  const owner=approvalReceipt(locator.label,labels,events),ordinary=ordinaryAuthorization(git,base,virtual,labels,events)
  function workflow(w:typeof guards,runId:number,checkSuite:number,created:string,finished:string,conclusion="success") {
    return {id:runId,workflow_id:w.id,name:w.name,path:w.path,event:"pull_request",repository:repo,head_repository:repo,head_sha:head,head_branch:branch,
      pull_requests:[p],run_attempt:1,status:"completed",conclusion,check_suite_id:checkSuite,created_at:stamp(created),run_started_at:stamp(created),
      updated_at:stamp(finished),html_url:web+"/actions/runs/"+runId}
  }
  const g=workflow(guards,201,301,"03:00","09:00"),a=workflow(atlas,202,302,"01:00","05:00")
  function job(r:ReturnType<typeof workflow>,jobId:number,name:string,conclusion="success") {
    return {id:jobId,run_id:r.id,run_attempt:1,workflow_name:r.name,head_branch:branch,head_sha:head,name,status:"completed",conclusion,
      html_url:web+"/actions/runs/"+r.id+"/job/"+jobId,check_run_url:api+"/check-runs/"+(jobId+1000),started_at:r.created_at,completed_at:r.updated_at,
      labels:[name.includes("windows-latest")?"windows-latest":"ubuntu-24.04"],runner_group_name:"GitHub Actions"}
  }
  function check(j:ReturnType<typeof job>,sha=head) {
    return {id:j.id+1000,name:j.name,app:{id:identity.appID},check_suite:{id:j.run_id+100},details_url:j.html_url,head_sha:sha,
      status:j.status,conclusion:j.conclusion,completed_at:j.completed_at}
  }
  // Independent frozen fixture inventory; not generated by the verifier under test.
  const nativeNames=["ubuntu-24.04","windows-latest"].flatMap(host=>["base-run","base-mutations","replacement-contract","replacement-run","replacement-mutations"].map(phase=>`rivet-working-memory-native (${host}, ${phase})`))
  const gj=["guards","rivet-working-memory-selection",nativeNames[0]!,nativeNames[1]!,guardName].map((n,i)=>job(g,401+i,n))
  gj.push(...nativeNames.slice(2).map((name,i)=>job(g,408+i,name)))
  const aj=[job(a,406,atlasName),job(a,407,"Prepare changed Genesis scopes","skipped")]
  const snapshot:Mutable={repository:repo,pull:{...p,state:"open",merged:false,draft:false,mergeable:true,mergeable_state:"clean",node_id:"fixture-pr",merge_commit_sha:virtual},
    baseRef:ref("refs/heads/dev",base),headRef:ref("refs/heads/"+branch,head),mergeRef:ref("refs/pull/"+number+"/merge",virtual),ruleset:rule,
    labelPages:labels,eventPages:events,activation:activation?.snapshot??{pull:{},labelPages:[],eventPages:[],comparison:{}},workflowRecords:[guards,atlas],runPages:page("workflow_runs",[g,a]),
    jobPages:{201:page("jobs",gj),202:page("jobs",aj)},headCheckPages:page("check_runs",[...gj,...aj].map(j=>check(j))),virtualCheckPages:page("check_runs",[])}
  const final={base,head,virtual,decisionSHA256:proof.decisionSHA256,ownerEventID:owner.id,ownerTranscript:owner.transcript,
    ruleset,approvalHead:proof.approvalHead,carrierState:"CURRENT",activationRecordSHA256:activation?.receipt.recordSHA256??"a".repeat(64),activationOwnerEventID:activation?.receipt.ownerEventID??1,activationDigest:activation?sha256(canonical(activation.receipt)):"b".repeat(64),ordinaryRuleDigest:ordinary.ordinaryRuleDigest,ordinaryOwnerEventID:ordinary.ordinaryOwnerEventID}
  const logs:Mutable={405:stamp("08:59.1234567")+" RIVET_SCOPED_FINAL "+canonical(final)+"\n",
    406:stamp("01:01.1000000")+" [command]/usr/bin/git log -1 --format=%H\r\n"+stamp("01:01.1000001")+" "+virtual+"\r\n"}
  for(const j of gj.filter(j=>nativeNames.includes(j.name))) {
    const [,host,phase]=/^rivet-working-memory-native \(([^,]+), ([^)]+)\)$/u.exec(j.name)!
    const platform=host==="windows-latest"?"win32":"linux"
    const judgeTree=run("rev-parse",(phase!.startsWith("base-")?base:virtual)+":script/guards/rivet-working-memory")
    const terminal=phase==="replacement-contract"?`Supplemental replacement contract passed, exact ${virtual}`:
      phase!.endsWith("mutations")?`Rivet actual mutation conformance passed on ${platform}, exact ${virtual}, 12`:
        `Rivet actual conformance passed on ${platform}, exact ${virtual}`
    const trips=phase!.endsWith("mutations")?manifest.map(m=>stamp("05:59.1234567")+" "+JSON.stringify({
      mutation:m.id,patchSHA256:m.sha256,test:m.name,candidate:virtual,platform,qualification:"hosted",
      baseline:"pass",altered:"intended assertion failed",restored:"pass",
    })+"\n").join(""):""
    logs[String(j.id)]=trips+stamp("06:00.1000000")+" "+terminal+"\n"+
      stamp("06:00.1000001")+` RIVET_NATIVE_PHASE_FINAL ${host} ${phase} ${base} ${head} ${virtual} ${judgeTree} owner-scoped-v2 ${g.id} 1\n`
  }
  const input=()=>({before:clone(snapshot),after:clone(snapshot),logs:clone(logs)})
  function mutate(change:(s:Mutable)=>void) {const i=input();change(i.before);i.after=clone(i.before);return i}
  return {git,base,head,virtual,locator,owner,proof,final,snapshot,input,mutate,job,check,workflow,run,dir,put}
}
const works=(i:Mutable)=>i.runPages[0].workflow_runs
const checks=(i:Mutable)=>i.headCheckPages[0].check_runs
const jobs=(i:Mutable,runID=201)=>i.jobPages[runID][0].jobs

fixtureTest("real Git-derived scope and complete synthetic REST/log observations yield only a frozen unauthorized descriptor",()=>fixture(f=>{
  const r=verifyScopedMergeRequest(f.git,f.input())
  const expected={repository:identity.repo,repositoryID:identity.repoID,ownerID:identity.ownerID,
    pr:number,prID:id,expectedHeadSHA:f.head,base:f.base,virtual:f.virtual,method:"merge",
    decisionSHA256:f.proof.decisionSHA256,approvalHead:f.proof.approvalHead,ruleset:f.proof.ruleset,policy:f.proof.policy,
    ownerEventID:f.owner.id,ownerTranscript:f.owner.transcript,activationRecordSHA256:f.final.activationRecordSHA256,
    activationOwnerEventID:f.final.activationOwnerEventID,activationDigest:f.final.activationDigest,
    ordinaryRuleDigest:f.final.ordinaryRuleDigest,ordinaryOwnerEventID:f.final.ordinaryOwnerEventID,
    checkIDs:[1405,1406],runIDs:[201,202],cutoff:"OWNER_AUTHORIZED_FINAL_REQUEST_AFTER_FRESH_OBSERVATION",
    revocationRace:"OBSERVATION_TO_SERVER_NOT_ATOMIC"}
  expect(r).toEqual({...expected,requestSHA256:sha256(canonical(expected)),authorized:false})
  expect(Object.isFrozen(r)).toBe(true);expect(Object.isFrozen(r.checkIDs)).toBe(true);expect(Object.isFrozen(r.runIDs)).toBe(true)
  expect(()=>verifyScopedMergeRequest(f.git,{...f.input(),authorized:true} as never)).toThrow("unexpected JSON fields")
  expect(()=>verifyScopedMergeRequest(f.git,{...f.input(),requestSHA256:r.requestSHA256} as never)).toThrow("unexpected JSON fields")
  expect(readFileSync(path.join(f.dir,ledgerPath),"utf8")).toBe("[]\n")
}))
fixtureTest("even an otherwise exact owner-scoped real Git authority workflow edit is refused",()=>fixture(f=>{
  expect(f.git.tree(f.base).get(guards.path)?.oid).not.toBe(f.git.tree(f.head).get(guards.path)?.oid)
  expect(f.git.tree(f.virtual).get(guards.path)?.oid).toBe(f.git.tree(f.head).get(guards.path)?.oid)
  expect(f.proof.carrierState).toBe("CURRENT")
  expect(()=>verifyScopedMergeRequest(f.git,f.input())).toThrow("authority workflow blob changed")
},true))
fixtureTest("intervening owner action, refs, run or check drift fails before proposing",()=>fixture(f=>{
  const changes=[(s:Mutable)=>s.eventPages[0].push({id:119}),
    (s:Mutable)=>s.baseRef.object.sha="1".repeat(40),(s:Mutable)=>s.mergeRef.object.sha="2".repeat(40),
    (s:Mutable)=>s.headRef.object.sha="3".repeat(40),(s:Mutable)=>works(s)[0].updated_at=stamp("09:01"),
    (s:Mutable)=>checks(s)[4].conclusion="failure",(s:Mutable)=>s.ruleset.rules[0].type="deletion"]
  for(const change of changes){const i=f.input();change(i.after);expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow("final observation drift")}
}))
fixtureTest("strict final policy, server clean PR and exact live refs are mandatory",()=>fixture(f=>{
  const changes=[(s:Mutable)=>s.ruleset.rules[2].parameters.strict_required_status_checks_policy=false,
    (s:Mutable)=>s.ruleset.rules.pop(),(s:Mutable)=>s.pull.mergeable=false,
    (s:Mutable)=>s.pull.mergeable_state="blocked",(s:Mutable)=>s.pull.draft=true,
    (s:Mutable)=>s.pull.head.repo.id=9,(s:Mutable)=>s.mergeRef.ref="refs/pull/1/merge",
    (s:Mutable)=>s.mergeRef.object.sha=f.head,(s:Mutable)=>s.baseRef.object.sha=f.head,
    (s:Mutable)=>s.headRef.object.sha=f.base]
  for(const c of changes)expect(()=>verifyScopedMergeRequest(f.git,f.mutate(c))).toThrow()
}))
fixtureTest("revoked, foreign, stale or replaced approval never matches the scoped decision",()=>fixture(f=>{
  const revoke=(s:Mutable)=>{s.labelPages[0]=[];s.eventPages[0].push({...s.eventPages[0][0],id:113,node_id:"revoked",event:"unlabeled",created_at:stamp("03:00")})}
  const foreign=(s:Mutable)=>s.eventPages[0][0].actor.id=7
  const relabel=(s:Mutable)=>s.eventPages[0].push({...s.eventPages[0][0],id:113,node_id:"reapproved",created_at:stamp("04:00")})
  const lifecycle=(s:Mutable)=>s.eventPages[0].push({...s.eventPages[0][0],id:113,node_id:"forcepush",event:"head_ref_force_pushed",created_at:stamp("03:00")})
  for(const c of [revoke,foreign,relabel,lifecycle])expect(()=>verifyScopedMergeRequest(f.git,f.mutate(c))).toThrow()
}))
fixtureTest("workflow lookalike path/name/ID, wrong repo/PR/head, wrong event, retry, or failure refuse",()=>fixture(f=>{
  const changes=[(s:Mutable)=>s.workflowRecords[0].id=1,(s:Mutable)=>s.workflowRecords[1].state="disabled_manually",
    (s:Mutable)=>works(s)[0].workflow_id=2,(s:Mutable)=>works(s)[0].path=".github/workflows/lookalike.yml",
    (s:Mutable)=>works(s)[0].name="something else",(s:Mutable)=>works(s)[0].repository.id=9,
    (s:Mutable)=>works(s)[1].head_repository.id=9,(s:Mutable)=>works(s)[0].pull_requests[0].id=1,
    (s:Mutable)=>works(s)[0].pull_requests[0].base.sha=f.head,(s:Mutable)=>works(s)[0].head_sha=f.virtual,
    (s:Mutable)=>works(s)[0].event="workflow_dispatch",(s:Mutable)=>works(s)[0].run_attempt=2,
    (s:Mutable)=>works(s)[0].conclusion="failure",(s:Mutable)=>works(s)[1].status="queued"]
  for(const c of changes)expect(()=>verifyScopedMergeRequest(f.git,f.mutate(c))).toThrow()
}))
fixtureTest("missing or skipped native/ordinary/selection/aggregate lanes or unknown extra jobs refuse",()=>fixture(f=>{
  for(const index of [0,1,2,3,4]){
    const missing=f.mutate(s=>{jobs(s).splice(index,1);s.jobPages[201][0].total_count--})
    expect(()=>verifyScopedMergeRequest(f.git,missing)).toThrow()
    for(const conclusion of ["failure","skipped","cancelled"])expect(()=>verifyScopedMergeRequest(f.git,f.mutate(s=>jobs(s)[index].conclusion=conclusion))).toThrow()
  }
  const replacement=f.mutate(s=>{jobs(s).splice(5,1);s.jobPages[201][0].total_count--})
  expect(()=>verifyScopedMergeRequest(f.git,replacement)).toThrow()
  for(const c of [(s:Mutable)=>jobs(s)[0].run_attempt=2,(s:Mutable)=>jobs(s)[0].head_sha=f.virtual,
    (s:Mutable)=>jobs(s)[0].run_id=202,(s:Mutable)=>jobs(s)[0].name="homonymous test",(s:Mutable)=>jobs(s,202)[1].conclusion="success"])
    expect(()=>verifyScopedMergeRequest(f.git,f.mutate(c))).toThrow()
}))
fixtureTest("App15368, check suite, official job URL, exact head and completion are linked; homonyms across both refs refuse",()=>fixture(f=>{
  for(const c of [(s:Mutable)=>checks(s)[4].app.id=0,(s:Mutable)=>checks(s)[4].check_suite.id=302,
    (s:Mutable)=>checks(s)[4].details_url=checks(s)[3].details_url,(s:Mutable)=>checks(s)[4].head_sha=f.virtual,
    (s:Mutable)=>checks(s)[4].completed_at=stamp("08:59"),(s:Mutable)=>checks(s)[4].status="queued",
    (s:Mutable)=>checks(s)[4].name="lookalike",(s:Mutable)=>jobs(s)[4].check_run_url=api+"/check-runs/999"])
    expect(()=>verifyScopedMergeRequest(f.git,f.mutate(c))).toThrow()
  for(const status of ["success","failure","queued"]){
    for(const key of ["headCheckPages","virtualCheckPages"]){
      const i=f.mutate(s=>{const x=s[key][0];x.total_count++;x.check_runs.push({...checks(s)[4],id:999,head_sha:key==="headCheckPages"?f.head:f.virtual,
        status:status==="queued"?"queued":"completed",conclusion:status==="queued"?null:status})})
      expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow("unknown or homonymous check")
    }
  }
}))
fixtureTest("complete listings only: missing pages, lying counts, duplicate IDs, unknown jobs refuse",()=>fixture(f=>{
  const changes=[(s:Mutable)=>s.runPages[0].total_count++,(s:Mutable)=>s.jobPages[201][0].total_count++,
    (s:Mutable)=>s.headCheckPages[0].total_count++,(s:Mutable)=>s.virtualCheckPages=[],
    (s:Mutable)=>{works(s).push(works(s)[0]);s.runPages[0].total_count++},
    (s:Mutable)=>{checks(s).push(checks(s)[0]);s.headCheckPages[0].total_count++},
    (s:Mutable)=>s.jobPages[999]=page("jobs",[])]
  for(const c of changes)expect(()=>verifyScopedMergeRequest(f.git,f.mutate(c))).toThrow()
}))
fixtureTest("older terminal prelabel official guard failure with identifiable checks is permitted; ambiguous/newer/green competitors are not",()=>fixture(f=>{
  const older=f.workflow(guards,203,303,"00:00","01:00","failure")
  const oldJob=f.job(older,500,guardName,"failure")
  const withOld=(s:Mutable)=>{
    works(s).push(clone(older));s.runPages[0].total_count++
    s.jobPages[203]=page("jobs",[clone(oldJob)]);checks(s).push(f.check(oldJob));s.headCheckPages[0].total_count++
  }
  const allowed=f.mutate(withOld);expect(verifyScopedMergeRequest(f.git,allowed).checkIDs).toEqual([1405,1406])
  for(const c of [(s:Mutable)=>works(s)[2].conclusion="success",(s:Mutable)=>works(s)[2].created_at=stamp("06:00"),
    (s:Mutable)=>works(s)[2].check_suite_id=301,(s:Mutable)=>works(s)[2].run_attempt=2,
    (s:Mutable)=>{jobs(s,203)[0].conclusion="success";checks(s).at(-1).conclusion="success"}]){
    const i=f.mutate(s=>{withOld(s);c(s)});expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow()
  }
}))
fixtureTest("scope log must contain exactly one canonical final marker, matching all independently derived fields",()=>fixture(f=>{
  const changes=[(s:Mutable)=>s[405]="none",(s:Mutable)=>s[405]+=s[405],(s:Mutable)=>s[405]=s[405].replace(f.virtual,f.head),
    (s:Mutable)=>s[405]=s[405].replace(f.owner.transcript,"a".repeat(64)),(s:Mutable)=>s[405]=stamp("08:59")+" RIVET_SCOPED_FINAL "+JSON.stringify(f.final),
    (s:Mutable)=>s[405]=s[405].replace("08:59","10:00")]
  for(const c of changes){const i=f.input();c(i.logs);expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow()}
  const missingPhase=f.input();delete missingPhase.logs[408];expect(()=>verifyScopedMergeRequest(f.git,missingPhase)).toThrow()
  const forgedPhase=f.input();forgedPhase.logs[408]=forgedPhase.logs[408].replace("replacement-contract","replacement-run")
  expect(()=>verifyScopedMergeRequest(f.git,forgedPhase)).toThrow()
}))
fixtureTest("actual Atlas checkout marker shape binds the adjacent exact virtual, not the PR head or arbitrary output",()=>fixture(f=>{
  const changes=[(s:Mutable)=>s[406]=s[406].replace(f.virtual,f.head),(s:Mutable)=>s[406]=s[406].replace("[command]/usr/bin/git log -1 --format=%H","echo"),
    (s:Mutable)=>s[406]=s[406].replace("\r\n","\r\nnoise\r\n"),(s:Mutable)=>s[406]+=s[406],
    (s:Mutable)=>s[406]=s[406].replaceAll("01:01","00:01"),(s:Mutable)=>{s[999]=s[406];delete s[406]}]
  for(const c of changes){const i=f.input();c(i.logs);expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow()}
}))



fixtureTest("exact otherwise valid scoped lock change still requires V1 at final operator boundary",()=>fixture(f=>{
  expect(f.proof.carrierState).toBe("CURRENT")
  expect(()=>verifyScopedMergeRequest(f.git,f.input())).toThrow("own admission mechanism")
},"lock"))

fixtureTest("R2 strict otherwise valid scope and official-shaped green cannot activate without immutable prior V1 record",()=>fixture(f=>{
  expect(f.proof.carrierState).toBe("CURRENT")
  expect(()=>verifyScopedMergeRequest(f.git,f.input())).toThrow("prior V1 base activation record absent")
},"inactive"))
fixtureTest("R2 current activation label removal defeats even previously green exact scoped final receipt",()=>fixture(f=>{
  const i=f.mutate(s=>{s.activation.labelPages=[[]]})
  expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow("historical V1 approval no longer active")
}))
fixtureTest("R2 old ordinary green plus fresh post-revocation scoped transcript cannot substitute current ordinary owner seal",()=>fixture(f=>{
  expect(verifyScopedMergeRequest(f.git,f.input()).authorized).toBe(false)
  const i=f.mutate(s=>{
    s.labelPages[0]=s.labelPages[0].filter((x:Mutable)=>x.name!=="guardrail-approved:protected-paths")
    s.eventPages[0].push({id:113,node_id:"ordinary-removed",event:"unlabeled",created_at:stamp("02:30"),actor:repo.owner,label:{name:"guardrail-approved:protected-paths"}})
  })
  const owner=approvalReceipt(f.locator.label,i.before.labelPages,i.before.eventPages)
  i.logs[405]=stamp("08:59.1234567")+" RIVET_SCOPED_FINAL "+canonical({...f.final,ownerTranscript:owner.transcript})+"\n"
  expect(()=>verifyScopedMergeRequest(f.git,i)).toThrow("revoked")
},"ordinary"))
