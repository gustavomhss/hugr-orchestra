export * as WorkflowSettlementV2 from "./settlement"

import { randomUUID, createHash } from "node:crypto"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { ToolFailure } from "@orchestra/llm"
import { desc, eq } from "drizzle-orm"
import { Cause, Effect, Exit, Option, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import type { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import type { GitCli } from "@orchestra/core/git-cli"
import { AppProcess } from "@orchestra/core/process"
import { Relay } from "@orchestra/core/relay"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { ToolSafetySandbox } from "@orchestra/core/tool-safety-sandbox"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { RelayArm } from "@orchestra/schema/relay-arm"
import { GovernanceRecordsV2 } from "../governance/records"
import { MaestroReviewRecords } from "../tools/review-records"
import { WorkflowReviewV2 } from "./review"

// Workflow completion: how one workflow settlement is graded, how the authorized resume grades a step held for a
// code review, the two global acceptance checks every workflow plan ends on, and the owner-approved release of a parked
// arm. The host (`host.ts`) binds them to one Task's placement.

type Db = Database.Interface["db"]

/** What a host check found, before the arm records it under the check's own name and provenance. */
export type Outcome = {
  readonly status: "pass" | "fail" | "skip" | "missing" | "acquisition-error"
  readonly exitCode?: number
}

/** The placement one workflow Task's host checks read: the authority Session that approved its plan. */
export type Binding = {
  readonly sessionID: string
  readonly projectID: string
  readonly planID: string
  readonly taskID: string
  readonly directory: string
  /** The placement's Git worktree root, already resolved through symlinks. */
  readonly worktree: string
}

/**
 * One workflow settlement. A gate that grades the final cold review asks for the code review first: while the
 * workers' result has no code receipt at all, only Maestro can request one, so the hold returns the Task to Maestro
 * before the arm grades, without touching the arm or spending the gate's retry budget. Every other outcome is graded as
 * usual, with one exception: a receipt the authorized resume already graded for this step (`graded`) is never graded
 * again by a settlement; it holds as unaddressed, and only Maestro's next resume grades it again (gradeReviewedHold).
 * `held` durably records either hold before it returns, which is what lets that resume continue this step.
 */
export const settle = <A, E, R, E2, R2, E3, R3>(input: {
  readonly checklist: ReadonlyArray<{ readonly host_check?: string }> | null | undefined
  readonly coldReview: Effect.Effect<unknown, unknown> | undefined
  readonly held: Effect.Effect<void, E2, R2>
  readonly graded: Effect.Effect<string | undefined, E3, R3> | undefined
  readonly transition: Effect.Effect<A, E, R>
}) =>
  Effect.gen(function* () {
    if (!input.coldReview || !input.checklist?.some((control) => control.host_check === "cold-review"))
      return yield* input.transition
    const exit = yield* Effect.exit(input.coldReview)
    const error = Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined
    if (!(error instanceof RelayWorkflowBinding.Held)) return yield* input.transition
    if (error.reason === WorkflowReviewV2.REQUIRED) {
      yield* input.held
      return yield* Effect.fail(error)
    }
    if (error.reason !== WorkflowReviewV2.NOT_APPROVED || !error.receiptID || !input.graded) return yield* input.transition
    if (error.receiptID !== (yield* input.graded)) return yield* input.transition
    yield* input.held
    return yield* new RelayWorkflowBinding.Held({
      reason: WorkflowReviewV2.UNADDRESSED,
      receiptID: error.receiptID,
      detail: `The workers' result is still the tree the code review ${error.receiptID} graded, so its findings are unaddressed; no retry was spent. Resume this workflow Task with exactly the approved dispatch input to grade it again (one retry) and run another attempt with the findings, or report to the owner.`,
    })
  })

/**
 * Whether a settlement's failed gate is held for Maestro instead of continuing the step: a failing check lets the seat
 * work the step again with its output, but a failed code review is not the seat's to retry. The authorized resume
 * (`regrade`) grades the held reply itself and needs the gate failure as it is.
 */
export const heldForReview = (
  checklist: ReadonlyArray<{ readonly id?: string; readonly host_check?: string }> | null | undefined,
  evaluation: Pick<RelayArm.Evaluation, "outcome" | "failing">,
  regrade: boolean,
) =>
  !regrade &&
  evaluation.outcome === "gate-fail" &&
  !!checklist?.some((control) => control.host_check === "cold-review" && control.id !== undefined && evaluation.failing.includes(control.id))

/**
 * The authorized resume of a step held for a code review, before its child runs again. A FIX_FIRST of the workers'
 * result grades the held reply now, so the gate fails and spends one retry of its budget, once per resume; the grade is
 * recorded, and from then on every attempt of the step carries that review's findings. A REJECT holds without grading:
 * a rejected result needs a new plan round. Any other cold-review outcome grades nothing here; the child's next
 * settlement does. A spent budget holds with the same reason the child's own settlement would.
 */
export const gradeReviewedHold = <E1, R1, E2, R2, E3, R3, E4, R4>(input: {
  readonly coldReview: Effect.Effect<unknown, unknown> | undefined
  readonly verdict: (receiptID: string) => Effect.Effect<string | undefined, E1, R1>
  readonly settle: Effect.Effect<RelayArm.Evaluation, E2, R2>
  readonly next: Effect.Effect<RelayArm.WorkflowPosition, E3, R3>
  readonly record: (receiptID: string, expected: RelayArm.WorkflowPosition) => Effect.Effect<void, E4, R4>
}) =>
  Effect.gen(function* () {
    if (!input.coldReview) return
    const exit = yield* Effect.exit(input.coldReview)
    const error = Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined
    if (!(error instanceof RelayWorkflowBinding.Held) || error.reason !== WorkflowReviewV2.NOT_APPROVED || !error.receiptID)
      return
    const receiptID = error.receiptID
    const verdict = yield* input.verdict(receiptID)
    if (verdict === "REJECT")
      return yield* new RelayWorkflowBinding.Held({
        reason: "WORKFLOW_CODE_REVIEW_REJECTED",
        detail: `The code review ${receiptID} rejected the workers' result. Nothing ran and no retry was spent; report its findings to the owner, because fixing them needs a new plan round.`,
      })
    if (verdict !== "FIX_FIRST") return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_MISSING" })
    const evaluation = yield* input.settle
    // The tree changed to an approved result between the two reads: the step moved on and nothing carries findings.
    if (evaluation.outcome === "advance" || evaluation.outcome === "complete") return
    if (evaluation.outcome !== "gate-fail")
      return yield* new RelayWorkflowBinding.Held({
        reason: `WORKFLOW_TRANSITION_${evaluation.outcome.toUpperCase().replaceAll("-", "_")}`,
      })
    yield* input.record(receiptID, yield* input.next)
  })

/** A host check as the arm calls it. A failed check is an acquisition error with the same provenance, never a pass. */
export const adapt =
  (check: Effect.Effect<Outcome, unknown>, binding: Pick<Binding, "projectID" | "sessionID">, eventID?: string): RelayArm.HostCheck =>
  (input) => {
    const provenance = {
      source: "host-check" as const,
      projectID: binding.projectID,
      sessionID: binding.sessionID,
      eventID: eventID ?? randomUUID(),
      revision: input.revision ?? "",
      revisionKind: "git" as const,
    }
    return check.pipe(
      Effect.map((outcome) => ({
        name: input.check.id,
        status: outcome.status,
        provenance,
        ...(outcome.exitCode === undefined ? {} : { exitCode: outcome.exitCode }),
      })),
      Effect.catchCause(() => Effect.succeed({ name: input.check.id, status: "acquisition-error" as const, provenance })),
    )
  }

/**
 * The global cold-review check: the plan-stage review Lucy approved for this plan's validation still binds the head the
 * workers started from, and the workers' uncommitted result, inside the approved writePaths, has its own approved
 * code-stage review for exactly that tree. A run that changed nothing completes on the plan review alone.
 */
export const coldReviewCandidate = Effect.fn("WorkflowSettlementV2.coldReviewCandidate")(function* (
  services: { readonly db: Db; readonly git: GitCli.Interface; readonly fs: FSUtil.Interface },
  binding: Binding,
) {
  const rows = yield* services.db
    .select({ id: EventV2.EventTable.id, type: EventV2.EventTable.type, data: EventV2.EventTable.data })
    .from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.aggregate_id, binding.sessionID))
    .orderBy(desc(EventV2.EventTable.seq))
    .all()
    .pipe(Effect.orDie)
  const selected = rows.find(
    (row) =>
      [1, 2, 3].some((version) => row.type === EventV2.versionedType(MaestroEvent.Validation.Recorded.type, version)) &&
      Option.getOrUndefined(Schema.decodeUnknownOption(PlanReference)(row.data))?.planRevisionID === binding.planID,
  )
  const validation = selected ? yield* GovernanceRecordsV2.readValidation(services.db, selected.id) : undefined
  const review = validation ? yield* MaestroReviewRecords.findReview(services, binding.sessionID, validation.id) : undefined
  const session = { id: binding.sessionID, projectID: binding.projectID }
  if (
    !validation ||
    !review ||
    validation.outcome !== "VALID" ||
    validation.projectID !== binding.projectID ||
    validation.sessionID !== binding.sessionID ||
    validation.planRevisionID !== binding.planID ||
    review.sessionID !== binding.sessionID ||
    review.validationRecordID !== validation.id ||
    review.verdict !== "APPROVE" ||
    review.reviewerID !== "lucy" ||
    review.routedMemberID === "lucy" ||
    review.workCardHash !== validation.workCardHash ||
    review.reviewPolicyHash !== validation.reviewPolicyHash ||
    review.projectID !== binding.projectID ||
    review.routedMemberID !== validation.routedMemberID ||
    review.artifact.workCardHash !== validation.workCardHash ||
    review.rosterHash !== validation.rosterHash ||
    review.grantHash !== validation.grantHash ||
    !isDeepStrictEqual(validation.actor, MaestroReviewRecords.actor(session, "maestro")) ||
    !isDeepStrictEqual(review.actor, MaestroReviewRecords.actor(session, "lucy")) ||
    ![review.artifact.baseSHA, review.artifact.headSHA].every((sha) => SHA.test(sha))
  )
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_MISSING" })
  const head = yield* services.git.run(["rev-parse", "HEAD"], { cwd: binding.directory })
  const diff = yield* services.git.run(
    [
      "diff",
      "--binary",
      "--full-index",
      "--no-ext-diff",
      "--no-renames",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      review.artifact.baseSHA,
      review.artifact.headSHA,
      "--",
      ".",
    ],
    { cwd: review.artifact.worktree, maxOutputBytes: MAX_DIFF },
  )
  const real = (value: string) => services.fs.realPath(value).pipe(Effect.orElseSucceed(() => undefined))
  // Workers never commit: HEAD stays the plan-reviewed head and their result lives in the working tree.
  if (
    head.exitCode ||
    head.truncated ||
    head.text().trim() !== review.artifact.headSHA ||
    diff.exitCode ||
    diff.truncated ||
    !diff.stdout.length ||
    RelayWorkflowBinding.digest(diff.stdout) !== review.artifact.sha256 ||
    (yield* real(review.artifact.worktree)) !== binding.worktree
  )
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" })
  const writePaths = yield* WorkflowReviewV2.writePaths(services.db, binding.planID)
  if (!writePaths) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_MISSING" })
  const result = yield* WorkflowReviewV2.result(services.git, {
    worktree: review.artifact.worktree,
    base: review.artifact.headSHA,
    writePaths,
    maxOutputBytes: MAX_DIFF,
  })
  const common = {
    authoritySessionID: binding.sessionID, projectID: binding.projectID, planRevisionID: binding.planID,
    taskID: binding.taskID, validationRecordID: validation.id, planReviewID: review.id,
    workCardHash: validation.workCardHash, reviewPolicyHash: validation.reviewPolicyHash, routedMemberID: validation.routedMemberID,
    rosterHash: validation.rosterHash, grantHash: validation.grantHash, base: review.artifact.headSHA,
    worktree: binding.worktree, writePaths,
  }
  if (result.status === "unchanged") return { ...common, kind: "unchanged" as const, tree: result.tree, changedPaths: [] as string[] }
  if (result.status !== "ready")
    return yield* new RelayWorkflowBinding.Held({
      reason: "WORKFLOW_COLD_REVIEW_STALE",
      detail:
        result.status === "outside"
          ? `The working tree changes paths outside the approved writePaths ${JSON.stringify(writePaths)}: ${JSON.stringify(result.outside.slice(0, 10))}.`
          : `The workers' result is ${result.status}.`,
    })
  return { ...common, kind: "changed" as const, tree: result.tree, sha256: result.sha256, changedPaths: result.changedPaths }
})
export type ReviewCandidate = Effect.Success<ReturnType<typeof coldReviewCandidate>>
export type ChangedCandidate = Extract<ReviewCandidate,{kind:"changed"}>

/** A review binds the exact candidate, irrespective of its verdict. No model claim is a receipt. */
export const inspectColdReview = Effect.fn("WorkflowSettlementV2.inspectColdReview")(function* (
  services: Parameters<typeof coldReviewCandidate>[0], binding: Binding,
) {
  const candidate=yield* coldReviewCandidate(services,binding)
  if(candidate.kind==="unchanged") return {status:"unchanged" as const,candidate}
  const code=yield* WorkflowReviewV2.receipt(services.db,binding.sessionID,candidate.validationRecordID,candidate.tree)
  if(!code) return {status:"required" as const,candidate}
  const session={id:binding.sessionID,projectID:binding.projectID}
  if(code.data.sessionID!==candidate.authoritySessionID || code.data.validationRecordID!==candidate.validationRecordID || code.data.projectID!==candidate.projectID || code.data.reviewerID!=="lucy" || code.data.workCardHash!==candidate.workCardHash || code.data.artifact.workCardHash!==candidate.workCardHash || code.data.routedMemberID!==candidate.routedMemberID || code.data.rosterHash!==candidate.rosterHash || code.data.grantHash!==candidate.grantHash || code.data.reviewPolicyHash!==candidate.reviewPolicyHash || !isDeepStrictEqual(code.data.actor,MaestroReviewRecords.actor(session,"lucy"))) return yield* new RelayWorkflowBinding.Held({reason:"WORKFLOW_COLD_REVIEW_MISSING"})
  const real=(value:string)=>services.fs.realPath(value).pipe(Effect.orElseSucceed(()=>undefined))
  // FIX_FIRST and REJECT must bind the same bytes too; check before interpreting verdict.
  if(code.data.artifact.baseSHA!==candidate.base || code.data.artifact.headSHA!==candidate.tree || code.data.artifact.sha256!==candidate.sha256 || !isDeepStrictEqual([...code.data.artifact.changedPaths].sort(),[...candidate.changedPaths].sort()) || (yield* real(code.data.artifact.worktree))!==candidate.worktree) return yield* new RelayWorkflowBinding.Held({reason:"WORKFLOW_COLD_REVIEW_STALE"})
  return {status:"reviewed" as const,candidate,codeReviewID:code.id,verdict:code.data.verdict}
})
export type ColdReviewInspection = Effect.Success<ReturnType<typeof inspectColdReview>>

/** A signed native arm result must name the exact review receipt that graded it. */
export const requireReviewCapture=Effect.fn("WorkflowSettlementV2.requireReviewCapture")(function* (
  evaluation:RelayArm.Evaluation, controlIDs:readonly string[], expected:{
    readonly codeReviewID:string;readonly verdict:"APPROVE"|"FIX_FIRST";
    readonly candidate:Pick<Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowReviewHeldV2.data.fields.candidate>,"projectID"|"authoritySessionID"|"base">
  },
) {
  const candidate=expected.candidate
  if(!controlIDs.length||!evaluation.capture?.complete||!controlIDs.every(controlID=>{
    const results=evaluation.capture!.results.filter(r=>r.name===controlID)
    return results.length===1&&results[0].status===(expected.verdict==="APPROVE"?"pass":"fail")&&results[0].provenance.source==="host-check"&&results[0].provenance.eventID===expected.codeReviewID&&results[0].provenance.projectID===candidate.projectID&&results[0].provenance.sessionID===candidate.authoritySessionID&&results[0].provenance.revision===candidate.base&&results[0].provenance.revisionKind==="git"
  }))return yield* new RelayWorkflowBinding.Held({reason:"WORKFLOW_REVIEW_RECEIPT_MISMATCH"})
})

/** A held candidate must still be the exact reviewed bytes before resuming its original arm. */
export const requireReviewedHold=Effect.fn("WorkflowSettlementV2.requireReviewedHold")(function*(inspection:ColdReviewInspection,candidate:Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowReviewHeldV2.data.fields.candidate>){
  if(!isDeepStrictEqual(inspection.candidate,candidate))return yield* new RelayWorkflowBinding.Held({reason:"WORKFLOW_COLD_REVIEW_STALE"})
  if(inspection.status!=="reviewed")return yield* new RelayWorkflowBinding.Held({reason:WorkflowReviewV2.REQUIRED})
  if(inspection.verdict==="REJECT")return yield* new RelayWorkflowBinding.Held({reason:"WORKFLOW_CODE_REVIEW_REJECTED",receiptID:inspection.codeReviewID})
  return inspection
})

export const requireApprovedReview = Effect.fn("WorkflowSettlementV2.requireApprovedReview")(function* (inspection:ColdReviewInspection) {
  if(inspection.status==="unchanged")return inspection.candidate
  if(inspection.status==="required")return yield* new RelayWorkflowBinding.Held({reason:WorkflowReviewV2.REQUIRED,detail:`The workers' result (tree ${inspection.candidate.tree}) has no code review. Maestro requests stage code for validation ${inspection.candidate.validationRecordID}, then resumes the same approved workflow Task.`})
  if(inspection.verdict!=="APPROVE")return yield* new RelayWorkflowBinding.Held({reason:WorkflowReviewV2.NOT_APPROVED,receiptID:inspection.codeReviewID,detail:`The code review of tree ${inspection.candidate.tree} is ${inspection.verdict}: ${inspection.codeReviewID}. FIX_FIRST resumes the same arm; REJECT needs a new plan round.`})
  return {...inspection.candidate,kind:"code-reviewed" as const,codeReviewID:inspection.codeReviewID}
})
export const coldReviewEvidence = Effect.fn("WorkflowSettlementV2.coldReviewEvidence")(function* (services: Parameters<typeof coldReviewCandidate>[0], binding: Binding) {
  return yield* requireApprovedReview(yield* inspectColdReview(services,binding))
})

/** Preserve the existing Relay gate's void success contract. */
export const coldReview = Effect.fn("WorkflowSettlementV2.coldReview")(function* (
  services: Parameters<typeof coldReviewEvidence>[0], binding: Binding,
) {
  yield* coldReviewEvidence(services, binding)
})

/** Re-observe the actual native validation, review and exact working tree. Never authorizes settlement by itself. */
export const assertCurrentColdReview = Effect.fn("WorkflowSettlementV2.assertCurrentColdReview")(function* (
  services: Parameters<typeof coldReviewEvidence>[0], binding: Binding,
  expected: Effect.Success<ReturnType<typeof coldReviewEvidence>>,
) {
  const current = yield* coldReviewEvidence(services, binding)
  if (!isDeepStrictEqual(current, expected)) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" })
  return current
})

/**
 * The global package-verification check: the fixed native Bun test runner in the placement, sandboxed, with a JUnit
 * report whose counts must agree with its cases; a zero exit alone is not execution evidence. `authorize` asks for the
 * exact command line before anything runs.
 */
export const verification = Effect.fn("WorkflowSettlementV2.verification")(
  function* (directory: string, authorize: (command: string) => Effect.Effect<void, unknown>,taskConfinement?:{readonly profile:ToolSafety.Profile;readonly projectID:string}) {
    if(taskConfinement&&(!taskConfinement.profile.requireSandbox||!taskConfinement.profile.sandbox?.enabled||taskConfinement.profile.sandbox.unconfinedFallback!==false||taskConfinement.profile.sandbox.readyPinned!==true||!isDeepStrictEqual(taskConfinement.profile.sandbox.readRoots,[directory])||taskConfinement.profile.writeRoots?.length!==0||taskConfinement.profile.sandbox.allowedDomains?.length||taskConfinement.profile.sandbox.allowedUnixSockets?.length||taskConfinement.profile.sandbox.allowedLoopbackEndpoints?.length))return yield* new RelayWorkflowBinding.Held({reason:"WORKFLOW_TASK_PACKAGE_SANDBOX_SCOPE_MISMATCH"})
    const fs = yield* FSUtil.Service
    const processes = yield* AppProcess.Service
    const temporary = yield* fs.makeTempDirectoryScoped({ directory, prefix: ".arsenal-verification-" })
    const file = path.join(temporary, "junit.xml")
    const args = ["test", "--timeout", "30000", "--reporter=junit", `--reporter-outfile=${file}`]
    yield* authorize([process.execPath, ...args].map((item) => JSON.stringify(item)).join(" "))
    // Match the pinned sandbox's trusted system toolchain (also used by Relay); never inherit the host PATH.
    const wrapped=ToolSafetySandbox.wrap(ChildProcess.make(process.execPath,args,{cwd:directory,extendEnv:false,...(taskConfinement?{env:{PATH:"/usr/bin:/bin"}}:{})}),taskConfinement?{acquire:false}:undefined)
    const command=yield* (taskConfinement?wrapped.pipe(Effect.provideService(ToolSafety.NativeContext,{directory,projectID:taskConfinement.projectID}),Effect.provideService(ToolSafety.RuntimeProfile,{...taskConfinement.profile,writeRoots:[temporary]})):wrapped)
    const result = yield* processes.run(command, { timeout: "55 seconds", maxOutputBytes: 1024, maxErrorBytes: 1024 })
    const refused = (status: "missing" | "acquisition-error", reason: string) => ({ outcome: { status }, reason, report:undefined })
    if (result.stdoutTruncated || result.stderrTruncated) return refused("acquisition-error", "RUNNER_OUTPUT_OVERFLOW")
    const info = yield* fs.stat(file).pipe(Effect.orElseSucceed(() => undefined))
    if (!info) return refused("missing", "RUNNER_REPORT_MISSING")
    if (info.type !== "File" || info.size > 512 * 1024) return refused("acquisition-error", "RUNNER_REPORT_OVERFLOW_OR_TYPE")
    if ((yield* fs.realPath(file)) !== file) return refused("acquisition-error", "RUNNER_REPORT_SYMLINK")
    const raw=yield* fs.readFile(file)
    if(raw.byteLength!==Number(info.size)||raw.byteLength>512*1024)return refused("acquisition-error","RUNNER_REPORT_CHANGED")
    const bytes=yield* Effect.try({try:()=>new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(raw),catch:()=>new RelayWorkflowBinding.Held({reason:"RUNNER_REPORT_INVALID_ENCODING"})})
    return yield* parsePackageReport(bytes,result.exitCode)
  },
  Effect.scoped,
)

/** Strict, unfiltered Bun JUnit report: retain exact case identities, not raw XML. */
export const parsePackageReport=Effect.fn("WorkflowSettlementV2.parsePackageReport")(function*(bytes:string,exitCode:number){
    const refused = (status: "missing" | "acquisition-error", reason: string) => ({ outcome: { status }, reason, report:undefined })
    if(Buffer.byteLength(bytes,"utf8")>512*1024||!Number.isSafeInteger(exitCode))return refused("acquisition-error","RUNNER_REPORT_OVERFLOW_OR_TYPE")
    const document = yield* Effect.gen(function* () {
      const { XMLParser, XMLValidator } = yield* Effect.tryPromise(() => import("fast-xml-parser"))
      if (XMLValidator.validate(bytes, { allowBooleanAttributes: false }) !== true) return undefined
      const parsed = yield* Effect.try({
        try: () =>
          new XMLParser({
            ignoreAttributes: false,
            attributeNamePrefix: "@",
            parseTagValue: false,
            parseAttributeValue: false,
            trimValues: false,
            processEntities: false,
            isArray: (name: string) => name === "testsuite" || name === "testcase",
          }).parse(bytes),
        catch: (error) => error,
      })
      return Option.getOrUndefined(Schema.decodeUnknownOption(Document)(parsed))?.testsuites
    }).pipe(Effect.orElseSucceed(() => undefined))
    if (!document) return refused("acquisition-error", "RUNNER_REPORT_INVALID_OR_PARSER_UNAVAILABLE")
    const suites = document.testsuite
    const cases = suites.flatMap((suite) =>
      (suite.testcase ?? []).map((item) => ({
        file: item["@file"],
        name: item["@name"],
        assertions: item["@assertions"],
        status: ("skipped" in item ? "skip" : "failure" in item || "error" in item ? "fail" : "pass") as "pass"|"fail"|"skip",
      })),
    )
    const skipped = cases.filter((item) => item.status === "skip").length
    const failed = cases.filter((item) => item.status === "fail").length
    if (
      !suites.length ||
      !cases.length ||
      cases.length > 4096 ||
      document["@tests"] !== cases.length ||
      document["@skipped"] !== skipped ||
      document["@failures"] !== failed ||
      document["@assertions"] !== cases.reduce((total, item) => total + item.assertions, 0) ||
      suites.some(
        (suite) =>
          suite["@tests"] !== (suite.testcase ?? []).length ||
          suite["@assertions"] !== (suite.testcase ?? []).reduce((total, item) => total + item["@assertions"], 0) ||
          suite["@skipped"] !== (suite.testcase ?? []).filter((item) => "skipped" in item).length ||
          suite["@failures"] !== (suite.testcase ?? []).filter((item) => "failure" in item || "error" in item).length,
      )
    )
      return refused("acquisition-error", "RUNNER_COUNTS_EMPTY_OR_CONTRADICTORY")
    const outcome: Outcome =
      failed || exitCode !== 0
        ? { status: "fail", exitCode: exitCode === 0 ? 1 : Math.min(255, Math.max(1, exitCode)) }
        : skipped
          ? { status: "skip" }
          : { status: "pass", exitCode: 0 }
    return { outcome, reason: skipped ? "RUNNER_SKIPPED_CASES" : undefined, report:{sha256:createHash("sha256").update(bytes,"utf8").digest("hex"),cases} }
})

/**
 * Maestro may request the release of a parked arm, but only the owner's answer to the approval releases it. Approving
 * resets the parked gate's retry budget only; rejecting leaves the arm parked, which is the owner cancelling it.
 */
export const release = Effect.fn("WorkflowSettlementV2.release")(function* (input: {
  readonly relay: Relay.Interface
  readonly token: RelayArm.Token
  readonly reason: string
  readonly approve: (message: string) => Effect.Effect<void, unknown>
}) {
  const unavailable = () => new ToolFailure({ message: "COMPLETION_RELEASE_UNAVAILABLE" })
  const parked = yield* input.relay.parked(input.token).pipe(Effect.mapError(unavailable))
  if (Option.isNone(parked)) return yield* new ToolFailure({ message: "COMPLETION_RELEASE_NOT_PARKED" })
  yield* input
    .approve(`${Relay.parkedHold(parked.value.wp, parked.value.failing)} Release requested: ${input.reason}`)
    .pipe(Effect.mapError(() => new ToolFailure({ message: "COMPLETION_RELEASE_REJECTED" })))
  yield* input.relay.release(input.token, `owner: ${input.reason}`).pipe(Effect.mapError(unavailable))
})

const MAX_DIFF = 2 * 1024 * 1024
const SHA = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/
const PlanReference = Schema.Struct({ planRevisionID: Schema.optional(Schema.String) })

// Bun's JUnit reporter as the earlier runtime reads it: every count is a bounded integer string, and absent counts never decode.
const Count = Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(4096))
const Case = Schema.Struct({
  "@name": Schema.NonEmptyString,
  "@file": Schema.NonEmptyString,
  "@assertions": Count,
  skipped: Schema.optional(Schema.Unknown),
  failure: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
})
const Suite = Schema.Struct({
  "@tests": Count,
  "@failures": Count,
  "@skipped": Count,
  "@assertions": Count,
  testcase: Schema.optional(Schema.Array(Case)),
})
const Document = Schema.Struct({
  testsuites: Schema.Struct({
    "@tests": Count,
    "@failures": Count,
    "@skipped": Count,
    "@assertions": Count,
    testsuite: Schema.Array(Suite),
  }),
})
