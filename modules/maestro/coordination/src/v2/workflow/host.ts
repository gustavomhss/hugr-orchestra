export * as MaestroWorkflowHostV2 from "./host"

import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import path from "node:path"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-services"
import { PermissionV2 } from "@orchestra/core/permission"
import { AppProcess } from "@orchestra/core/process"
import { Relay } from "@orchestra/core/relay"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { RelayWorkflowSession } from "@orchestra/core/relay-workflow-session"
import { SessionStore, SessionV2 } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SkillV2 } from "@orchestra/core/skill"
import { LedgerRead } from "@orchestra/relay/ledger/read"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { SessionMessage } from "@orchestra/core/session/message"
import { WorkflowGateV2 } from "../governance/workflow"
import { MaestroSeats } from "../seats-service"
import { WorkflowArmV2 } from "./arm"
import { WorkflowGitAuthority } from "./git-authority"
import { WorkflowIndexV2 } from "./index-identity"
import { WorkflowNativeJob } from "./native-job"
import { WorkflowRemotePackage } from "./remote-package"
import { WorkflowReceiptCustody } from "./receipt-custody"
import { WorkflowRecordsV2 } from "./records"
import { WorkflowRelayV2 } from "./relay"
import { WorkflowSettlementV2 } from "./settlement"
import { WorkflowTransferV2 } from "./transfer"

// Workflow session host. The earlier runtime
// built one host per armed receipt and kept it in memory; V2 keeps one stateless global host that resolves every call
// from the durable binding: the authority Session that approved the plan, its arm and its Location's own Relay. The
// runner reads it through RelayWorkflowSession, so every provider turn of a bound child reads its step here.

type Bound = Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowBound.data>
type HostedReview = NonNullable<Effect.Success<ReturnType<typeof WorkflowSettlementV2.coldReview>>>
const CompletedDisposition = Schema.decodeUnknownOption(Schema.Struct({
  event: Schema.Literal("workflow-disposition"),
  arm: RelayArm.Token,
  seq: Schema.Int,
  checkpoint: RelayArm.WorkflowCheckpoint,
  evaluation: RelayArm.Evaluation,
}))

const completedSettlement = Effect.fn("MaestroWorkflowHostV2.completedSettlement")(function* (
  relay: Relay.Interface,
  bound: Bound,
  view: RelayWorkflowSession.Current["view"],
) {
  // A complete cursor may have reset retry counters. The signed disposition retains the exact original reply and position.
  const ledger = path.join(relay.paths.arms, bound.token, RelayArm.Files.ledger)
  const last = LedgerRead.entries(ledger).pipe(Effect.map((entries) => entries.at(-1)))
  const recorded = yield* last
  const audit = yield* relay.audit(bound.token)
  const disposition = Option.getOrUndefined(CompletedDisposition(recorded))
  if (!audit.chain_intact || !isDeepStrictEqual(recorded, yield* last) || !disposition ||
    disposition.arm !== bound.token || disposition.seq !== view.ledgerSeq ||
    disposition.evaluation.outcome !== "complete" || disposition.evaluation.ledgerSeq !== view.ledgerSeq ||
    !isDeepStrictEqual(disposition.checkpoint.binding, bound.binding) ||
    disposition.checkpoint.settlement.expected.position !== view.position ||
    (view.pending && !isDeepStrictEqual(disposition.checkpoint.settlement, view.pending.settlement)))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_COMPLETION_UNVERIFIED" })
  return disposition.checkpoint.settlement
})

export interface Interface extends RelayWorkflowSession.Host {
  /**
   * The authorized resume of a step held for a code review: grades the held settlement now when the workers' result
   * has a FIX_FIRST code review, so the gate spends one retry and the next attempt carries its findings.
   */
  readonly grade: (bound: Bound, settlement: RelayArm.WorkflowSettlement) => Effect.Effect<void, RelayWorkflowBinding.Held>
  /** Finish a hosted hold after Task checks the exact authorization. */
  readonly resumeHeld: (bound: Bound) => Effect.Effect<SessionMessage.Assistant | undefined, RelayWorkflowBinding.Held>
  /**
   * Adopts a workflow Task's binding before its child runs (the earlier runtime's WorkflowBinding.adopt): the approved plan must carry
   * the global acceptance checks and bind only checks this host runs; a first dispatch arms the plan's sprint for the
   * child, moving an arm a child that never ran still holds, and stores the binding; every call reads the current step,
   * and a parked arm holds until the owner releases it. A `continuation` that resumes a step held for a code review
   * grades that hold first, as the earlier runtime's authorized resume does.
   */
  readonly admit: (bound: Bound, continuation: boolean) => Effect.Effect<void, RelayWorkflowBinding.Held>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/maestro/WorkflowHost") {}

/** The host as a Location sees it: a capture of the process's global host, none where no Maestro host runs. */
export class Capture extends Context.Service<Capture, Option.Option<Interface>>()("@orchestra/maestro/WorkflowHost/Capture") {}

export const captureNode = makeGlobalNode({
  name: "maestro/workflow/global/host",
  layer: Layer.effect(Capture, Effect.serviceOption(Service)),
  deps: [],
})

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const database = yield* Database.Service
    const store = yield* SessionStore.Service
    const locations = yield* LocationServiceMap.Service
    const events = yield* EventV2.Service
    const sessions = yield* RelayWorkflowSession.Service
    const git = yield* GitCli.Service
    const fs = yield* FSUtil.Service
    const processes = yield* AppProcess.Service
    // Without the process's execution service every child counts as running, so no arm moves (the earlier runtime's Activity default).
    const execution = yield* Effect.serviceOption(SessionExecution.Service)

    // The placement a binding names, opened in its authority Session's Location: the Relay that holds its arm, the
    // publication port that revalidates its plan and the two global acceptance checks bound to that Session.
    const within = <A, E>(
      bound: Bound,
      use: (placement: {
        readonly relay: Relay.Interface
        readonly publication: RelayWorkflowBinding.PublicationPort
        readonly revalidate: Effect.Effect<Effect.Success<ReturnType<typeof RelayWorkflowBinding.revalidate>>, RelayWorkflowBinding.Held>
        readonly verifyGit: Effect.Effect<void, RelayWorkflowBinding.Held>
        readonly verifyIndex: (initialize?: boolean) => Effect.Effect<void, RelayWorkflowBinding.Held>
        readonly checks: ReadonlyMap<string, Effect.Effect<WorkflowSettlementV2.Outcome, unknown>>
        readonly coldReview: (target?: RelayArm.WorkflowReviewTarget | null, challenge?: string) =>
          Effect.Effect<WorkflowSettlementV2.Outcome & { readonly hosted?: HostedReview }, unknown>
        readonly authorizePackage: (command: string) => Effect.Effect<void, unknown>
        readonly verifyPackage: (expectedCases?: readonly RelayArm.WorkflowTestCase[]) => Effect.Effect<Effect.Success<ReturnType<typeof WorkflowSettlementV2.verification>>, unknown>
        readonly host: Pick<WorkflowSettlementV2.Binding, "projectID" | "sessionID" | "directory">
      }) => Effect.Effect<A, E>,
    ) =>
      Effect.gen(function* () {
        const authority = yield* store.get(SessionV2.ID.make(bound.binding.authoritySessionID))
        if (!authority) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOST_LINEAGE_MISMATCH" })
        const arm = (yield* WorkflowArmV2.arms(database, authority.id)).find((entry) => entry.token === bound.token)
        if (!arm || arm.projectID !== authority.projectID || arm.directory !== authority.location.directory)
          return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_ARM_PLACEMENT_MISMATCH" })
        return yield* Effect.gen(function* () {
          const relay = yield* Relay.Service
          const permission = yield* PermissionV2.Service
          const config = yield* Config.Service
          const skills = yield* SkillV2.Service
          const location = yield* Location.Service
          // A contributed Location node: present in every Maestro Location, though the map's type names only core services.
          const seats = Option.getOrElse(yield* Effect.serviceOption(MaestroSeats.Service), () => MaestroSeats.make([]))
          const port = yield* WorkflowRelayV2.publication(relay, authority, {
            store,
            seats,
            atlas: { config, git, fs, skills },
          })
          const directory = authority.location.directory
          const verifyGit = WorkflowGitAuthority.check(git, {
            worktree: directory,
            headSHA: bound.binding.definition.parameters.SOL_PLAN_HEAD ?? "",
            guardBase: bound.binding.definition.parameters.SOL_GUARD_BASE,
          })
          const verifyIndex = Effect.fnUntraced(function* (initialize = false) {
            if (process.env.ORCHESTRA_REVIEW_CI_REQUIRED !== "1") return
            const indexSHA256 = yield* WorkflowIndexV2.identity({ git }, directory)
            yield* WorkflowRecordsV2.verifyIndex({ db: database.db, events }, {
              executionSessionID: bound.executionSessionID,
              token: bound.token,
              indexSHA256,
            }, initialize)
          })
          const writePaths = bound.binding.definition.writePaths
          const parameters = bound.binding.definition.parameters
          const binding = {
            sessionID: authority.id,
            projectID: authority.projectID,
            planID: bound.binding.planRevisionID,
            taskID: bound.executionSessionID,
            directory,
            requireLiteralWritePaths: parameters.SOL_BASE_SOURCE_BLOB !== undefined &&
              parameters.SOL_BASE_TEST_BLOB !== undefined,
          }
          const coldReview = (target?: RelayArm.WorkflowReviewTarget | null, challenge?: string) =>
            Effect.gen(function* () {
              const top = yield* git.run(["rev-parse", "--show-toplevel"], { cwd: directory })
              if (top.exitCode || top.truncated)
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" })
              const worktree = yield* fs.realPath(top.text().trim())
              const validationRecordID = process.env.ORCHESTRA_REVIEW_CI_REQUIRED === "1" &&
                process.env.ORCHESTRA_REVIEW_CI_WORKTREE === worktree
                ? yield* WorkflowRecordsV2.dispatchValidation(database.db, bound, authority.projectID)
                : undefined
              const hosted = yield* WorkflowSettlementV2.coldReview({ db: database.db, git, fs },
                { ...binding, worktree, validationRecordID }, target, challenge)
              return { status: "pass" as const, exitCode: 0, hosted }
            })
          const verifyPackage = (expectedCases?: readonly RelayArm.WorkflowTestCase[]) =>
            WorkflowSettlementV2.verification(
              directory,
              (command) => permission.authorize({
                sessionID: authority.id,
                action: expectedCases ? "workflow_package_verification" : "bash",
                resources: [command],
                metadata: { completionCheck: true },
              }),
              {
                worktree: location.project.directory === "/" ? location.directory : location.project.directory,
                writePaths,
                expectedCases,
                hosted: expectedCases !== undefined,
              },
            ).pipe(
              Effect.provideService(FSUtil.Service, fs),
              Effect.provideService(AppProcess.Service, processes),
            )
          return yield* use({
            relay,
            publication: port,
            verifyGit,
            verifyIndex,
            revalidate: RelayWorkflowBinding.revalidate(port, bound.binding.definition).pipe(
              Effect.mapError((error) =>
                error instanceof RelayWorkflowBinding.Held
                  ? error
                  : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_BINDING_ACQUISITION" }),
              ),
            ),
            host: binding,
            coldReview,
            authorizePackage: (command) => permission.authorize({ sessionID: authority.id, action: "workflow_package_verification", resources: [command], metadata: { completionCheck: true } }),
            verifyPackage,
            checks: new Map([
              ["cold-review", coldReview()],
              ["package-verification", verifyPackage().pipe(Effect.map((verified) => verified.outcome))],
            ]),
          })
        }).pipe(Effect.provide(locations.get(authority.location)))
      }).pipe(
        Effect.mapError((error) =>
          error instanceof RelayWorkflowBinding.Held ? error : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOST_ACQUISITION" }),
        ),
      )

    // A settlement for exactly the binding stored for its execution Session; `regrade` is the authorized resume, which
    // may grade a receipt an ordinary settlement holds as unaddressed.
    const settle = (current: RelayWorkflowSession.Current, settlement: RelayArm.WorkflowSettlement, regrade: boolean) =>
      Effect.gen(function* () {
        const bound = yield* WorkflowRecordsV2.read(database.db, current.binding.executionSessionID)
        if (!bound || bound.token !== current.token || !isDeepStrictEqual(bound.binding, current.binding))
          return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_TASK_BINDING_MISMATCH" })
        return yield* within(bound, (placement) =>
          Effect.gen(function* () {
            const materialized = yield* placement.revalidate
            yield* placement.verifyIndex()
            yield* placement.verifyGit
            const step = { executionSessionID: bound.executionSessionID, token: bound.token, position: current.view.position }
            const checklist = materialized.sprint.work_packages[current.view.index]?.checklist
            const holds = checklist?.some((control) => control.host_check === "cold-review")
              ? (yield* WorkflowRecordsV2.reviewHolds(database.db, bound.executionSessionID)).filter((record) => record.token === bound.token)
              : []
            const hold = holds.find((record) => isDeepStrictEqual(record.expected, settlement.expected))
            if (!hold?.target?.hostedProofRequired && holds.some((record) => record.target?.hostedProofRequired))
              return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_POSITION_MISMATCH" })
            if (hold?.target?.hostedProofRequired) {
              if (hold.assistantMessageID !== settlement.assistantMessageID)
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_REPLY_MISMATCH" })
              const view = yield* placement.relay.currentStep(bound.token, bound.binding)
              const expected = view.pending?.settlement.expected ?? {
                position: view.position, attempt: view.attempt, ledgerSeq: view.ledgerSeq,
              }
              if (view.state === "complete" || !isDeepStrictEqual(expected, settlement.expected))
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_POSITION_MISMATCH" })
              if (view.pending && view.pending.settlement.assistantMessageID !== settlement.assistantMessageID)
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_REPLY_MISMATCH" })
              const entries = yield* store.entries(SessionV2.ID.make(bound.executionSessionID))
              const original = entries.find((entry) => entry.message.id === hold.assistantMessageID)
              if (!original || !WorkflowSettlementV2.completedReply(original.message))
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_REPLY_MISSING" })
              // While this checkpoint is active, a later completed reply can compete for it. Earlier sequential replies
              // and a completed arm's signed disposition do not participate in the open checkpoint.
              if (entries.some((entry) => entry.seq > original.seq && WorkflowSettlementV2.completedReply(entry.message)))
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_COMPETING_REPLY" })
            }
            const coldReview = placement.coldReview(hold ? hold.target ?? null : undefined, hold?.challenge)
            const recheckReview = (packet?: { readonly reviewID: string; readonly digest: string }) => coldReview.pipe(
              Effect.flatMap((result) =>
                packet && (result.hosted?.reviewID !== packet.reviewID || result.hosted.hostedChecksDigest !== packet.digest)
                  ? Effect.fail(new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED" }))
                  : Effect.succeed(result),
              ),
            )
            const verifyRetainedReport = Effect.fn("WorkflowHost.verifyRetainedReport")(function* (reportSHA256: string) {
              const worktree = yield* fs.realPath(placement.host.directory).pipe(
                Effect.mapError(() => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_PROOF_REPORT_UNAVAILABLE" })),
              )
              yield* WorkflowSettlementV2.verifyRetainedPackage(fs, worktree, reportSHA256)
            })
            const hostedPackage = Effect.gen(function* () {
              if (!hold?.target?.hostedProofRequired) return
              const passed = yield* coldReview
              if (!passed.hosted) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_PROOF_UNAVAILABLE" })
              const mac = process.platform === "darwin"
              const prior = mac ? yield* WorkflowRecordsV2.packageVerifiedAt(database.db, {
                executionSessionID: bound.executionSessionID, token: bound.token, expected: settlement.expected,
              }) : undefined
              const remote = mac ? yield* Effect.gen(function* () {
                yield* placement.verifyGit
                yield* placement.verifyIndex()
                const paths = bound.binding.definition.writePaths
                const blobs = yield* git.run(["ls-tree", "-r", "-z", hold.target!.resultTree, "--", ...paths], { cwd: placement.host.directory })
                const rows = blobs.text().split("\0").filter(Boolean).map((row) => /^(100644) blob ([a-f0-9]{40})\t(.+)$/.exec(row))
                if (blobs.exitCode || blobs.truncated || paths.length !== 2 || rows.length !== 2 || rows.some((row) => !row) || !paths.every((file) => rows.some((row) => row?.[3] === file)))
                  return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_PROOF_UNAVAILABLE" })
                const sourceBlobs = Object.fromEntries(rows.map((row) => [row![3], row![2]]))
                const repositoryID = Number(process.env.ORCHESTRA_SOL_PACKAGE_REPOSITORY_ID)
                const workflowSource = process.env.ORCHESTRA_SOL_PACKAGE_SOURCE ?? ""
                const workflowRef = process.env.ORCHESTRA_SOL_PACKAGE_REF ?? ""
                if (repositoryID !== 1405035578 || !/^[a-f0-9]{40}$/.test(workflowSource) || !workflowRef || !hold.challenge)
                  return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_PROOF_UNAVAILABLE" })
                const request = {
                  schema: "sol-native-package-request-v1" as const, repository: "gustavomhss/hugr-orchestra", repositoryID,
                  workflowSource, workflowRef, workflowPath: ".github/workflows/sol-native-package-mac.yml" as const,
                  snapshotCommit: passed.hosted!.snapshotCommit, candidateTree: hold.target!.resultTree, baseHead: passed.hosted!.baseSHA,
                  sourceBlobs, writePaths: paths, expectedCases: passed.hosted!.tests,
                  identity: { executionSessionID: bound.executionSessionID, assistantMessageID: settlement.assistantMessageID,
                    tokenSHA256: createHash("sha256").update(bound.token).digest("hex"), expected: settlement.expected,
                    reviewID: passed.hosted!.reviewID, hostedChecksDigest: passed.hosted!.hostedChecksDigest, holdChallenge: hold.challenge },
                }
                const canonical = (value: unknown): string => {
                  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
                  if (value && typeof value === "object") return `{${Object.entries(value).toSorted(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`
                  return JSON.stringify(value)
                }
                const requestID = createHash("sha256").update(canonical(request)).digest("hex")
                const actualRequest = { ...request, requestID }
                const result = yield* WorkflowRemotePackage.verify({ request: actualRequest, authorize: placement.authorizePackage, observeOnly: !!prior }).pipe(
                  Effect.provideService(AppProcess.Service, processes),
                  Effect.mapError(() => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_PROOF_UNAVAILABLE" })),
                )
                return { ...result, request: actualRequest }
              }) : undefined
              const run = remote?.actionsRunID ?? process.env.GITHUB_RUN_ID
              const job = remote?.actionsJobID ?? process.env.ORCHESTRA_REVIEW_CI_JOB_ID
              const attempt = remote?.actionsRunAttempt ?? process.env.GITHUB_RUN_ATTEMPT
              if (!run || !/^\d+$/.test(run) || !job || !/^[1-9][0-9]*$/.test(job) || !attempt || !/^[1-9][0-9]*$/.test(attempt) || (!mac && (process.env.GITHUB_ACTIONS !== "true" ||
                process.env.CI !== "true" || process.env.RUNNER_OS !== "Linux" || process.platform !== "linux")))
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_PROOF_UNAVAILABLE" })
              const identity = {
                executionSessionID: bound.executionSessionID,
                token: bound.token,
                assistantMessageID: settlement.assistantMessageID,
                expected: settlement.expected,
                target: passed.hosted.target,
                reviewID: passed.hosted.reviewID,
                hostedChecksDigest: passed.hosted.hostedChecksDigest,
                actionsRunID: run,
                actionsJobID: job,
                actionsRunAttempt: attempt,
              }
              const previous = prior ?? (yield* WorkflowRecordsV2.packageVerifiedAt(database.db, identity))
              if (previous && (previous.actionsRunID !== run || previous.actionsJobID !== job || previous.actionsRunAttempt !== attempt))
                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_PROOF_ATTEMPT_CHANGED" })
              if (!mac) yield* WorkflowNativeJob.check({ run, job, attempt })
              yield* placement.verifyGit
              const packet = { outcome: { status: "pass" as const, exitCode: 0 }, reviewID: identity.reviewID,
                digest: identity.hostedChecksDigest, baseSHA: passed.hosted.baseSHA, ...(remote ? { remoteRequest: remote.request, run, job, attempt } : {}) }
              if (previous) {
                const { reportSHA256, testCases, ...recorded } = previous
                if (!isDeepStrictEqual(recorded, identity) || !WorkflowSettlementV2.samePackageCases(testCases, passed.hosted.tests))
                  return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_PROOF_CONFLICT" })
                yield* verifyRetainedReport(reportSHA256)
                return { ...packet, reportSHA256 }
              }
              const verified = remote ?? (yield* placement.verifyPackage(passed.hosted.tests))
              if (verified.outcome.status !== "pass" || !("proof" in verified) || !verified.proof)
                return yield* new RelayWorkflowBinding.Held({
                  reason: "WORKFLOW_HOSTED_PACKAGE_VERIFICATION_FAILED",
                  detail: ("reason" in verified ? verified.reason : undefined) ?? verified.outcome.status,
                })
              const proof = verified.proof
              yield* WorkflowRecordsV2.recordPackageVerified(
                { db: database.db, events },
                { ...identity, ...proof },
                {
                  boundary: (transaction) => WorkflowReceiptCustody.hold(placement.host.directory, transaction),
                  verify: Effect.gen(function* () {
                    yield* placement.verifyGit
                    // SQLite fences native review publications, and operator custody covers scoped files until commit.
                    yield* recheckReview(packet).pipe(Effect.mapError((error) =>
                      error instanceof RelayWorkflowBinding.Held && error.reason === "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED"
                        ? error
                        : new RelayWorkflowBinding.Held({
                          reason: "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED",
                          detail: error instanceof RelayWorkflowBinding.Held ? error.reason : undefined,
                        }),
                    ))
                    yield* placement.verifyGit
                    yield* placement.verifyIndex()
                    if (remote) {
                      const refreshed = yield* WorkflowRemotePackage.verify({ request: remote.request, authorize: placement.authorizePackage, observeOnly: true }).pipe(
                        Effect.provideService(AppProcess.Service, processes),
                        Effect.mapError(() => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED" })),
                      )
                      if (refreshed.actionsRunID !== run || refreshed.actionsJobID !== job || refreshed.actionsRunAttempt !== attempt || refreshed.proof.reportSHA256 !== proof.reportSHA256)
                        return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED" })
                    }
                    yield* verifyRetainedReport(proof.reportSHA256)
                  }),
                },
              )
              return { ...packet, reportSHA256: verified.proof.reportSHA256 }
            })
            const evaluation = yield* WorkflowSettlementV2.settle({
              checklist,
              coldReview,
              held: (reason) => WorkflowRecordsV2.recordReviewHeld(
                { db: database.db, events },
                { executionSessionID: bound.executionSessionID, token: bound.token, settlement, target: reason.reviewTarget },
              ),
              graded: regrade ? undefined : WorkflowRecordsV2.graded(database.db, step),
              transition: Effect.gen(function* () {
                const packet = yield* hostedPackage
                yield* placement.verifyGit
                const recheck = recheckReview(packet)
                return yield* placement.relay.transition({
                  token: bound.token,
                  binding: bound.binding,
                  settlement,
                  agentID: bound.executionSessionID,
                  ...(packet ? {
                    skipJudgesAfterFailedCommand: true,
                    blockingJudgeBaseRef: packet.baseSHA,
                    // Terminal commands may await an operator withdrawal. Revalidate and reserve the exact
                    // publication at the external judge boundary, in the same lock order as approval.
                    withBlockingJudge: (invoke) => RelayWorkflowBinding.protect(
                      placement.publication,
                      bound.binding.definition,
                      WorkflowReceiptCustody.hold(placement.host.directory,
                        Effect.gen(function* () {
                          // The checkout/receipt custody outlives the native review snapshot and stays held
                          // through the judge without blocking the native event writer.
                          yield* events.transact(Effect.gen(function* () {
                            yield* placement.verifyGit
                            yield* placement.verifyIndex()
                            yield* recheck
                            if (packet.remoteRequest) {
                              const refreshed = yield* WorkflowRemotePackage.verify({ request: packet.remoteRequest, authorize: placement.authorizePackage, observeOnly: true }).pipe(
                                Effect.provideService(AppProcess.Service, processes),
                                Effect.mapError(() => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED" })),
                              )
                              if (refreshed.actionsRunID !== packet.run || refreshed.actionsJobID !== packet.job || refreshed.actionsRunAttempt !== packet.attempt || refreshed.proof.reportSHA256 !== packet.reportSHA256)
                                return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED" })
                            }
                            yield* verifyRetainedReport(packet.reportSHA256)
                          }))
                          return yield* invoke
                        }),
                      ),
                    ),
                  } : {}),
                  revalidate: () => Effect.gen(function* () {
                    yield* placement.revalidate
                    yield* placement.verifyIndex()
                    if (hold?.target?.hostedProofRequired) {
                      yield* recheck.pipe(Effect.mapError((error) => error instanceof RelayWorkflowBinding.Held
                        ? error
                        : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_ACQUISITION" })))
                    }
                    yield* placement.verifyGit
                  }),
                  hostChecks: new Map(
                    [...placement.checks].map(([name, check]) => {
                      const gate = name === "cold-review" ? recheck :
                        name === "package-verification" && packet ? Effect.succeed(packet.outcome) : check
                      return [name, WorkflowSettlementV2.adapt(gate, placement.host)]
                    }),
                  ),
                })
              }),
            })
            if (WorkflowSettlementV2.heldForReview(checklist, evaluation, regrade))
              return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_TRANSITION_GATE_FAIL" })
            return evaluation
          }),
        )
      }).pipe(
        Effect.mapError((error) =>
          error instanceof RelayWorkflowBinding.Held
            ? error
            : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_SETTLEMENT_ACQUISITION" }),
        ),
      )

    const current = (bound: Bound) =>
      within(bound, (placement) =>
        Effect.gen(function* () {
          yield* placement.revalidate
          yield* placement.verifyIndex()
          yield* placement.verifyGit
          const view = yield* placement.relay.currentStep(bound.token, bound.binding)
          // The findings of a code review that graded the previous attempt ride after the step's own instructions; the
          // approved Task prompt never changes.
          const findings = yield* WorkflowRecordsV2.stepFindings(database.db, {
            executionSessionID: bound.executionSessionID,
            token: bound.token,
            position: view.position,
          })
          return {
            token: bound.token,
            binding: bound.binding,
            view: findings ? { ...view, instructions: [view.instructions, findings].filter(Boolean).join("\n\n") } : view,
          }
        }),
      )

    const admit = (bound: Bound, continuation: boolean) =>
      within(bound, (placement) =>
        Effect.gen(function* () {
          const materialized = yield* placement.revalidate
          const binding = { ...bound.binding, definition: materialized.definition }
          const last = materialized.sprint.work_packages.at(-1)?.checklist ?? []
          if (!WorkflowRelayV2.GLOBAL_ACCEPTANCE.every((name) => last.some((control) => control.host_check === name)))
            return yield* new RelayWorkflowBinding.Held({
              reason: "WORKFLOW_GLOBAL_ACCEPTANCE_MISSING",
              detail: `The approved plan's last step carries ${JSON.stringify(
                last.flatMap((control) =>
                  control.host_check && WorkflowRelayV2.GLOBAL_ACCEPTANCE.includes(control.host_check)
                    ? [{ id: control.id, hostCheck: control.host_check }]
                    : [],
                ),
              )}; a workflow Task requires the ${WorkflowRelayV2.GLOBAL_ACCEPTANCE.join(" and ")} host checks there.`,
            })
          if (
            materialized.sprint.work_packages.some((wp) =>
              (wp.checklist ?? []).some((control) => control.host_check && !placement.checks.has(control.host_check)),
            )
          )
            return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOST_CHECK_UNBOUND" })
          const existing = yield* WorkflowRecordsV2.read(database.db, bound.executionSessionID)
          if (existing && (!isDeepStrictEqual(existing.binding, binding) || existing.token !== bound.token))
            return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_TASK_BINDING_MISMATCH" })
          yield* placement.verifyGit
          yield* placement.verifyIndex(!existing)
          const record = { ...bound, binding }
          if (!existing) {
            const arm = {
              token: bound.token,
              sprint: materialized.sprint,
              agentID: bound.executionSessionID,
              meta: {
                workdir: placement.host.directory,
                token: bound.token,
                project_id: placement.host.projectID,
                session_id: bound.executionSessionID,
                workflow: binding,
              },
            }
            yield* placement.relay.create(arm).pipe(
              Effect.catchIf(
                (error) => error._tag === "ArmCreate.Conflict",
                () => Effect.succeed("conflict" as const),
              ),
              Effect.flatMap((created) => created === "created" ? Effect.void : WorkflowTransferV2.moveArm(
                { db: database.db, events, store, execution }, placement.relay, record, arm, created === "conflict",
              )),
              Effect.mapError((error) =>
                error instanceof RelayWorkflowBinding.Held ? error : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_ARM_BINDING_MISMATCH" }),
              ),
            )
            yield* events.publish(MaestroEvent.Task.WorkflowBound, record, { id: WorkflowGateV2.eventID(bound.executionSessionID) }).pipe(
              // A concurrent adoption of the same child stored first: only that same binding passes.
              Effect.catchCause((cause) =>
                Effect.gen(function* () {
                  const stored = yield* WorkflowRecordsV2.read(database.db, bound.executionSessionID)
                  if (!stored) return yield* Effect.failCause(cause)
                  if (stored.token !== bound.token || !isDeepStrictEqual(stored.binding, binding))
                    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_TASK_BINDING_MISMATCH" })
                }),
              ),
            )
          }
          const view = yield* placement.relay.currentStep(bound.token, binding)
          if (view.state === "awaiting-human" && !view.pending)
            return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_ARM_PARKED" })
          if (!continuation || view.state !== "active" || view.pending !== undefined) return
          if (Option.isSome(execution) && (yield* execution.value.active).has(SessionV2.ID.make(bound.executionSessionID)))
            return
          const expected = { position: view.position, attempt: view.attempt, ledgerSeq: view.ledgerSeq }
          const hold = yield* WorkflowRecordsV2.reviewHoldAt(database.db, {
            executionSessionID: bound.executionSessionID, token: bound.token, expected,
          })
          if (hold?.target?.hostedProofRequired) return
          // The newest reply settled the current step and held for a code review before the arm graded it: the resume
          // grades it now. A reply a resume already graded runs again without a second grade.
          const reply = (yield* store.entries(SessionV2.ID.make(bound.executionSessionID)))
            .toReversed()
            .find((entry) => entry.message.type === "assistant")?.message.id
          const atStep = (entry: { readonly token: string; readonly assistantMessageID: string; readonly expected: RelayArm.WorkflowPosition }) =>
            entry.token === bound.token && entry.assistantMessageID === reply && isDeepStrictEqual(entry.expected, expected)
          if (!reply || !(yield* WorkflowRecordsV2.reviewHolds(database.db, bound.executionSessionID)).some(atStep)) return
          if ((yield* WorkflowRecordsV2.findingsRecords(database.db, bound.executionSessionID)).some(atStep)) return
          yield* service.grade(record, { assistantMessageID: SessionMessage.ID.make(reply), expected })
        }),
      ).pipe(
        Effect.mapError((error) =>
          error instanceof RelayWorkflowBinding.Held ? error : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOST_ACQUISITION" }),
        ),
      )

    const service: Interface = Service.of({
      admit,
      current,
      settle: (position, settlement) => settle(position, settlement, false),
      resumeHeld: (bound) =>
        Effect.gen(function* () {
          const holds = (yield* WorkflowRecordsV2.reviewHolds(database.db, bound.executionSessionID))
            .filter((hold) => hold.token === bound.token && hold.target?.hostedProofRequired)
          if (!holds.length) return
          if (Option.isNone(execution))
            return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_EXECUTION_UNAVAILABLE" })
          const childID = SessionV2.ID.make(bound.executionSessionID)
          const resumed = yield* execution.value.exclusive(childID, Effect.gen(function* () {
            const position = yield* current(bound)
            const view = position.view
            const closed = view.state === "complete"
            const settled = closed ? yield* within(bound, ({ relay }) => completedSettlement(relay, bound, view)) : undefined
            const expected = settled?.expected ?? view.pending?.settlement.expected ?? {
              position: view.position, attempt: view.attempt, ledgerSeq: view.ledgerSeq,
            }
            const hold = holds.find((record) => isDeepStrictEqual(record.expected, expected))
            if (!hold) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_POSITION_MISMATCH" })
            const replay = settled ?? view.pending?.settlement
            if (replay && replay.assistantMessageID !== hold.assistantMessageID)
              return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_REPLY_MISMATCH" })
            const reply = (yield* store.entries(childID)).find((entry) => entry.message.id === hold.assistantMessageID)?.message
            if (!WorkflowSettlementV2.completedReply(reply))
              return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_REPLY_MISSING" })
            if (closed) return reply
            const evaluation = yield* settle(position, { assistantMessageID: hold.assistantMessageID, expected }, true)
            if (evaluation.outcome === "complete") return reply
            if (evaluation.outcome === "advance") return
            return yield* new RelayWorkflowBinding.Held({
              reason: `WORKFLOW_TRANSITION_${evaluation.outcome.toUpperCase().replaceAll("-", "_")}`,
            })
          }).pipe(Effect.mapError((error) =>
            error instanceof RelayWorkflowBinding.Held ? error : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_REPLY_ACQUISITION" }),
          )))
          if (Option.isNone(resumed))
            return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_EXECUTION_BUSY" })
          return resumed.value
        }),
      grade: (bound, settlement) =>
        within(bound, (placement) =>
          Effect.gen(function* () {
            const hold = yield* WorkflowRecordsV2.reviewHoldAt(database.db, {
              executionSessionID: bound.executionSessionID,
              token: bound.token,
              expected: settlement.expected,
            })
            if (!hold)
              return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_TARGET_UNRECORDED" })
            yield* WorkflowSettlementV2.gradeReviewedHold({
              coldReview: placement.coldReview(hold.target ?? null, hold.challenge),
              verdict: (receiptID) =>
                WorkflowRecordsV2.review(database.db, receiptID).pipe(Effect.map((review) => review?.verdict)),
              settle: Effect.gen(function* () {
                const position = yield* current(bound)
                return yield* settle(position, settlement, true)
              }),
              next: placement.relay.currentStep(bound.token, bound.binding).pipe(
                Effect.map((view) => ({ position: view.position, attempt: view.attempt, ledgerSeq: view.ledgerSeq })),
              ),
              record: (reviewID, expected) =>
                WorkflowRecordsV2.recordReviewFindings(
                  { db: database.db, events },
                  {
                    executionSessionID: bound.executionSessionID,
                    token: bound.token,
                    reviewID,
                    assistantMessageID: settlement.assistantMessageID,
                    expected,
                  },
                ),
            })
          }),
        ).pipe(
          Effect.mapError((error) =>
            error instanceof RelayWorkflowBinding.Held
              ? error
              : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_SETTLEMENT_ACQUISITION" }),
          ),
        ),
    })
    yield* sessions.register({ current: service.current, settle: service.settle })
    return service
  }),
)

export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [
    Database.node,
    SessionStore.node,
    LocationServiceMap.node,
    EventV2.node,
    RelayWorkflowSession.node,
    GitCli.node,
    FSUtil.node,
    AppProcess.node,
  ],
})
