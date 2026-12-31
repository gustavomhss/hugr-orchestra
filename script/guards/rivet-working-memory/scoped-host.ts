/** Inert hosted PREVIEW adapter. Not wired into any workflow or check.
 * No caller supplied base/head/PR, no write API, no local owner emulation.
 * Runtime trust still requires the future base-owned server invocation. */
import { lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs"
import path from "node:path"
import { ScopedGit, blobOID, canonical, equal, oid, requireScope, sha256, utf8 } from "./scoped-git"
import { approvalReceipt, checkRepository, eventReceipt, identity, readPull, readRef, rulesetDigest, type PullSnapshot } from "./scoped-owner"
import { verifyScopedCombination } from "./scoped-contract"
import { ordinaryAuthorization } from "./scoped-ordinary"
import { readActivationRecord,verifyActivation } from "./scoped-activation"

function inside(parent: string, child: string) {
  const relative=path.relative(parent,child)
  return relative==="" || (!relative.startsWith(".."+path.sep) && relative!==".." && !path.isAbsolute(relative))
}
function tool(name: string) {
  const value=process.env[name]
  requireScope(value && path.isAbsolute(value), "missing trusted "+name)
  const resolved=realpathSync(value)
  requireScope(lstatSync(resolved).isFile(), "unqualified tool "+name)
  return resolved
}
function regularOutside(file: string, checkout: string) {
  requireScope(path.isAbsolute(file) && !lstatSync(file).isSymbolicLink() && lstatSync(file).isFile() &&
    !inside(checkout,realpathSync(file)), "event receipt must be outside candidate")
  return realpathSync(file)
}
function eventNumber(event: unknown) {
  requireScope(event && typeof event==="object" && "number" in event && typeof event.number==="number" &&
    Number.isSafeInteger(event.number) && event.number>0, "invalid hosted PR number")
  return event.number
}
function verifyExtractedJudge(git: ScopedGit, base: string, trusted: string) {
  const prefix="script/guards/"
  const expected=[...git.tree(base)].filter(([file])=>file.startsWith(prefix))
  const dir=realpathSync(path.join(trusted,prefix))
  requireScope(expected.length>0 && realpathSync(path.join(dir,"rivet-working-memory"))===realpathSync(import.meta.dir), "judge not base-owned archive")
  for (const [file,item] of expected) {
    const actual=path.join(trusted,file), stat=lstatSync(actual)
    requireScope(item.type==="blob" && (item.mode==="100644"||item.mode==="100755") && stat.isFile() &&
      !stat.isSymbolicLink() && inside(dir,realpathSync(actual)) &&
      (process.platform==="win32" || ((stat.mode&0o111)!==0)===(item.mode==="100755")) &&
      blobOID(readFileSync(actual))===item.oid, "base-owned judge bytes/mode differ")
  }
  const seen=readdirSync(dir,{recursive:true,withFileTypes:true}).filter(x=>!x.isDirectory())
  requireScope(seen.length===expected.length && seen.every(x=>x.isFile()&&!x.isSymbolicLink()), "unexpected files in judge archive")
}
const workflowID=395644667
const workflowPath=".github/workflows/guards.yml"
function object(value:unknown) {
  requireScope(value && typeof value==="object" && !Array.isArray(value),"missing hosted workflow API record")
  return value as Record<string,unknown>
}
export function verifyActiveWorkflow(value:unknown, workflowValue:unknown, pr:PullSnapshot, runID:number) {
  const r=object(value), w=object(workflowValue)
  requireScope(w.id===workflowID && w.path===workflowPath && w.name==="guards" && w.state==="active" &&
    r.id===runID && r.workflow_id===workflowID && r.path===workflowPath && r.name==="guards" &&
    r.event==="pull_request" && r.run_attempt===1 && r.status==="in_progress" && r.head_sha===pr.head &&
    object(r.repository).id===identity.repoID && object(r.head_repository).id===identity.repoID,
    "foreign/homonymous or inactive hosted Rivet workflow")
  requireScope(Array.isArray(r.pull_requests) && r.pull_requests.length===1, "ambiguous hosted workflow PR")
  const p=object(r.pull_requests[0]), b=object(p.base), h=object(p.head)
  requireScope(p.number===pr.number && p.id===pr.id && b.sha===pr.base && b.ref===identity.ref &&
    h.sha===pr.head && h.ref===pr.headRef && object(b.repo).id===identity.repoID && object(h.repo).id===identity.repoID,
    "hosted workflow PR/ref identity changed")
  return {id:runID,workflowID,path:workflowPath,attempt:1,head:pr.head,base:pr.base}
}
function hostContext(strict:boolean) {
  const e=process.env
  requireScope(e.GITHUB_ACTIONS==="true" && e.CI==="true" && e.GITHUB_EVENT_NAME==="pull_request" &&
    e.GITHUB_REPOSITORY===identity.repo && e.GITHUB_REPOSITORY_ID===String(identity.repoID) &&
    e.GITHUB_REPOSITORY_OWNER_ID===String(identity.ownerID) && e.GITHUB_SERVER_URL==="https://github.com" &&
    e.GITHUB_API_URL==="https://api.github.com", "not a supported hosted PR event; merge_group remains unimplemented")
  requireScope(!["WM_BASE","WM_HEAD","WM_PR","WM_OWNER"].some(k=>e[k]!==undefined), "caller supplied refs/owner are forbidden")
  requireScope(e.GITHUB_WORKSPACE && path.isAbsolute(e.GITHUB_WORKSPACE) && e.GITHUB_EVENT_PATH &&
    e.RUNNER_TEMP && path.isAbsolute(e.RUNNER_TEMP) && e.GH_TOKEN && e.WM_TRUSTED_PATH, "missing hosted receipt context")
  const checkout=realpathSync(e.GITHUB_WORKSPACE), trusted=realpathSync(process.cwd()), tmp=realpathSync(e.RUNNER_TEMP)
  requireScope(!inside(checkout,trusted) && !inside(checkout,tmp) && inside(tmp,trusted), "trusted selector outside candidate required")
  const file=regularOutside(e.GITHUB_EVENT_PATH,checkout)
  const raw=readFileSync(file)
  requireScope(raw.length<16*1024*1024,"oversize hosted event receipt")
  const event=JSON.parse(utf8(raw))
  const bun=tool("WM_BUN"), gitBinary=tool("WM_GIT"), gh=tool("WM_GH"), python=tool("WM_PYTHON")
  requireScope(realpathSync(process.execPath)===bun && Bun.version==="1.3.14", "unqualified Bun")
  requireScope([bun,gitBinary,gh,python].every(p=>!inside(checkout,p)), "tool inside untrusted checkout")
  const pr=eventNumber(event), sha=oid(e.GITHUB_SHA)
  const runID=Number(e.GITHUB_RUN_ID)
  if(strict) requireScope(Number.isSafeInteger(runID)&&runID>0&&String(runID)===e.GITHUB_RUN_ID&&e.GITHUB_RUN_ATTEMPT==="1" &&
    e.GITHUB_WORKFLOW_REF===identity.repo+"/"+workflowPath+"@refs/pull/"+pr+"/merge" && e.GITHUB_WORKFLOW_SHA===sha,
    "unexpected actual hosted workflow provenance")
  return { event, pr, file, eventSHA256:sha256(raw), ref:e.GITHUB_REF??"", sha, strict, runID,
    checkout,trusted,tmp,bun,git:gitBinary,gh,python, token:e.GH_TOKEN, trustedPath:e.WM_TRUSTED_PATH }
}
type HostContext=ReturnType<typeof hostContext> & {config:string}
function readAPI(ctx: HostContext, endpoint: string, paginate=false): unknown {
  // Only endpoints constructed below from fixed repo identity and validated PR.
  const env={PATH:ctx.trustedPath, HOME:ctx.tmp, TMPDIR:ctx.tmp, GH_CONFIG_DIR:ctx.config, GH_HOST:"github.com",
    GH_TOKEN:ctx.token, GH_PROMPT_DISABLED:"1", GH_NO_UPDATE_NOTIFIER:"1", NO_COLOR:"1", SystemRoot:process.env.SystemRoot??""}
  const result=Bun.spawnSync([ctx.gh,"api","--hostname","github.com","--method","GET","-H","Accept: application/vnd.github+json",
    "-H","X-GitHub-Api-Version: 2022-11-28", ...(paginate?["--paginate","--slurp"]:[]),endpoint],{cwd:ctx.trusted,env})
  requireScope(result.exitCode===0 && result.stdout.length<64*1024*1024,"authenticated API lookup incomplete")
  return JSON.parse(utf8(result.stdout))
}
function observe(ctx: HostContext, label?: string) {
  const prefix="repos/"+identity.repo
  checkRepository(readAPI(ctx,prefix))
  const api=readPull(readAPI(ctx,prefix+"/pulls/"+ctx.pr))
  const liveBase=readRef(readAPI(ctx,prefix+"/git/ref/heads/"+identity.ref),identity.ref)
  const liveHead=readRef(readAPI(ctx,prefix+"/git/ref/heads/"+api.headRef),api.headRef)
  const pr=eventReceipt(ctx.event,api,liveBase,liveHead,ctx.sha,ctx.ref)
  const rules=rulesetDigest(readAPI(ctx,prefix+"/rulesets/"+identity.rulesetID),ctx.strict)
  const workflow=ctx.strict ? verifyActiveWorkflow(readAPI(ctx,prefix+"/actions/runs/"+ctx.runID),
    readAPI(ctx,prefix+"/actions/workflows/"+workflowID),pr,ctx.runID) : null
  const labels=readAPI(ctx,prefix+"/issues/"+ctx.pr+"/labels?per_page=100",true)
  const events=readAPI(ctx,prefix+"/issues/"+ctx.pr+"/events?per_page=100",true)
  const owner=label ? approvalReceipt(label,labels,events) : null
  return { pr,rules,labels,events,owner,workflow }
}
function activationAndOrdinary(ctx:HostContext,git:ScopedGit,observation:ReturnType<typeof observe>) {
  if(!ctx.strict)return null
  const prefix="repos/"+identity.repo, base=observation.pr.base, rules=observation.rules
  const record=readActivationRecord(git,base,rules)
  const pull=readAPI(ctx,prefix+"/pulls/"+record.pr)
  const merge=oid(object(pull).merge_commit_sha)
  const snapshot={pull,labelPages:readAPI(ctx,prefix+"/issues/"+record.pr+"/labels?per_page=100",true),
    eventPages:readAPI(ctx,prefix+"/issues/"+record.pr+"/events?per_page=100",true),
    comparison:readAPI(ctx,prefix+"/compare/"+merge+"..."+base)}
  return {activation:verifyActivation(git,base,rules,snapshot),
    ordinary:ordinaryAuthorization(git,base,observation.pr.virtual,observation.labels,observation.events)}
}
/** Exact Git + authentic API structural preview ONLY. A fresh observation
 * prevents detectable drift during this work. It cannot guarantee changes
 * after the read, actual required-check provenance, or atomic revocation. */
export function readHostedScopedPreview(strict=false) {
  const host=hostContext(strict)
  const config=mkdtempSync(path.join(host.tmp,"rivet-v2-gh-"))
  try { return hostedPreview({...host,config}) } finally { rmSync(config,{recursive:true,force:true}) }
}
function hostedPreview(ctx: HostContext) {
  const start=observe(ctx)
  const git=new ScopedGit(ctx.checkout,ctx.git)
  verifyExtractedJudge(git,start.pr.base,ctx.trusted)
  if(ctx.strict) {
    const base=git.tree(start.pr.base).get(workflowPath)
    requireScope(base?.mode==="100644" && base.type==="blob" &&
      equal(base,git.tree(start.pr.head).get(workflowPath)) && equal(base,git.tree(start.pr.virtual).get(workflowPath)),
      "hosted authority workflow bytes changed from base")
  }
  git.checkCheckout(start.pr.virtual)
  const proof=verifyScopedCombination(git,{base:start.pr.base,head:start.pr.head,virtual:start.pr.virtual,pr:start.pr.number,prID:start.pr.id},start.rules)
  const owner=approvalReceipt(proof.ownerLabel,start.labels,start.events)
  const gates=activationAndOrdinary(ctx,git,start)
  const end=observe(ctx,proof.ownerLabel)
  const endGates=activationAndOrdinary(ctx,git,end)
  requireScope(canonical({pr:start.pr,rules:start.rules,owner,workflow:start.workflow,gates})===canonical({pr:end.pr,rules:end.rules,owner:end.owner,workflow:end.workflow,gates:endGates}) &&
    sha256(readFileSync(ctx.file))===ctx.eventSHA256, "owner evidence or refs changed during preview")
  git.checkCheckout(end.pr.virtual)
  verifyExtractedJudge(git,end.pr.base,ctx.trusted)
  return {...proof,pr:start.pr.number,prID:start.pr.id,ownerEvent:owner,workflow:start.workflow,strictObserved:ctx.strict,activation:gates?.activation??null,ordinary:gates?.ordinary??null,tools:{bun:sha256(readFileSync(ctx.bun)),git:sha256(readFileSync(ctx.git)),
    gh:sha256(readFileSync(ctx.gh)),python:sha256(readFileSync(ctx.python))},hostedOwnerObservation:"READ_ONLY_NOT_CHECK_PROVENANCE"} as const
}
if (import.meta.main) {
  try { console.log(JSON.stringify(readHostedScopedPreview())) }
  catch (error) { console.error(error instanceof Error ? error.message : String(error)) }
  // Never green a required check or emit GITHUB_OUTPUT. No native proof,
  // merge_group, atomic revocation or server admission is implemented here.
  process.exitCode=1
}
