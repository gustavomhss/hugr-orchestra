/** Structural verification of the native guards job matrix. The caller must
 * independently authenticate the REST pages, immutable job logs, workflow and
 * expected Git identities. A match is not an owner approval or a merge grant. */
import { Buffer } from "node:buffer"
import { oid, requireScope } from "./scoped-git"
import { identity } from "./scoped-owner"
import frozenMutations from "./mutations.json"

export type NativePolicy = "unchanged" | "bootstrap" | "owner-decision" | "owner-scoped-v2"
export type NativePhaseContext = Readonly<{
  base: string; head: string; virtual: string; baseJudgeTree: string; replacementJudgeTree: string
  policy: NativePolicy; runID: number; attempt: 1; headBranch: string
}>

const hosts = ["ubuntu-24.04", "windows-latest"] as const
const phases = ["base-run", "base-mutations", "replacement-contract", "replacement-run", "replacement-mutations"] as const
const selector = "rivet-working-memory-selection"
const aggregate = "rivet-working-memory-conformance"
const web = "https://github.com/" + identity.repo
const checks = "https://api.github.com/repos/" + identity.repo + "/check-runs/"

function coordinates(policy: NativePolicy) {
  requireScope(["unchanged","bootstrap","owner-decision","owner-scoped-v2"].includes(policy), "unknown native policy")
  const selected = policy === "owner-decision" || policy === "owner-scoped-v2" ? phases : phases.slice(0,2)
  return hosts.flatMap(host => selected.map(phase => ({
    host, phase, name: "rivet-working-memory-native (" + host + ", " + phase + ")",
  })))
}
type Coordinate = ReturnType<typeof coordinates>[number]
export function nativePhaseNames(policy: NativePolicy): readonly string[] {
  return coordinates(policy).map(x => x.name)
}
export function expectedGuardJobs(policy: NativePolicy): readonly string[] {
  return ["guards", selector, ...nativePhaseNames(policy), aggregate]
}

type Row = Record<string,unknown>
function record(value: unknown): Row {
  requireScope(value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype, "invalid native REST record")
  return value as Row
}
function id(value: unknown) {
  requireScope(typeof value === "number" && Number.isSafeInteger(value) && value > 0, "invalid native receipt ID")
  return value
}
// REST job times have second precision, whereas raw log lines carry fractional
// seconds: keep both the lower and upper edges of the reported precision.
function instant(value: unknown) {
  requireScope(typeof value === "string", "missing native UTC timestamp")
  const m=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/u.exec(value)
  requireScope(m, "invalid native UTC timestamp")
  const ms=Date.parse(m[1]+"Z")
  requireScope(Number.isFinite(ms) && new Date(ms).toISOString().slice(0,19) === m[1], "invalid native timestamp date")
  const fraction=m[2] ?? ""
  const first=BigInt(ms)*1_000_000n + BigInt(fraction.padEnd(9,"0"))
  return {first, last:first + 10n ** BigInt(9-fraction.length) - 1n}
}
function validateContext(ctx: NativePhaseContext, final: boolean) {
  record(ctx)
  for(const hash of [ctx.base,ctx.head,ctx.virtual,ctx.baseJudgeTree,ctx.replacementJudgeTree]) {
    requireScope(oid(hash) !== "0".repeat(40), "native proof requires an actual Git object")
  }
  id(ctx.runID)
  requireScope(ctx.attempt===1 && typeof final==="boolean" && typeof ctx.headBranch==="string" && ctx.headBranch.length>0
    && ctx.headBranch.length<=1024 && !/[\s\u0000-\u001f\u007f]/u.test(ctx.headBranch), "invalid native run identity")
}

function jobFacts(value: unknown, ctx: NativePhaseContext, final: boolean) {
  const raw=record(value), jobID=id(raw.id)
  requireScope(typeof raw.name==="string" && raw.workflow_name==="guards" && raw.run_id===ctx.runID && raw.run_attempt===1
    && raw.head_branch===ctx.headBranch && raw.head_sha===ctx.head && raw.html_url===web+"/actions/runs/"+ctx.runID+"/job/"+jobID,
  "foreign or retried native job")
  requireScope(typeof raw.check_run_url==="string" && raw.check_run_url.startsWith(checks), "foreign native check URL")
  const checkId=id(Number(raw.check_run_url.slice(checks.length)))
  requireScope(raw.check_run_url===checks+checkId, "noncanonical native check URL")
  const started=instant(raw.started_at)
  const facts={name:raw.name,id:jobID,checkId,started:started.first,labels:raw.labels,runnerGroup:raw.runner_group_name}
  if(raw.name===aggregate && !final) {
    requireScope(raw.status==="in_progress" && raw.conclusion===null && raw.completed_at===null, "aggregate is not actually running")
    return {...facts,finished:null}
  }
  requireScope(raw.status==="completed" && raw.conclusion==="success", "required actual job did not succeed")
  const finished=instant(raw.completed_at)
  requireScope(started.first<=finished.last, "invalid native job interval")
  return {...facts,finished:finished.last}
}

const terminalPrefixes=["Rivet actual conformance passed","Rivet actual mutation conformance passed","Supplemental replacement contract passed"]
const receiptPrefix="RIVET_NATIVE_PHASE_FINAL"
const byteLimit=64*1024*1024
function verifyLog(ctx: NativePhaseContext, c: Coordinate, raw: string, start: bigint, end: bigint) {
  const platform=c.host==="windows-latest" ? "win32" : "linux"
  const driver=c.phase==="replacement-contract" ? "Supplemental replacement contract passed, exact "+ctx.virtual
    : c.phase.endsWith("-mutations") ? "Rivet actual mutation conformance passed on "+platform+", exact "+ctx.virtual+", 12"
    : "Rivet actual conformance passed on "+platform+", exact "+ctx.virtual
  const judge=c.phase.startsWith("base-") ? ctx.baseJudgeTree : ctx.replacementJudgeTree
  const marker=[receiptPrefix,c.host,c.phase,ctx.base,ctx.head,ctx.virtual,judge,ctx.policy,ctx.runID,ctx.attempt].join(" ")
  const isMutationPhase=c.phase.endsWith("-mutations")
  requireScope(frozenMutations.length===12 && frozenMutations.every((item,i)=>item.id==="WM"+String(i+1).padStart(2,"0")
    && /^[0-9a-f]{64}$/u.test(item.sha256)), "invalid frozen mutation inventory")
  let mutationCount=0
  let mutationAt: bigint | undefined
  let driverAt: bigint | undefined
  let closed=false
  // Ordinary Action output can contain untimestamped continuation lines. Such
  // lines never constitute evidence. Inspect expected marker families exactly,
  // without allocating an array proportional to the number of log lines.
  for(let pos=0;pos<raw.length;) {
    const nl=raw.indexOf("\n",pos), until=nl===-1 ? raw.length : nl
    const line=raw.slice(pos,until > pos && raw[until-1]==="\r" ? until-1 : until)
    pos=until+1
    const space=line.indexOf(" ")
    const text=line.slice(space+1)
    const isMarker=text.startsWith(receiptPrefix)
    // Driver emits one canonical JSON row only AFTER the actual green,
    // intended red and restored green executions. Match the entire row
    // against the archived frozen inventory, not a caller-provided count.
    const isMutation=/^\s*\{\s*"mutation"\s*:/u.test(text)
    requireScope(!/^\s*\{\s*"mutation"\s*:/u.test(line), "untimestamped mutation receipt")
    if(isMutation) {
      const item=frozenMutations[mutationCount]
      const at=instant(line.slice(0,space)).first
      requireScope(isMutationPhase && !closed && driverAt===undefined && item!==undefined && at>=start && at<=end
        && (mutationAt===undefined || mutationAt<=at), "foreign, extra or unordered mutation receipt")
      requireScope(text===JSON.stringify({mutation:item.id,patchSHA256:item.sha256,test:item.name,candidate:ctx.virtual,
        platform,qualification:"hosted",baseline:"pass",altered:"intended assertion failed",restored:"pass"}), "missing or mixed canonical mutation receipt")
      mutationCount++; mutationAt=at
      continue
    }
    if(!isMarker && !terminalPrefixes.some(prefix=>text.startsWith(prefix))) {
      requireScope(!line.startsWith(receiptPrefix) && !terminalPrefixes.some(prefix=>line.startsWith(prefix)), "untimestamped native proof")
      continue
    }
    const at=instant(line.slice(0,space)).first
    requireScope(at>=start && at<=end, "native proof is outside its job interval")
    if(isMarker) {
      requireScope(!closed && driverAt!==undefined && driverAt<=at && text===marker, "missing, stale or ambiguous native final marker")
      closed=true
      continue
    }
    requireScope(!closed && driverAt===undefined && text===driver, "missing, mixed or duplicate native driver terminal")
    requireScope(!isMutationPhase || (mutationCount===12 && mutationAt!==undefined && mutationAt<=at),
      "incomplete frozen mutation triplets")
    driverAt=at
  }
  requireScope(closed, "native proof not closed")
}

export function verifyNativePhaseReceipts(
  ctx: NativePhaseContext, rawJobPages: unknown, logs: unknown, final: boolean,
): readonly {name:string;id:number;checkId:number}[] {
  validateContext(ctx,final)
  const positions=coordinates(ctx.policy), expected=expectedGuardJobs(ctx.policy)
  // The authenticated adapter requests per_page=100. Seven or thirteen
  // total jobs fit exactly one page; extra/empty pages cannot prove coverage.
  requireScope(Array.isArray(rawJobPages) && rawJobPages.length===1, "incomplete or extra native job pages")
  const page=record(rawJobPages[0]), raw=page.jobs
  requireScope(page.total_count===expected.length && Array.isArray(raw) && raw.length===expected.length, "incomplete native job inventory")
  const jobs=Array.from(raw,j=>jobFacts(j,ctx,final)), byName=new Map(jobs.map(j=>[j.name,j]))
  requireScope(byName.size===expected.length && expected.every(n=>byName.has(n))
    && new Set(jobs.map(j=>j.id)).size===expected.length && new Set(jobs.map(j=>j.checkId)).size===expected.length,
  "noncanonical native job identities")
  const observed=record(logs)
  requireScope(Object.keys(observed).length===positions.length, "unexpected native logs")
  let bytes=0
  return positions.map(c=>{
    const job=byName.get(c.name)!
    requireScope(Array.isArray(job.labels) && job.labels.length===1 && job.labels[0]===c.host && job.runnerGroup==="GitHub Actions",
      "native job did not run on the expected hosted runner")
    requireScope(Object.hasOwn(observed,String(job.id)), "missing native job log")
    const value=observed[String(job.id)]
    requireScope(typeof value==="string" && value.length>0 && value.length<=byteLimit && !value.includes("\0"), "invalid native job log")
    bytes+=Buffer.byteLength(value,"utf8")
    requireScope(bytes<=byteLimit && job.finished!==null, "unbounded or incomplete native evidence")
    verifyLog(ctx,c,value,job.started,job.finished)
    return {name:job.name,id:job.id,checkId:job.checkId}
  })
}
