import { fixtureGitCwd } from "./fixture/board-git-cwd"
import { afterAll, expect, test } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { eq } from "drizzle-orm"
import { Effect, Exit, Layer, Schema, Stream } from "effect"
import { GitCli } from "@orchestra/core/git-cli"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { Config } from "@orchestra/core/config"
import { SkillV2 } from "@orchestra/core/skill"
import { SessionStore } from "@orchestra/core/session"
import { AppProcess } from "@orchestra/core/process"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { RelayWorkflowTransition } from "@orchestra/core/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "@orchestra/core/relay-workflow-evaluator"
import { RelayWorkflowCurrentStep } from "@orchestra/core/relay-workflow-currentstep"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
import { WorkflowRecordsV2 } from "../src/v2/workflow/records"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { ReviewArtifactsV2 } from "../src/v2/tools/review-artifacts"
import {
  cleanup,
  entries,
  repo,
  run,
  scratch,
  write,
  type Requirements,
  type Env,
} from "@orchestra/relay/test/arm-harness"
import { WorkflowReviewV2 } from "../src/v2/workflow/review"
import { governanceLayer, session, worktree } from "./fixture/v2-governance"

// Only fixture transport is substituted. The actual host result() executes Git against scratch, not a simulated tree.
function fixtureGit(directory: string): Pick<GitCli.Interface, "run"> {
  return {
    run: (args, opts) =>
      Effect.promise(async () => {
        const cwd = await fixtureGitCwd(directory, opts.cwd)
        const proc = Bun.spawn(
          ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.autocrlf=false", ...args],
          {
            cwd,
            env: {
              PATH: process.env.PATH ?? "/usr/bin:/bin",
              HOME: directory,
              GIT_CONFIG_NOSYSTEM: "1",
              GIT_CONFIG_GLOBAL: "/dev/null",
              GIT_OPTIONAL_LOCKS: "0",
              ...opts.env,
            },
            stdin: "ignore",
            stdout: "pipe",
            stderr: "pipe",
          },
        )
        const [out, err, exitCode] = await Promise.all([
          new Response(proc.stdout).arrayBuffer(),
          new Response(proc.stderr).arrayBuffer(),
          proc.exited,
        ])
        const stdout = Buffer.from(out),
          stderr = Buffer.from(err),
          truncated = opts.maxOutputBytes !== undefined && stdout.length > opts.maxOutputBytes
        const capped = truncated ? stdout.subarray(0, opts.maxOutputBytes) : stdout
        return { exitCode, stdout: capped, stderr, truncated, text: () => capped.toString("utf8") }
      }),
  }
}
test(
  "exact reviewed uncommitted tree refuses changed bytes at unchanged HEAD and keeps actual index intact",
  () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const directory = yield* worktree,
            cli = fixtureGit(directory)
          const git = Effect.fnUntraced(function* (...args: string[]) {
            const out = yield* cli.run(args, { cwd: directory })
            if (out.exitCode !== 0) return yield* Effect.die(new Error(out.stderr.toString()))
            return out.text().trim()
          })
          const file = path.join(directory, "src", "a.ts")
          yield* Effect.promise(async () => {
            await fs.mkdir(path.dirname(file), { recursive: true })
            await fs.writeFile(file, "export const a = 1\n")
          })
          yield* git("init", "-q", "-b", "main")
          yield* git("add", "-A")
          yield* git(
            "-c",
            "user.email=review@example.invalid",
            "-c",
            "user.name=Review",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-q",
            "-m",
            "base",
          )
          const base = yield* git("rev-parse", "HEAD"),
            index = yield* git("rev-parse", "--path-format=absolute", "--git-path", "index")
          const originalIndex = yield* Effect.promise(() => fs.readFile(index))
          const input = { worktree: directory, base, writePaths: ["src"], maxOutputBytes: 1024 * 1024 }
          yield* Effect.promise(() => fs.writeFile(file, "export const a = 2\n"))
          const a = yield* WorkflowReviewV2.result(cli, input)
          if (a.status !== "ready") return yield* Effect.die(`expected ready, got ${a.status}`)
          const expected = { tree: a.tree, sha256: a.sha256, changedPaths: a.changedPaths }
          expect(yield* WorkflowReviewV2.requireSameResult(cli, input, expected)).toMatchObject({
            status: "ready",
            tree: a.tree,
            sha256: a.sha256,
          })
          yield* Effect.promise(() => fs.writeFile(file, "export const a = 3\n"))
          expect(yield* git("rev-parse", "HEAD")).toBe(base)
          const b = yield* WorkflowReviewV2.result(cli, input)
          if (b.status !== "ready") return yield* Effect.die(`expected mutated tree ready, got ${b.status}`)
          expect(b.tree).not.toBe(a.tree)
          expect(b.sha256).not.toBe(a.sha256)
          expect(Exit.isFailure(yield* Effect.exit(WorkflowReviewV2.requireSameResult(cli, input, expected)))).toBe(
            true,
          )
          expect(
            Exit.isFailure(
              yield* Effect.exit(WorkflowReviewV2.requireSameResult(cli, input, { ...expected, tree: b.tree })),
            ),
          ).toBe(true)
          yield* Effect.promise(() => fs.writeFile(file, "export const a = 2\n"))
          expect(yield* WorkflowReviewV2.requireSameResult(cli, input, expected)).toMatchObject({
            tree: a.tree,
            sha256: a.sha256,
          })
          yield* Effect.promise(() => fs.writeFile(path.join(directory, "outside.txt"), "outside\n"))
          expect(Exit.isFailure(yield* Effect.exit(WorkflowReviewV2.requireSameResult(cli, input, expected)))).toBe(
            true,
          )
          yield* Effect.promise(() => fs.rm(path.join(directory, "outside.txt")))
          expect(yield* Effect.promise(() => fs.readFile(index))).toEqual(originalIndex)
          expect(yield* git("rev-parse", "HEAD")).toBe(base)
        }),
      ),
    ),
  30000,
)

afterAll(cleanup)
const noSpawn = makeGlobalNode({
  service: AppProcess.Service,
  layer: Layer.mock(AppProcess.Service, {
    run: () => Effect.die("unexpected native process"),
    runStream: () => Stream.die("unexpected stream"),
    spawn: () => Effect.die("unexpected spawn"),
  }),
  deps: [],
})
const key = "native-held-review-fixture"
const transition = (env: Env, input: RelayWorkflowTransition.Input) =>
  run(
    env,
    Effect.gen(function* () {
      const ports = yield* Effect.context<Requirements>()
      const evaluator: RelayWorkflowTransition.Evaluator = {
        evaluate: (plain, boundary) =>
          RelayWorkflowEvaluator.native
            .evaluate({ ...plain, binding: input.binding, settlement: input.settlement }, boundary)
            .pipe(Effect.provide(ports)),
        reconcile: (pending, checkpoint) =>
          RelayWorkflowEvaluator.native.reconcile(pending, checkpoint).pipe(Effect.provide(ports)),
      }
      return yield* RelayWorkflowTransition.transition(input).pipe(
        Effect.provideService(RelayWorkflowTransition.NativeEvaluator, evaluator),
      )
    }),
    { key },
  )
test(
  "native held tree is recorded before grading, native Lucy receipt completes SAME arm on SAME reply, stale bytes and replay are fenced",
  () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const allocated = yield* Effect.promise(scratch),
            directory = yield* Effect.promise(() => fs.realpath(allocated.work)),
            env = { ...allocated, work: directory }
          expect(path.relative(yield* Effect.promise(() => fs.realpath(allocated.dir)), directory)).toBe("work")
          const [base] = yield* Effect.promise(() => repo(env, [{ "src/a.ts": "export const a = 1\n" }]))
          const transport = fixtureGit(directory)
          const git = Effect.fnUntraced(function* (...args: string[]) {
            const r = yield* transport.run(args, { cwd: directory })
            if (r.exitCode !== 0) return yield* Effect.die(new Error(r.stderr.toString()))
            return r.text().trim()
          })
          yield* git("checkout", "-q", "-b", "work")
          yield* Effect.promise(() => write(directory, { "docs/plan.md": "# Plan\nUpdate a.\n" }))
          yield* git("add", "docs/plan.md")
          yield* git(
            "-c",
            "user.email=fixture@example.invalid",
            "-c",
            "user.name=Fixture",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-q",
            "-m",
            "plan",
          )
          const head = yield* git("rev-parse", "HEAD")
          const gitLayer = Layer.mock(GitCli.Service, {
            ...transport,
            defaultBranch: (cwd) =>
              transport
                .run(["rev-parse", "--verify", "refs/heads/main"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? { name: "main", ref: "refs/heads/main" } : undefined))),
            mergeBase: (cwd, ref, tip) =>
              transport
                .run(["merge-base", ref, tip ?? "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
          })
          yield* Effect.gen(function* () {
            const { db } = yield* Database.Service,
              events = yield* EventV2.Service,
              store = yield* SessionStore.Service,
              filesystem = yield* FSUtil.Service,
              cli = yield* GitCli.Service,
              config = yield* Config.Service,
              skills = yield* SkillV2.Service
            const services = { db, events, store, atlas: { git: cli, fs: filesystem, config, skills } }
            const authoritySessionID = yield* session({ directory, agent: "maestro" }),
              executionSessionID = yield* session({ directory, agent: "backend", parentID: authoritySessionID })
            const projectID = "global",
              workCard =
                "## Definition of Done\nUpdate a.\n## Invariants\nScope src.\n## Completeness Criteria\nAll changes.\n## Success Criteria\nTests pass.\n## Quality Standards\nTyped."
            const checks = [{ id: "spec", status: "PASS" as const, detail: "Committed plan exists" }]
            const sprint = JSON.stringify({
              gen: 1,
              retry_budget: 3,
              work_packages: [
                {
                  id: "first",
                  checklist: [
                    { id: "review", host_check: "cold-review" },
                    { id: "test", cmd: "grep -q 'a = 2' src/a.ts" },
                  ],
                },
              ],
            })
            const definition = Schema.decodeUnknownSync(RelayArm.WorkflowDefinition)({
              publication: {
                projectID,
                documentID: "doc",
                activeVersionID: "v1",
                immutableVersionBodyChecksum: "1".repeat(64),
                livePublicationChecksum: "2".repeat(64),
              },
              materialization: {
                schemaIdentifier: "RelaySprint.Sprint",
                digest: RelayWorkflowBinding.digest(Buffer.from(sprint)),
                byteLength: Buffer.byteLength(sprint),
              },
              resolvedSkills: [],
              parameters: {},
              writePaths: ["src"],
            })
            const field = { value: "Update a", source: "maestro" as const }
            const body = {
              sessionID: authoritySessionID,
              admissionMessageID: "msg_admit",
              methodVersion: "plan-v1",
              revision: "v3" as const,
              goal: field,
              acceptance: [field],
              scope: [field],
              constraints: [],
              reviewRequirement: field,
              contextRequirement: "PENDING" as const,
              assumptions: [],
              risks: [],
              status: "PROPOSED" as const,
              workflowBinding: definition,
            }
            const revisionHash = GovernanceRecordsV2.hash(body),
              planRevisionID = EventV2.ID.make(`evt_maestro_plan_revision_${revisionHash}`)
            yield* events.publish(
              MaestroEvent.PlanRevision.RecordedV3,
              { ...body, id: planRevisionID, revisionHash, createdAt: 1 },
              { id: planRevisionID },
            )
            const contextRecordID = EventV2.ID.make("evt_fixture_context"),
              contextHash = GovernanceRecordsV2.hash({ head, planRevisionID, directory })
            yield* events.publish(
              MaestroEvent.Context.Recorded,
              {
                id: contextRecordID,
                sessionID: authoritySessionID,
                planRevisionID,
                projectID,
                directory,
                mode: "UNGROUNDED",
                branch: "work",
                headSHA: head,
                changedPaths: [],
                currentEvidenceIdentityHash: contextHash,
                contextHash,
                status: "CURRENT",
                createdAt: 1,
              },
              { id: contextRecordID },
            )
            const validation = yield* MaestroReviewRecords.recordValidation(services, {
              sessionID: authoritySessionID,
              planRevisionID,
              contextRecordID,
              contextHash,
              projectID,
              workCardID: "fixture-card",
              workCard,
              routedMemberID: "backend",
              validatorVersion: "validator-v1",
              checks,
            })
            expect("reviewBaseSHA" in validation && validation.reviewBaseSHA).toBe(base)
            const artifact = yield* ReviewArtifactsV2.planArtifact(cli, directory, base, head)
            const plan = yield* MaestroReviewRecords.recordReview(services, {
              sessionID: authoritySessionID,
              validationRecordID: validation.id,
              workCard,
              reviewMethodVersion: "review-v1",
              stage: "plan",
              verdict: "APPROVE",
              findings: [],
              checks,
              artifact: {
                baseSHA: artifact.baseSHA,
                headSHA: artifact.headSHA,
                worktree: directory,
                changedPaths: artifact.changedPaths,
                sha256: artifact.sha256,
              },
            })
            const binding = Schema.decodeUnknownSync(RelayArm.WorkflowBinding)({
                definition,
                planRevisionID,
                executionSessionID,
                authoritySessionID,
                logicalTaskID: "fixture-task",
              }),
              settlement = Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({
                assistantMessageID: "msg_held_reply",
                expected: { position: "first", attempt: 0, ledgerSeq: -1 },
              }),
              token = "tok"
            yield* Effect.promise(() =>
              write(env.arm, {
                "sprint.json": sprint,
                "meta.json": JSON.stringify({
                  workdir: directory,
                  workflow: binding,
                  project_id: projectID,
                  session_id: executionSessionID,
                }),
                position: "first",
                counter: "0\n",
                state: "active",
                agent_id: executionSessionID,
              }),
            )
            const placed = {
                sessionID: authoritySessionID,
                projectID,
                planID: planRevisionID,
                taskID: executionSessionID,
                directory,
                worktree: directory,
              },
              reviewServices = { db, git: cli, fs: filesystem }
            yield* Effect.promise(() => write(directory, { "src/a.ts": "export const a = 2\n" }))
            const pending = yield* WorkflowSettlementV2.inspectColdReview(reviewServices, placed)
            if (pending.status !== "required") return yield* Effect.die("expected review-required candidate")
            expect(pending.candidate.planReviewID).toBe(plan.id)
            expect(
              Exit.isFailure(yield* Effect.exit(WorkflowSettlementV2.requireReviewedHold(pending, pending.candidate))),
            ).toBe(true)
            const holdInput = { executionSessionID, token, settlement, candidate: pending.candidate }
            const held = yield* Effect.result(
              WorkflowSettlementV2.settle({
                checklist: [{ host_check: "cold-review" }],
                coldReview: WorkflowSettlementV2.requireApprovedReview(pending),
                held: WorkflowRecordsV2.recordReviewHeld({ db, events }, holdInput),
                graded: Effect.succeed(undefined),
                transition: Effect.die("must not grade before review"),
              }),
            )
            expect(
              held._tag === "Failure" && held.failure instanceof RelayWorkflowBinding.Held && held.failure.reason,
            ).toBe("WORKFLOW_CODE_REVIEW_REQUIRED")
            yield* WorkflowRecordsV2.recordReviewHeld({ db, events }, holdInput)
            expect(yield* WorkflowRecordsV2.reviewHolds(db, executionSessionID)).toHaveLength(1)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  WorkflowRecordsV2.recordReviewHeld(
                    { db, events },
                    { ...holdInput, candidate: { ...pending.candidate, sha256: "9".repeat(64) } },
                  ),
                ),
              ),
            ).toBe(true)
            expect(yield* Effect.promise(() => entries(env))).toEqual([])
            const code = yield* MaestroReviewRecords.recordReview(services, {
              sessionID: authoritySessionID,
              validationRecordID: validation.id,
              workCard,
              reviewMethodVersion: "review-v1",
              stage: "code",
              verdict: "APPROVE",
              findings: [],
              checks,
              artifact: {
                baseSHA: head,
                headSHA: pending.candidate.tree,
                worktree: directory,
                changedPaths: pending.candidate.changedPaths,
                sha256: pending.candidate.sha256,
              },
            })
            const resolved = yield* WorkflowSettlementV2.requireReviewedHold(
              yield* WorkflowSettlementV2.inspectColdReview(reviewServices, placed),
              pending.candidate,
            )
            expect(String(resolved.codeReviewID)).toBe(String(code.id))
            const approved = yield* WorkflowSettlementV2.coldReviewEvidence(reviewServices, placed)
            expect(approved).toMatchObject({
              kind: "code-reviewed",
              codeReviewID: code.id,
              tree: pending.candidate.tree,
            })
            const holdID = WorkflowRecordsV2.reviewHoldID(holdInput)
            const exact = WorkflowSettlementV2.assertCurrentColdReview(reviewServices, placed, approved).pipe(
              Effect.mapError((error) =>
                error instanceof RelayWorkflowBinding.Held
                  ? error
                  : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" }),
              ),
            )
            const input: RelayWorkflowTransition.Input = {
              token,
              binding,
              settlement,
              revalidate: () => Effect.asVoid(exact),
              hostChecks: new Map([
                [
                  "cold-review",
                  WorkflowSettlementV2.adapt(
                    exact.pipe(Effect.as({ status: "pass" as const, exitCode: 0 })),
                    placed,
                    code.id,
                  ),
                ],
              ]),
            }
            yield* Effect.promise(() => write(directory, { "src/a.ts": "export const a = 3\n" }))
            expect(yield* git("rev-parse", "HEAD")).toBe(head)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  Effect.flatMap(WorkflowSettlementV2.inspectColdReview(reviewServices, placed), (inspection) =>
                    WorkflowSettlementV2.requireReviewedHold(inspection, pending.candidate),
                  ),
                ),
              ),
            ).toBe(true)
            expect(
              Exit.isFailure(
                yield* Effect.exit(Effect.tryPromise({ try: () => transition(env, input), catch: () => "stale" })),
              ),
            ).toBe(true)
            expect(yield* Effect.promise(() => entries(env))).toEqual([])
            yield* Effect.promise(() => write(directory, { "src/a.ts": "export const a = 2\n" }))
            const done = yield* Effect.promise(() => transition(env, input))
            expect(done.outcome).toBe("complete")
            expect(done.capture?.results.find((r) => r.name === "review")?.provenance.eventID).toBe(code.id)
            yield* WorkflowSettlementV2.requireReviewCapture(done, ["review"], {
              codeReviewID: code.id,
              verdict: "APPROVE",
              candidate: pending.candidate,
            })
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  WorkflowSettlementV2.requireReviewCapture(done, ["review"], {
                    codeReviewID: "evt_wrong_review",
                    verdict: "APPROVE",
                    candidate: pending.candidate,
                  }),
                ),
              ),
            ).toBe(true)
            const ledger = yield* Effect.promise(() => entries(env)),
              anchor = String(ledger.at(-1)?.h)
            expect(ledger.filter((row) => row.event === "workflow-disposition")).toHaveLength(1)
            expect(ledger.some((row) => row.event_id === code.id)).toBe(true)
            expect(yield* Effect.promise(() => transition(env, input))).toEqual(done)
            expect(yield* Effect.promise(() => entries(env))).toEqual(ledger)
            const receipt = yield* Effect.promise(() =>
              run(
                env,
                RelayWorkflowEvaluator.completedReceipt({ token, binding, settlement, anchor, worktree: directory }),
                { key },
              ),
            )
            expect(receipt.evaluation.outcome).toBe("complete")
            for (const verdict of ["FIX_FIRST", "REJECT"] as const) {
              const repairEnv = yield* Effect.promise(scratch),
                worker = yield* session({ directory, agent: "backend", parentID: authoritySessionID })
              const bound = { ...binding, executionSessionID: worker, logicalTaskID: `fixture-${verdict}` }
              const original = Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({
                assistantMessageID: `msg_${verdict.toLowerCase()}`,
                expected: { position: "first", attempt: 0, ledgerSeq: -1 },
              })
              const placement = { ...placed, taskID: worker }
              yield* Effect.promise(() =>
                write(directory, { "src/a.ts": `export const a = 2\n// ${verdict} fixture defect\n` }),
              )
              const missing = yield* WorkflowSettlementV2.inspectColdReview(reviewServices, placement)
              if (missing.status !== "required") return yield* Effect.die("expected new unreviewed candidate")
              yield* Effect.promise(() =>
                write(repairEnv.arm, {
                  "sprint.json": sprint,
                  "meta.json": JSON.stringify({
                    workdir: directory,
                    workflow: bound,
                    project_id: projectID,
                    session_id: worker,
                  }),
                  position: "first",
                  counter: "0\n",
                  state: "active",
                  agent_id: worker,
                }),
              )
              const heldInput = {
                executionSessionID: worker,
                token,
                settlement: original,
                candidate: missing.candidate,
              }
              yield* WorkflowRecordsV2.recordReviewHeld({ db, events }, heldInput)
              const rejected = yield* MaestroReviewRecords.recordReview(services, {
                sessionID: authoritySessionID,
                validationRecordID: validation.id,
                workCard,
                reviewMethodVersion: "review-v1",
                stage: "code",
                verdict,
                findings: [{ path: "src/a.ts", line: 2, message: "Fixture defect" }],
                checks,
                artifact: {
                  baseSHA: head,
                  headSHA: missing.candidate.tree,
                  worktree: directory,
                  changedPaths: missing.candidate.changedPaths,
                  sha256: missing.candidate.sha256,
                },
              })
              const negative = yield* WorkflowSettlementV2.inspectColdReview(reviewServices, placement)
              expect(negative).toMatchObject({
                status: "reviewed",
                codeReviewID: rejected.id,
                verdict,
                candidate: { tree: missing.candidate.tree, sha256: missing.candidate.sha256 },
              })
              const refusal = yield* Effect.result(WorkflowSettlementV2.coldReviewEvidence(reviewServices, placement))
              expect(refusal._tag === "Failure" && refusal.failure.reason).toBe("WORKFLOW_CODE_REVIEW_NOT_APPROVED")
              expect(refusal._tag === "Failure" && refusal.failure.receiptID).toBe(rejected.id)
              const row = yield* db
                .select()
                .from(EventV2.EventTable)
                .where(eq(EventV2.EventTable.id, EventV2.ID.make(rejected.id)))
                .get()
                .pipe(Effect.orDie)
              if (!row) return yield* Effect.die("missing emitted receipt")
              const originalData = Schema.decodeUnknownSync(MaestroEvent.Review.ReceivedV2.data)(row.data)
              yield* db
                .update(EventV2.EventTable)
                .set({ data: { ...originalData, artifact: { ...originalData.artifact, sha256: "0".repeat(64) } } })
                .where(eq(EventV2.EventTable.id, EventV2.ID.make(rejected.id)))
                .run()
                .pipe(Effect.orDie)
              const stale = yield* Effect.result(WorkflowSettlementV2.inspectColdReview(reviewServices, placement))
              expect(stale._tag === "Failure" && stale.failure.reason).toBe("WORKFLOW_COLD_REVIEW_STALE")
              expect(stale._tag === "Failure" && stale.failure.receiptID).toBeUndefined()
              yield* WorkflowSettlementV2.gradeReviewedHold({
                coldReview: WorkflowSettlementV2.coldReviewEvidence(reviewServices, placement),
                verdict: () => Effect.die("stale receipt must not select verdict"),
                settle: Effect.die("stale receipt must not grade"),
                next: Effect.die("stale receipt must not move"),
                record: () => Effect.die("stale receipt must not record findings"),
              })
              yield* db
                .update(EventV2.EventTable)
                .set({ data: row.data })
                .where(eq(EventV2.EventTable.id, EventV2.ID.make(rejected.id)))
                .run()
                .pipe(Effect.orDie)
              const reviewed = yield* Effect.result(
                WorkflowSettlementV2.requireReviewedHold(
                  yield* WorkflowSettlementV2.inspectColdReview(reviewServices, placement),
                  missing.candidate,
                ),
              )
              if (verdict === "REJECT") {
                expect(reviewed._tag === "Failure" && reviewed.failure.reason).toBe("WORKFLOW_CODE_REVIEW_REJECTED")
                expect(yield* Effect.promise(() => entries(repairEnv))).toEqual([])
                continue
              }
              if (reviewed._tag !== "Success") return yield* Effect.die("valid FIX_FIRST should be resolved")
              const exactNegative = WorkflowSettlementV2.inspectColdReview(reviewServices, placement).pipe(
                Effect.flatMap((current) =>
                  isDeepStrictEqual(current, reviewed.success)
                    ? Effect.succeed(reviewed.success)
                    : Effect.fail(new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" })),
                ),
                Effect.mapError((error) =>
                  error instanceof RelayWorkflowBinding.Held
                    ? error
                    : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_COLD_REVIEW_STALE" }),
                ),
              )
              const repairInput: RelayWorkflowTransition.Input = {
                token,
                binding: bound,
                settlement: original,
                revalidate: () => Effect.asVoid(exactNegative),
                hostChecks: new Map([
                  [
                    "cold-review",
                    WorkflowSettlementV2.adapt(
                      exactNegative.pipe(Effect.as({ status: "fail" as const, exitCode: 1 })),
                      placement,
                      rejected.id,
                    ),
                  ],
                ]),
              }
              const failed = yield* Effect.promise(() => transition(repairEnv, repairInput))
              expect(failed.outcome).toBe("gate-fail")
              yield* WorkflowSettlementV2.requireReviewCapture(failed, ["review"], {
                codeReviewID: rejected.id,
                verdict: "FIX_FIRST",
                candidate: missing.candidate,
              })
              expect(failed.capture?.results).toContainEqual(
                expect.objectContaining({
                  name: "review",
                  status: "fail",
                  provenance: expect.objectContaining({ eventID: rejected.id }),
                }),
              )
              const next = yield* Effect.promise(() =>
                run(repairEnv, RelayWorkflowCurrentStep.read(token, bound), { key }),
              )
              expect(next.attempt).toBe(1)
              const graded = {
                executionSessionID: worker,
                token,
                reviewID: rejected.id,
                assistantMessageID: original.assistantMessageID,
                expected: { position: next.position, attempt: next.attempt, ledgerSeq: next.ledgerSeq },
              }
              yield* WorkflowRecordsV2.recordReviewFindings({ db, events }, graded)
              const saved = yield* Effect.promise(() => entries(repairEnv))
              expect(yield* Effect.promise(() => transition(repairEnv, repairInput))).toEqual(failed)
              yield* WorkflowRecordsV2.recordReviewFindings({ db, events }, graded)
              expect(yield* Effect.promise(() => entries(repairEnv))).toEqual(saved)
              expect(yield* WorkflowRecordsV2.findingsRecords(db, worker)).toHaveLength(1)
            }
          }).pipe(
            Effect.provide(
              Layer.mergeAll(
                governanceLayer(directory, undefined, [], [[AppProcess.node, noSpawn]]),
                gitLayer,
                Layer.mock(Config.Service, { entries: () => Effect.succeed([]) }),
                Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) }),
              ),
            ),
          )
        }),
      ),
    ),
  120000,
)
