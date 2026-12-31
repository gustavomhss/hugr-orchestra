/** Assisted, read-only final proposal. Only an authenticated operator may collect
 * the raw REST pages and job logs. This module cannot confer authorization,
 * ratify a cutoff policy, contact GitHub, or execute a merge. An immutable
 * historical activation can identify the agreed policy, never grant a request. */
import { ScopedGit, canonical, equal, exactKeys, oid, requireScope,sha256,utf8 } from "./scoped-git"
import { approvalReceipt, checkRepository, identity, readPull, readRef, strictRulesetDigest } from "./scoped-owner"
import { verifyScopedCombination } from "./scoped-contract"
import { assertScopedAuthorityPolicy } from "./scoped-admission"
import { verifyActivation,type ActivationSnapshot,type ActivationReceipt } from "./scoped-activation"
import { ordinaryAuthorization } from "./scoped-ordinary"
import { expectedGuardJobs,nativePhaseNames,verifyNativePhaseReceipts,type NativePhaseContext } from "./scoped-native-topology"

type Row = Record<string, unknown>
function row(x: unknown): Row {
  requireScope(x && typeof x==="object" && !Array.isArray(x) && Object.getPrototypeOf(x)===Object.prototype, "missing REST receipt")
  return x as Row
}
function int(x: unknown) {
  requireScope(typeof x==="number" && Number.isSafeInteger(x) && x>0,"invalid receipt ID")
  return x
}
function str(x: unknown) {
  requireScope(typeof x==="string" && x.length>0,"missing receipt string")
  return x
}
function date(x:unknown) {
  const s=str(x)
  requireScope(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(s),"invalid UTC receipt")
  const n=Date.parse(s)
  requireScope(Number.isFinite(n)&&new Date(n).toISOString().slice(0,19)===s.slice(0,19),"invalid UTC receipt date")
  return n
}
function unique(items:readonly Row[], kind:string) {
  requireScope(new Set(items.map(x=>int(x.id))).size===items.length,"duplicate "+kind+" ID")
}
function pages(value:unknown,key:string):Row[] {
  requireScope(Array.isArray(value)&&value.length>0&&value.length<=10,"incomplete or oversized "+key+" pages")
  const raw=value.map(row), total=raw[0]!.total_count
  requireScope(typeof total==="number"&&Number.isSafeInteger(total)&&total>=0&&total<1000,"uncertain "+key+" total")
  const out:Row[]=[]
  for(const [i,p] of raw.entries()) {
    const a=p[key]
    requireScope(p.total_count===total&&Array.isArray(a)&&a.length<=100&&(i===raw.length-1||a.length===100),"incomplete "+key+" page")
    out.push(...a.map(row))
  }
  requireScope(out.length===total&&raw.length===Math.max(1,Math.ceil(total/100)),"incomplete "+key+" listing")
  unique(out,key)
  return out
}
const api="https://api.github.com/repos/"+identity.repo
const web="https://github.com/"+identity.repo
const workflows=[
  {id:395644667,path:".github/workflows/guards.yml",name:"guards",required:"rivet-working-memory-conformance",
    jobs:expectedGuardJobs("owner-scoped-v2")},
  {id:454457389,path:".github/workflows/atlas-freshness.yml",name:"Atlas Genesis freshness",required:"Atlas Genesis freshness",
    jobs:["Atlas Genesis freshness","Prepare changed Genesis scopes"]},
] as const
type Workflow = typeof workflows[number]
type Pull = ReturnType<typeof readPull>
type Run = {raw:Row;id:number;suite:number;created:number;finished:number;official:Workflow}
type Job = {id:number;check:number;name:string;status:string;conclusion:string;started:number;finished:number;run:Run;raw:Row}
type Verified = {pr:Pull;owner:ReturnType<typeof approvalReceipt>;proof:ReturnType<typeof verifyScopedCombination>;
  selected:readonly {workflow:Workflow;run:Run;job:Job}[];activation:ActivationReceipt;ordinary:ReturnType<typeof ordinaryAuthorization>;
  native:{context:NativePhaseContext;pages:unknown;jobs:readonly Job[]}}

/** Every listing is complete, obtained with per_page=100, filter=all (checks),
 * exact PR head and exact workflow attempt. jobPages keys enumerate the actual
 * official matched run IDs, including any older failed/canceled runs. Do not
 * mix snapshots from different observations. The REST adapter must authenticate
 * these observations and reject incomplete responses/redirects. */
export type ScopedMergeSnapshot = Readonly<{
  repository: unknown; pull:unknown; baseRef:unknown; headRef:unknown; mergeRef:unknown; ruleset:unknown
  labelPages:unknown; eventPages:unknown; activation:ActivationSnapshot; workflowRecords:unknown; runPages:unknown; jobPages:unknown
  headCheckPages:unknown; virtualCheckPages:unknown
}>
export type ScopedMergeInput = Readonly<{before:ScopedMergeSnapshot;after:ScopedMergeSnapshot;logs:Readonly<Record<string,string>>}>
export type ScopedMergeRequest = Readonly<{
  repository:typeof identity.repo; repositoryID:typeof identity.repoID; ownerID:typeof identity.ownerID
  pr:number; prID:number; expectedHeadSHA:string; base:string; virtual:string; method:"merge"
  decisionSHA256:string; approvalHead:string; ruleset:string; policy:string
  ownerEventID:number; ownerTranscript:string; activationRecordSHA256:string; activationOwnerEventID:number
  activationDigest:string; ordinaryRuleDigest:string; ordinaryOwnerEventID:number
  checkIDs:readonly number[]; runIDs:readonly number[]; cutoff:ActivationReceipt["cutoff"]
  revocationRace:"OBSERVATION_TO_SERVER_NOT_ATOMIC"; requestSHA256:string; authorized:false
}>

function verifyWorkflows(git:ScopedGit,pr:Pull,raw:unknown) {
  requireScope(Array.isArray(raw)&&raw.length===workflows.length,"missing workflow identity receipts")
  const records=raw.map(row)
  unique(records,"workflow")
  const base=git.tree(pr.base),head=git.tree(pr.head),virtual=git.tree(pr.virtual)
  for(const w of workflows) {
    const actual=records.find(x=>x.id===w.id)
    requireScope(actual?.path===w.path&&actual.name===w.name&&actual.state==="active","workflow identity/path changed")
    const blob=base.get(w.path)
    requireScope(blob?.type==="blob"&&blob.mode==="100644"&&equal(blob,head.get(w.path))&&equal(blob,virtual.get(w.path)),"authority workflow blob changed")
    git.blob(blob)
  }
}
function matchingWorkflow(r:Row):Workflow|undefined {
  const match=workflows.filter(w=>r.workflow_id===w.id||r.path===w.path||r.name===w.name)
  requireScope(match.length<=1,"ambiguous workflow identity")
  const w=match[0]
  if(w) requireScope(r.workflow_id===w.id&&r.path===w.path&&r.name===w.name,"homonymous workflow run")
  return w
}
function verifyRun(r:Row,w:Workflow,pr:Pull):Run {
  requireScope(r.event==="pull_request"&&row(r.repository).id===identity.repoID&&row(r.head_repository).id===identity.repoID&&
    oid(r.head_sha)===pr.head&&r.head_branch===pr.headRef&&r.run_attempt===1&&r.status==="completed","unqualified workflow run")
  const pulls=r.pull_requests
  requireScope(Array.isArray(pulls)&&pulls.length===1,"ambiguous workflow PR")
  const p=row(pulls[0]),h=row(p.head),b=row(p.base)
  requireScope(p.id===pr.id&&p.number===pr.number&&h.ref===pr.headRef&&b.ref===identity.ref&&
    row(h.repo).id===identity.repoID&&row(b.repo).id===identity.repoID&&oid(h.sha)===pr.head,"foreign workflow PR")
  // Some old prelabel guard run observations legitimately predate the current
  // base; only selected successful runs may bind the current base.
  oid(b.sha)
  const id=int(r.id),suite=int(r.check_suite_id),created=date(r.created_at),started=date(r.run_started_at),finished=date(r.updated_at)
  requireScope(started>=created&&finished>=started&&r.html_url===web+"/actions/runs/"+id,"workflow receipt chronology/URL")
  requireScope(["success","failure","cancelled"].includes(str(r.conclusion)),"unsupported terminal workflow conclusion")
  return {raw:r,id,suite,official:w,created,finished}
}
function verifyJob(raw:Row,run:Run,pr:Pull):Job {
  const id=int(raw.id),name=str(raw.name)
  requireScope(raw.run_id===run.id&&raw.run_attempt===1&&raw.workflow_name===run.official.name&&
    raw.head_branch===pr.headRef&&oid(raw.head_sha)===pr.head&&raw.status==="completed"&&
    raw.html_url===web+"/actions/runs/"+run.id+"/job/"+id,"foreign, incomplete or retried workflow job")
  const url=str(raw.check_run_url)
  requireScope(url.startsWith(api+"/check-runs/")&&/^[1-9]\d*$/.test(url.slice((api+"/check-runs/").length)),"missing official job check URL")
  const check=int(Number(url.slice((api+"/check-runs/").length)))
  const conclusion=str(raw.conclusion)
  requireScope(["success","failure","cancelled","skipped"].includes(conclusion),"unknown job conclusion")
  // Canceled/skipped never-started jobs may have null started_at. They never
  // satisfy a selected required lane.
  const finished=date(raw.completed_at),started=raw.started_at===null?finished:date(raw.started_at)
  requireScope(started>=run.created&&finished>=started&&finished<=run.finished,"job chronology differs from run")
  requireScope(run.official.jobs.some(s=>s===name),"unknown job in official workflow")
  return {id,check,name,status:"completed",conclusion,started,finished,run,raw}
}
function requiredJob(jobs:readonly Job[],name:string) {
  const job=jobs.find(j=>j.name===name)
  requireScope(job?.conclusion==="success"&&typeof job.raw.started_at==="string","missing genuine successful required job: "+name)
  return job
}
function prSnapshot(s:ScopedMergeSnapshot):Pull {
  checkRepository(s.repository)
  const pr=readPull(s.pull), p=row(s.pull), r=row(s.mergeRef),target=row(r.object)
  requireScope(p.mergeable===true&&p.mergeable_state==="clean","PR is not server-observed clean")
  requireScope(readRef(s.baseRef,identity.ref)===pr.base&&readRef(s.headRef,pr.headRef)===pr.head&&
    r.ref==="refs/pull/"+pr.number+"/merge"&&target.type==="commit"&&oid(target.sha)===pr.virtual,"live PR ref/virtual drift")
  return pr
}
function observe(git:ScopedGit,s:ScopedMergeSnapshot):Verified {
  const pr=prSnapshot(s),rules=strictRulesetDigest(s.ruleset)
  const proof=verifyScopedCombination(git,{base:pr.base,head:pr.head,virtual:pr.virtual,pr:pr.number,prID:pr.id},rules)
  requireScope(proof.carrierState==="CURRENT","current carrier required")
  const owner=approvalReceipt(proof.ownerLabel,s.labelPages,s.eventPages)
  requireScope(Array.isArray(s.eventPages),"missing owner event pages")
  const approval=(s.eventPages.flat() as Row[]).find(e=>e.id===owner.id)
  requireScope(approval,"missing latest owner receipt")
  const ownerTime=date(approval.created_at)
  verifyWorkflows(git,pr,s.workflowRecords)
  assertScopedAuthorityPolicy(git,pr.base,pr.virtual)
  const activation=verifyActivation(git,pr.base,rules,s.activation)
  const ordinary=ordinaryAuthorization(git,pr.base,pr.virtual,s.labelPages,s.eventPages)
  const matched=pages(s.runPages,"workflow_runs").flatMap(r=>{
    const w=matchingWorkflow(r)
    return w?[verifyRun(r,w,pr)]:[]
  })
  requireScope(new Set(matched.map(r=>r.suite)).size===matched.length,"duplicate official check suite")
  const rawJobs=row(s.jobPages)
  exactKeys(rawJobs,matched.map(r=>String(r.id)))
  const jobs=matched.flatMap(run=>pages(rawJobs[String(run.id)],"jobs").map(r=>verifyJob(r,run,pr)))
  requireScope(new Set(jobs.map(j=>j.id)).size===jobs.length&&new Set(jobs.map(j=>j.check)).size===jobs.length,"duplicate official job or check ID")
  for(const run of matched) {
    const list=jobs.filter(j=>j.run===run)
    requireScope(new Set(list.map(j=>j.name)).size===list.length,"duplicate official job name")
  }
  const selected=workflows.map(w=>{
    const candidates=matched.filter(r=>r.official===w).sort((a,b)=>b.created-a.created)
    const latest=candidates[0]
    requireScope(latest?.raw.conclusion==="success"&&oid(row(row((latest.raw.pull_requests as unknown[])[0]).base).sha)===pr.base,
      "latest official workflow does not prove current base")
    if(w.id===workflows[0].id) requireScope(latest.created>=ownerTime,"guard predates latest approval")
    for(const prior of candidates.slice(1)) {
      requireScope(prior.created<latest.created&&prior.finished<=latest.created&&prior.created<ownerTime&&prior.raw.conclusion!=="success",
        "uncertain competing official suite")
    }
    const list=jobs.filter(j=>j.run===latest)
    if(w.id===workflows[0].id) {
      requireScope(list.length===w.jobs.length,"missing one or more guard/native lanes")
      for(const name of w.jobs) requiredJob(list,name)
    } else {
      requireScope(list.length===1||list.length===2,"unexpected Atlas jobs")
      const prepare=list.find(j=>j.name==="Prepare changed Genesis scopes")
      if(prepare)requireScope(prepare.conclusion==="skipped","unexpected Atlas preparation")
    }
    return {workflow:w,run:latest,job:requiredJob(list,w.required)}
  })
  const allNames=new Set<string>(workflows.flatMap(w=>[...w.jobs]))
  const checks=[...pages(s.headCheckPages,"check_runs").map(c=>({c,sha:pr.head})),...pages(s.virtualCheckPages,"check_runs").map(c=>({c,sha:pr.virtual}))]
  requireScope(new Set(checks.map(x=>int(x.c.id))).size===checks.length,"duplicate check across head/virtual listings")
  const accounted=new Set<number>()
  for(const {c,sha} of checks) {
    const name=str(c.name)
    if(!allNames.has(name)) continue
    const id=int(c.id),job=jobs.find(j=>j.check===id)
    requireScope(job&&job.name===name&&row(c.app).id===identity.appID&&row(c.check_suite).id===job.run.suite&&
      c.details_url===job.raw.html_url&&oid(c.head_sha)===sha&&c.status==="completed"&&c.conclusion===job.conclusion,
      "unknown or homonymous check")
    const current=selected.some(x=>x.run===job.run)
    requireScope(current||job.conclusion!=="success"||!workflows.some(w=>w.required===job.name),"competing older successful required check")
    requireScope(date(c.completed_at)===job.finished,"check/job completion differs")
    // Never substitute legacy statuses or use a home-made check with the same
    // name as a workflow job. Every selected job is tied by its actual URL.
    accounted.add(id)
  }
  requireScope(jobs.every(j=>accounted.has(j.check)),"incomplete official check coverage")
  const guard=selected[0]!
  const phaseNames=nativePhaseNames("owner-scoped-v2")
  const nativeJobs=jobs.filter(j=>j.run===guard.run&&phaseNames.includes(j.name))
  requireScope(nativeJobs.length===phaseNames.length,"incomplete actual native phase jobs")
  const tree=(revision:string)=>oid(utf8(git.read("rev-parse",revision+":script/guards/rivet-working-memory")).trim())
  const context:NativePhaseContext={base:pr.base,head:pr.head,virtual:pr.virtual,
    baseJudgeTree:tree(pr.base),replacementJudgeTree:tree(pr.virtual),policy:"owner-scoped-v2",runID:guard.run.id,attempt:1,headBranch:pr.headRef}
  return {pr,owner,proof,selected,activation,ordinary,native:{context,pages:rawJobs[String(guard.run.id)],jobs:nativeJobs}}
}
const logLine=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z) (.*)$/u
function logLines(raw:unknown) {
  requireScope(typeof raw==="string"&&raw.length>0&&raw.length<=64*1024*1024&&!raw.includes("\0"),"missing/oversized authenticated job log")
  return raw.split(/\r?\n/u)
}
function verifyLogs(o:Verified,logs:unknown) {
  const [guard,atlas]=o.selected
  requireScope(guard&&atlas,"missing selected job receipts")
  const phaseIDs=o.native.jobs.map(j=>String(j.id))
  const raw=exactKeys(logs,[String(guard.job.id),String(atlas.job.id),...phaseIDs])
  const phaseLogs=Object.fromEntries(phaseIDs.map(id=>[id,raw[id]]))
  const phaseReceipts=verifyNativePhaseReceipts(o.native.context,o.native.pages,phaseLogs,true)
  requireScope(phaseReceipts.length===o.native.jobs.length&&phaseReceipts.every(r=>o.native.jobs.some(j=>j.id===r.id&&j.check===r.checkId&&j.name===r.name)),
    "native phase logs do not match authenticated App15368 job checks")
  const expected={base:o.pr.base,head:o.pr.head,virtual:o.pr.virtual,decisionSHA256:o.proof.decisionSHA256,
    ownerEventID:o.owner.id,ownerTranscript:o.owner.transcript,ruleset:o.proof.ruleset,approvalHead:o.proof.approvalHead,carrierState:"CURRENT",
    activationRecordSHA256:o.activation.recordSHA256,activationOwnerEventID:o.activation.ownerEventID,activationDigest:sha256(canonical(o.activation)),
    ordinaryRuleDigest:o.ordinary.ordinaryRuleDigest,ordinaryOwnerEventID:o.ordinary.ordinaryOwnerEventID}
  const marker="RIVET_SCOPED_FINAL "
  const marked=logLines(raw[String(guard.job.id)]).map(line=>logLine.exec(line)).filter(m=>m?.[2]?.startsWith(marker))
  requireScope(marked.length===1&&marked[0]?.[2]===marker+canonical(expected),"missing, ambiguous or stale final guard receipt")
  const at=date(marked[0]![1])
  requireScope(at>=guard.job.started&&at<=guard.job.finished+999,"guard log outside job interval")
  const lines=logLines(raw[String(atlas.job.id)])
  const command="[command]/usr/bin/git log -1 --format=%H"
  const indices=lines.flatMap((line,i)=>logLine.exec(line)?.[2]===command?[i]:[])
  requireScope(indices.length===1,"missing or ambiguous Atlas checkout marker")
  const i=indices[0]!,a=logLine.exec(lines[i]!),b=logLine.exec(lines[i+1]??"")
  requireScope(a&&b&&b[2]===o.pr.virtual,"Atlas checkout is not exact live virtual")
  const t1=date(a[1]),t2=date(b[1])
  requireScope(t1>=atlas.job.started&&t2>=t1&&t2<=atlas.job.finished+999,"Atlas checkout log outside exact job interval")
}
/** No caller-provided workflow/check label or normalized success flag. Strictly
 * rederive the Git scope, verify the raw API receipts and immutable job logs.
 * Even a positive result is not a final-request authorization. Historical
 * activation authenticates the cutoff policy, not permission to dispatch.
 * The external operator needs genuine owner authority for this exact request
 * and must re-observe immediately before dispatch; label revocation remains
 * non-atomic between the latest observation and server processing. */
export function verifyScopedMergeRequest(git:ScopedGit,input:ScopedMergeInput):ScopedMergeRequest {
  exactKeys(input,["before","after","logs"])
  // Structural byte-equivalence of both complete read-only observations is
  // deliberately conservative. It does not prove an atomic server transaction.
  requireScope(canonical(input.before)===canonical(input.after),"final observation drift")
  const o=observe(git,input.before)
  verifyLogs(o,input.logs)
  const material={repository:identity.repo,repositoryID:identity.repoID,ownerID:identity.ownerID,
    pr:o.pr.number,prID:o.pr.id,expectedHeadSHA:o.pr.head,base:o.pr.base,virtual:o.pr.virtual,method:"merge",
    decisionSHA256:o.proof.decisionSHA256,approvalHead:o.proof.approvalHead,ruleset:o.proof.ruleset,policy:o.proof.policy,
    ownerEventID:o.owner.id,ownerTranscript:o.owner.transcript,activationRecordSHA256:o.activation.recordSHA256,
    activationOwnerEventID:o.activation.ownerEventID,activationDigest:sha256(canonical(o.activation)),
    ordinaryRuleDigest:o.ordinary.ordinaryRuleDigest,ordinaryOwnerEventID:o.ordinary.ordinaryOwnerEventID,
    checkIDs:Object.freeze(o.selected.map(x=>x.job.check)),runIDs:Object.freeze(o.selected.map(x=>x.run.id)),
    cutoff:o.activation.cutoff,revocationRace:"OBSERVATION_TO_SERVER_NOT_ATOMIC"} as const
  // The digest binds the precise read-only proposal, with no caller-provided
  // approval bit. It is not a capability or an authorization receipt.
  return Object.freeze({...material,requestSHA256:sha256(canonical(material)),authorized:false})
}
