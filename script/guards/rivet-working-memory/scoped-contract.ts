/** Non-enforcing V2 scoped approval engine. An actual base-owned V1 remains
 * mandatory. A valid scope does not imply product qualification or merge. */
import { invariants } from "./contract"
import { deriveGenesisIntents, reconcileGenesis, type GenesisIntent } from "./scoped-genesis"
import { ScopedGit, assertPortableAgainst, blobOID, canonical, changed, digest, entryOf, equal, exactKeys, ledgerPath, legacyPath,
  oid, payload, policyDigest, regular, requireScope, scopedDir, sha256, type Entry, type Payload, type Tree } from "./scoped-git"
import { identity } from "./scoped-owner"

export type ScopeMetadata = Readonly<{ pr: number; prID: number; invariants: readonly string[]; reason: string; replacementEvidence: readonly string[] }>
export type ScopedDecision = Readonly<{
  version: 2
  repository: number
  owner: number
  pr: number
  prID: number
  anchor: string
  policy: string
  ruleset: string
  change: readonly Payload[]
  genesis: readonly GenesisIntent[]
  invariants: readonly string[]
  reason: string
  replacementEvidence: readonly string[]
}>
function nonempty(value: unknown): value is string {
  return typeof value === "string" && !!value.trim()
}
function metadata(value: unknown): ScopeMetadata {
  const m = exactKeys(value, ["pr","prID","invariants","reason","replacementEvidence"])
  requireScope(typeof m.pr === "number" && Number.isSafeInteger(m.pr) && m.pr > 0 && typeof m.prID === "number" &&
    Number.isSafeInteger(m.prID) && m.prID > 0, "invalid PR identity")
  requireScope(Array.isArray(m.invariants) && m.invariants.length > 0 && new Set(m.invariants).size === m.invariants.length &&
    m.invariants.every(id=>typeof id==="string" && invariants.some(x=>x===id)) && nonempty(m.reason), "invalid scoped invariants/reason")
  requireScope(Array.isArray(m.replacementEvidence) && m.replacementEvidence.length>0 &&
    new Set(m.replacementEvidence).size === m.replacementEvidence.length && m.replacementEvidence.every(nonempty), "missing replacement evidence")
  return { pr:m.pr, prID:m.prID, invariants:[...m.invariants].sort(), reason:m.reason, replacementEvidence:[...m.replacementEvidence] }
}
function sourceStamp(entry: Entry | undefined) {
  const i = regular(entry)
  return i ? i.mode + ":" + i.oid : "deleted"
}
function genesisIntents(git: ScopedGit, a: Tree, b: Tree, tech: readonly Payload[]) {
  const old = git.blob(a.get(ledgerPath)), next = git.blob(b.get(ledgerPath))
  const intents = deriveGenesisIntents(old,next)
  for (const intent of intents) {
    requireScope(tech.some(row=>row.path===intent.path) && sourceStamp(a.get(intent.path)) === intent.oldStamp &&
      sourceStamp(b.get(intent.path)) === intent.newStamp, "Genesis intent is not exact authorized source image")
  }
  requireScope(reconcileGenesis(old,intents) === next, "ledger not byte-exact derived scope intent")
  return intents
}
function describe(git: ScopedGit, anchor: string, head: string, m: ScopeMetadata, ruleset: string, recordPath?: string): ScopedDecision {
  requireScope(git.parents(head).length===1 && git.parents(head)[0]===anchor, "scope head must have its one original anchor parent")
  const a = git.tree(anchor), b = git.tree(head)
  const tech = payload(a,b,recordPath)
  return { version:2, repository:identity.repoID, owner:identity.ownerID, ...metadata(m), anchor:oid(anchor),
    policy:policyDigest(a), ruleset:digest(ruleset), change:tech, genesis:genesisIntents(git,a,b,tech) }
}
export function decisionBytes(decision: ScopedDecision) {
  return canonical(decision)+"\n"
}
export function decisionLocator(decision: ScopedDecision) {
  const full = sha256(decisionBytes(decision))
  return { full, path:scopedDir+full+".json", label:"wm2-approved:"+full.slice(0,32) }
}
/** Local authoring only; callers cannot pass this result to hosted V2 as
 * authority. The hosted verifier rederives from exact Git objects/events. */
export function prepareScopedDecision(git: ScopedGit, anchor: string, draftHead: string, m: ScopeMetadata, ruleset: string) {
  return describe(git,anchor,draftHead,m,ruleset)
}
function parseDecision(raw: string): ScopedDecision {
  const obj = exactKeys(JSON.parse(raw), ["version","repository","owner","pr","prID","anchor","policy","ruleset","change","genesis","invariants","reason","replacementEvidence"])
  requireScope(raw===canonical(obj)+"\n" && obj.version===2 && obj.repository===identity.repoID && obj.owner===identity.ownerID, "invalid canonical owner record")
  // All payload and Genesis fields will be rederived, not trusted here.
  metadata({pr:obj.pr,prID:obj.prID,invariants:obj.invariants,reason:obj.reason,replacementEvidence:obj.replacementEvidence})
  oid(obj.anchor); digest(obj.policy); digest(obj.ruleset)
  requireScope(Array.isArray(obj.change) && Array.isArray(obj.genesis), "missing scoped payload or intent")
  return obj as unknown as ScopedDecision
}
export type GitCombination = Readonly<{ base: string; head: string; virtual: string; pr: number; prID: number }>
function preservedHistory(git: ScopedGit, anchor: Tree, live: Tree) {
  for (const [file,item] of anchor) {
    if (file.startsWith(scopedDir)) requireScope(equal(item,live.get(file)), "historical scoped record changed")
  }
  for (const [file,item] of live) {
    if (!file.startsWith(scopedDir)) continue
    const raw=git.blob(item), decision=parseDecision(raw)
    requireScope(file===decisionLocator(decision).path, "invalid historical content-addressed decision")
  }
}
type Carrier = Readonly<{head:string; prior:string; base:string}>
const carrierLimit=16
const baseAncestryLimit=256
function originalHead(git:ScopedGit, head:string) {
  const hops:Carrier[]=[], seen=new Set<string>()
  for(let current=head;;) {
    requireScope(!seen.has(current), "ambiguous carrier ancestry")
    seen.add(current)
    const parents=git.parents(current)
    if(parents.length===1) return {approvalHead:current,anchor:parents[0]!,hops:hops.reverse()}
    requireScope(parents.length===2 && hops.length<carrierLimit, "unsupported or oversized carrier ancestry")
    hops.push({head:current,prior:parents[0]!,base:parents[1]!})
    current=parents[0]!
  }
}
function verifyCombinationTree(git:ScopedGit, a:Tree, b:Tree, result:Tree, exact:ScopedDecision, file:string, item:Entry) {
  requireScope(!b.has(file), "scoped decision already present in independent base")
  requireScope(policyDigest(b)===exact.policy, "base-owned policy/guard/toolchain changed")
  preservedHistory(git,a,b)
  // Every carrier and the final virtual is the exact base plus the same
  // authorized technical bytes and mechanically reconciled ledger.
  const expect=new Map(b)
  for(const row of exact.change) {
    const before=row.before ? entryOf(row.before) : undefined
    requireScope(equal(b.get(row.path),before), "protected preimage conflict: "+row.path)
    if(row.after) expect.set(row.path,entryOf(row.after))
    else expect.delete(row.path)
  }
  const ledger=reconcileGenesis(git.blob(b.get(ledgerPath)),exact.genesis)
  expect.set(ledgerPath,{mode:"100644",type:"blob",oid:blobOID(new TextEncoder().encode(ledger))})
  expect.set(file,item)
  requireScope(changed(expect,result).length===0 && equal(result.get(legacyPath),b.get(legacyPath)),
    "unapproved combination or peer ledger rewrite")
  for(const path of changed(b,result)) assertPortableAgainst(path,b,result)
}
/** Structural validation from actual immutable objects. This pure receipt is
 * not authorization and cannot bypass V1 or confer merge/reuse authority. */
export function verifyScopedCombination(git: ScopedGit, observed: GitCombination, ruleset: string) {
  const base=oid(observed.base), head=oid(observed.head), virtual=oid(observed.virtual)
  const parents=git.parents(virtual)
  requireScope(parents.length===2 && parents[0]===base && parents[1]===head, "not exact base/head virtual parents")
  const {approvalHead,anchor,hops}=originalHead(git,head)
  const a=git.tree(anchor), h=git.tree(approvalHead)
  const files=changed(a,h).filter(file=>file.startsWith(scopedDir))
  requireScope(files.length===1 && !a.has(files[0]), "expected one new immutable scoped decision")
  const file=files[0], item=h.get(file), raw=git.blob(item), stated=parseDecision(raw), location=decisionLocator(stated)
  requireScope(item?.type==="blob" && item.mode==="100644", "invalid decision file")
  requireScope(location.path===file && stated.anchor===anchor && stated.pr===observed.pr && stated.prID===observed.prID &&
    stated.ruleset===digest(ruleset), "scoped decision identity or policy binding changed")
  const m={pr:stated.pr,prID:stated.prID,invariants:stated.invariants,reason:stated.reason,replacementEvidence:stated.replacementEvidence}
  const exact=describe(git,anchor,approvalHead,m,ruleset,file)
  requireScope(decisionBytes(exact)===raw, "stated payload does not equal exact Git-derived payload")
  // The starting anchor is older than the original one-parent approval
  // head. Each successfully validated raw base corridor extends that known
  // independent past. Neither a later force-push nor a caller-provided
  // substitute head is permitted by the separate authenticated event gate.
  const knownPast=new Set([anchor]), protectedHeads=new Set([approvalHead])
  let previousBase=anchor, previousHead=approvalHead, budget=baseAncestryLimit
  function advance(next:string) {
    const verified=git.checkIndependentAdvance(previousBase,next,protectedHeads,knownPast,budget)
    for(const object of verified) knownPast.add(object)
    budget-=verified.length
    previousBase=next
  }
  for(const hop of hops) {
    requireScope(hop.prior===previousHead && !protectedHeads.has(hop.head), "carrier first parent discontinuity")
    advance(hop.base)
    verifyCombinationTree(git,a,git.tree(hop.base),git.tree(hop.head),exact,file,item)
    protectedHeads.add(hop.head)
    previousHead=hop.head
  }
  const carrierBase=previousBase
  if(base!==carrierBase) advance(base)
  verifyCombinationTree(git,a,git.tree(base),git.tree(virtual),exact,file,item)
  return { schema:"scoped-rivet-preview/v2", base,head,virtual,anchor,approvalHead,
    carrierBase,carrierChain:hops,carrierState:carrierBase===base?"CURRENT":"NEEDS_CARRIER",
    ownerLabel:location.label,decisionSHA256:location.full,tech:exact.change.length,genesis:exact.genesis.length,
    policy:exact.policy,ruleset:exact.ruleset,productQualification:"REQUIRED_NO_CACHE",ordinaryGuard:"REQUIRED",
    genesisFreshness:"REQUIRED",v1:"MANDATORY",serverAtomicity:"UNPROVEN",mergeEligible:false } as const
}
