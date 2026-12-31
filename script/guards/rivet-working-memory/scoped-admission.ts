/** Base-owned V2 authorization bridge; native jobs receive a structural
 * receipt, not a GitHub token. This is not an automated merge or cutoff. */
import { scopedRoute, parseChanges, scopedEvidencePath, scopedActivationPath } from "./contract"
import { ScopedGit, canonical, changed, digest, policyPath, exactKeys, oid, requireScope, sha256, utf8 } from "./scoped-git"
import { verifyScopedCombination, type GitCombination } from "./scoped-contract"
import { readHostedScopedPreview } from "./scoped-host"
import { ordinaryRequirement } from "./scoped-ordinary"
import { readActivationRecord } from "./scoped-activation"

const judgeDir="script/guards/rivet-working-memory/"
const anchorPath=judgeDir+"contract.ts"
const literal=/^ {6}\{ file: "(test\/[A-Za-z0-9_./-]+)", suite: "([A-Za-z0-9 _.,:;!?()/%+\-]*)", name: "([A-Za-z0-9 _.,:;!?()/%+\-]+)" \},$/u
/** The existing contract mixes test anchors and selection policy. The only
 * V2 edit allowed here is literal new anchor rows inserted among existing
 * anchors for the same already-enumerated test group. All other source
 * bytes (including authority selection, old cases and pins) stay exact. */
export function anchorAdditionsOnly(before:string,after:string) {
  const old=before.split("\n"), next=after.split("\n")
  const first=old.indexOf("export const groups: readonly Group[] = [")
  const end=old.findIndex(line=>line.startsWith("export const files = "))
  requireScope(first>=0 && end>first && old.lastIndexOf("export const groups: readonly Group[] = [")===first,
    "unknown anchor contract structure")
  let i=0,added=0
  const seen=new Set<string>()
  for(const line of next) {
    if(line===old[i]) { i++; continue }
    const m=literal.exec(line), previous=literal.exec(old[i-1]??"")
    const adjacent=old[i]??""
    requireScope(i>first && i<end && m && previous && (/^ {6}\{ file: "/u.test(adjacent)||/^ {4}\],/u.test(adjacent)),
      "V2 contract change is not literal anchor-only evidence; use V1")
    // Parse only the already trusted raw base group file array, not candidate
    // executable group constants (the replacement judge sees added anchors).
    const group=old.slice(first,i).reverse().find(line=>line.startsWith('  { cwd: "'))
    const match=group && /^ {2}\{ cwd: "[A-Za-z0-9_./-]+", files: (\[[^\]]*\])/u.exec(group)
    requireScope(match,"unknown base test-group file inventory")
    const files:unknown=JSON.parse(match[1]!)
    requireScope(Array.isArray(files) && files.every(x=>typeof x==="string") && files.includes(m[1]!.slice(5)) &&
      !before.includes("name: "+JSON.stringify(m[3])) && !seen.has(m[3]!),
      "new anchor is not a distinct existing-group case")
    seen.add(m[3]!);added++
  }
  requireScope(i===old.length && added>0,"V2 contract change removed or rewrote old evidence")
  return added
}
/** Reuse the same base-owned admission policy closure used by the scope
 * digest. The sole protected evidence exemption is the existing exact native
 * file inventory, never an arbitrary test/fixture or normative premise. */
function authorityPath(file:string) {
  return policyPath(file)&&!scopedEvidencePath(file)
}
export function assertScopedAuthorityPolicy(git:ScopedGit,base:string,virtual:string) {
  const a=git.tree(base), b=git.tree(virtual)
  for(const file of changed(a,b)) {
    if(file===anchorPath) { anchorAdditionsOnly(git.blob(a.get(file)),git.blob(b.get(file))); continue }
    requireScope(!authorityPath(file),"V2 cannot amend its own admission mechanism or frozen tool/policy: "+file)
  }
  const raw=utf8(git.read("diff","--raw","--abbrev=40","-z","--no-renames",base,virtual))
  requireScope(scopedRoute(parseChanges(raw))==="scoped","V2 requires one actual immutable scoped decision")
}
const receiptKeys=["base","head","virtual","pr","prID","approvalHead","decisionSHA256","ownerEventID","ownerTranscript","ruleset","carrierState","workflowRunID","activationRecordSHA256","activationOwnerEventID","activationDigest","ordinaryRuleDigest","ordinaryOwnerEventID"] as const
export type ScopedAdmissionReceipt=Readonly<{
  base:string; head:string; virtual:string; pr:number; prID:number; approvalHead:string; decisionSHA256:string;
  ownerEventID:number; ownerTranscript:string; ruleset:string; carrierState:"CURRENT"; workflowRunID:number;
  activationRecordSHA256:string; activationOwnerEventID:number; activationDigest:string; ordinaryRuleDigest:string; ordinaryOwnerEventID:number
}>
function integer(x:unknown) {
  requireScope(typeof x==="number" && Number.isSafeInteger(x) && x>0,"invalid scoped receipt identity")
  return x
}
export function parseScopedReceipt(raw:string):ScopedAdmissionReceipt {
  requireScope(raw.length<=4096,"oversized scoped admission receipt")
  const r=exactKeys(JSON.parse(raw),receiptKeys)
  requireScope(raw===canonical(r) && r.carrierState==="CURRENT","noncanonical/stale scoped admission receipt")
  requireScope(r.ordinaryOwnerEventID===0||typeof r.ordinaryOwnerEventID==="number"&&Number.isSafeInteger(r.ordinaryOwnerEventID)&&r.ordinaryOwnerEventID>0,"invalid ordinary owner receipt identity")
  return {base:oid(r.base),head:oid(r.head),virtual:oid(r.virtual),pr:integer(r.pr),prID:integer(r.prID),
    approvalHead:oid(r.approvalHead),decisionSHA256:digest(r.decisionSHA256),ownerEventID:integer(r.ownerEventID),
    ownerTranscript:digest(r.ownerTranscript),ruleset:digest(r.ruleset),carrierState:"CURRENT",workflowRunID:integer(r.workflowRunID),
    activationRecordSHA256:digest(r.activationRecordSHA256),activationOwnerEventID:integer(r.activationOwnerEventID),activationDigest:digest(r.activationDigest),
    ordinaryRuleDigest:digest(r.ordinaryRuleDigest),ordinaryOwnerEventID:r.ordinaryOwnerEventID}
}
/** No local receipt can authenticate owner authority. This only binds native
 * work to the same immutable candidate selected by the hosted base judge. */
export function verifyScopedReceipt(git:ScopedGit,observed:Pick<GitCombination,"base"|"head"|"virtual">,raw:string) {
  const receipt=parseScopedReceipt(raw)
  requireScope(receipt.base===observed.base && receipt.head===observed.head && receipt.virtual===observed.virtual,
    "scoped admission receipt differs from exact native candidate")
  const proof=verifyScopedCombination(git,{...observed,pr:receipt.pr,prID:receipt.prID},receipt.ruleset)
  requireScope(proof.approvalHead===receipt.approvalHead && proof.decisionSHA256===receipt.decisionSHA256 &&
    proof.carrierState==="CURRENT","scoped admission receipt differs from actual Git scope")
  assertScopedAuthorityPolicy(git,receipt.base,receipt.virtual)
  readActivationRecord(git,receipt.base,receipt.ruleset)
  requireScope(sha256(git.blob(git.tree(receipt.base).get(scopedActivationPath)))===receipt.activationRecordSHA256,
    "native activation record differs from exact selected base")
  const requirement=ordinaryRequirement(git,receipt.base,receipt.virtual)
  requireScope(sha256(canonical(requirement))===receipt.ordinaryRuleDigest &&
    (requirement.paths.length>0)===(receipt.ordinaryOwnerEventID>0),"native ordinary protected-path receipt differs")
  return receipt
}
export function sameScopedReceipt(expected:string,observed:string) {
  const a=parseScopedReceipt(expected), b=parseScopedReceipt(observed)
  requireScope(canonical(a)===canonical(b),"owner event, refs, rule or run drift after native qualification")
  return b
}
export function finalMarker(receipt:ScopedAdmissionReceipt) {
  return "RIVET_SCOPED_FINAL "+canonical({base:receipt.base,head:receipt.head,virtual:receipt.virtual,
    decisionSHA256:receipt.decisionSHA256,ownerEventID:receipt.ownerEventID,ownerTranscript:receipt.ownerTranscript,
    ruleset:receipt.ruleset,approvalHead:receipt.approvalHead,carrierState:receipt.carrierState,
    activationRecordSHA256:receipt.activationRecordSHA256,activationOwnerEventID:receipt.activationOwnerEventID,activationDigest:receipt.activationDigest,
    ordinaryRuleDigest:receipt.ordinaryRuleDigest,ordinaryOwnerEventID:receipt.ordinaryOwnerEventID})
}
/** The caller is the actual base-owned hosted workflow. Its exact context,
 * current live owner/rules/refs and workflow provenance are re-read. The
 * standalone preview stays non-admitting; this bridge only returns a receipt
 * to the selecting/final required workflow, never a merge authorization. */
function hostedReceipt() {
  const proof=readHostedScopedPreview(true)
  requireScope(proof.strictObserved && proof.workflow && proof.activation && proof.ordinary && proof.carrierState==="CURRENT",
    "strict current-base carrier and explicit activation required")
  const receipt:ScopedAdmissionReceipt={base:proof.base,head:proof.head,virtual:proof.virtual,pr:proof.pr,prID:proof.prID,
    approvalHead:proof.approvalHead,decisionSHA256:proof.decisionSHA256,ownerEventID:proof.ownerEvent.id,
    ownerTranscript:proof.ownerEvent.transcript,ruleset:proof.ruleset,carrierState:"CURRENT",workflowRunID:proof.workflow.id,
    activationRecordSHA256:proof.activation.recordSHA256,activationOwnerEventID:proof.activation.ownerEventID,activationDigest:sha256(canonical(proof.activation)),
    ordinaryRuleDigest:proof.ordinary.ordinaryRuleDigest,ordinaryOwnerEventID:proof.ordinary.ordinaryOwnerEventID}
  const git=new ScopedGit(process.env.GITHUB_WORKSPACE!,process.env.WM_GIT!)
  verifyScopedReceipt(git,receipt,canonical(receipt))
  return receipt
}
if(import.meta.main) {
  try {
    const action=process.argv[2]
    requireScope(action==="authorize"||action==="final","unsupported scoped admission action")
    const receipt=hostedReceipt()
    if(action==="final") console.log(finalMarker(sameScopedReceipt(process.env.WM_SCOPE??"",canonical(receipt))))
    else console.log(canonical(receipt))
  } catch(error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode=1
  }
}
