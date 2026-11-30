import { expect, test } from "bun:test"
import { chmodSync, unlinkSync, writeFileSync } from "node:fs"
import { chmod, readFile, rm, stat, unlink, writeFile } from "node:fs/promises"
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


test.skipIf(process.platform !== "linux")("native approval rechecks guard, clean checkout, HEAD, tree and same-output Git order after the final signed lookup at first use and replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.forEach(
    ["source", "atlas-tracked", "atlas-untracked", "order", "head", "tree", "guard"] as const,
    (drift) => withHostedApproval((fixture) => Effect.gen(function* () {
      const source = path.join(fixture.directory, "source.ts")
      const memory = path.join(fixture.directory, ".atlas", "memory.jsonl")
      const untracked = path.join(fixture.directory, ".atlas", "orientation.jsonl")
      const config = path.join(fixture.directory, ".git", "config")
      const index = path.join(fixture.directory, ".git", "index")
      const ref = path.join(fixture.directory, ".git", yield* fixture.command("symbolic-ref", "HEAD"))
      const guard = path.join(fixture.directory, ".git", "objects", fixture.base.slice(0, 2), fixture.base.slice(2))
      const guardMode = (yield* Effect.promise(() => stat(guard))).mode & 0o777
      const before = yield* Effect.promise(async () => ({
        source: await readFile(source), memory: await readFile(memory), config: await readFile(config),
        index: await readFile(index), ref: await readFile(ref), guard: await readFile(guard),
        receipt: await readFile(fixture.receiptFile),
      }))
      const sourceDrift = "export const source = 200\n"
      const memoryDrift = '{}\n{"note":"late tracked Atlas drift"}\n'
      const untrackedDrift = '{"note":"late untracked Atlas drift"}\n'
      const order = yield* fixture.command("diff", "--name-status", fixture.base, fixture.head)
      const orderFile = path.join(fixture.receipts, "late-same-order")
      yield* Effect.promise(() => writeFile(orderFile, "source.ts\ntest.ts\n"))
      yield* fixture.command("config", "diff.orderFile", orderFile)
      const changedConfig = yield* Effect.promise(() => readFile(config))
      yield* Effect.promise(() => writeFile(config, before.config))
      // Prepare actual committed alternatives without moving HEAD during any authenticated review read.
      const committed = yield* Effect.gen(function* () {
        if (drift !== "tree") return { tree: fixture.tree, index: before.index }
        yield* Effect.promise(() => writeFile(source, sourceDrift))
        yield* fixture.command("add", "--", "source.ts")
        const tree = yield* fixture.command("write-tree")
        const stagedIndex = yield* Effect.promise(() => readFile(index))
        yield* Effect.promise(async () => {
          await writeFile(source, before.source)
          await writeFile(index, before.index)
        })
        expect(tree).not.toBe(fixture.tree)
        return { tree, index: stagedIndex }
      })
      const changedHead = drift === "head" || drift === "tree"
        ? yield* fixture.command("commit-tree", committed.tree, "-p", fixture.head, "-m", `late ${drift} control`)
        : fixture.head
      if (drift === "head" || drift === "tree") expect(changedHead).not.toBe(fixture.head)
      const approvingReview = yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)
      expect(approvingReview).toMatchObject({ verdict: "APPROVE", hostedChecksDigest: fixture.exactDigest })
      const mutate = () => {
        if (drift === "source") return writeFileSync(source, sourceDrift)
        if (drift === "atlas-tracked") return writeFileSync(memory, memoryDrift)
        if (drift === "atlas-untracked") return writeFileSync(untracked, untrackedDrift)
        if (drift === "order") return writeFileSync(config, changedConfig)
        if (drift === "guard") return unlinkSync(guard)
        writeFileSync(ref, `${changedHead}\n`)
        if (drift !== "tree") return
        writeFileSync(source, sourceDrift)
        writeFileSync(index, committed.index)
      }
      const refuse = (presentationCount: number) => Effect.gen(function* () {
        const previous = yield* fixture.records
        expect(previous).toHaveLength(presentationCount)
        const lookedUp: unknown[] = []
        const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
          override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
            super.end(time, exit)
            if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
            lookedUp.push(exit.value)
            // All mutation bytes become visible only after the third real signed APPROVE has finished authenticating.
            if (lookedUp.length === 3) mutate()
          }
        }(options) })
        const reason = drift === "order" ? "WORKFLOW_GIT_ORDER_CHANGED"
          : drift === "guard" ? "WORKFLOW_GUARD_BASE_UNAVAILABLE"
          : drift === "head" || drift === "tree" ? "WORKFLOW_APPROVAL_WORKTREE_HEAD_CHANGED"
          : "WORKFLOW_APPROVAL_WORKTREE_DIRTY"
        expect((yield* Effect.flip(fixture.present.pipe(Effect.withTracer(tracer)))).message).toContain(reason)
        expect(lookedUp).toEqual(Array.from({ length: 3 }, () => approvingReview))
        expect(yield* fixture.records).toEqual(previous)
        expect(yield* GovernanceRecordsV2.readValidation(fixture.services.db, fixture.validationRecordID)).toEqual(fixture.validation)
        expect(yield* Effect.promise(() => readFile(fixture.receiptFile))).toEqual(before.receipt)
        expect(yield* fixture.command("rev-parse", "HEAD")).toBe(changedHead)
        expect(yield* fixture.command("rev-parse", "HEAD^{tree}")).toBe(committed.tree)
        expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe(
          drift === "source" ? "M source.ts" : drift === "atlas-tracked" ? "M .atlas/memory.jsonl"
            : drift === "atlas-untracked" ? "?? .atlas/orientation.jsonl" : "",
        )
        expect(yield* fixture.command("config", "--get", "diff.orderFile")).toBe(drift === "order" ? orderFile : "/dev/null")
        if (drift === "order")
          expect(yield* fixture.command("diff", "--name-status", fixture.base, fixture.head)).toBe(order)
        expect(yield* Effect.promise(() => Bun.file(guard).exists())).toBe(drift !== "guard")
        if (drift === "source" || drift === "tree")
          expect(yield* Effect.promise(() => readFile(source, "utf8"))).toBe(sourceDrift)
        if (drift === "atlas-tracked")
          expect(yield* Effect.promise(() => readFile(memory, "utf8"))).toBe(memoryDrift)
        if (drift === "atlas-untracked")
          expect(yield* Effect.promise(() => readFile(untracked, "utf8"))).toBe(untrackedDrift)
        yield* Effect.promise(async () => {
          await writeFile(source, before.source)
          await writeFile(memory, before.memory)
          await writeFile(config, before.config)
          await writeFile(index, before.index)
          await writeFile(ref, before.ref)
          // Git objects can be read-only. Recreate only the object this control actually removed.
          if (drift === "guard") await writeFile(guard, before.guard, { mode: guardMode })
          await rm(untracked, { force: true })
        })
        expect(yield* Effect.promise(async () => ({
          source: await readFile(source), memory: await readFile(memory), config: await readFile(config),
          index: await readFile(index), ref: await readFile(ref), guard: await readFile(guard),
          receipt: await readFile(fixture.receiptFile),
        }))).toEqual(before)
        expect((yield* Effect.promise(() => stat(guard))).mode & 0o777).toBe(guardMode)
        expect(yield* Effect.promise(() => Bun.file(untracked).exists())).toBe(false)
        expect(yield* fixture.command("cat-file", "-t", fixture.base)).toBe("commit")
        expect(yield* fixture.command("rev-parse", "HEAD")).toBe(fixture.head)
        expect(yield* fixture.command("rev-parse", "HEAD^{tree}")).toBe(fixture.tree)
        expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
        expect(yield* fixture.command("config", "--get", "diff.orderFile")).toBe("/dev/null")
        expect(yield* fixture.command("diff", "--name-status", fixture.base, fixture.head)).toBe(order)
        expect(yield* GovernanceEvidenceV2.current(fixture.git, fixture.directory)).toEqual(fixture.current)
        expect(yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)).toEqual(approvingReview)
        expect(yield* fixture.records).toEqual(previous)
      })
      yield* refuse(0)
      const rendered = yield* fixture.present
      expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
      const presented = yield* fixture.records
      expect(presented).toHaveLength(1)
      yield* refuse(1)
      expect(yield* fixture.present).toEqual(rendered)
      expect(yield* fixture.records).toEqual(presented)
    })),
    { concurrency: 1, discard: true },
  ))
})


test.skipIf(process.platform !== "linux")("registered native approval rejects masked tracked modes and normalized literal TUI bytes at first presentation and replay", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.forEach(["mode", "source", "test"] as const, (drift) =>
    withHostedApproval((fixture) => Effect.gen(function* () {
      const relative = drift === "mode" ? ".atlas/memory.jsonl"
        : drift === "source" ? "packages/tui/src/util/error.ts" : "packages/tui/test/util/error.test.ts"
      const target = path.join(fixture.directory, relative)
      const config = path.join(fixture.directory, ".git", "config")
      const index = path.join(fixture.directory, ".git", "index")
      const attributes = path.join(fixture.directory, ".git", "info", "attributes")
      const before = yield* Effect.promise(async () => ({
        bytes: await readFile(target), mode: (await stat(target)).mode & 0o777,
        config: await readFile(config), index: await readFile(index), receipt: await readFile(fixture.receiptFile),
      }))
      expect(yield* Effect.promise(() => Bun.file(attributes).exists())).toBe(false)
      const expectedBlob = yield* fixture.command("rev-parse", `${fixture.head}:${relative}`)
      const changed = yield* Effect.gen(function* () {
        if (drift === "mode") {
          yield* fixture.command("config", "core.fileMode", "false")
          const config = yield* Effect.promise(() => readFile(path.join(fixture.directory, ".git", "config")))
          yield* Effect.promise(() => writeFile(path.join(fixture.directory, ".git", "config"), before.config))
          return { bytes: before.bytes, index: before.index, config, mode: before.mode ^ 0o100 }
        }
        expect(before.bytes.includes(0x0d)).toBe(false)
        expect(before.bytes.includes(0x0a)).toBe(true)
        yield* Effect.promise(() => writeFile(attributes, `${relative} text eol=crlf\n`))
        yield* Effect.promise(() => unlink(target))
        yield* fixture.command("checkout-index", "--index", "--", relative)
        const bytes = yield* Effect.promise(() => readFile(target))
        const index = yield* Effect.promise(() => readFile(path.join(fixture.directory, ".git", "index")))
        expect(bytes).not.toEqual(before.bytes)
        expect(bytes.toString("utf8")).toBe(before.bytes.toString("utf8").replaceAll("\n", "\r\n"))
        expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
        yield* Effect.promise(async () => {
          await writeFile(target, before.bytes)
          await writeFile(path.join(fixture.directory, ".git", "index"), before.index)
          await rm(attributes)
        })
        return { bytes, index, config: before.config, mode: before.mode }
      })
      expect(yield* fixture.git.worktreeParity(fixture.directory, fixture.head)).toEqual({ status: "ok" })
      const approvingReview = yield* MaestroReviewRecords.findReview(fixture.services, fixture.sessionID, fixture.validationRecordID)
      expect(approvingReview).toMatchObject({ verdict: "APPROVE", hostedChecksDigest: fixture.exactDigest })
      const refuse = (count: number) => Effect.gen(function* () {
        const records = yield* fixture.records
        expect(records).toHaveLength(count)
        const reviews: unknown[] = []
        const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
          override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
            super.end(time, exit)
            if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
            reviews.push(exit.value)
            if (reviews.length !== 3) return
            writeFileSync(config, changed.config)
            writeFileSync(index, changed.index)
            writeFileSync(target, changed.bytes)
            chmodSync(target, changed.mode)
            if (drift !== "mode") writeFileSync(attributes, `${relative} text eol=crlf\n`)
          }
        }(options) })
        expect((yield* Effect.flip(fixture.present.pipe(Effect.withTracer(tracer)))).message).toContain(
          drift === "mode" ? "WORKFLOW_APPROVAL_WORKTREE_MODE_CHANGED" : "WORKFLOW_APPROVAL_WORKTREE_BYTES_CHANGED",
        )
        expect(reviews).toEqual(Array.from({ length: 3 }, () => approvingReview))
        expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
        expect(yield* fixture.command("rev-parse", "HEAD")).toBe(fixture.head)
        expect(yield* fixture.command("rev-parse", "HEAD^{tree}")).toBe(fixture.tree)
        expect(yield* fixture.command("config", "--get", "diff.orderFile")).toBe("/dev/null")
        expect(yield* fixture.command("hash-object", "--path=" + relative, "--", relative)).toBe(expectedBlob)
        expect(yield* Effect.promise(() => readFile(target))).toEqual(changed.bytes)
        expect((yield* Effect.promise(() => stat(target))).mode & 0o777).toBe(changed.mode)
        expect(yield* fixture.git.worktreeParity(fixture.directory, fixture.head)).toEqual({
          status: "mismatch", reason: drift === "mode" ? "mode" : "raw-bytes", path: relative,
        })
        if (drift === "mode") {
          expect(yield* fixture.command("config", "--get", "core.fileMode")).toBe("false")
          expect(changed.bytes).toEqual(before.bytes)
          expect(changed.mode).not.toBe(before.mode)
          expect(yield* fixture.command("hash-object", "--no-filters", "--", relative)).toBe(expectedBlob)
        }
        if (drift !== "mode")
          expect(yield* fixture.command("hash-object", "--no-filters", "--", relative)).not.toBe(expectedBlob)
        expect(yield* fixture.records).toEqual(records)
        expect(yield* Effect.promise(() => readFile(fixture.receiptFile))).toEqual(before.receipt)
        expect(yield* GovernanceRecordsV2.readValidation(fixture.services.db, fixture.validationRecordID)).toEqual(fixture.validation)
        yield* Effect.promise(async () => {
          await writeFile(target, before.bytes)
          await chmod(target, before.mode)
          await writeFile(config, before.config)
          await writeFile(index, before.index)
          await rm(attributes, { force: true })
        })
        expect(yield* fixture.git.worktreeParity(fixture.directory, fixture.head)).toEqual({ status: "ok" })
        expect(yield* fixture.command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
        expect(yield* Effect.promise(() => readFile(target))).toEqual(before.bytes)
        expect((yield* Effect.promise(() => stat(target))).mode & 0o777).toBe(before.mode)
        expect(yield* fixture.records).toEqual(records)
      })
      yield* refuse(0)
      const first = yield* fixture.present
      expect(first.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
      const records = yield* fixture.records
      yield* refuse(1)
      expect(yield* fixture.present).toEqual(first)
      expect(yield* fixture.records).toEqual(records)
    }), { registeredTools: true, literalTuiFiles: true }), { concurrency: 1, discard: true },
  ))
})
