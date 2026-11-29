export * as HostedPlanProof from "./hosted-plan-proof"

export const checkID = "06-hosted-plan-payload"

type Check = { readonly id: string; readonly status: string; readonly detail: string }

export function digest(checks: readonly Check[]) {
  const proof = checks.find((check) => check.id === checkID)
  if (proof?.status === "PASS" && /^[a-f0-9]{64}$/.test(proof.detail)) return proof.detail
}

export function required(worktree: string, guardBase?: string) {
  return Boolean(
    guardBase && process.env.ORCHESTRA_REVIEW_CI_REQUIRED === "1" && process.env.ORCHESTRA_REVIEW_CI_WORKTREE === worktree,
  )
}

/** The reviewer names and confirms the checks. The host supplies the immutable validation details. */
export function evidence<T extends Check>(submitted: readonly Check[], durable: readonly T[]) {
  if (submitted.length !== durable.length) return
  const statuses = new Map(submitted.map((check) => [check.id, check.status]))
  if (statuses.size !== durable.length || durable.some((check) => statuses.get(check.id) !== check.status)) return
  return durable
}
