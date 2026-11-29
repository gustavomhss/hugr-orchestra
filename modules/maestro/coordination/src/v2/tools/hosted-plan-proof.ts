export * as HostedPlanProof from "./hosted-plan-proof"

export const checkID = "06-hosted-plan-payload"

type Check = { readonly id: string; readonly status: string; readonly detail: string }

export function digest(checks: readonly Check[]) {
  const proof = checks.find((check) => check.id === checkID)
  if (proof?.status === "PASS" && /^[a-f0-9]{64}$/.test(proof.detail)) return proof.detail
}

/** The scoped work card pins the exact signed plan payload independently of validation and Lucy's receipt. */
export function matchesCard(workCard: string, checks: readonly Check[], activeDigest: string | undefined): boolean {
  const lines = workCard.split("\n").filter((line) => line.trimStart().startsWith(checkID))
  if (lines.length !== 1 || checks.filter((check) => check.id === checkID).length !== 1) return false
  const pin = /^06-hosted-plan-payload: ([a-f0-9]{64})$/.exec(lines[0])?.[1]
  return pin !== undefined && pin === digest(checks) && pin === activeDigest
}

export function required(worktree: string, guardBase?: string) {
  return Boolean(guardBase && configured(worktree))
}

export function configured(worktree: string) {
  return process.env.ORCHESTRA_REVIEW_CI_REQUIRED === "1" && process.env.ORCHESTRA_REVIEW_CI_WORKTREE === worktree
}

/** The reviewer names and confirms the checks. The host supplies the immutable validation details. */
export function evidence<T extends Check>(submitted: readonly Check[], durable: readonly T[]) {
  if (submitted.length !== durable.length) return
  const statuses = new Map(submitted.map((check) => [check.id, check.status]))
  if (statuses.size !== durable.length || durable.some((check) => statuses.get(check.id) !== check.status)) return
  return durable
}
