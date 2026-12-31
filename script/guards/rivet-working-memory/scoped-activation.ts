/** Base-owned, read-only activation proof. Absence of the immutable prior
 * V1 activation record means V2 is OFF. This validates historical provenance;
 * it cannot create the record, authorize a present merge/cutoff or write GitHub. */
import { invariants,scopedActivationPath } from "./contract"
import { ScopedGit, canonical, digest, equal, exactKeys, legacyPath, oid, requireScope, sha256, utf8 } from "./scoped-git"
import { identity } from "./scoped-owner"

export const activationPath=scopedActivationPath
const cutoff="OWNER_AUTHORIZED_FINAL_REQUEST_AFTER_FRESH_OBSERVATION" as const
export type ActivationRecord=Readonly<{
  version:1;repository:typeof identity.repoID;owner:typeof identity.ownerID;pr:number;prID:number;
  ruleset:string;cutoff:typeof cutoff;recordSHA256:string
}>
export type ActivationSnapshot=Readonly<{pull:unknown;labelPages:unknown;eventPages:unknown;comparison:unknown}>
export type ActivationReceipt=Readonly<{recordSHA256:string;pr:number;prID:number;merge:string;decisionSHA256:string;ownerEventID:number;cutoff:typeof cutoff}>
type Row=Record<string,unknown>
function row(x:unknown):Row {
  requireScope(x&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype,"missing historical REST receipt")
  return x as Row
}
function integer(x:unknown) {
  requireScope(typeof x==="number"&&Number.isSafeInteger(x)&&x>0,"invalid historical REST identity")
  return x
}
function text(x:unknown) {
  requireScope(typeof x==="string"&&x.length>0,"missing historical REST string")
  return x
}
function timestamp(x:unknown) {
  const s=text(x),n=Date.parse(s)
  requireScope(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/u.test(s)&&Number.isFinite(n)&&
    new Date(n).toISOString().slice(0,19)===s.slice(0,19),"invalid historical UTC receipt")
  return n
}
function isOwner(x:unknown) {
  const o=row(x)
  return o.id===identity.ownerID&&o.login===identity.owner&&o.type==="User"
}
function sameRepo(x:unknown) {
  const r=row(x)
  requireScope(r.id===identity.repoID&&r.full_name===identity.repo&&isOwner(r.owner),"foreign activation repository/owner")
}
function paginated(value:unknown,kind:string) {
  requireScope(Array.isArray(value)&&value.length>0&&value.length<=100&&value.every((v,i)=>Array.isArray(v)&&
    v.length<=100&&(i===value.length-1||v.length===100)),"incomplete or ambiguous activation "+kind+" pages")
  const items=value.flat().map(row)
  requireScope(new Set(items.map(x=>integer(x.id))).size===items.length,"duplicate activation "+kind+" ID")
  return items
}
/** Validate exact bytes from live base, never from candidate or env. This
 * record describes the future owner cutoff procedure; it is NOT acceptance
 * of any particular final request. A strict ruleset by itself proves nothing. */
export function readActivationRecord(git:ScopedGit,base:string,ruleset:string):ActivationRecord {
  const item=git.tree(oid(base)).get(activationPath)
  requireScope(item,"scoped V2 inactive: prior V1 base activation record absent")
  const raw=git.blob(item)
  requireScope(raw.length<=4096,"oversized activation record")
  const r=exactKeys(JSON.parse(raw),["version","repository","owner","pr","prID","ruleset","cutoff"])
  requireScope(raw===canonical(r)+"\n"&&r.version===1&&r.repository===identity.repoID&&r.owner===identity.ownerID&&
    digest(r.ruleset)===digest(ruleset)&&r.cutoff===cutoff,"invalid activation record or strict ruleset changed")
  return Object.freeze({version:1,repository:identity.repoID,owner:identity.ownerID,pr:integer(r.pr),prID:integer(r.prID),
    ruleset:digest(r.ruleset),cutoff,recordSHA256:sha256(raw)})
}
function historicalPull(p:unknown,r:ActivationRecord) {
  const pr=row(p),b=row(pr.base),h=row(pr.head)
  sameRepo(b.repo);sameRepo(h.repo)
  requireScope(pr.number===r.pr&&pr.id===r.prID&&typeof pr.node_id==="string"&&pr.node_id.length>0&&
    pr.state==="closed"&&pr.merged===true&&pr.draft===false&&b.ref===identity.ref&&h.ref!==identity.ref&&
    /^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/u.test(text(h.ref)),"not exact historical merged activation PR")
  return {merge:oid(pr.merge_commit_sha),parent:oid(b.sha),head:oid(h.sha),mergedAt:timestamp(pr.merged_at)}
}
const binaryDiff=(git:ScopedGit,parent:string,merge:string)=>sha256(git.read("diff","--binary","--full-index","--no-renames",
  "--no-ext-diff","--no-color",parent,merge,"--",".",":(exclude)"+legacyPath))
function v1Decision(git:ScopedGit,parent:string,merge:string,head:string) {
  const p=git.tree(parent),m=git.tree(merge),h=git.tree(head),item=m.get(legacyPath)
  requireScope(item&&!equal(item,p.get(legacyPath))&&equal(item,h.get(legacyPath)),"missing exact historical V1 companion decision")
  const raw=git.blob(item)
  requireScope(raw.length<=1024*1024,"oversized historical V1 decision")
  const d=exactKeys(JSON.parse(raw),["version","base","diffSHA256","invariants","reason","replacementEvidence"])
  // Preserve the exact historical V1 canonical JSON and binary diff contract.
  requireScope(raw===JSON.stringify(d,null,2)+"\n"&&d.version===1&&d.base===parent&&
    digest(d.diffSHA256)===binaryDiff(git,parent,merge)&&Array.isArray(d.invariants)&&d.invariants.length>0&&
    new Set(d.invariants).size===d.invariants.length&&d.invariants.every(x=>invariants.some(y=>x===y))&&
    typeof d.reason==="string"&&d.reason.trim().length>0&&Array.isArray(d.replacementEvidence)&&d.replacementEvidence.length>0&&
    new Set(d.replacementEvidence).size===d.replacementEvidence.length&&d.replacementEvidence.every(x=>typeof x==="string"&&x.trim().length>0),
    "historical V1 decision does not bind the exact binary nondecision diff")
  return sha256(raw)
}
function historicalOwner(label:string,s:ActivationSnapshot,merge:string,mergedAt:number) {
  const labels=paginated(s.labelPages,"labels"),events=paginated(s.eventPages,"events")
  requireScope(new Set(labels.map(x=>text(x.name))).size===labels.length&&labels.some(x=>x.name===label),"historical V1 approval no longer active")
  let lastID=0,lastTime=0
  const nodes=new Set<string>()
  for(const e of events) {
    const id=integer(e.id),time=timestamp(e.created_at),node=text(e.node_id)
    requireScope(id>lastID&&time>=lastTime&&!nodes.has(node),"reordered/duplicate historical event receipt")
    text(e.event);nodes.add(node);lastID=id;lastTime=time
  }
  const merges=events.filter(e=>e.event==="merged")
  requireScope(merges.length===1&&oid(merges[0]!.commit_id)===merge&&timestamp(merges[0]!.created_at)===mergedAt,
    "missing or ambiguous authenticated historical merge event")
  const merged=merges[0]!,latest=events.filter(e=>(e.event==="labeled"||e.event==="unlabeled")&&row(e.label).name===label).at(-1)
  requireScope(latest?.event==="labeled"&&isOwner(latest.actor)&&integer(latest.id)<integer(merged.id)&&timestamp(latest.created_at)<=mergedAt,
    "historical V1 owner approval absent, revoked, foreign or applied after merge")
  const revoked=["head_ref_force_pushed","head_ref_restored","head_ref_deleted","base_ref_changed","closed","reopened","converted_to_draft","ready_for_review"]
  requireScope(!events.some(e=>integer(e.id)>integer(latest.id)&&integer(e.id)<integer(merged.id)&&revoked.includes(String(e.event))),
    "historical activation approval invalidated before merge")
  // Post-merge closed/deleted branch are ordinary hygiene. A new label,
  // revocation or new PR lifecycle cannot silently resurrect authorization.
  requireScope(!events.some(e=>integer(e.id)>integer(merged.id)&&
    ["head_ref_force_pushed","head_ref_restored","base_ref_changed","reopened","converted_to_draft","ready_for_review"].includes(String(e.event))),
    "historical activation PR identity rewritten after merge")
  return integer(latest.id)
}
function verifyComparison(git:ScopedGit,raw:unknown,merge:string,base:string) {
  const c=row(raw),same=merge===base
  requireScope(c.url==="https://api.github.com/repos/"+identity.repo+"/compare/"+merge+"..."+base&&
    oid(row(c.base_commit).sha)===merge&&oid(row(c.merge_base_commit).sha)===merge&&c.behind_by===0&&
    c.status===(same?"identical":"ahead")&&typeof c.ahead_by==="number"&&Number.isSafeInteger(c.ahead_by)&&
    (same?c.ahead_by===0:c.ahead_by>0),"historical activation is not an authenticated ancestor of exact dev base")
  if(!same) {
    // Scan only first-parent history for the immutable activation path, stop
    // at first touch. No fixed lifetime commit cap. Incomplete history is HOLD.
    requireScope(utf8(git.read("rev-parse","--is-shallow-repository")).trim()==="false","incomplete activation path history")
    requireScope(utf8(git.read("rev-list","--first-parent","--full-history","--max-count=1",merge+".."+base,"--",activationPath)).trim()==="",
      "activation record rewritten/reintroduced after its historical V1 merge")
  }
}
/** s must consist of complete, authenticated GET receipts with exact endpoint
 * identity from the trusted adapter. Pure synthetic fixture inputs confer no
 * real owner authority. The existing V1 gate remains mandatory for creation. */
export function verifyActivation(git:ScopedGit,base:string,ruleset:string,s:ActivationSnapshot):ActivationReceipt {
  exactKeys(s,["pull","labelPages","eventPages","comparison"])
  const r=readActivationRecord(git,base,ruleset),p=historicalPull(s.pull,r)
  const parents=git.parents(p.merge)
  requireScope(parents.length===2&&parents[0]===p.parent&&parents[1]===p.head,"activation PR not an exact normal two-parent merge")
  const before=git.tree(p.parent),merged=git.tree(p.merge),head=git.tree(p.head),live=git.tree(base)
  const entry=merged.get(activationPath)
  requireScope(!before.has(activationPath)&&entry?.mode==="100644"&&entry.type==="blob"&&
    equal(entry,head.get(activationPath))&&equal(entry,live.get(activationPath)),"activation record not first introduced by exact historical V1 merge")
  requireScope(sha256(git.blob(entry))===r.recordSHA256,"historical activation bytes differ")
  const decisionSHA256=v1Decision(git,p.parent,p.merge,p.head)
  const ownerEventID=historicalOwner("wm-approved:"+decisionSHA256.slice(0,32),s,p.merge,p.mergedAt)
  verifyComparison(git,s.comparison,p.merge,base)
  return Object.freeze({recordSHA256:r.recordSHA256,pr:r.pr,prID:r.prID,merge:p.merge,decisionSHA256,ownerEventID,cutoff})
}
