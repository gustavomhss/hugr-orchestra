const path = "apps/cli/src/commands/handlers/genesis-refresh.ts"
const revision = "0bd38d75de14573af074d1fa05457e7341f1c5ea"
const repository = "gustavomhss/hugr-orchestra"
const digest = /^[a-f0-9]{64}$/
const blob = /^[a-f0-9]{40}$/
const refs = ["candidate", "generation", "manifest", "scope", "artifact", "result",
  "contract", "inputs", "receipt", "sourceVersion", "requestSha256"]
const fields = ["repository", "path", "revision", "sourceBlob", ...refs]
const has = (rx, x) => typeof x === "string" && rx.test(x)
const deny = () => { throw new Error("E_CLI_PILOT_UNVERIFIED") }
const snapshot = (input, keys) => Object.freeze(Object.fromEntries(keys.map(k => [k,input?.[k]])))

/**
 * Internal opt-in only. Composition root must supply trusted capabilities that
 * authenticate GitHub repository ownership and verify signed/host-bound model
 * review receipts. Never inject providers or identity claims from request data.
 * No provider is wired here. This does not ratify, publish or grant authority.
 */
export function createCliOwnerModelGate({ verifyOwner, verifyHostReview, verifyHostIndependence } = {}) {
  return async subject => {
    try {
      if (typeof verifyOwner !== "function" || typeof verifyHostReview !== "function" ||
          typeof verifyHostIndependence !== "function") return deny()
      const bound = snapshot(subject, fields)
      const ownerRef = subject?.ownerApproval
      const raw = subject?.modelReviews
      const technical = Object.freeze(Array.isArray(raw) && raw.length === 2 ? [raw[0],raw[1]] : [])
      if (bound.repository !== repository || bound.path !== path || bound.revision !== revision ||
          !has(blob,bound.sourceBlob) || refs.some(k=>!has(digest,bound[k])) ||
          !has(digest,ownerRef) || technical.length !== 2 ||
          technical.some(x=>!has(digest,x) || x === ownerRef) || technical[0] === technical[1]) return deny()
      const [owner, ...models] = await Promise.all([
        verifyOwner(Object.freeze({...bound, approval:ownerRef})),
        ...technical.map(review => verifyHostReview(Object.freeze({...bound,review}))),
      ])
      const approval = snapshot(owner,[...fields,"kind","approved","approval","principal","role"])
      if (approval.kind !== "authenticated-github-owner-approval" || approval.approved !== true ||
          approval.role !== "repository-owner" || !has(digest,approval.principal) ||
          approval.approval !== ownerRef || fields.some(k=>approval[k]!==bound[k])) return deny()
      const receiptFields = [...fields,"kind","verdict","review","run","case","source","evaluationContext"]
      const evidence = models.map(model=>snapshot(model,receiptFields))
      if (evidence.some((e,i)=>e.kind !== "verified-host-model-review" || e.verdict !== "pass" ||
            e.review !== technical[i] || fields.some(k=>e[k]!==bound[k]) ||
            ["run","case","source","evaluationContext"].some(k=>!has(digest,e[k]))) ||
          ["run","case","source","evaluationContext"].some(k=>evidence[0][k]===evidence[1][k])) return deny()
      // This provider must jointly verify host attestations and apply the ratified
      // independence policy. Distinct strings do not by themselves prove independence.
      const joint = Object.freeze({ ...bound, reviews: Object.freeze(evidence) })
      if (await verifyHostIndependence(joint) !== true) return deny()
      // Deterministic review output only: not a consumption or anti-replay capability.
      return Object.freeze({status:"HOLD", candidate:bound.candidate,
        authenticatedHumanApprovals:1, independentTechnicalCorroborations:2})
    } catch { return deny() }
  }
}
