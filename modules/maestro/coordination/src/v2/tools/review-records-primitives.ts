import { createHash } from "node:crypto"

import { Effect, Option, Schema } from "effect"

import { ReviewRouting } from "@orchestra/core/review/routing"

import { SessionSchema } from "@orchestra/core/session"

import { Tool } from "@orchestra/core/tool/tool"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import type { RosterMember } from "../../roster"



// Validation and review receipts. Records are
// written as the earlier runtime wrote them (same event types, ids, hashes and refusals) and read back through GovernanceRecordsV2.
// Only the current roster and review-policy hash versions are written or accepted on a retry. A code-stage receipt
// binds the workers' result tree from where the APPROVE plan review ended (WorkflowReviewV2).

export type Check = { readonly id: string; readonly status: "PASS" | "FAIL" | "HOLD"; readonly detail: string }

export type ValidationData = Schema.Schema.Type<typeof MaestroEvent.Validation.RecordedV3.data>

export type ReviewData = Schema.Schema.Type<typeof MaestroEvent.Review.ReceivedV2.data>

export function validationRejected(reason: string, detail?: string) {
  const message = `MaestroValidationRejected: ${reason}`
  return new Tool.Failure({ message: detail === undefined ? message : `${message}. ${detail}` })
}

export function reviewRejected(reason: string) {
  return new Tool.Failure({ message: `MaestroReviewRejected: ${reason}` })
}

/** The earlier runtime's own canonical form: keys order by UTF-16 code unit, unlike GovernanceRecordsV2's locale order. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
      .join(",")}}`
  }
  return JSON.stringify(value)
}

export function hash(value: unknown) {
  return createHash("sha256").update(stable(value)).digest("hex")
}

export const planFeedback = (review: { readonly findings: ReadonlyArray<unknown> }) =>
  JSON.stringify({ disposition: "FIX_FIRST", findings: review.findings })

export function workCardHash(workCard: string) {
  return createHash("sha256").update(workCard, "utf8").digest("hex")
}

export function behavior(member: RosterMember) {
  return Object.fromEntries(Object.entries(member).filter(([key]) => key !== "displayName"))
}

export function actor(session: { readonly id: string; readonly projectID: string }, memberId: "maestro" | "lucy") {
  const bytes = stable({ memberId, projectId: session.projectID, sessionId: session.id })
  return { version: "rfc8785-v1" as const, bytes, sha256: createHash("sha256").update(bytes, "utf8").digest("hex") }
}

export type ValidationInput = {
  readonly sessionID: string
  readonly planRevisionID: string
  readonly contextRecordID: string
  readonly contextHash: string
  readonly projectID: string
  readonly workCardID: string
  readonly workCard: string
  readonly routedMemberID: string
  readonly validatorVersion: string
  readonly checks: readonly Check[]
}

export function requireText(value: string, reason: string) {
  return value.length > 0 ? Effect.succeed(value) : Effect.fail(validationRejected(reason))
}

/** Checks must be nonempty, well formed, unique and sorted by id. */
export const requireChecks = Effect.fnUntraced(function* (value: readonly Check[]) {
  const failed = (reason: string, detail?: string) => Effect.fail<{ reason: string; detail?: string }>({ reason, detail })
  if (value.length === 0) return yield* failed("empty-checks")
  if (value.some((check) => check.id.length === 0 || check.detail.length === 0)) return yield* failed("malformed-check")
  const checks = value.map((check) => ({ id: check.id, status: check.status, detail: check.detail }))
  if (new Set(checks.map((check) => check.id)).size !== checks.length) return yield* failed("duplicate-check-id")
  if (checks.some((check, index) => index > 0 && checks[index - 1].id.localeCompare(check.id) >= 0))
    return yield* failed(
      "checks-not-deterministic",
      `List checks sorted by id: ${JSON.stringify(checks.map((check) => check.id).toSorted((a, b) => a.localeCompare(b)))}; this call passed ${JSON.stringify(checks.map((check) => check.id))}.`,
    )
  return checks
})

export type TaskReviewArtifact={readonly reviewSettings:typeof MaestroEvent.Review.TaskReviewSettings.Type;readonly scope:typeof MaestroEvent.Review.BoardTaskScope.Type;readonly leadSessionID:SessionSchema.ID;readonly artifactRef:string;readonly worktree:string;readonly baseSHA:string;readonly headSHA:string;readonly sha256:string;readonly changedPaths:readonly string[];readonly writePaths:readonly string[];readonly taskContract:{readonly title:string;readonly goal:string;readonly workCard:string}}

export type ReviewInput = {
  readonly sessionID: string
  readonly validationRecordID: string
  readonly workCard: string
  readonly reviewMethodVersion: string
  readonly verdict: "APPROVE" | "FIX_FIRST" | "REJECT"
  // The K1 finding record; fields past `path`, `line` and `message` decode strictly against the receipt's schema.
  readonly findings: ReadonlyArray<{
    readonly path: string
    readonly line: number
    readonly message: string
    readonly [field: string]: unknown
  }>
  // Required on a `review-v2` method (K10); `catalogDigest` may carry the catalog's `sha256:` prefix.
  readonly routingDigest?: string
  readonly catalogDigest?: string
  readonly items?: ReadonlyArray<unknown>
  readonly artifact: {
    readonly baseSHA: string
    readonly headSHA: string
    readonly worktree: string
    readonly changedPaths: readonly string[]
    readonly sha256: string
  }
  readonly checks: readonly Check[]
  readonly stage?: "plan" | "code"
  /** Scoped finish authority only. Not a tool parameter and not submitted by the model. */
  readonly hostRouting?: ReviewRouting.Record
  /** Required with `hostRouting`. The fanout's captured `tier.id`, never a later catalog. */
  readonly hostExecutionTier?: string
  readonly boardOrigin?:{authority:Omit<typeof MaestroEvent.Review.BoardOriginRecorded.data.Type,"sessionID"|"reviewReceiptID"|"validationRecordID"|"stage">;guard:Effect.Effect<void,Tool.Failure>;task?:TaskReviewArtifact}
}

export type TaskReviewData=typeof MaestroEvent.Review.TaskReceived.data.Type
