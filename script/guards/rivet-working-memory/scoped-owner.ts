/** Pure transcript validation; only the hosted adapter obtains these data
 * from GitHub. Unit fixtures never confer actual owner authority. */
import { canonical, exactKeys, oid, requireScope, sha256 } from "./scoped-git"

export const identity = { repo: "gustavomhss/hugr-orchestra", repoID: 1405035578, owner: "gustavomhss", ownerID: 228147811, rulesetID: 25919324, ref: "dev", appID: 15368 } as const
type RecordValue = Record<string, unknown>
function record(value: unknown): RecordValue {
  requireScope(value && typeof value === "object" && !Array.isArray(value), "missing authenticated API object")
  return value as RecordValue
}
function integer(value: unknown) {
  requireScope(typeof value === "number" && Number.isSafeInteger(value) && value > 0, "invalid API identity")
  return value
}
const text = (v: unknown) => {
  requireScope(typeof v === "string" && v.length > 0, "missing API field")
  return v
}
function owner(value: unknown) {
  const r = record(value)
  return r.id === identity.ownerID && r.login === identity.owner && r.type === "User"
}
function repoID(value: unknown) {
  const r = record(value)
  requireScope(r.id === identity.repoID && r.full_name === identity.repo && owner(r.owner), "foreign repository/owner identity")
}
export type PullSnapshot = Readonly<{ number: number; id: number; node: string; base: string; head: string; headRef: string; virtual: string }>
export function readPull(value: unknown): PullSnapshot {
  const p = record(value)
  requireScope(p.state === "open" && p.merged === false && p.draft === false, "PR is not an eligible open PR")
  const base = record(p.base), head = record(p.head)
  repoID(base.repo); repoID(head.repo)
  requireScope(base.ref === identity.ref && head.ref !== identity.ref, "unexpected PR branch")
  const headRef = text(head.ref)
  requireScope(/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/.test(headRef), "unsupported isolated branch name")
  return { number: integer(p.number), id: integer(p.id), node: text(p.node_id), base: oid(base.sha),
    head: oid(head.sha), headRef, virtual: oid(p.merge_commit_sha) }
}
export function checkRepository(value: unknown) {
  repoID(value)
  requireScope(record(value).default_branch === identity.ref, "default branch changed")
}
export function readRef(value: unknown, name: string) {
  const r = record(value), object = record(r.object)
  requireScope(r.ref === "refs/heads/" + name && object.type === "commit", "foreign GitHub ref")
  return oid(object.sha)
}
/** Bind actual ruleset inputs conservatively. Strict=false is today's state;
 * it permits only preview, and never proves server atomicity. */
export function rulesetDigest(value: unknown, requireStrict=false) {
  const r = record(value), c = exactKeys(r.conditions, ["ref_name"]), ref = exactKeys(c.ref_name, ["include","exclude"])
  requireScope(r.id === identity.rulesetID && r.name === "dev-safety" && r.enforcement === "active" && r.target === "branch" && r.source === identity.repo && r.source_type === "Repository" &&
    r.current_user_can_bypass === "never" && typeof r.node_id === "string" && !!r.node_id,
    "unexpected repository rule identity/state")
  requireScope(canonical(ref.include) === canonical(["refs/heads/dev"]) && canonical(ref.exclude) === "[]" && Object.keys(c).length === 1,
    "unexpected required branch policy condition")
  requireScope(canonical(r.bypass_actors) === "[]", "ruleset bypass present")
  requireScope(Array.isArray(r.rules) && (r.rules.length === 3 || r.rules.length === 4), "unknown required rules")
  const rules = r.rules.map(record)
  requireScope(rules.every(rule=>Object.keys(rule).every(k=>k==="type"||k==="parameters")), "ambiguous branch rule fields")
  requireScope(new Set(rules.map(x => x.type)).size === rules.length && rules.some(x => x.type === "non_fast_forward") &&
    rules.some(x => x.type === "deletion") && rules.some(x => x.type === "required_status_checks"), "required branch rule changed")
  const prRule=rules.find(x=>x.type==="pull_request")
  requireScope(rules.every(x=>["non_fast_forward","deletion","required_status_checks","pull_request"].includes(String(x.type))) &&
    (rules.length===4)===!!prRule, "unknown required rules")
  if(prRule) {
    const pr=exactKeys(prRule.parameters,["required_approving_review_count","dismiss_stale_reviews_on_push","required_reviewers",
      "require_code_owner_review","require_last_push_approval","required_review_thread_resolution",
      "require_extra_approval_for_unattributed_changes","allowed_merge_methods"])
    requireScope(pr.required_approving_review_count===0 && pr.dismiss_stale_reviews_on_push===false &&
      canonical(pr.required_reviewers)==="[]" && pr.require_code_owner_review===false &&
      pr.require_last_push_approval===false && pr.required_review_thread_resolution===false &&
      pr.require_extra_approval_for_unattributed_changes===true &&
      Array.isArray(pr.allowed_merge_methods) && canonical([...pr.allowed_merge_methods].sort())===canonical(["merge","rebase","squash"]),
      "unexpected required PR rule")
  }
  for (const rule of rules.filter(x => x.type !== "required_status_checks" && x.type !== "pull_request")) {
    requireScope(Object.keys(rule).every(k => k === "type" || k === "parameters") &&
      (rule.parameters === undefined || canonical(rule.parameters) === "{}"), "ambiguous branch rule parameters")
  }
  const status = exactKeys(rules.find(x => x.type === "required_status_checks")?.parameters,
    ["strict_required_status_checks_policy", "do_not_enforce_on_create", "required_status_checks"])
  requireScope(typeof status.strict_required_status_checks_policy === "boolean" && status.do_not_enforce_on_create === false &&
    Array.isArray(status.required_status_checks) && status.required_status_checks.length === 2, "required status policy changed")
  requireScope(!requireStrict || (status.strict_required_status_checks_policy===true && !!prRule), "scoped authority requires strict protected PR rule")
  const checks = status.required_status_checks.map(x => exactKeys(x, ["context", "integration_id"]))
  requireScope(checks.every(x => x.integration_id === identity.appID) &&
    checks.map(x => x.context).sort().join("\0") === ["Atlas Genesis freshness","rivet-working-memory-conformance"].join("\0"),
    "required App15368 check identity changed")
  // Sort unordered API lists, retain strict policy and exact identities.
  const material = { id: r.id, node: r.node_id, source:r.source, sourceType:r.source_type, currentUserCanBypass:r.current_user_can_bypass, name: r.name, target: r.target, enforcement: r.enforcement, bypass: r.bypass_actors, conditions: c,
    rules: rules.map(x => x.type === "required_status_checks" ? { type: x.type, parameters: {
      ...status, required_status_checks: checks.sort((a,b) => String(a.context).localeCompare(String(b.context), "en")) } } : x.type==="pull_request" ? {type:x.type,parameters:{...record(x.parameters),allowed_merge_methods:[...(record(x.parameters).allowed_merge_methods as string[])].sort()}} : { type: x.type })
      .sort((a,b) => String(a.type).localeCompare(String(b.type),"en")) }
  return sha256(canonical(material))
}
export function eventReceipt(value: unknown, api: PullSnapshot, repoRef: string, branchRef: string, sha: string, ref: string) {
  const r = record(value), p = record(r.pull_request), base = record(p.base), head = record(p.head)
  requireScope(["opened","synchronize","reopened","labeled","unlabeled"].includes(String(r.action)), "unsupported PR event action")
  repoID(r.repository); repoID(base.repo); repoID(head.repo)
  requireScope(integer(r.number) === api.number && integer(p.id) === api.id && p.node_id === api.node &&
    base.ref === identity.ref && head.ref === api.headRef, "PR event is not the authenticated PR")
  requireScope(oid(base.sha) === api.base && oid(head.sha) === api.head && repoRef === api.base && branchRef === api.head &&
    oid(sha) === api.virtual && ref === "refs/pull/" + api.number + "/merge", "event/ref no longer binds live virtual")
  return api
}
export const strictRulesetDigest=(value:unknown)=>rulesetDigest(value,true)
/** gh api --paginate --slurp must finish. The server orders issue events.
 * Reject missing, duplicate, reordered, non-numeric or ambiguous IDs/pages;
 * an old approval cannot survive a later force-push/ABA/lifecycle change. */
export function approvalReceipt(label: string, labelPages: unknown, eventPages: unknown) {
  requireScope(/^wm2-approved:[a-f0-9]{32}$/.test(label), "invalid scoped approval label")
  return activeOwnerLabel(label,labelPages,eventPages)
}
export const protectedPathApprovalLabel="guardrail-approved:protected-paths"
export function ordinaryApprovalReceipt(labelPages:unknown,eventPages:unknown) {
  return activeOwnerLabel(protectedPathApprovalLabel,labelPages,eventPages)
}
function activeOwnerLabel(label:string,labelPages:unknown,eventPages:unknown) {
  function pages(raw: unknown, kind: string) {
    requireScope(Array.isArray(raw) && raw.length > 0 && raw.every((p,i) => Array.isArray(p) && p.length <= 100 &&
      (i === raw.length - 1 || p.length === 100)), "ambiguous paginated " + kind)
    return raw.flat().map(record)
  }
  const labels = pages(labelPages, "labels"), events = pages(eventPages,"events")
  requireScope(new Set(labels.map(x=>integer(x.id))).size === labels.length &&
    new Set(labels.map(x=>text(x.name))).size === labels.length, "duplicate label receipt")
  const seen = new Set<string>()
  let lastID = 0, lastTime = 0
  for (const event of events) {
    const id = integer(event.id), node = text(event.node_id), at = text(event.created_at), when = Date.parse(at)
    requireScope(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(at) && Number.isFinite(when) &&
      id > lastID && when >= lastTime && !seen.has(node), "duplicate, reordered or ambiguous event identity")
    lastID = id
    lastTime = when
    seen.add(node)
    text(event.event)
  }
  const relevant = events.filter(event => (event.event === "labeled" || event.event === "unlabeled") && record(event.label).name === label)
  const last = relevant.at(-1)
  requireScope(labels.some(x=>x.name === label) && last?.event === "labeled" && owner(last.actor), "owner approval absent, revoked or foreign actor")
  const approvalID = integer(last.id)
  const invalidating = ["head_ref_force_pushed","head_ref_deleted","head_ref_restored","base_ref_changed","closed","reopened","converted_to_draft","ready_for_review"]
  requireScope(!events.some(e=>integer(e.id)>approvalID && invalidating.includes(String(e.event))), "head rewrite/ABA or PR lifecycle after approval")
  return { id: approvalID, node: text(last.node_id), actorID: identity.ownerID, label, eventTip: lastID,
    transcript: sha256(canonical({ labels: labels.map(x=>({id:x.id,name:x.name})), events: events.map(x=>({id:x.id,node:x.node_id,event:x.event,created_at:x.created_at,actor:x.actor ?? null,label:x.label??null,commit:x.commit_id??null})) })) }
}
