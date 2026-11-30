import { expect, test } from "bun:test"
import { unlinkSync, writeFileSync } from "node:fs"
import { readFile, unlink, writeFile } from "node:fs/promises"
import { Database } from "bun:sqlite"
import path from "node:path"
import { Effect, Exit, Tracer } from "effect"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { HostedPlanProof } from "../src/v2/tools/hosted-plan-proof"
import { ReviewRoundV2 } from "../src/v2/tools/review-round"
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
  const observeLookups = (afterLookup?: () => void, lookup = 2) => {
    const lookedUp: unknown[] = []
    const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
      override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
        super.end(time, exit)
        if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
        lookedUp.push(exit.value)
        if (lookedUp.length === lookup) afterLookup?.()
      }
    }(options) })
    return { present: present.pipe(Effect.withTracer(tracer)), lookedUp }
  }
  const rejectMissingGuard = (presentationCount: number, lookup = 2) => Effect.gen(function* () {
    // Also remove it after the third (last) real authenticated APPROVE, which can await remote evidence.
    const observed = observeLookups(() => unlinkSync(guardObject), lookup)
    expect((yield* Effect.flip(observed.present)).message).toContain("WORKFLOW_GUARD_BASE_UNAVAILABLE")
    expect(observed.lookedUp).toEqual(Array.from({ length: 3 }, () => approvingReview))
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
      expect(observed.lookedUp).toEqual(Array.from({ length: mutation.file === source ? 2 : 3 }, () => approvingReview))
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
  yield* rejectMissingGuard(0, 3)
  yield* rejectReviewSupersession(0)
  yield* rejectFinalLookupDrift(0)
  const rendered = yield* present
  expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
  expect(yield* records).toHaveLength(1)
  yield* rejectMissingGuard(1)
  yield* rejectMissingGuard(1, 3)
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


test.skipIf(process.platform !== "linux")("native approval revalidates the real bound publication before first presentation and replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval((fixture) => Effect.gen(function* () {
    const publication = fixture.publication
    if (!publication) return yield* Effect.die("real fixture publication is missing")
    const readback = yield* RelayWorkflowBinding.revalidate(publication.port, publication.acquired.definition)
    expect(readback.bytes).toEqual(publication.acquired.bytes)
    expect(readback.definition).toEqual(publication.acquired.definition)
    const review = yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)
    expect(review).toMatchObject({ verdict: "APPROVE", hostedChecksDigest: fixture.exactDigest })
    if (!review) return yield* Effect.die("fixture review is missing")
    expect(ReviewRoundV2.read(review)).toMatchObject({ status: "ok", executionTier: "standard" })
    const receipt = yield* Effect.promise(() => readFile(fixture.receiptFile))
    const refuseUnpublished = (presentationCount: number) => Effect.gen(function* () {
      const previous = yield* fixture.records
      expect(previous).toHaveLength(presentationCount)
      // The only changed authority is an actual unpublish in the synthetic, temporary AuthoringStore.
      yield* publication.authoring.unpublish(publication.documentID)
      expect(yield* publication.authoring.get(publication.documentID)).toMatchObject({ active: false })
      expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_PUBLICATION_UNPUBLISHED")
      expect(yield* fixture.records).toEqual(previous)
      expect(yield* GovernanceRecordsV2.readValidation(fixture.services.db, fixture.validationRecordID)).toEqual(fixture.validation)
      expect(yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)).toEqual(review)
      expect(yield* Effect.promise(() => readFile(fixture.receiptFile))).toEqual(receipt)
      expect(yield* GovernanceEvidenceV2.current(fixture.git, fixture.directory)).toEqual(fixture.current)
      expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
      yield* publication.authoring.publish(publication.documentID, publication.acquired.definition.publication.activeVersionID)
      expect((yield* RelayWorkflowBinding.revalidate(publication.port, publication.acquired.definition)).bytes).toEqual(readback.bytes)
    })
    yield* refuseUnpublished(0)
    const rendered = yield* fixture.present
    expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
    expect(yield* fixture.records).toHaveLength(1)
    yield* refuseUnpublished(1)
    expect(yield* fixture.present).toEqual(rendered)
    expect(yield* fixture.records).toHaveLength(1)
  }), { realPublication: true }))
})

test.skipIf(process.platform !== "linux")("native approval isolates the immutable card pin from an agreeing signed payload, PASS 06 and Standard APPROVE", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval((fixture) => Effect.gen(function* () {
    const active = yield* Effect.promise(() => ReviewRepoCI.capture({
      worktree: fixture.directory, head: fixture.head, base: fixture.base,
    }))
    expect(active).toMatchObject({ digest: fixture.alternateDigest })
    expect(fixture.alternateDigest).not.toBe(fixture.exactDigest)
    const validation = yield* GovernanceRecordsV2.readValidation(fixture.services.db, fixture.validationRecordID)
    expect(validation).toEqual(fixture.validation)
    expect(validation).toMatchObject({
      checks: [{ id: HostedPlanProof.checkID, status: "PASS", detail: fixture.alternateDigest }],
      workCard: `fixture work card\n${HostedPlanProof.checkID}: ${fixture.exactDigest}\n`,
      workCardHash: MaestroReviewRecords.workCardHash(fixture.workCard),
    })
    const review = yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)
    expect(review).toMatchObject({
      verdict: "APPROVE", hostedChecksDigest: fixture.alternateDigest,
      workCardHash: fixture.validation.workCardHash,
      artifact: { workCardHash: fixture.validation.workCardHash },
    })
    if (!review) return yield* Effect.die("fixture review is missing")
    expect(ReviewRoundV2.read(review)).toMatchObject({ status: "ok", executionTier: "standard" })
    expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
    expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_HOSTED_PLAN_WORK_CARD_MISMATCH")
    expect(yield* fixture.records).toHaveLength(0)

    // Seed only a synthetic historical presentation with the exact alternate chain. No owner decision is issued.
    // This gives replay matching hashes/content: without the native card gate it would return the recorded text.
    yield* fixture.seedPresentation
    const previous = yield* fixture.records
    expect(previous).toHaveLength(1)
    expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_HOSTED_PLAN_WORK_CARD_MISMATCH")
    expect(yield* fixture.records).toEqual(previous)
    expect(yield* GovernanceRecordsV2.readValidation(fixture.services.db, fixture.validationRecordID)).toEqual(validation)
    expect(yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)).toEqual(review)
  }), { alternatePayload: true }))
})

test.skipIf(process.platform !== "linux")("native approval presents and replays when the alternate card pin matches all alternate evidence", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval((fixture) => Effect.gen(function* () {
    expect(fixture.payloadDigest).toBe(fixture.alternateDigest)
    expect(fixture.workCard).toBe(`fixture work card\n${HostedPlanProof.checkID}: ${fixture.alternateDigest}\n`)
    const rendered = yield* fixture.present
    expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
    const previous = yield* fixture.records
    expect(previous).toHaveLength(1)
    // The replay seed uses exactly the data native FIRST wrote; any content/hash discrepancy would conflict here.
    yield* fixture.seedPresentation
    expect(yield* fixture.present).toEqual(rendered)
    expect(yield* fixture.records).toEqual(previous)
  }), { alternatePayload: true, alternateCard: true }))
})

test.skipIf(process.platform !== "linux")("native approval refuses publication withdrawal after its early workflow read at first use and replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval((fixture) => Effect.gen(function* () {
    const publication = fixture.publication
    if (!publication) return yield* Effect.die("real fixture publication is missing")
    const review = yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)
    const receipt = yield* Effect.promise(() => readFile(fixture.receiptFile))
    const refuseWithdrawal = (presentationCount: number) => Effect.gen(function* () {
      const previous = yield* fixture.records
      expect(previous).toHaveLength(presentationCount)
      // Revalidate succeeds first. An actual authoring write then wins before the final reservation starts.
      fixture.fault.afterWorkflowRead = publication.authoring.unpublish(publication.documentID).pipe(Effect.asVoid, Effect.orDie)
      expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_PUBLICATION_UNPUBLISHED")
      delete fixture.fault.afterWorkflowRead
      expect(yield* publication.authoring.get(publication.documentID)).toMatchObject({ active: false })
      expect(yield* fixture.records).toEqual(previous)
      expect(yield* GovernanceRecordsV2.readValidation(fixture.services.db, fixture.validationRecordID)).toEqual(fixture.validation)
      expect(yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)).toEqual(review)
      expect(yield* Effect.promise(() => readFile(fixture.receiptFile))).toEqual(receipt)
      expect(yield* GovernanceEvidenceV2.current(fixture.git, fixture.directory)).toEqual(fixture.current)
      expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
      yield* publication.authoring.publish(publication.documentID, publication.acquired.definition.publication.activeVersionID)
    })
    yield* refuseWithdrawal(0)
    const rendered = yield* fixture.present
    expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
    yield* refuseWithdrawal(1)
    expect(yield* fixture.present).toEqual(rendered)
    expect(yield* fixture.records).toHaveLength(1)
  }), { realPublication: true }))
})

test.skipIf(process.platform !== "linux")("native approval excludes SQLite publication writers through the final transaction and render at first use and replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(withHostedApproval((fixture) => Effect.gen(function* () {
    const publication = fixture.publication
    if (!publication) return yield* Effect.die("real fixture publication is missing")
    const unsupported = RelayWorkflowBinding.protect({ ...publication.port, protect: undefined }, publication.acquired.definition,
      Effect.die("An unprotected publication must never reach presentation"))
    expect(yield* Effect.flip(unsupported)).toMatchObject({ reason: "WORKFLOW_PUBLICATION_PROTECTION_UNAVAILABLE" })
    using writer = new Database(path.join(publication.authoringDirectory, "authoring.sqlite3"), { strict: true })
    writer.run("PRAGMA busy_timeout=0")
    const withdraw = writer.query("UPDATE documents SET body = json_set(body, '$.active', json('false'), '$.activeVersionId', NULL) WHERE workspace = ? AND id = ?")
    const stages: string[] = []
    const assertWriterExcluded = (stage: string) => {
      // A distinct writable SQLite connection attempts the same publication state change as unpublish.
      expect(() => withdraw.run(publication.acquired.definition.publication.projectID, publication.documentID)).toThrow(/database is locked/)
      stages.push(stage)
    }
    const protectedPresentation = (mode: "first" | "replay") => Effect.gen(function* () {
      const reviews: unknown[] = []
      const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
        override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
          super.end(time, exit)
          if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
          reviews.push(exit.value)
          // The third signed lookup is inside the final native event transaction, before its commit.
          if (reviews.length === 3) assertWriterExcluded(`${mode}:transaction`)
        }
      }(options) })
      fixture.fault.afterProtectedRender = Effect.gen(function* () {
        // The native event has committed and the actual presentation text has been constructed; protection remains held.
        assertWriterExcluded(`${mode}:render`)
        expect(yield* fixture.records).toHaveLength(1)
        expect(yield* publication.authoring.get(publication.documentID)).toMatchObject({ active: true })
      }).pipe(Effect.orDie)
      const rendered = yield* fixture.present.pipe(Effect.withTracer(tracer))
      delete fixture.fault.afterProtectedRender
      expect(reviews).toHaveLength(3)
      expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
      return rendered
    })
    const rendered = yield* protectedPresentation("first")
    const previous = yield* fixture.records
    expect(yield* protectedPresentation("replay")).toEqual(rendered)
    expect(yield* fixture.records).toEqual(previous)
    expect(stages).toEqual(["first:transaction", "first:render", "replay:transaction", "replay:render"])
    // The reservation is scoped to commit/render construction. A subsequent real authoring withdrawal succeeds.
    yield* publication.authoring.unpublish(publication.documentID)
    expect(yield* publication.authoring.get(publication.documentID)).toMatchObject({ active: false })
    expect((yield* Effect.flip(fixture.present)).message).toContain("WORKFLOW_PUBLICATION_UNPUBLISHED")
    expect(yield* fixture.records).toEqual(previous)
    yield* publication.authoring.publish(publication.documentID, publication.acquired.definition.publication.activeVersionID)
    expect(yield* fixture.present).toEqual(rendered)
    expect(yield* fixture.records).toEqual(previous)
  }), { realPublication: true }))
})
