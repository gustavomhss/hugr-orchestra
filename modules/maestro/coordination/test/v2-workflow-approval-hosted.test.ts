import { expect, test } from "bun:test"
import { unlinkSync, writeFileSync } from "node:fs"
import { readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect, Exit, Tracer } from "effect"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { GovernanceEvidenceV2 } from "../src/v2/governance/evidence"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { WorkflowReceiptCustody } from "../src/v2/workflow/receipt-custody"
import { type HostedApprovalFixture, withHostedApproval } from "./fixture/v2-hosted-approval"

const exercise = Effect.fn("HostedApprovalFixture.exercise")(function* (fixture: HostedApprovalFixture) {
  const {
    alternateDigest, base, bytes, command, current, directory, exactDigest, fault, git, head, present, publish,
    receiptFile, receipts, recordReview, records, services, sessionID, signedLF, tree, validationRecordID,
  } = fixture
  yield* publish(signedLF)
  const resigned = yield* Effect.promise(() => ReviewRepoCI.capture({ worktree: directory, head, base }))
  expect(resigned).toMatchObject({ digest: alternateDigest })
  expect((yield* Effect.flip(present)).message).toBe("Approval presentation requires lucy APPROVE")
  expect(yield* records).toHaveLength(0)

  yield* recordReview(alternateDigest)
  expect(yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)).toMatchObject({
    verdict: "APPROVE",
    hostedChecksDigest: alternateDigest,
  })
  expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_HOSTED_PLAN_PAYLOAD_MISMATCH")
  expect(yield* records).toHaveLength(0)
  yield* recordReview(exactDigest)

  for (const mutation of [publish(signedLF), Effect.promise(() => unlink(receiptFile))]) {
    yield* publish(bytes)
    fault.duringWorkflow = mutation
    expect((yield* Effect.flip(present)).message).toBe("Approval presentation requires the same current lucy APPROVE")
    expect(yield* records).toHaveLength(0)
  }
  yield* publish(bytes)
  fault.duringWorkflow = command("commit", "--allow-empty", "-q", "-m", "move checkout HEAD").pipe(Effect.asVoid, Effect.orDie)
  expect((yield* Effect.flip(present)).message).toContain("Approval presentation context is stale")
  expect(yield* command("rev-parse", "HEAD")).not.toBe(head)
  expect(yield* command("rev-parse", "HEAD^{tree}")).toBe(tree)
  expect(yield* records).toHaveLength(0)
  yield* command("update-ref", "HEAD", head)

  const order = yield* command("diff", "--name-status", base, head)
  const drift = path.join(receipts, "same-order")
  yield* Effect.promise(() => writeFile(drift, "source.ts\ntest.ts\n"))
  const driftOrder = command("config", "diff.orderFile", drift).pipe(Effect.asVoid, Effect.orDie)
  const driftDuringContextRead = Effect.sync(() => {
    fault.duringContextRead = driftOrder
  })
  for (const mutation of [driftOrder, driftDuringContextRead]) {
    fault.duringWorkflow = mutation
    expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_GIT_ORDER_CHANGED")
    expect(yield* command("diff", "--name-status", base, head)).toBe(order)
    expect(yield* records).toHaveLength(0)
    delete fault.duringContextRead
    yield* command("config", "diff.orderFile", "/dev/null")
  }

  delete fault.duringWorkflow
  const guardObject = path.join(directory, ".git", "objects", base.slice(0, 2), base.slice(2))
  expect(yield* command("cat-file", "-t", base)).toBe("commit")
  const guardBytes = yield* Effect.promise(() => readFile(guardObject))
  const receiptBefore = yield* Effect.promise(() => readFile(receiptFile))
  const approvingReview = yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)
  expect(approvingReview).toMatchObject({ verdict: "APPROVE", hostedChecksDigest: exactDigest })
  if (!approvingReview || !("hostRound" in approvingReview)) return yield* Effect.die("fixture Standard review is missing")
  const { id: _, ...approval } = approvingReview
  const observeLookups = (afterSecond?: () => void) => {
    const lookedUp: unknown[] = []
    const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
      override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
        super.end(time, exit)
        if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
        lookedUp.push(exit.value)
        if (lookedUp.length === 2) afterSecond?.()
      }
    }(options) })
    return { present: present.pipe(Effect.withTracer(tracer)), lookedUp }
  }
  const rejectMissingGuard = (presentationCount: number) => Effect.gen(function* () {
    // Remove the real object only when the post-workflow signed Standard APPROVE has been acquired.
    const observed = observeLookups(() => unlinkSync(guardObject))
    expect((yield* Effect.flip(observed.present)).message).toContain("WORKFLOW_GUARD_BASE_UNAVAILABLE")
    expect(observed.lookedUp).toEqual([approvingReview, approvingReview])
    expect(yield* records).toHaveLength(presentationCount)
    expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
    expect(yield* Effect.promise(() => readFile(receiptFile))).toEqual(receiptBefore)
    expect(yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)).toEqual(approvingReview)
    yield* Effect.promise(() => writeFile(guardObject, guardBytes))
    expect(yield* command("cat-file", "-t", base)).toBe("commit")
  })

  const rejectReviewSupersession = (presentationCount: number) => Effect.gen(function* () {
    const observed = observeLookups()
    const published: string[] = []
    fault.duringWorkflow = Effect.sync(() => {
      fault.duringContextRead = Effect.gen(function* () {
        delete fault.duringContextRead
        const custody = yield* Effect.result(WorkflowReceiptCustody.hold(directory, Effect.void))
        expect(custody).toMatchObject({ _tag: "Failure", failure: { reason: "WORKFLOW_HOSTED_CUSTODY_BUSY" } })
        // Exercise the actual event write in the ambient SQLite transaction while final Git is awaited.
        const superseded = yield* services.events.publish(MaestroEvent.Review.ReceivedV2, {
          ...approval,
          verdict: "FIX_FIRST",
          findings: [{ path: "source.ts", line: 1, severity: "P1", message: "Standard APPROVE superseded" }],
        })
        published.push(superseded.id)
      })
    })
    expect((yield* Effect.flip(observed.present)).message).toBe("Approval presentation requires the same current lucy APPROVE")
    delete fault.duringWorkflow
    expect(published).toHaveLength(1)
    expect(observed.lookedUp).toEqual([
      approvingReview, approvingReview,
      expect.objectContaining({ id: published[0], verdict: "FIX_FIRST", hostedChecksDigest: exactDigest }),
    ])
    expect(yield* records).toHaveLength(presentationCount)
    expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
    expect(yield* Effect.promise(() => readFile(receiptFile))).toEqual(receiptBefore)
    // Refusal rolled back the injected write together with the presentation attempt.
    expect(yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)).toEqual(approvingReview)
    yield* WorkflowReceiptCustody.hold(directory, Effect.void)
  })

  const source = path.join(directory, "source.ts")
  const sourceBefore = yield* Effect.promise(() => readFile(source))
  const memory = path.join(directory, ".atlas", "memory.jsonl")
  const memoryBefore = yield* Effect.promise(() => readFile(memory))
  const untracked = path.join(directory, ".atlas", "orientation.jsonl")
  const mutations = [
    {
      file: source, contents: "export const source = 200\n", expectedStatus: "M source.ts",
      expectedError: "Approval presentation context is stale",
      restore: () => writeFile(source, sourceBefore),
    },
    {
      file: memory, contents: '{}\n{"note":"new memory"}\n', expectedStatus: "M .atlas/memory.jsonl",
      expectedError: "WORKFLOW_APPROVAL_WORKTREE_DIRTY",
      restore: () => writeFile(memory, memoryBefore),
    },
    {
      file: untracked, contents: '{"note":"new untracked orientation"}\n', expectedStatus: "?? .atlas/orientation.jsonl",
      expectedError: "WORKFLOW_APPROVAL_WORKTREE_DIRTY",
      restore: () => unlink(untracked),
    },
  ]
  const rejectFinalLookupDrift = (presentationCount: number) => Effect.forEach(mutations, (mutation) =>
    Effect.gen(function* () {
      // Apply the write as the second real signed lookup completes, before its caller checks the checkout again.
      const observed = observeLookups(() => writeFileSync(mutation.file, mutation.contents))
      expect((yield* Effect.flip(observed.present)).message).toContain(mutation.expectedError)
      expect(observed.lookedUp).toEqual([approvingReview, approvingReview])
      expect(yield* Effect.promise(() => readFile(receiptFile))).toEqual(receiptBefore)
      expect(yield* command("rev-parse", "HEAD")).toBe(head)
      expect(yield* command("rev-parse", "HEAD^{tree}")).toBe(tree)
      expect(yield* command("config", "--get", "diff.orderFile")).toBe("/dev/null")
      expect(yield* command("status", "--porcelain=v1", "--untracked-files=all")).toBe(mutation.expectedStatus)
      expect(yield* records).toHaveLength(presentationCount)
      if (mutation.file !== source)
        expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
      yield* Effect.promise(mutation.restore)
      expect(yield* command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
      expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
    }),
  )

  yield* rejectMissingGuard(0)
  yield* rejectReviewSupersession(0)
  yield* rejectFinalLookupDrift(0)
  const rendered = yield* present
  expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
  expect(yield* records).toHaveLength(1)
  yield* rejectMissingGuard(1)
  yield* rejectReviewSupersession(1)
  yield* rejectFinalLookupDrift(1)
  expect(yield* present).toEqual(rendered)
  expect(yield* records).toHaveLength(1)

  fault.duringWorkflow = publish(signedLF)
  expect((yield* Effect.flip(present)).message).toBe("Approval presentation requires the same current lucy APPROVE")
  expect(yield* records).toHaveLength(1)
  yield* publish(bytes)
  fault.duringWorkflow = driftDuringContextRead
  expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_GIT_ORDER_CHANGED")
  expect(yield* command("diff", "--name-status", base, head)).toBe(order)
  expect(yield* records).toHaveLength(1)
  delete fault.duringContextRead
  delete fault.duringWorkflow
  yield* command("config", "diff.orderFile", "/dev/null")
  expect(yield* present).toEqual(rendered)
  expect(yield* records).toHaveLength(1)
})

test.skipIf(process.platform !== "linux")("native approval fences hosted evidence and same-output Git order drift at presentation", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval(exercise))
})
