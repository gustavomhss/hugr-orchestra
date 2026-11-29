import { expect, test } from "bun:test"
import { writeFileSync } from "node:fs"
import { readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect, Exit, Tracer } from "effect"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { GovernanceEvidenceV2 } from "../src/v2/governance/evidence"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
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
  const approvingReview = yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)
  expect(approvingReview).toMatchObject({ verdict: "APPROVE", hostedChecksDigest: exactDigest })
  const rejectMissingGuard = (presentationCount: number) => Effect.gen(function* () {
    fault.duringWorkflow = Effect.promise(() => unlink(guardObject))
    expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_GUARD_BASE_UNAVAILABLE")
    expect(yield* records).toHaveLength(presentationCount)
    expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
    expect(yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)).toEqual(approvingReview)
    yield* Effect.promise(() => writeFile(guardObject, guardBytes))
    delete fault.duringWorkflow
  })

  const source = path.join(directory, "source.ts")
  const sourceBefore = yield* Effect.promise(() => readFile(source))
  const memory = path.join(directory, ".atlas", "memory.jsonl")
  const memoryBefore = yield* Effect.promise(() => readFile(memory))
  const untracked = path.join(directory, ".atlas", "orientation.jsonl")
  const receiptBefore = yield* Effect.promise(() => readFile(receiptFile))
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
      const lookedUp: unknown[] = []
      // Apply the write as the second real signed lookup completes, before its caller checks the checkout again.
      const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
        override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
          super.end(time, exit)
          if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
          lookedUp.push(exit.value)
          if (lookedUp.length === 2) writeFileSync(mutation.file, mutation.contents)
        }
      }(options) })
      expect((yield* Effect.flip(present.pipe(Effect.withTracer(tracer)))).message).toContain(mutation.expectedError)
      expect(lookedUp).toEqual([approvingReview, approvingReview])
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
  yield* rejectFinalLookupDrift(0)
  const rendered = yield* present
  expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
  expect(yield* records).toHaveLength(1)
  yield* rejectMissingGuard(1)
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
