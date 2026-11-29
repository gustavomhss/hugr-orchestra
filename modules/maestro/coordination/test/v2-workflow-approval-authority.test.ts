import { expect, test } from "bun:test"
import { Effect } from "effect"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { ReviewRoundV2 } from "../src/v2/tools/review-round"
import { type HostedApprovalFixture, withHostedApproval } from "./fixture/v2-hosted-approval"

const exercise = Effect.fn("HostedApprovalAuthority.exercise")(function* (fixture: HostedApprovalFixture) {
  const wrongHash = MaestroReviewRecords.workCardHash(`${fixture.workCard} `)
  expect(wrongHash).not.toBe(MaestroReviewRecords.workCardHash(fixture.workCard))
  const variants = [
    { override: { tier: "quick" as const }, round: { status: "ok", executionTier: "quick" },
      reason: "WORKFLOW_HOSTED_PLAN_REVIEW_TIER_MISMATCH" },
    { override: { includeHostRound: false }, round: { status: "unavailable" },
      reason: "WORKFLOW_HOSTED_PLAN_REVIEW_TIER_MISMATCH" },
    { override: { workCardHash: wrongHash }, round: { status: "ok", executionTier: "standard" },
      reason: "WORKFLOW_HOSTED_PLAN_WORK_CARD_MISMATCH" },
    { override: { artifactWorkCardHash: wrongHash }, round: { status: "ok", executionTier: "standard" },
      reason: "WORKFLOW_HOSTED_PLAN_WORK_CARD_MISMATCH" },
  ]
  const reject = (presentationCount: number) => Effect.gen(function* () {
    for (const variant of variants) {
      const saved = yield* fixture.recordReview(fixture.exactDigest, variant.override)
      const current = yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)
      if (!current) return yield* Effect.die("fixture APPROVE was not authenticated")
      expect(current).toMatchObject({ id: saved.id, verdict: "APPROVE", hostedChecksDigest: fixture.exactDigest })
      expect(ReviewRoundV2.read(current)).toMatchObject(variant.round)
      expect((yield* Effect.flip(fixture.present)).message).toContain(variant.reason)
      expect(yield* fixture.records).toHaveLength(presentationCount)
    }
  })

  yield* reject(0)
  yield* fixture.recordReview(fixture.exactDigest)
  const presented = yield* fixture.present
  expect(presented.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
  expect(yield* fixture.records).toHaveLength(1)

  yield* reject(1)
  yield* fixture.recordReview(fixture.exactDigest)
  expect(yield* fixture.present).toEqual(presented)
  expect(yield* fixture.records).toHaveLength(1)
})

test.skipIf(process.platform !== "linux")("hosted approval requires the Standard plan review and exact validated work card at presentation and replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval(exercise))
})
