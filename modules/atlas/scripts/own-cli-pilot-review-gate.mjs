const cliPath = "apps/cli/src/commands/handlers/genesis-refresh.ts"
const dev = "0bd38d75de14573af074d1fa05457e7341f1c5ea"
const digest = /^[a-f0-9]{64}$/
const blob = /^[a-f0-9]{40}$/
const fields = ["scopeHash", "generation", "manifest", "artifact", "result", "contract", "inputs", "receipt", "sourceVersion"]
const has = (re, x) => typeof x === "string" && re.test(x)
const denied = () => { throw new Error("E_CLI_REVIEW_UNVERIFIED") }

/**
 * Internal CLI pilot contract. Construct only from operator-owned authenticated
 * resolver; never accept a resolver (or principal records) from a request.
 * The resolver authenticates immutable principal IDs within one authority namespace,
 * after checking the signature/issuer and exact proof binding. No such issuer is
 * configured here; the default fails closed. This contract writes no sidecar or store.
 */
export function createCliPilotReviewGate(resolveAuthenticatedReview) {
  return async subject => {
    try {
      const keys = ["path", "revision", "sourceBlob", ...fields]
      const binding = Object.freeze(Object.fromEntries(keys.map(k => [k, subject?.[k]])))
      const supplied = subject?.reviews
      const refs = Object.freeze(Array.isArray(supplied) && supplied.length === 2
        ? [supplied[0], supplied[1]] : [])
      if (typeof resolveAuthenticatedReview !== "function" || binding.path !== cliPath ||
          binding.revision !== dev || !has(blob, binding.sourceBlob) ||
          fields.some(k => !has(digest, binding[k])) || refs.length !== 2 ||
          refs[0] === refs[1] || refs.some(ref => !has(digest, ref))) return denied()
      const results = await Promise.all(refs.map(review => resolveAuthenticatedReview(Object.freeze({ ...binding, review }))))
      if (results.some((proof, i) => proof?.kind !== "authenticated-review" || proof.verdict !== "pass" ||
            !has(digest, proof.issuer) || !has(digest, proof.principal) || proof.review !== refs[i] ||
            Object.keys(binding).some(k => proof[k] !== binding[k])) ||
          results[0].issuer !== results[1].issuer || results[0].principal === results[1].principal) return denied()
      return Object.freeze({ status: "HOLD", evidence: "document-level", authenticatedReviews: 2 })
    } catch {
      return denied()
    }
  }
}
