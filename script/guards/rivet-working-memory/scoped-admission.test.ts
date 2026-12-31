import { expect,test } from "bun:test"
import { mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { scopedActivationPath,scopedRoute, select } from "./contract"
import { anchorAdditionsOnly, assertScopedAuthorityPolicy, finalMarker, sameScopedReceipt, verifyScopedReceipt, type ScopedAdmissionReceipt } from "./scoped-admission"
import { ScopedGit, canonical, ledgerPath,sha256 } from "./scoped-git"
import { decisionBytes,decisionLocator,prepareScopedDecision } from "./scoped-contract"
import { identity, rulesetDigest, strictRulesetDigest, type PullSnapshot } from "./scoped-owner"
import { verifyActiveWorkflow,readHostedScopedPreview } from "./scoped-host"

// Real Git on Windows is substantially slower than the generic Bun default.
// Keep the same exact test assertions and a finite per-fixture budget.
const fixtureTest=(name:string,body:()=>void)=>test(name,()=>{
  if(process.platform==="win32")withBoundedGitFixture(body)
  else body()
},process.platform==="win32"?120_000:5_000)

import { withBoundedGitFixture,prepareSyntheticActivation } from "./scoped-activation-fixture"
import { ordinaryAuthorization,ordinaryRequirement } from "./scoped-ordinary"

const recordPath="docs/specs/rivet/working-memory-decisions/"+"a".repeat(64)+".json"
const ad=(file:string)=>({path:file,before:"000000",after:"100644",status:"A"})
test("migration: V1 remains the legacy route and scoped history cannot be changed or bypassed",()=>{
  expect(scopedRoute([ad("docs/guide.md")])).toBe("legacy")
  expect(select([ad("docs/guide.md")])).toEqual({mode:"na",judge:[]})
  expect(scopedRoute([ad(scopedActivationPath)])).toBe("legacy"); expect(select([ad(scopedActivationPath)]).judge).toEqual([scopedActivationPath])
  expect(scopedRoute([ad(recordPath)])).toBe("scoped")
  expect(select([ad(recordPath)])).toEqual({mode:"affected",judge:[recordPath]})
  for(const bad of [
    [{...ad(recordPath),before:"100644",status:"M"}],
    [{...ad(recordPath),before:"100644",after:"000000",status:"D"}],
    [{...ad(recordPath),after:"100755"}],
    [ad(recordPath),ad(recordPath.replace(/a{64}/,"b".repeat(64)))],
    [ad(recordPath),ad("docs/specs/rivet/working-memory-change-decision.json")],
    [ad(recordPath.replace("working-memory-decisions","Working-Memory-Decisions"))],
    [ad(recordPath.replace("working-memory-decisions","working-memory-decisions."))],
    [ad("docs/specs/rivet/working-memory-decisions")],
    [ad("docs/specs/RIVET~1/working-memory-decisions/a.json")],
    [ad("docs/specs/rivet/WORKIN~1/a.json")],
    [ad("docs/specs/rivet.")]
  ]) expect(()=>select(bad)).toThrow("immutable exact record")
})
test("migration: actual base contract permits only the four literal directed-retirement anchor additions",()=>{
  const before=readFileSync(path.join(import.meta.dir,"contract.ts"),"utf8")
  const line='      { file: "test/working-memory-projection.test.ts", suite: "", name: "native guarded quote-only projection preserves canonical receipt across cold and warm live delegation overlay" }'
  const adds=[
    '      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native unrelated fresh owner text cannot retire guarded memory" },',
    '      { file: "test/working-memory-semantic-display-diagnostic.test.ts", suite: "Native Rivet directed retirement", name: "native QuestionV2 directed owner selection binds actual durable retirement custody" },',
    '      { file: "test/working-memory-semantic-display-diagnostic.test.ts", suite: "Native Rivet directed retirement", name: "native QuestionV2 owner keeps item binds actual durable retirement custody" },',
    '      { file: "test/working-memory-semantic-display-diagnostic.test.ts", suite: "Native Rivet directed retirement", name: "native QuestionV2 unrelated question with same choice binds actual durable retirement custody" },',
  ]
  const after=before.replace(line,adds.join("\n")+"\n"+line)
  expect(anchorAdditionsOnly(before,after)).toBe(4)
  for(const bad of [
    after.replace("scopedRoute(changes)","void changes"),
    after.replace("WM12","WM99"),
    after.replace('file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native unrelated fresh owner text','file: "test/not-present.test.ts", suite: "Native Rivet maintenance", name: "native unrelated fresh owner text'),
    after.replace(adds[0]!,adds[0]!.replace('name: "','name: (()=>{ throw Error("no") })(), other: "')),
    after.replace(adds[1]!,adds[0]!),
    before.replace(line,"")
  ]) expect(()=>anchorAdditionsOnly(before,bad)).toThrow()
})
const ruleBase={id:identity.rulesetID,name:"dev-safety",target:"branch",source:identity.repo,source_type:"Repository",node_id:"synthetic-rule",current_user_can_bypass:"never",enforcement:"active",bypass_actors:[],conditions:{ref_name:{include:["refs/heads/dev"],exclude:[]}}}
const status={type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,do_not_enforce_on_create:false,
  required_status_checks:[{context:"Atlas Genesis freshness",integration_id:15368},{context:"rivet-working-memory-conformance",integration_id:15368}]}}
const prRule={type:"pull_request",parameters:{required_approving_review_count:0,dismiss_stale_reviews_on_push:false,required_reviewers:[],require_code_owner_review:false,require_last_push_approval:false,required_review_thread_resolution:false,require_extra_approval_for_unattributed_changes:true,allowed_merge_methods:["merge","squash","rebase"]}}
const strict={...ruleBase,rules:[{type:"deletion"},{type:"non_fast_forward"},status,prRule]}
const ruleHash=strictRulesetDigest(strict)
test("migration: V2 stays OFF until strict no-bypass required PR protection actually observed",()=>{
  expect(ruleHash).toBe(rulesetDigest(strict))
  expect(()=>strictRulesetDigest({...strict,rules:strict.rules.slice(0,3)})).toThrow("strict protected PR")
  expect(()=>strictRulesetDigest({...strict,rules:[...strict.rules.slice(0,2),{...status,parameters:{...status.parameters,strict_required_status_checks_policy:false}},prRule]})).toThrow("strict protected PR")
  expect(()=>strictRulesetDigest({...strict,bypass_actors:[{actor_id:1}]})).toThrow("bypass")
  expect(()=>strictRulesetDigest({...strict,rules:[...strict.rules.slice(0,3),{...prRule,parameters:{...prRule.parameters,require_extra_approval_for_unattributed_changes:false}}]})).toThrow("PR rule")
})
test("strict PR rules require the exact GitHub thread-resolution field, never a guessed alias",()=>{
  const {required_review_thread_resolution,...other}=prRule.parameters
  const hash=(parameters:Record<string,unknown>)=>strictRulesetDigest({...strict,rules:[...strict.rules.slice(0,3),{type:"pull_request",parameters}]})
  expect(hash({...other,required_review_thread_resolution,allowed_merge_methods:["rebase","merge","squash"]})).toBe(ruleHash)
  expect(()=>hash({...other,required_review_thread_resolution:true})).toThrow("PR rule")
  for(const forbidden of [other,{...other,require_review_thread_resolution:false},
    {...prRule.parameters,require_review_thread_resolution:false},{...prRule.parameters,unexpected:false}])
    expect(()=>hash(forbidden)).toThrow("unexpected JSON fields")
})
test("migration: authentic workflow identity must be exact, even for a homonymous check",()=>{
  const p:PullSnapshot={number:42,id:123,node:"node",base:"b".repeat(40),head:"h".replace("h","a").repeat(40),headRef:"scope-test",virtual:"c".repeat(40)}
  const repo={id:identity.repoID}
  const run={id:7,workflow_id:395644667,path:".github/workflows/guards.yml",name:"guards",event:"pull_request",run_attempt:1,status:"in_progress",head_sha:p.head,
    repository:repo,head_repository:repo,pull_requests:[{number:p.number,id:p.id,base:{ref:"dev",sha:p.base,repo},head:{ref:p.headRef,sha:p.head,repo}}]}
  const workflow={id:395644667,path:".github/workflows/guards.yml",name:"guards",state:"active"}
  expect(verifyActiveWorkflow(run,workflow,p,7).id).toBe(7)
  for(const altered of [{...run,workflow_id:1},{...run,path:".github/workflows/homonym.yml"},{...run,run_attempt:2},
    {...run,head_sha:"d".repeat(40)},{...run,pull_requests:[]},{...run,status:"completed"}])
    expect(()=>verifyActiveWorkflow(altered,workflow,p,7)).toThrow()
  expect(()=>verifyActiveWorkflow(run,{...workflow,state:"disabled_manually"},p,7)).toThrow()
  expect(()=>readHostedScopedPreview(true)).toThrow("not a supported hosted")
})
function fixture<T>(f:(args:{git:ScopedGit;base:string;head:string;virtual:string;receipt:ScopedAdmissionReceipt;run:(...args:string[])=>string;put:(p:string,s:string)=>void})=>T,extraPath?:string) {
  const dir=mkdtempSync(path.join(tmpdir(),"rivet-admission-")),binary=Bun.which("git")!
  function run(...args:string[]) {
    const r=Bun.spawnSync([binary,...args],{cwd:dir,env:{...process.env,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:process.platform==="win32"?"NUL":"/dev/null"}})
    if(r.exitCode!==0)throw Error(r.stderr.toString());return r.stdout.toString().trim()
  }
  function put(file:string,raw:string) {mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});writeFileSync(path.join(dir,file),raw)}
  try {
    run("init","-q");run("config","user.email","fixture@example.invalid");run("config","user.name","Fixture");run("config","commit.gpgsign","false")
    for(const file of ["AGENTS.md","bun.lock","package.json",".github/workflows/guards.yml",".github/workflows/atlas-freshness.yml",
      "script/guards/rules/protected-paths.toml","script/guards/rivet-working-memory/run.ts","script/guards/rivet-working-memory/contract.ts",
      "script/guards/rivet-working-memory/mutations.json","modules/atlas/harness/gates/genesis_freshness.py"])put(file,"policy "+file+"\n")
    put("script/guards/rules/protected-paths.toml",readFileSync(path.join(import.meta.dir,"../rules/protected-paths.toml"),"utf8"))
    put("script/guards/rivet-working-memory/contract.ts",readFileSync(path.join(import.meta.dir,"contract.ts"),"utf8"))
    const target="modules/continuity/src/example.ts", peer="modules/continuity/src/peer.ts"
    put(target,"old\n");put(peer,"peer\n")
    const stamp=(file:string)=>"100644:"+run("hash-object",file)
    const a={decision:"updated",documents:["S4:continuity"],sources:{[target]:stamp(target),[peer]:stamp(peer)},note:"old"}
    put(ledgerPath,JSON.stringify([a],null,2)+"\n")
    run("add","-A");run("commit","-qm","base");const parent=run("rev-parse","HEAD"), initialGit=new ScopedGit(dir,binary); const activation=prepareSyntheticActivation(initialGit,parent,ruleHash),base=activation.base
    put(target,"new\n"); if(extraPath)put(extraPath,"exact otherwise authorized shared premise mutation\n")
    const b={decision:"updated",documents:["S4:continuity"],sources:{[target]:stamp(target)},note:"new"}
    put(ledgerPath,JSON.stringify([{...a,sources:{[peer]:stamp(peer)}},b],null,2)+"\n")
    run("add","-A");run("commit","-qm","draft");const draft=run("rev-parse","HEAD")
    const git=new ScopedGit(dir,binary)
    const d=prepareScopedDecision(git,base,draft,{pr:42,prID:123,invariants:["WM02"],reason:"synthetic",replacementEvidence:["fixture"]},ruleHash),loc=decisionLocator(d)
    put(loc.path,decisionBytes(d));run("add","-A");run("commit","--amend","--no-edit","-q");const head=run("rev-parse","HEAD")
    const virtual=run("commit-tree",run("rev-parse",head+"^{tree}"),"-p",base,"-p",head,"-m","virtual")
    return f({git,base,head,virtual,run,put,receipt:{base,head,virtual,pr:42,prID:123,approvalHead:head,decisionSHA256:loc.full,
      ownerEventID:1,ownerTranscript:"d".repeat(64),ruleset:ruleHash,carrierState:"CURRENT",workflowRunID:7,activationRecordSHA256:activation.receipt.recordSHA256,activationOwnerEventID:activation.receipt.ownerEventID,activationDigest:sha256(canonical(activation.receipt)),ordinaryRuleDigest:sha256(canonical(ordinaryRequirement(git,base,virtual))),ordinaryOwnerEventID:0}})
  } finally {rmSync(dir,{recursive:true,force:true})}
}
fixtureTest("migration: native structural receipt exact on real Git; reobservation refuses drift",()=>fixture(({git,base,head,virtual,receipt})=>{
  const raw=canonical(receipt)
  expect(verifyScopedReceipt(git,{base,head,virtual},raw)).toEqual(receipt)
  expect(sameScopedReceipt(raw,raw)).toEqual(receipt)
  expect(finalMarker(receipt)).toContain("RIVET_SCOPED_FINAL ")
  for(const modified of [{...receipt,ownerEventID:2},{...receipt,ownerTranscript:"e".repeat(64)},{...receipt,workflowRunID:8},{...receipt,ruleset:"e".repeat(64)}])
    expect(()=>sameScopedReceipt(raw,canonical(modified))).toThrow("drift")
  expect(()=>verifyScopedReceipt(git,{base,head,virtual},canonical({...receipt,decisionSHA256:"e".repeat(64)}))).toThrow("actual Git scope")
  expect(()=>verifyScopedReceipt(git,{base,head,virtual},raw+"\n")).toThrow("noncanonical")
}))
fixtureTest("migration: actual Git scope cannot authorize changes to self mechanism under V2",()=>fixture(({git,base,head,virtual,run,put})=>{
  expect(()=>assertScopedAuthorityPolicy(git,base,virtual)).not.toThrow()
  for(const file of [".github/workflows/guards.yml","script/guards/rivet-working-memory/run.ts","script/guards/rivet-working-memory/scoped-owner.ts","script/guards/rivet-working-memory/contract.test.ts","bun.lock","AGENTS.md","docs/specs/rivet/working-memory.md","docs/specs/rivet/scoped-approval-activation.json","apps/cli/test/fixture/frontier-native-behavior.ts","apps/cli/test/fixture/rivet-operator-flow.ts","apps/cli/test/fixture/rivet-operator-positive.ts","apps/cli/test/fixture/rivet-atlas-native-behavior.ts","packages/core/script/guard.ts","modules/example/Dockerfile"]) {
    run("checkout","-q","--detach",head);put(file,"changed authority\n");run("add","-A")
    const v=run("commit-tree",run("write-tree"),"-p",base,"-p",head,"-m","invalid")
    expect(()=>assertScopedAuthorityPolicy(git,base,v)).toThrow("own admission mechanism")
  }
}))

fixtureTest("R2 ordinary exact base rule requires current named owner approval even after old green",()=>fixture(({git,base,head,virtual,run,put})=>{
  run("checkout","-q","--detach",head)
  const file="script/guards/rivet-working-memory/contract.ts"
  const before=git.blob(git.tree(base).get(file))
  const line='      { file: "test/working-memory-projection.test.ts", suite: "", name: "native guarded quote-only projection preserves canonical receipt across cold and warm live delegation overlay" }'
  const add='      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "new literal ordinary fixture case" },'
  put(file,before.replace(line,add+"\n"+line));run("add","-A")
  const v=run("commit-tree",run("write-tree"),"-p",base,"-p",head,"-m","ordinary proof")
  expect(()=>assertScopedAuthorityPolicy(git,base,v)).not.toThrow()
  expect(ordinaryRequirement(git,base,v).paths).toEqual([file])
  const label="guardrail-approved:protected-paths",actor={id:identity.ownerID,login:identity.owner,type:"User"}
  const ev={id:1,node_id:"ordinary",event:"labeled",created_at:"2026-12-30T00:00:01Z",actor,label:{name:label}}
  expect(ordinaryAuthorization(git,base,v,[[{id:1,name:label}]],[[ev]]).ordinaryOwnerEventID).toBe(1)
  expect(()=>ordinaryAuthorization(git,base,v,[[]],[[ev,{...ev,id:2,node_id:"revoked",event:"unlabeled",created_at:"2026-12-30T00:00:02Z"}]])).toThrow("revoked")
  expect(()=>ordinaryAuthorization(git,base,v,[[{id:1,name:label}]],[[{...ev,actor:{...actor,id:9}}]])).toThrow("foreign actor")
  expect(()=>ordinaryAuthorization(git,base,v,[[{id:1,name:"guardrail-approved:other"}]],[[ev]])).toThrow("other ordinary waiver")
  expect(ordinaryAuthorization(git,base,virtual,[[]],[[]]).ordinaryOwnerEventID).toBe(0)
}))
fixtureTest("R2 only exact enumerated native evidence remains admissible; shared fixtures require V1",()=>fixture(({git,base,head,run,put})=>{
  run("checkout","-q","--detach",head)
  put("modules/continuity/test/v2-tools.test.ts","exact enumerated evidence\n");run("add","-A")
  const v=run("commit-tree",run("write-tree"),"-p",base,"-p",head,"-m","enumerated evidence")
  expect(()=>assertScopedAuthorityPolicy(git,base,v)).not.toThrow()
  run("checkout","-q","--detach",head)
  put("modules/continuity/test/unlisted-shared-fixture.ts","unlisted premise\n");run("add","-A")
  const bad=run("commit-tree",run("write-tree"),"-p",base,"-p",head,"-m","shared premise")
  expect(()=>assertScopedAuthorityPolicy(git,base,bad)).toThrow("own admission mechanism")
}))

fixtureTest("R2 canonical Git-derived receipt cannot authorize the six shared premises plus nested controls",()=>{
  for(const path of ["docs/specs/rivet/working-memory.md","script/guards/rivet-working-memory/contract.test.ts","apps/cli/test/fixture/frontier-native-behavior.ts","apps/cli/test/fixture/rivet-operator-flow.ts","apps/cli/test/fixture/rivet-operator-positive.ts","apps/cli/test/fixture/rivet-atlas-native-behavior.ts","packages/core/script/guard.ts","modules/example/Dockerfile"]) fixture(({git,base,head,virtual,receipt})=>{
    expect(()=>verifyScopedReceipt(git,{base,head,virtual},canonical(receipt))).toThrow("own admission mechanism")
  },path)
})
