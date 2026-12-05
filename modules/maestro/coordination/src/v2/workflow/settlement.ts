export * as WorkflowSettlementV2 from "./settlement"

import { createHash, randomUUID } from "node:crypto"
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
import { ReviewBoundedFile } from "@orchestra/core/review-toolkit/bounded-file"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import type { SessionMessage } from "@orchestra/core/session/message"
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

export function completedReply(message: SessionMessage.Message | undefined): message is SessionMessage.Assistant {
  return message?.type === "assistant" && !!message.time.completed && !message.error && !!message.finish &&
    !["tool-calls", "unknown", "error", "content-filter"].includes(message.finish) &&
    !message.content.some((part) => part.type === "tool" && !part.provider?.executed)
}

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
  readonly validationRecordID?: string
  readonly taskID: string
  readonly directory: string
  readonly requireLiteralWritePaths?: boolean
  /** The placement's Git worktree root, already resolved through symlinks. */
  readonly worktree: string
}

/**
 * One workflow settlement. A gate that grades the final cold review asks for the code review first: while the
 * workers' result has no code receipt at all, only Maestro can request one, so the hold returns the Task to Maestro
 * before the arm grades, without touching the arm or spending the gate's retry budget. Review acquisition failures also
 * stop before grading. A receipt the authorized resume already graded for this step (`graded`) holds as unaddressed
 * until Maestro's next resume grades it again (gradeReviewedHold). `held` durably records the two resumable holds.
 */
export const settle = <A, E, R, E2, R2, E3, R3>(input: {
  readonly checklist: ReadonlyArray<{ readonly host_check?: string }> | null | undefined
  readonly coldReview: Effect.Effect<unknown, unknown> | undefined
  readonly held: (error: RelayWorkflowBinding.Held) => Effect.Effect<void, E2, R2>
  readonly graded: Effect.Effect<string | undefined, E3, R3> | undefined
  readonly transition: Effect.Effect<A, E, R>
}) =>
  Effect.gen(function* () {
    if (!input.checklist?.some((control) => control.host_check === "cold-review")) return yield* input.transition
    if (!input.coldReview) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_MISSING" })
    const exit = yield* Effect.exit(input.coldReview)
    if (Exit.isSuccess(exit)) return yield* input.transition
    if (Cause.hasInterruptsOnly(exit.cause)) return yield* Effect.interrupt
    const error = Cause.squash(exit.cause)
    if (!(error instanceof RelayWorkflowBinding.Held))
      return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_ACQUISITION" })
    if (error.reason === WorkflowReviewV2.REQUIRED) {
      yield* input.held(error)
      return yield* Effect.fail(error)
    }
    if (error.reviewTarget?.hostedProofRequired) return yield* Effect.fail(error)
    if (error.reason !== WorkflowReviewV2.NOT_APPROVED || !error.receiptID) return yield* Effect.fail(error)
    if (!input.graded || error.receiptID !== (yield* input.graded)) return yield* input.transition
    yield* input.held(error)
    return yield* new RelayWorkflowBinding.Held({
      reason: WorkflowReviewV2.UNADDRESSED,
      receiptID: error.receiptID,
      reviewTarget: error.reviewTarget,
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
    if (Exit.isSuccess(exit)) return
    if (Cause.hasInterruptsOnly(exit.cause)) return yield* Effect.interrupt
    const error = Cause.squash(exit.cause)
    if (!(error instanceof RelayWorkflowBinding.Held))
      return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_ACQUISITION" })
    if (error.reason !== WorkflowReviewV2.NOT_APPROVED || !error.receiptID) return yield* Effect.fail(error)
    if (error.reviewTarget?.hostedProofRequired) return yield* Effect.fail(error)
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
  (check: Effect.Effect<Outcome, unknown>, binding: Pick<Binding, "projectID" | "sessionID">): RelayArm.HostCheck =>
  (input) => {
    const provenance = {
      source: "host-check" as const,
      projectID: binding.projectID,
      sessionID: binding.sessionID,
      eventID: randomUUID(),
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
export const coldReview = Effect.fn("WorkflowSettlementV2.coldReview")(function* (
  services: { readonly db: Db; readonly git: GitCli.Interface; readonly fs: FSUtil.Interface },
  binding: Binding,
  expected?: RelayArm.WorkflowReviewTarget | null,
  challenge?: string,
) {
  const validationRecordID = binding.validationRecordID ?? (yield* legacyPlanValidation(services.db, binding))
  const validation = validationRecordID ? yield* GovernanceRecordsV2.readValidation(services.db, validationRecordID) : undefined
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
  const hostedChecksDigest = "hostedChecksDigest" in review ? review.hostedChecksDigest : undefined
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
  const planProof = yield* Effect.promise(() => ReviewRepoCI.capture({
    worktree: review.artifact.worktree, base: review.artifact.baseSHA, head: review.artifact.headSHA,
  }))
  if (planProof === undefined ? hostedChecksDigest !== undefined :
    !("digest" in planProof) || planProof.digest !== hostedChecksDigest)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" })
  const hostedProofRequired = hostedChecksDigest !== undefined
  const expectedCases = planProof && "digest" in planProof ? planProof.receipt.expectedPackageCases : undefined
  if (hostedProofRequired && (!expectedCases || new Set(packageCaseIDs(expectedCases)).size !== expectedCases.length))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_CASE_ORACLE_MISSING" })
  const writePaths = yield* WorkflowReviewV2.writePaths(services.db, binding.planID)
  if (!writePaths) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_MISSING" })
  const result = yield* WorkflowReviewV2.result(services.git, {
    worktree: review.artifact.worktree,
    base: review.artifact.headSHA,
    writePaths,
    maxOutputBytes: MAX_DIFF,
  })
  if (hostedProofRequired && (expected === null || (expected && !challenge)))
    return yield* new RelayWorkflowBinding.Held({
      reason: "WORKFLOW_CODE_REVIEW_TARGET_UNRECORDED",
      detail: "This hosted hold predates result-tree binding. A new plan round is required to qualify it.",
    })
  if (result.status === "unchanged" && !expected && !hostedProofRequired) return
  if (result.status !== "ready")
    return yield* new RelayWorkflowBinding.Held({
      reason: "WORKFLOW_COLD_REVIEW_STALE",
      detail:
        result.status === "outside"
          ? `The working tree changes paths outside the approved writePaths ${JSON.stringify(writePaths)}: ${JSON.stringify(result.outside.slice(0, 10))}.`
          : `The workers' result is ${result.status}.`,
    })
  const target = { validationRecordID: validation.id, resultTree: result.tree, hostedProofRequired }
  if (expected && !isDeepStrictEqual(target, expected))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_TARGET_MISMATCH" })
  if (hostedProofRequired && binding.requireLiteralWritePaths) {
    // The temporary index can normalize bytes that the Task and judge actually read. The held tree must name
    // those same literal files before acquiring C and on every subsequent protected authority recheck.
    const parity = yield* services.git.worktreeParity(binding.worktree, result.tree, writePaths)
    if (parity.status !== "ok")
      return yield* new RelayWorkflowBinding.Held({
        reason: "WORKFLOW_HOSTED_RESULT_BLOB_MISMATCH",
        detail: parity.path ? `${parity.reason}: ${parity.path}` : parity.reason,
      })
  }
  // A hosted result needs a durable native challenge before looking up any code review or signed receipt for it.
  const evidence = hostedProofRequired && !expected
    ? undefined
    : yield* WorkflowReviewV2.receiptState(services.db, binding.sessionID, validation.id, result.tree)
  if (evidence?.status === "stale")
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE", receiptID: evidence.review.id })
  if (!evidence || evidence.status === "missing")
    return yield* new RelayWorkflowBinding.Held({
      reason: WorkflowReviewV2.REQUIRED,
      reviewTarget: target,
      detail: hostedProofRequired
        ? `The hosted gate held result tree ${result.tree} for validation ${validation.id}. Acquire and bind hosted checks for this tree, then request code review. Resume Task ${binding.taskID} with exactly the approved dispatch input only after a current APPROVE.`
        : `The workers' result (tree ${result.tree}) has no code review. Maestro calls maestro_request_review with stage "code", the approved validationRecordID and its work card, then on APPROVE or FIX_FIRST resumes this workflow Task with its task_id ${binding.taskID} and exactly the approved dispatch input. A REJECT needs a new plan round.`,
    })
  const code = evidence.review
  if (hostedProofRequired && !code.data.hostedChecksDigest)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_HOSTED_PROOF_MISSING", receiptID: code.id })
  if (
    code.data.sessionID !== binding.sessionID ||
    code.data.validationRecordID !== validation.id ||
    code.data.projectID !== binding.projectID ||
    code.data.reviewerID !== "lucy" ||
    code.data.workCardHash !== validation.workCardHash ||
    code.data.artifact.workCardHash !== validation.workCardHash ||
    code.data.routedMemberID !== validation.routedMemberID ||
    code.data.rosterHash !== validation.rosterHash ||
    code.data.grantHash !== validation.grantHash ||
    code.data.reviewPolicyHash !== validation.reviewPolicyHash ||
    !isDeepStrictEqual(code.data.actor, MaestroReviewRecords.actor(session, "lucy"))
  )
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_MISSING" })
  // Checked after the receipt's bindings, so findings that reach the workers come only from a receipt bound to this
  // validation, card and reviewer. `receiptID` names it for the host that grades a resumed held step.
  if (code.data.verdict !== "APPROVE")
    return yield* new RelayWorkflowBinding.Held({
      reason: WorkflowReviewV2.NOT_APPROVED,
      receiptID: code.id,
      reviewTarget: target,
      detail: hostedProofRequired
        ? `The hosted code review of tree ${result.tree} returned ${code.data.verdict}: ${code.id}. The gate requires a new reviewed plan round before grading.`
        : `The code review of the workers' result (tree ${result.tree}) is ${code.data.verdict}: ${code.id}. On FIX_FIRST, Maestro resumes this workflow Task with its task_id ${binding.taskID} and exactly the approved dispatch input: the host grades the held step, which spends one retry, and the next attempt carries the recorded findings. A REJECT needs a new plan round.`,
    })
  if (
    code.data.artifact.baseSHA !== review.artifact.headSHA ||
    code.data.artifact.sha256 !== result.sha256 ||
    (yield* real(code.data.artifact.worktree)) !== binding.worktree
  )
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" })
  if (!hostedProofRequired) return
  const proof = yield* Effect.promise(() => ReviewRepoCI.capture({
    worktree: code.data.artifact.worktree,
    base: code.data.artifact.baseSHA,
    head: code.data.artifact.headSHA,
  }))
  if (!proof || !("digest" in proof) || proof.digest !== code.data.hostedChecksDigest ||
    proof.receipt.tree !== target.resultTree)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_HOSTED_PROOF_MISSING", receiptID: code.id })
  if (proof.receipt.holdChallenge !== challenge)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_C_CHALLENGE_MISMATCH", receiptID: code.id })
  const packageCheck = proof.receipt.checks.find((check) => check.id === "repo:bun run test:ci" && check.status === "pass")
  const tests = packageCheck?.testCases
  if (!tests?.length)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_CASES_MISSING", receiptID: code.id })
  if (!expectedCases || !samePackageCases(expectedCases, tests))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_CASE_ORACLE_MISMATCH", receiptID: code.id })
  return { target, reviewID: code.id, hostedChecksDigest: proof.digest, tests: expectedCases, baseSHA: code.data.artifact.baseSHA, snapshotCommit: packageCheck!.snapshot }
})

const legacyPlanValidation = Effect.fn("WorkflowSettlementV2.legacyPlanValidation")(function* (db: Db, binding: Binding) {
  if (process.env.ORCHESTRA_REVIEW_CI_REQUIRED === "1" && process.env.ORCHESTRA_REVIEW_CI_WORKTREE === binding.worktree)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_DISPATCH_VALIDATION_UNVERIFIED" })
  const rows = yield* db.select({ id: EventV2.EventTable.id, type: EventV2.EventTable.type, data: EventV2.EventTable.data })
    .from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id, binding.sessionID))
    .orderBy(desc(EventV2.EventTable.seq)).all().pipe(Effect.orDie)
  return rows.find((row) =>
    [1, 2, 3].some((version) => row.type === EventV2.versionedType(MaestroEvent.Validation.Recorded.type, version)) &&
    Option.getOrUndefined(Schema.decodeUnknownOption(PlanReference)(row.data))?.planRevisionID === binding.planID,
  )?.id
})

/** A durable proof can resume a pre-Relay interruption only while its protected raw passing JUnit remains exact. */
export const verifyRetainedPackage = Effect.fn("WorkflowSettlementV2.verifyRetainedPackage")(function* (
  fs: FSUtil.Interface,
  worktree: string,
  reportSHA256: string,
) {
  const unavailable = () => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_PROOF_REPORT_UNAVAILABLE" })
  const configured = process.env.ORCHESTRA_REVIEW_CI_DIRECTORY
  if (!configured || !path.isAbsolute(configured) || worktree !== process.env.ORCHESTRA_REVIEW_CI_WORKTREE ||
    !/^[a-f0-9]{64}$/.test(reportSHA256)) return yield* unavailable()
  const directory = yield* fs.realPath(configured).pipe(Effect.orElseSucceed(() => undefined))
  if (!directory || FSUtil.contains(worktree, directory)) return yield* unavailable()
  const report = yield* ReviewBoundedFile.read(directory, `package-report-${reportSHA256}.xml`, 512 * 1024, () => Effect.void)
  if (!report.ok || createHash("sha256").update(report.bytes).digest("hex") !== reportSHA256) return yield* unavailable()
})

/**
 * The global package-verification check: the fixed native Bun test runner in the placement, sandboxed, with a JUnit
 * report whose counts must agree with its cases; a zero exit alone is not execution evidence. `authorize` asks for the
 * exact command line before anything runs. Named tests in the approved worktree-relative paths run in their package.
 */
export const verification = Effect.fn("WorkflowSettlementV2.verification")(
  function* (
    directory: string,
    authorize: (command: string) => Effect.Effect<void, unknown>,
    scope?: {
      readonly worktree: string
      readonly writePaths: readonly string[]
      readonly expectedCases?: readonly RelayArm.WorkflowTestCase[]
      readonly hosted?: boolean
    },
  ) {
    const fs = yield* FSUtil.Service
    const processes = yield* AppProcess.Service
    const refused = (status: "missing" | "acquisition-error", reason: string) => ({ outcome: { status }, reason })
    const files = [...new Set(scope?.writePaths.filter((entry) => /[._](?:test|spec)\.(?:[jt]sx?|[cm][jt]s)\/*$/.test(entry)))]
    if (scope && !files.length) return refused("acquisition-error", "RUNNER_TEST_SELECTION_EMPTY")
    const selection = scope ? verificationSelection(fs, scope.worktree, files) : undefined
    const focused = selection ? yield* selection : undefined
    if (selection && !focused) return refused("acquisition-error", "RUNNER_TEST_SELECTION_INVALID")
    const cwd = focused?.cwd ?? directory
    const hosted = scope?.hosted === true
    const temporary = yield* fs.makeTempDirectoryScoped(hosted
      ? { prefix: "orchestra-workflow-report-" }
      : { directory: cwd, prefix: ".arsenal-verification-" })
    const file = path.join(temporary, "junit.xml")
    const args = ["test", ...(focused?.args ?? []), "--timeout", "30000", "--reporter=junit", `--reporter-outfile=${file}`]
    const commandLine = [process.execPath, ...args].map((item) => JSON.stringify(item)).join(" ")
    yield* authorize(`cd ${JSON.stringify(cwd)} && ${commandLine}`)
    if (selection && !isDeepStrictEqual(yield* selection, focused))
      return refused("acquisition-error", "RUNNER_TEST_SELECTION_CHANGED")
    // The compiled Orchestra CLI must invoke Bun, and the package guard needs GitHub's CI marker on Linux.
    const actionsLinux = process.platform === "linux" && process.env.RUNNER_OS === "Linux" && process.env.GITHUB_RUN_ID
    const env = {
      BUN_BE_BUN: "1",
      ...(actionsLinux && process.env.CI === "true" ? { CI: "true" } : {}),
      // The hosted Linux jail has to find its system tools without inheriting the agent's environment.
      ...(hosted && actionsLinux ? { PATH: "/usr/bin:/bin" } : {}),
    }
    const wrapped = ToolSafetySandbox.wrap(ChildProcess.make(process.execPath, args, { cwd, env, extendEnv: false }))
    const command = hosted
      ? yield* wrapped.pipe(
          Effect.provideService(ToolSafety.NativeContext, { directory: scope.worktree }),
          Effect.provideService(ToolSafety.RuntimeProfile, {
            requireSandbox: true,
            writeRoots: [temporary],
            sandbox: { enabled: true, readRoots: [scope.worktree], scratch: true },
          }),
        )
      : yield* wrapped
    const result = yield* processes.run(command, { timeout: "55 seconds", maxOutputBytes: 1024, maxErrorBytes: 1024 })
    if (result.stdoutTruncated || result.stderrTruncated) return refused("acquisition-error", "RUNNER_OUTPUT_OVERFLOW")
    const info = yield* fs.stat(file).pipe(Effect.orElseSucceed(() => undefined))
    if (!info) return refused("missing", "RUNNER_REPORT_MISSING")
    if (info.type !== "File" || info.size > 512 * 1024) return refused("acquisition-error", "RUNNER_REPORT_OVERFLOW_OR_TYPE")
    if ((yield* fs.realPath(file)) !== file) return refused("acquisition-error", "RUNNER_REPORT_SYMLINK")
    const raw = yield* fs.readFile(file)
    if (raw.byteLength !== Number(info.size)) return refused("acquisition-error", "RUNNER_REPORT_CHANGED")
    const bytes = new TextDecoder().decode(raw)
    const parsed = yield* readPackageReport(bytes)
    if (parsed.status !== "ready") return refused("acquisition-error", parsed.reason)
    const suites = parsed.suites
    const cases = parsed.cases
    if (focused && !(yield* verificationReportPaths(fs, cwd, focused.files, suites)))
      return refused("acquisition-error", "RUNNER_TEST_REPORT_PATHS_MISMATCH")
    const root = scope ? yield* fs.realPath(scope.worktree) : cwd
    const failed = cases.filter((item) => "failure" in item || "error" in item).length
    const skipped = cases.filter((item) => "skipped" in item).length
    const testCases = cases.map((item) => ({
      file: path.relative(root, path.resolve(cwd, item["@file"])).replaceAll(path.sep, "/"),
      name: item["@name"],
    }))
    if (scope?.expectedCases && !samePackageCases(scope.expectedCases, testCases))
      return refused("acquisition-error", "RUNNER_TEST_REPORT_CASES_MISMATCH")
    const outcome: Outcome =
      failed || result.exitCode !== 0
        ? { status: "fail", exitCode: result.exitCode === 0 ? 1 : Math.min(255, Math.max(1, result.exitCode)) }
        : skipped
          ? { status: "skip" }
          : { status: "pass", exitCode: 0 }
    if (outcome.status !== "pass") return { outcome, reason: skipped ? "RUNNER_SKIPPED_CASES" : undefined }
    const reportSHA256 = hosted
      ? yield* Effect.promise(() => ReviewRepoCI.retainPackageReport(root, raw))
      : createHash("sha256").update(raw).digest("hex")
    if (!reportSHA256) return refused("acquisition-error", "RUNNER_REPORT_RETENTION_FAILED")
    return {
      outcome,
      proof: { testCases, reportSHA256 },
    }
  },
  Effect.scoped,
)

/** Verify the manifest and nested Bun suite counts before accepting any package cases. */
export const readPackageReport = Effect.fn("WorkflowSettlementV2.readPackageReport")(function* (bytes: string) {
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
  if (!document) return { status: "invalid", reason: "RUNNER_REPORT_INVALID_OR_PARSER_UNAVAILABLE" } as const
  const suites = document.testsuite.map((suite) => reportedSuite(suite))
  const cases = suites.flatMap((suite) => suite?.cases ?? [])
  if (!cases.length || suites.some((suite) => suite === undefined) || !reportCountsMatch(document, cases))
    return { status: "invalid", reason: "RUNNER_COUNTS_EMPTY_OR_CONTRADICTORY" } as const
  return { status: "ready", suites, cases } as const
})

function packageCaseIDs(items: readonly RelayArm.WorkflowTestCase[]) {
  return items.map((item) => JSON.stringify([item.file, item.name])).toSorted()
}

export function samePackageCases(expected: readonly RelayArm.WorkflowTestCase[], actual: readonly RelayArm.WorkflowTestCase[]) {
  const observed = packageCaseIDs(actual)
  return new Set(observed).size === observed.length && isDeepStrictEqual(packageCaseIDs(expected), observed)
}

function verificationSelection(fs: FSUtil.Interface, worktree: string, files: readonly string[]) {
  return Effect.gen(function* () {
    const root = yield* fs.realPath(worktree)
    const selected = yield* Effect.forEach(files, (entry) =>
      Effect.gen(function* () {
        const parts = entry.split("/")
        if (/[\x00-\x1f\x7f:\\*?\[\]{}]/.test(entry) || parts.some((part) => !part || part === "." || part === ".."))
          return
        const file = path.join(root, ...parts)
        if ((yield* fs.realPath(file)) !== file || !(yield* fs.isFile(file))) return
        const [manifest] = yield* fs.findUp("package.json", path.dirname(file), root)
        if (!manifest || (yield* fs.realPath(manifest)) !== manifest || !(yield* fs.isFile(manifest))) return
        const cwd = path.dirname(manifest)
        // Bun treats ./ arguments as exact paths and bare names as substring filters.
        return { cwd, file, arg: `./${path.relative(cwd, file).replaceAll(path.sep, "/")}` }
      }),
    )
    const cwd = selected[0]?.cwd
    if (!cwd || !selected.every((item) => item?.cwd === cwd)) return
    return {
      cwd,
      args: selected.flatMap((item) => item ? [item.arg] : []),
      files: selected.flatMap((item) => item ? [item.file] : []),
    }
  }).pipe(Effect.orElseSucceed(() => undefined))
}

function verificationReportPaths(
  fs: FSUtil.Interface,
  cwd: string,
  files: readonly string[],
  suites: readonly (ReportedSuite | undefined)[],
) {
  return Effect.gen(function* () {
    const expected = new Set(files)
    const reported = new Set<string>()
    for (const suite of suites) {
      const file = suite?.files[0] && path.resolve(cwd, suite.files[0])
      // Bun emits relative paths for the file suite, nested describe blocks and their cases.
      if (!file || !suite || !expected.has(file) || !suite.cases.length ||
        suite.files.some((pathInReport) => path.resolve(cwd, pathInReport) !== file) ||
        suite.cases.some((testcase) => path.resolve(cwd, testcase["@file"]) !== file)) return false
      if ((yield* fs.realPath(file)) !== file) return false
      reported.add(file)
    }
    return reported.size === expected.size
  }).pipe(Effect.orElseSucceed(() => false))
}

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
  "@file": Schema.optional(Schema.NonEmptyString),
  "@errors": Schema.optional(Count),
  "@tests": Count,
  "@failures": Count,
  "@skipped": Count,
  "@assertions": Count,
  testcase: Schema.optional(Schema.Array(Case)),
  testsuite: Schema.optional(Schema.Array(Schema.Unknown)),
})

type ReportedCase = Schema.Schema.Type<typeof Case>
type ReportedSuite = { readonly files: readonly string[]; readonly cases: readonly ReportedCase[] }

function reportedSuite(suite: Schema.Schema.Type<typeof Suite>, depth = 0): ReportedSuite | undefined {
  if (depth >= 32) return
  const files = suite["@file"] ? [suite["@file"]] : []
  const cases = [...(suite.testcase ?? [])]
  for (const raw of suite.testsuite ?? []) {
    const child = Option.getOrUndefined(Schema.decodeUnknownOption(Suite)(raw))
    const nested = child && reportedSuite(child, depth + 1)
    if (!nested || cases.length + nested.cases.length > 4096) return
    files.push(...nested.files)
    cases.push(...nested.cases)
  }
  if (!reportCountsMatch(suite, cases)) return
  return { files, cases }
}

function reportCountsMatch(
  row: Pick<Schema.Schema.Type<typeof Suite>, "@tests" | "@errors" | "@assertions" | "@skipped" | "@failures">,
  cases: readonly ReportedCase[],
) {
  return cases.length <= 4096 && (row["@errors"] ?? 0) === 0 &&
    row["@tests"] === cases.length &&
    row["@assertions"] === cases.reduce((total, item) => total + item["@assertions"], 0) &&
    row["@skipped"] === cases.filter((item) => "skipped" in item).length &&
    row["@failures"] === cases.filter((item) => "failure" in item || "error" in item).length
}
const Document = Schema.Struct({
  testsuites: Schema.Struct({
    "@errors": Schema.optional(Count),
    "@tests": Count,
    "@failures": Count,
    "@skipped": Count,
    "@assertions": Count,
    testsuite: Schema.Array(Suite),
  }),
})
