/** Current ordinary protected-path authorization for V2. Reuse the actual
 * base-owned rule parser and glob semantics, not a second hand-maintained
 * list. Other explicit ordinary waivers are intentionally V1-only. */
import { parseRule,selfCheck } from "../rule"
import { evaluate } from "../engine"
import { parseChanges } from "./contract"
import { ScopedGit, canonical, requireScope,sha256,utf8 } from "./scoped-git"
import { ordinaryApprovalReceipt,protectedPathApprovalLabel } from "./scoped-owner"
const rulePath="script/guards/rules/protected-paths.toml"
export function ordinaryRequirement(git:ScopedGit,base:string,virtual:string) {
  const item=git.tree(base).get(rulePath)
  const rule=parseRule("protected-paths.toml",git.blob(item))
  requireScope(typeof rule!=="string"&&rule.id==="protected-paths"&&rule.severity==="gate"&&rule.on==="changed-paths"&&
    rule.statuses.length===0&&rule.modes.length===0&&rule.minBytes===undefined&&rule.binary===undefined&&!rule.noShebang&&
    !rule.leavesScope&&rule.requiresChanged.length===0&&!rule.touches&&[...rule.paths,...rule.exclude].every(x=>!x.startsWith("$"))&&
    selfCheck(rule).length===0,"unsupported base ordinary protected-path rule")
  const changes=parseChanges(utf8(git.read("diff","--raw","--abbrev=40","-z","--no-renames",base,virtual)))
  const input={rules:[rule],config:{generated:[],exclude:[],sets:{}},diff:{changes:changes.map(c=>({path:c.path,status:c.status,from:undefined,added:[]})),removed:new Map<string,number>()}}
  const findings=evaluate({...input,approved:[]}),cleared=evaluate({...input,approved:[rule.id]})
  requireScope(cleared.length===0&&findings.every(f=>f.rule===rule.id&&f.severity==="gate"),"ordinary protected-path rule did not clear exactly")
  return {ruleBlob:item!.oid,paths:findings.map(f=>f.path).sort(),cleared:true}
}
export function ordinaryAuthorization(git:ScopedGit,base:string,virtual:string,labelPages:unknown,eventPages:unknown) {
  const requirement=ordinaryRequirement(git,base,virtual)
  // The actual scope approval validator separately authenticates and checks
  // complete pages, identities and order. Do not accept any other ordinary
  // waiver in this V2 route, including an old removed waiver.
  requireScope(Array.isArray(eventPages)&&eventPages.every(Array.isArray),"missing ordinary label event pages")
  requireScope(Array.isArray(labelPages)&&labelPages.every(Array.isArray),"missing ordinary active labels")
  const labels=labelPages.flat() as {name?:unknown}[]
  requireScope(!labels.some(l=>typeof l.name==="string"&&l.name.startsWith("guardrail-approved")&&l.name!==protectedPathApprovalLabel),"other ordinary waiver requires V1")
  const events=eventPages.flat() as {event?:unknown;label?:{name?:unknown}}[]
  requireScope(!events.some(e=>["labeled","unlabeled"].includes(String(e.event))&&typeof e.label?.name==="string"&&
    e.label.name.startsWith("guardrail-approved")&&e.label.name!==protectedPathApprovalLabel),"other ordinary waiver requires V1")
  const owner=requirement.paths.length?ordinaryApprovalReceipt(labelPages,eventPages):null
  return {ordinaryRuleDigest:sha256(canonical(requirement)),ordinaryOwnerEventID:owner?.id??0}
}
