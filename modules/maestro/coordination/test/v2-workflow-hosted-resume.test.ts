import { expect, test } from "bun:test"
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto"
import { cp, mkdir, readdir, readFile, realpath, rename, rm, stat, unlink, utimes, writeFile } from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { eq } from "drizzle-orm"
import { Cause, Context, DateTime, Effect, Exit, Layer, Option, Schema, Stream, Tracer } from "effect"
import { LLMClient, LLMEvent, ToolFailure } from "@orchestra/llm"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { JudgeConfig } from "@orchestra/relay/judge/config"
import { LedgerRead } from "@orchestra/relay/ledger/read"
import { AgentV2 } from "@orchestra/core/agent"
import { BoardProjectTable } from "@orchestra/core/board/sql"
import { Catalog } from "@orchestra/core/catalog"
import { Config } from "@orchestra/core/config"
import { ConfigCompaction } from "@orchestra/core/config/compaction"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionV2 } from "@orchestra/core/permission"
import { AppProcess } from "@orchestra/core/process"
import { ProviderV2 } from "@orchestra/core/provider"
import { ReferenceGuidance } from "@orchestra/core/reference/guidance"
import { Relay } from "@orchestra/core/relay"
import { RelayJudge } from "../../../../packages/core/src/relay-judge"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionStore, SessionV2 } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionExecutionLocal } from "@orchestra/core/session/execution/local"
import { SessionMessage } from "@orchestra/core/session/message"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionInputTable } from "@orchestra/core/session/sql"
import { SkillV2 } from "@orchestra/core/skill"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { Snapshot } from "@orchestra/core/snapshot"
import { SystemContext, SystemContextRegistry } from "@orchestra/core/system-context"
import { TaskTool } from "@orchestra/core/tool/task"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { settleTool } from "@orchestra/core/test/lib/tool"
import { systemContextLayer } from "@orchestra/core/test/session-runner-harness"
import { Board } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayAuthoring } from "@orchestra/schema/relay-authoring"
import { GovernanceDispatchV2 } from "../src/v2/governance/dispatch"
import { GovernanceInputV2 } from "../src/v2/governance/input"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroToolGate } from "../src/v2/tools/gate"
import { HostedPlanProof } from "../src/v2/tools/hosted-plan-proof"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { MaestroWorkflowHostV2 } from "../src/v2/workflow/host"
import { WorkflowReceiptCustody } from "../src/v2/workflow/receipt-custody"
import { WorkflowRecordsV2 } from "../src/v2/workflow/records"
import { WorkflowRelayV2 } from "../src/v2/workflow/relay"
import { WorkflowReviewV2 } from "../src/v2/workflow/review"
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
import { installHostedGuard, publishedGuardCommand } from "./fixture/hosted-guard"
import { publishedJudge, publishedTypecheckCommand } from "./fixture/hosted-judge"
import { fixturePrepareSource, publishedPrepareCases, publishedPrepareCommand } from "./fixture/hosted-prepare"
import { workCard } from "./fixture/lucy-governed-data"
import { authoredSkills, repo } from "./fixture/lucy-pr-entry"
import { qualifiedCodeRound } from "./fixture/qualified-code-round"
import { SolWorkflowCatalog } from "./fixture/verify-sol-workflow-catalog"
import { worktree } from "./fixture/v2-governance"

const actionsRun = process.env.GITHUB_RUN_ID
const actionsJob = process.env.ORCHESTRA_REVIEW_CI_JOB_ID
const actionsAttempt = process.env.GITHUB_RUN_ATTEMPT
// The dedicated native Actions job supplies its numeric API job ID. Generic Linux test:ci snapshots do not.
const actionsLinux = process.platform === "linux" && process.env.GITHUB_ACTIONS === "true" &&
  process.env.CI === "true" && process.env.RUNNER_OS === "Linux" &&
  [actionsRun, actionsJob, actionsAttempt].every((value) => value !== undefined && /^[1-9][0-9]*$/.test(value))
const dispatchedPrompt = "Run the fixture change."
const workerReply = "Completed the controlled workflow turn."
const typecheckCommand = "cd packages/tui && bun typecheck"
const guardCommand = 'git diff --check "${SOL_GUARD_BASE:?}" --'
const judgeCriterion = "The candidate meets the authored quality bar."
const publishedTerminalControls = ["tui-typecheck", "repo-guards", "diagnostic-regression-judge", "package-verification", "cold-review"]
const model = ModelV2.Ref.make({ providerID: ProviderV2.ID.make("workflow-fixture"), id: ModelV2.ID.make("fixture") })
const backend = AgentV2.ID.make("backend")

type ChallengeIsolation = {
  readonly key: { publicKey: KeyObject; privateKey: KeyObject }
  first?: { childID: string; tree: string; head: string; challenge: string; digest: string; envelope: Uint8Array }
}

// The fixture seeds the authorized boundary, then runs the real Task tool, Session runner, arm, hosted proof reader,
// and package verifier. It does not use a real account, customer repository, or approval.
const fixture = Effect.fn("HostedResumeFixture")(function* (
  root: string,
  mode: "resume" | "guard-failure" | "typecheck-failure" | "competing" | "c-withdrawn" | "approval-withdrawn" | "c-replaced" |
    "pinned-guard" | "guard-bootstrap" | "challenge-isolation" | "retained-report-withdrawn" | "junit-withdrawn" |
    "code-review" | "code-review-competing" | "published-graph" = "resume",
  isolation?: ChallengeIsolation,
  boundaryControl?: "git-order" | "prepare-fail" | "prepare-pass" | "prepare-replace-c" | "prepare-withdraw-junit" |
    "withdraw-publication" | "publication-writer-busy" | "raw-source-before-hold" | "raw-test-before-hold" |
    "raw-source-before-judge" | "raw-test-before-judge",
) {
  const directory = path.join(root, "repo")
  const receipts = path.join(root, "receipts")
  const nativeCodeReview = mode === "code-review" || mode === "code-review-competing"
  const publishedGraph = mode === "published-graph"
  const withdrawPublication = boundaryControl === "withdraw-publication"
  const busyPublication = boundaryControl === "publication-writer-busy"
  const replaceAfterPrepare = boundaryControl === "prepare-replace-c"
  const withdrawAfterPrepare = boundaryControl === "prepare-withdraw-junit"
  const judgeHoldsAfterPrepare = replaceAfterPrepare || withdrawAfterPrepare
  const prepare = publishedGraph || boundaryControl === "prepare-fail" || boundaryControl === "prepare-pass" || judgeHoldsAfterPrepare
  const usePublishedGuard = mode === "pinned-guard" || mode === "guard-bootstrap" || prepare
  const scopedJudge = mode === "pinned-guard" || publishedGraph
  const useTuiPaths = scopedJudge || prepare
  const candidateFile = useTuiPaths ? publishedJudge.context[1] : "candidate.test.ts"
  const companionFile = useTuiPaths ? publishedJudge.context[0] : "companion.ts"
  const writePaths = useTuiPaths ? [companionFile, candidateFile] : [candidateFile, companionFile]
  const rawAliasBeforeHold = boundaryControl === "raw-source-before-hold" ? companionFile
    : boundaryControl === "raw-test-before-hold" ? candidateFile : undefined
  const rawAliasAfterGuard = boundaryControl === "raw-source-before-judge" ? companionFile
    : boundaryControl === "raw-test-before-judge" ? candidateFile : undefined
  const testCases = (prepare ? publishedPrepareCases : ["first case", "second case"]).map((name) => ({ file: candidateFile, name }))
  const fixtureTest = prepare ? yield* Effect.promise(() => Bun.file(path.join(import.meta.dir, "fixture/hosted-prepare.error-test.txt")).text()) : ""
  const prepareExits: number[] = []
  const key = isolation?.key ?? generateKeyPairSync("ed25519")
  yield* Effect.promise(() => Promise.all([mkdir(directory), mkdir(receipts)]))
  const env = {
    ORCHESTRA_REVIEW_CI_DIRECTORY: receipts,
    ORCHESTRA_REVIEW_CI_REQUIRED: "1",
    ORCHESTRA_REVIEW_CI_WORKTREE: directory,
    ORCHESTRA_REVIEW_CI_PUBLIC_KEY: key.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE: "/dev/null",
    ORCHESTRA_REVIEW_CI_GUARD_BASE: "",
    ORCHESTRA_REVIEW_CI_REPOSITORY: process.env.ORCHESTRA_REVIEW_CI_REPOSITORY ?? "",
    ...(isolation ? { GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" } : {}),
  }
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      const previous = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]))
      Object.assign(process.env, env)
      return previous
    }),
    (previous) => Effect.sync(() => {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete process.env[name]
          continue
        }
        process.env[name] = value
      }
    }),
  )
  const fixtureRepo = yield* repo(directory).pipe(Effect.provide(AppNodeBuilder.build(GitCli.node)))
  const calls = {
    provider: 0, taskAuthorization: 0, package: [] as string[], judges: [] as string[],
    transition: 0, reply: undefined as string | undefined,
  }
  const publishedGuardResults: Array<{ readonly exitCode: number; readonly stdout: string }> = []
  const commandResults: Array<{ readonly item: string; readonly exitCode: number }> = []
  const terminalOrder: string[] = []
  const terminalHostChecks: Array<{ request: RelayArm.HostCheckInput; result: RelayArm.HostCheckResult }> = []
  const providerCalls: Parameters<JudgeConfig.NativeCall>[0][] = []
  const judgeEvidence: {
    readHead?: Effect.Effect<string>
    unavailable?: "worktree" | "diff"
    observed?: {
      readonly head: string
      readonly worktree: JudgeConfig.WorktreeEvidence
      readonly files: readonly JudgeConfig.File[]
      readonly diff: string
      readonly commands: readonly { readonly item: string; readonly exitCode: number }[]
    }
  } = {}
  const admission: { bind?: TaskGovernance.Interface["admit"] } = {}
  const eventControl: { beforeCommitBoundary?: Effect.Effect<void> } = {}
  const providerControl: { beforeReply?: Effect.Effect<void> } = {}
  const gitControl: { afterRun?: (args: string[]) => Effect.Effect<void> } = {}
  const packageControl: { onAuthorize?: Effect.Effect<void> } = {}
  const processControl: { afterGuard?: Effect.Effect<void>; afterPrepareRerun?: Effect.Effect<void> } = {}
  const judgePublicationControl: { atProvider?: Effect.Effect<void>; tracer?: Tracer.Tracer } = {}
  const relayControl: { interruptBeforePending: boolean; beforeTerminal?: Effect.Effect<void> } = { interruptBeforePending: false }
  const judgeBoundaryErrors: unknown[] = []
  const writeCandidate = (suffix: string, value = "1", trailingSpace = "") => Effect.promise(() => Promise.all([
    writeFile(path.join(directory, candidateFile), prepare
      ? suffix === "// worker change" ? fixtureTest : fixtureTest + suffix + "\n"
      : [
          'import { expect, test } from "bun:test"',
          ...testCases.map((item) => `test(${JSON.stringify(item.name)}, () => expect(true).toBe(true))`),
          suffix,
        ].join("\n")),
    writeFile(path.join(directory, companionFile), prepare
      ? fixturePrepareSource + "\n" + suffix + "\n"
      : `export const candidate: number = ${value}\n${suffix}${trailingSpace}\n`),
  ]))
  const provider: ExecutionHost.Interface = {
    id: "claude-code",
    stateKey: "hosted-workflow-fixture",
    describeModel: () => Effect.succeed({ status: "ready" }),
    stream: () => Stream.unwrap(Effect.gen(function* () {
      calls.provider++
      // The exact publication first injects the contract. Only the following prepare turn writes the synthetic overlay.
      if (!publishedGraph || calls.provider === 2)
        yield* writeCandidate("// worker change", mode === "typecheck-failure" ? '"wrong type"' : "2",
          mode === "guard-failure" ? " " : "")
      if (providerControl.beforeReply) yield* providerControl.beforeReply
      return Stream.make(
        LLMEvent.stepStart({ index: 0 }),
        LLMEvent.textStart({ id: "reply" }),
        LLMEvent.textDelta({ id: "reply", text: workerReply }),
        LLMEvent.textEnd({ id: "reply" }),
        LLMEvent.stepFinish({ index: 0, reason: "stop" }),
      )
    })),
  }
  const relayLayer = Relay.node.implementation
  if (!Layer.isLayer(relayLayer)) return yield* Effect.die("Relay implementation is not a layer")
  const relayObserved = relayLayer.pipe(Layer.flatMap((context) => {
    const relay = Context.getUnsafe(context, Relay.Service)
    return Layer.succeed(Relay.Service, Relay.Service.of({
      ...relay,
      transition: (input) => Effect.gen(function* () {
        if (relayControl.interruptBeforePending)
          return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_FIXTURE_INTERRUPTED_BEFORE_RELAY" })
        calls.transition++
        const boundary = input.withBlockingJudge
        if (scopedJudge && (!publishedGraph || relayControl.beforeTerminal)) {
          if (!input.hostChecks || !relayControl.beforeTerminal)
            return yield* Effect.die("Expected the native hosted terminal controls")
          yield* relayControl.beforeTerminal
          const hostChecks = new Map([...input.hostChecks].map(([name, check]) => [
            name, (request: RelayArm.HostCheckInput) => Effect.suspend(() => {
              terminalOrder.push(`${request.check.id}:start`)
              return check(request)
            }).pipe(Effect.tap((result) => Effect.sync(() => {
              terminalOrder.push(`${request.check.id}:${result.status}`)
              terminalHostChecks.push({ request, result })
            }))),
          ] as const))
          const tracer = judgePublicationControl.tracer
          if (boundary && (withdrawPublication || busyPublication || rawAliasAfterGuard || tracer))
            return yield* relay.transition({ ...input, hostChecks, withBlockingJudge: (judge) => {
              const observed = boundary(judge).pipe(
                Effect.tapError((error) => Effect.sync(() => { judgeBoundaryErrors.push(error) })),
              )
              return tracer ? observed.pipe(Effect.withTracer(tracer)) : observed
            } })
          return yield* relay.transition({ ...input, hostChecks })
        }
        if ((mode === "c-replaced" || prepare) && boundary)
          return yield* relay.transition({ ...input, withBlockingJudge: (judge) => Effect.suspend(() => {
            if (prepare) terminalOrder.push("judge:boundary")
            return boundary(judge)
          }).pipe(
            Effect.tapError((error) => Effect.sync(() => { judgeBoundaryErrors.push(error) })),
          ) })
        return yield* relay.transition(input)
      }),
    }))
  }))
  const processLayer = AppProcess.node.implementation
  if (!Layer.isLayer(processLayer)) return yield* Effect.die("AppProcess implementation is not a layer")
  const processObserved = processLayer.pipe(Layer.flatMap((context) => {
    const processes = Context.getUnsafe(context, AppProcess.Service)
    return Layer.succeed(AppProcess.Service, AppProcess.Service.of({
      ...processes,
      run: (command, options) => {
        const actual = processes.run(command, options)
        const prepareCommand = command._tag === "StandardCommand" && command.args.includes(publishedPrepareCommand)
        const tracePrepareRerun = publishedGraph && prepareCommand && prepareExits.length === 1
        const terminal = (prepare || scopedJudge) && command._tag === "StandardCommand"
          ? command.args.includes(publishedTypecheckCommand) ? "tui-typecheck"
            : command.args.includes(publishedGuardCommand) ? "repo-guards" : undefined
          : undefined
        const file = path.join(directory, candidateFile)
        const run = prepareCommand && boundaryControl === "prepare-fail" && prepareExits.length === 1
          ? Effect.promise(() => writeFile(file, fixtureTest + "// changed only during prepare rerun\n")).pipe(
              Effect.andThen(actual),
              Effect.ensuring(Effect.promise(() => writeFile(file, fixtureTest))),
            )
          : actual
        return Effect.suspend(() => {
          if (tracePrepareRerun) terminalOrder.push("prepare-rerun:start")
          if (terminal) terminalOrder.push(`${terminal}:start`)
          return run
        }).pipe(Effect.tap((result) => {
          if (terminal) terminalOrder.push(`${terminal}:exit:${result.exitCode}`)
          if (prepareCommand) {
            prepareExits.push(result.exitCode)
            if (prepareExits.length === 2) expect(terminalOrder).toEqual(
              publishedGraph ? ["durable-package-proof", "prepare-rerun:start"] : [],
            )
            if (tracePrepareRerun) terminalOrder.push(`prepare-rerun:exit:${result.exitCode}`)
            if (prepareExits.length === 2 && processControl.afterPrepareRerun) {
              expect(result.exitCode).toBe(0)
              return processControl.afterPrepareRerun
            }
          }
          if (scopedJudge && result.command.includes(publishedTypecheckCommand))
            commandResults.push({ item: "tui-typecheck", exitCode: result.exitCode })
          if (scopedJudge && result.command.includes(publishedGuardCommand))
            commandResults.push({ item: "repo-guards", exitCode: result.exitCode })
          if (usePublishedGuard && result.command.includes(publishedGuardCommand))
            publishedGuardResults.push({ exitCode: result.exitCode, stdout: result.stdout.toString("utf8") })
          if (!processControl.afterGuard ||
              !result.command.includes(usePublishedGuard ? publishedGuardCommand : guardCommand)) return Effect.void
          expect(result.exitCode).toBe(0)
          // Change authority after the real guard has passed and before its result returns to Relay.
          return processControl.afterGuard
        }))
      },
    }))
  }))
  const gitLayer = GitCli.node.implementation
  if (!Layer.isLayer(gitLayer)) return yield* Effect.die("Git implementation is not a layer")
  const gitObserved = gitLayer.pipe(Layer.flatMap((context) => {
    const git = Context.getUnsafe(context, GitCli.Service)
    return Layer.succeed(GitCli.Service, GitCli.Service.of({
      ...git,
      run: (args, options) => git.run(args, options).pipe(Effect.tap(() => gitControl.afterRun?.(args) ?? Effect.void)),
    }))
  }))
  const eventLayer = EventV2.node.implementation
  if (!Layer.isLayer(eventLayer)) return yield* Effect.die("Event implementation is not a layer")
  const eventsObserved = eventLayer.pipe(Layer.flatMap((context) => {
    const events = Context.getUnsafe(context, EventV2.Service)
    return Layer.succeed(EventV2.Service, EventV2.Service.of({
      ...events,
      transact: (effect, boundary) => Effect.suspend(() => {
        const before = boundary ? eventControl.beforeCommitBoundary : undefined
        return (before ?? Effect.void).pipe(Effect.andThen(events.transact(effect, boundary)))
      }),
    }))
  }))
  const nativeJudgeSettings = { ...JudgeConfig.defaults, backend: "orchestra" as const, model: "openai/gpt-6.2-sol@xhigh" }
  const nativeJudgeLayer = JudgeConfig.layer(nativeJudgeSettings, {
    read: (evidence) => RelayJudge.readEvidence(directory, evidence),
    call: (request) => Effect.gen(function* () {
      providerCalls.push(request)
      if (judgePublicationControl.atProvider) yield* judgePublicationControl.atProvider
      return { verdict: "pass", reason: "Fixture provider accepted the exact ballot." } as const
    }),
  })
  const graph = AppNodeBuilder.build(LayerNode.group([
    Database.node, EventV2.node, SessionStore.node, LocationServiceMap.node, GitCli.node, FSUtil.node, AppProcess.node,
    SessionV2.node, SessionExecution.node, MaestroWorkflowHostV2.node,
  ]), [
    [Database.node, Database.layerFromPath(path.join(root, "session.sqlite"))],
    [EventV2.node, { ...EventV2.node, implementation: eventsObserved }],
    [SessionExecution.node, SessionExecutionLocal.node],
    [Relay.node, { ...Relay.node, implementation: relayObserved }],
    [AppProcess.node, { ...AppProcess.node, implementation: processObserved }],
    [RelayJudge.node, Layer.effect(RelayJudge.Service, Effect.gen(function* () {
      const native = yield* JudgeConfig.Service
      return RelayJudge.Service.of({
        config: scopedJudge ? nativeJudgeSettings : JudgeConfig.defaults,
        service: {
          requiresWorktreeEvidence: mode === "c-withdrawn" || scopedJudge,
          judge: (input) => Effect.gen(function* () {
            if (prepare || scopedJudge) terminalOrder.push("judge:invoke")
            if (scopedJudge) {
              const custody = yield* Effect.exit(WorkflowReceiptCustody.hold(directory, Effect.void))
              if (Exit.isSuccess(custody)) return yield* Effect.die("Expected custody over the judge invocation")
              expect(Cause.squash(custody.cause)).toMatchObject({ reason: "WORKFLOW_HOSTED_CUSTODY_BUSY" })
              if (!input.worktree?.gitDiff || !judgeEvidence.readHead)
                return yield* Effect.die("The blocking judge requires the assembled worktree diff and HEAD")
              const evidence = yield* RelayJudge.readEvidence(directory, input.worktree).pipe(Effect.orDie)
              const diff = yield* input.worktree.gitDiff
              if (Option.isNone(diff)) return yield* Effect.die("The assembled worktree diff is unavailable")
              judgeEvidence.observed = {
                head: yield* judgeEvidence.readHead, worktree: input.worktree, files: evidence.files,
                diff: diff.value, commands: [...commandResults],
              }

              const denied = yield* native.judge({
                ...input,
                worktree: {
                  ...input.worktree,
                  paths: input.worktree.paths.map((file) =>
                    file === publishedJudge.context[2] ? file + ".missing" : file),
                },
              })
              expect(denied).toMatchObject({ verdict: "fail", available: false, reason: expect.stringContaining("worktree evidence is missing") })
              expect(providerCalls).toHaveLength(0)
              calls.judges.push(input.criterion)
              return yield* native.judge(input).pipe(
                Effect.tap((answer) => Effect.sync(() => { terminalOrder.push(`judge:${answer.verdict}`) })),
              )
            }
            calls.judges.push(input.criterion)
            const answer: JudgeConfig.Response = { verdict: "pass", backend: "stub", reason: "fixture passed", available: true }
            return answer
          }),
        },
      })
    }).pipe(Effect.provide(nativeJudgeLayer)))],
    [ExecutionHost.node, Layer.succeed(ExecutionHost.Service, ExecutionHost.of([provider]))],
    [GitCli.node, { ...GitCli.node, implementation: gitObserved }],
    [LayerNodePlatform.llmClient, Layer.succeed(LLMClient.Service, LLMClient.Service.of({
      prepare: () => Effect.die("Unexpected LLM preparation"),
      generate: () => Effect.die("Unexpected LLM generation"),
      stream: () => Stream.die("Expected the controlled execution host"),
    }))],
    [SessionRunnerModel.node, SessionRunnerModel.layerWith(() => Effect.die("Hosted turn must not resolve a model"))],
    [Snapshot.node, Snapshot.noopLayer],
    [SkillGuidance.node, Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    [ReferenceGuidance.node, Layer.succeed(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    [SkillV2.node, Layer.mock(SkillV2.Service, { list: () => nativeCodeReview ? Effect.promise(authoredSkills) : Effect.succeed([]) })],
    [SystemContextRegistry.node, systemContextLayer],
    [PermissionV2.node, Layer.mock(PermissionV2.Service, {
      assert: (request) => Effect.sync(() => {
        if (request.action === TaskTool.name) calls.taskAuthorization++
      }),
      authorize: (request) => Effect.gen(function* () {
        if (request.action === "workflow_package_verification") {
          calls.package.push(...request.resources)
          if (packageControl.onAuthorize) yield* packageControl.onAuthorize
        }
        if (request.action === "bash") throw new Error("Hosted grading must not use the ordinary package route")
      }),
      cancelSession: () => Effect.void,
    })],
    [Config.node, Layer.succeed(Config.Service, { entries: () => Effect.succeed([new Config.Document({
      type: "document", info: new Config.Info({ compaction: new ConfigCompaction.Info({ auto: false }) }),
    })]) })],
    [Global.node, Global.layerWith({ home: root, config: path.join(root, ".global"), data: path.join(root, ".data") })],
    [TaskGovernance.node, Layer.succeed(TaskGovernance.Service, TaskGovernance.Service.of({
      ...TaskGovernance.allowAll,
      input: GovernanceInputV2.fields,
      admit: (input) => admission.bind?.(input) ?? Effect.die("Fixture approval has not been configured"),
      settle: (input) => {
        calls.reply = input.reply.id
        return TaskGovernance.allowAll.settle(input)
      },
    }))],
  ])

  return yield* Effect.gen(function* () {
    const git = yield* GitCli.Service
    const command = (...args: string[]) => git.run([
      "-c", "user.name=Fixture", "-c", "user.email=fixture@example.com", "-c", "commit.gpgsign=false", ...args,
    ], { cwd: directory }).pipe(Effect.map((result) => {
      if (result.exitCode || result.truncated) throw new Error(result.stderr.toString())
      return result.text().trim()
    }))
    yield* Effect.promise(() => usePublishedGuard
      ? installHostedGuard(directory, mode === "guard-bootstrap")
      : writeFile(path.join(directory, "package.json"), nativeCodeReview
        ? JSON.stringify({ name: "code-review-fixture", scripts: { "test:ci": "exit 98" } }) : "{}"))
    if (nativeCodeReview) yield* Effect.promise(async () => {
      const dependencies = path.join(directory, "node_modules")
      // The native analyzer sees the installed project compiler through its normal dependency shadow.
      const typescript = await realpath(path.resolve(import.meta.dir, "../../../../node_modules/typescript"))
      await mkdir(dependencies)
      await Promise.all([
        cp(typescript, path.join(dependencies, "typescript"), { recursive: true, dereference: true }),
        writeFile(path.join(directory, ".gitignore"), "node_modules/\n"),
        writeFile(path.join(directory, "tsconfig.json"), JSON.stringify({
          compilerOptions: { strict: true, types: [] }, files: [companionFile],
        })),
        writeFile(path.join(directory, "bun.lock"), JSON.stringify({
          lockfileVersion: 1, workspaces: { "": { name: "code-review-fixture" } }, packages: {},
        })),
      ])
    })
    const tui = path.join(directory, "packages/tui")
    const compiler = path.resolve(import.meta.dir, "../../../../node_modules/.bin/tsgo")
    yield* Effect.promise(async () => {
      await mkdir(tui, { recursive: true })
      await writeFile(path.join(tui, "package.json"), JSON.stringify({
        scripts: { typecheck: `${JSON.stringify(compiler)} --noEmit -p tsconfig.json` },
      }))
      await writeFile(path.join(tui, "tsconfig.json"), JSON.stringify({
        compilerOptions: { strict: true, types: [] }, files: [path.relative(tui, path.join(directory, companionFile))],
      }))
    })
    if (useTuiPaths) yield* Effect.promise(async () => {
      await Promise.all(publishedJudge.context.map((file) => mkdir(path.dirname(path.join(directory, file)), { recursive: true })))
      if (scopedJudge) await writeFile(path.join(directory, publishedJudge.context[2]), 'export const route = "fixture context"\n')
    })
    if (rawAliasBeforeHold || rawAliasAfterGuard)
      yield* Effect.promise(() => writeFile(path.join(directory, ".gitattributes"),
        writePaths.map((file) => `${file} text eol=lf\n`).join(""),
      ))
    yield* writeCandidate("// fixture baseline")
    yield* command("add", "package.json", "packages/tui", ...writePaths,
      ...(rawAliasBeforeHold || rawAliasAfterGuard ? [".gitattributes"] : []),
      ...(usePublishedGuard ? ["script/guards"] : []), ...(nativeCodeReview ? [".gitignore", "bun.lock", "tsconfig.json"] : []))
    const base = yield* command("commit", "-m", "Add named fixture cases").pipe(
      Effect.andThen(command("rev-parse", "HEAD")),
    )
    process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE = base
    yield* writeCandidate("// approved plan tree")
    yield* command("add", ...writePaths)
    yield* command("commit", "-m", "Record plan-reviewed change")
    yield* command("update-index", "--index-version", "2")
    yield* command("config", "--local", "diff.orderFile", "/dev/null")
    const head = yield* command("rev-parse", "HEAD")
    const planTree = yield* command("rev-parse", "HEAD^{tree}")
    const parameters: Readonly<Record<string, string>> = {
      SOL_PLAN_HEAD: head,
      SOL_GUARD_BASE: base,
      ...(usePublishedGuard ? { SOL_WORKTREE: directory } : {}),
      ...(prepare ? {
        SOL_PLAN_TREE: planTree,
        SOL_BASE_SOURCE_BLOB: yield* command("rev-parse", `HEAD:${companionFile}`),
        SOL_BASE_TEST_BLOB: yield* command("rev-parse", `HEAD:${candidateFile}`),
      } : {}),
    }
    const planDiff = yield* git.run([
      "diff", "--binary", "--full-index", "--no-ext-diff", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/",
      base, head, "--", ".",
    ], { cwd: directory })
    const sessions = yield* SessionV2.Service
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    const store = yield* SessionStore.Service
    const workflow = yield* MaestroWorkflowHostV2.Service
    const locations = yield* LocationServiceMap.Service
    const parent = yield* sessions.create({ agent: AgentV2.defaultID, model, location: Location.Ref.make({ directory: AbsolutePath.make(directory) }) })
    const context = yield* locations.contextEffect(parent.location)
    const relay = Context.get(context, Relay.Service)
    const agents = Context.get(context, AgentV2.Service)
    const catalog = Context.get(context, Catalog.Service)
    yield* agents.transform((draft) => {
      draft.update(backend, (agent) => {
        agent.mode = "subagent"
        agent.engine = "claude-code"
        agent.model = model
      })
      if (nativeCodeReview) {
        draft.update(AgentV2.defaultID, (agent) => { agent.model = model })
        draft.update(AgentV2.ID.make("lucy"), (agent) => { agent.mode = "subagent" })
      }
    })
    yield* catalog.transform((draft) => {
      draft.model.update(model.providerID, model.id, (entry) => {
        entry.enabled = true
        entry.status = "active"
        entry.api = { type: "aisdk", package: "@ai-sdk/openai", id: model.id }
        entry.limit = { context: 100_000, output: 1_000 }
      })
      draft.model.default.set(model.providerID, model.id)
    })
    const authorizationID = EventV2.ID.make(isolation?.first ? "evt_fixture_approved_second" : "evt_fixture_approved")
    const child = yield* sessions.create({ id: GovernanceDispatchV2.childSessionID(authorizationID),
      agent: backend, parentID: parent.id, model, location: parent.location })
    const authoring = yield* AuthoringStore.open(relay.paths.root, parent.projectID)
    const coldReview = { id: "review", host_check: "cold-review" }
    const terminal = [
      { id: "tui-typecheck", cmd: useTuiPaths ? publishedTypecheckCommand : typecheckCommand },
      { id: "repo-guards", cmd: usePublishedGuard ? publishedGuardCommand : guardCommand },
      scopedJudge ? publishedJudge : { id: "semantic", judge: judgeCriterion, blocking: true },
    ]
    const withdrawDuringGuard = mode === "c-withdrawn" || mode === "approval-withdrawn" || mode === "junit-withdrawn"
    const publicationChecksum = "2dbd699ea7e0be4e7ff74732143dd271549a00fd2586aebbf5bbf73e685ebc6a"
    const rawPublication = publishedGraph ? yield* Effect.promise(() =>
      Bun.file(path.join(import.meta.dir, "fixture/sol-published-version-authoring-raw.json")).text(),
    ) : undefined
    const rawVersionBodySHA256 = rawPublication === undefined ? undefined
      : createHash("sha256").update(rawPublication).digest("hex")
    const documentID = yield* Effect.gen(function* () {
      if (rawPublication !== undefined) {
        const published = Schema.decodeUnknownSync(Schema.fromJsonString(RelayAuthoring.Version))(rawPublication)
        expect(published.id).toBe(SolWorkflowCatalog.documentID)
        expect(published.versionId).toBe(SolWorkflowCatalog.versionID)
        expect(AuthoringStore.checksum(published)).toBe(publicationChecksum)
        expect(rawVersionBodySHA256).toBe("e41f9a408e1c96a9f9b89bcfaaed95705261921e523d48bf0eb443a02fa58fa1")
        // The compiler retains authored member order. Seed the exact version row instead of re-encoding a validated object.
        yield* Effect.promise(async () => {
          const { Database } = await import("bun:sqlite")
          using db = new Database(path.join(relay.paths.root, "authoring.sqlite3"), { strict: true })
          db.transaction(() => {
            db.query("insert into documents(workspace,id,body) values(?,?,?)").run(
              parent.projectID, published.id, JSON.stringify({ ...published, active: true, activeVersionId: published.versionId }),
            )
            db.query("insert into versions(workspace,document_id,id,body) values(?,?,?,?)").run(
              parent.projectID, published.id, published.versionId, rawPublication,
            )
          })()
        })
        return published.id
      }
      const authored = yield* AuthoringGraph.project("Hosted workflow fixture", {
        retry_budget: 1,
        work_packages: [
          ...(prepare ? [{ id: "candidate.prepare", instructions: dispatchedPrompt,
            checklist: [{ id: "git-pin-and-exact-overlay", cmd: publishedPrepareCommand }] }] : []),
          { id: prepare || scopedJudge ? "acceptance.verify" : "work", instructions: dispatchedPrompt,
            checklist: scopedJudge ? terminal
              : withdrawDuringGuard || mode === "c-replaced" || usePublishedGuard || boundaryControl === "git-order"
              ? [...terminal, coldReview] : [coldReview, ...terminal] },
        ],
      })
      const saved = yield* authoring.save({ body: authored })
      yield* authoring.publish(saved.id, saved.versionId)
      return saved.id
    })
    const acquired = yield* RelayWorkflowBinding.acquire({
      port: {
        projectID: parent.projectID,
        acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS,
        use: (read) => read(authoring),
        skills: () => Effect.die("No workflow skill selected"),
      },
      projectID: parent.projectID, documentID, parameters, writePaths,
    })
    if (scopedJudge) {
      expect(acquired.sprint.work_packages.at(-1)?.checklist?.map((control) => control.id)).toEqual(publishedTerminalControls)
    }
    if (publishedGraph) {
      expect(acquired.definition.publication).toMatchObject({
        projectID: parent.projectID, documentID: SolWorkflowCatalog.documentID,
        activeVersionID: SolWorkflowCatalog.versionID, immutableVersionBodyChecksum: publicationChecksum,
      })
      expect(acquired.definition.materialization).toEqual({
        schemaIdentifier: "RelaySprint.Sprint", digest: "a4638baede7d8abd5e4831edd96478ac6f85d2982f97e4936b7476dcf9d3c634",
        byteLength: 25388,
      })
      expect(acquired.sprint.work_packages.map((item) => item.id)).toEqual([
        "candidate.contract", "candidate.prepare", "acceptance.verify",
      ])
      expect(acquired.sprint.work_packages[1]?.checklist).toEqual([
        expect.objectContaining({ id: "git-pin-and-exact-overlay", cmd: publishedPrepareCommand }),
      ])
      expect(acquired.sprint.work_packages[2]?.checklist).toEqual([
        ...terminal.map((control) => expect.objectContaining(control)),
        ...WorkflowRelayV2.ACCEPTANCE_CONTROLS.map((control) => expect.objectContaining(control)),
      ])
    }
    const token = Schema.decodeUnknownSync(RelayArm.Token)("hosted-resume")
    const field = { value: "Prove held reply settlement", source: "maestro" as const }
    const plan = {
      sessionID: parent.id, admissionMessageID: "msg_plan_fixture", methodVersion: "fixture-plan", revision: "v3" as const,
      goal: field, acceptance: [field], scope: [field], constraints: [], reviewRequirement: field, contextRequirement: "PENDING" as const,
      assumptions: [], risks: [], status: "PROPOSED" as const, workflowBinding: acquired.definition,
    }
    const revisionHash = GovernanceRecordsV2.hash(plan)
    const planRevisionID = EventV2.ID.make(`evt_maestro_plan_revision_${revisionHash}`)
    yield* events.publish(MaestroEvent.PlanRevision.RecordedV3, {
      ...plan, id: planRevisionID, revisionHash, createdAt: 1,
    }, { id: planRevisionID })
    const proof = (input: {
      base: string
      head: string
      tree: string
      snapshot: string
      challenge?: string
      cases?: readonly RelayArm.WorkflowTestCase[]
      reissued?: boolean
    }) => Effect.promise(async () => {
      const body = Buffer.from(JSON.stringify({
        version: 1, platform: "linux", repository: "fixture/workflow", worktree: directory,
        base: input.base, head: input.head, tree: input.tree, holdChallenge: input.challenge,
        expectedPackageCases: input.head === head ? testCases : undefined,
        checks: [{
          id: "repo:bun run test:ci", invocation: useTuiPaths
            ? "bun run test:ci tui test/util/error.test.ts --os linux --runner bun"
            : "bun run test:ci fixture candidate.test.ts --os linux",
          workflow: "test-ci.yml", status: "pass", snapshot: input.snapshot,
          run: Number(actionsRun), job: Number(actionsJob), attempt: Number(actionsAttempt),
          testCases: input.cases,
        }],
      }) + (input.reissued ? "\n" : ""))
      await writeFile(path.join(receipts, `${input.head}.json`), JSON.stringify({
        receipt: body.toString("base64"), signature: sign(null, body, key.privateKey).toString("base64"),
      }))
      return createHash("sha256").update(body).digest("hex")
    })
    const planProof = yield* proof({ base, head, tree: planTree, snapshot: head })
    const card = nativeCodeReview ? `${workCard}\n${HostedPlanProof.checkID}: ${planProof}` : "Fixture work card"
    const shared = {
      sessionID: parent.id, projectID: parent.projectID, workCardHash: MaestroReviewRecords.workCardHash(card), routedMemberID: backend,
      rosterHash: "d".repeat(64), grantHash: "e".repeat(64), reviewPolicyHash: "f".repeat(64),
    }
    const validationRecordID = EventV2.ID.make("evt_hosted_fixture_validation")
    const contextRecordID = EventV2.ID.make("evt_fixture_context")
    const validation = {
      ...shared, planRevisionID, contextRecordID, contextHash: "fixture-context",
      reviewBaseSHA: base, workCardID: "fixture-card", workCard: card,
      validatorID: "maestro" as const, validatorVersion: "fixture", actor: MaestroReviewRecords.actor(parent, "maestro"),
      checks: [nativeCodeReview ? { id: HostedPlanProof.checkID, status: "PASS" as const, detail: planProof }
        : { id: "fixture", status: "PASS" as const, detail: "fixture setup" }], outcome: "VALID" as const,
    }
    if (nativeCodeReview) {
      yield* events.publish(MaestroEvent.Context.Recorded, {
        id: contextRecordID, sessionID: parent.id, projectID: parent.projectID, planRevisionID, directory,
        mode: "UNGROUNDED", branch: yield* command("branch", "--show-current"), headSHA: head, changedPaths: [],
        currentEvidenceIdentityHash: validation.contextHash, contextHash: validation.contextHash, status: "CURRENT", createdAt: 1,
      }, { id: contextRecordID })
      yield* database.db.insert(BoardProjectTable).values({
        id: Board.ProjectID.create(), key: "ROUND", name: "Native code review", goal: "Review the held fixture result.",
        status: "active", github_state: "off", next_issue_number: 1, next_epic_number: 1, repo_project_id: parent.projectID,
        review_accepted_unavailable: ["no-build"],
      }).run().pipe(Effect.orDie)
    }
    yield* events.publish(MaestroEvent.Validation.RecordedV3, validation, { id: validationRecordID })
    const recordReview = (stage: "plan" | "code", artifact: {
      baseSHA: string; headSHA: string; sha256: string; changedPaths: readonly string[]
    }, hostedChecksDigest: string, verdict: "APPROVE" | "FIX_FIRST" = "APPROVE", id = validationRecordID) =>
      events.publish(MaestroEvent.Review.ReceivedV2, {
        ...shared, validationRecordID: id, actor: MaestroReviewRecords.actor(parent, "lucy"),
        stage, verdict, reviewerID: "lucy", reviewMethodVersion: "fixture-review", findings: [], hostedChecksDigest,
        artifact: { ...artifact, worktree: directory, workCardHash: shared.workCardHash },
      })
    const reviewedPlan = {
      baseSHA: base, headSHA: head, sha256: RelayWorkflowBinding.digest(planDiff.stdout), changedPaths: writePaths,
    }
    yield* recordReview("plan", reviewedPlan, planProof)
    const taskIntentHash = "b".repeat(64)
    yield* events.publish(MaestroEvent.Authorization.Granted, {
      ...shared, validationRecordID, taskIntentHash, approvalMessageID: "msg_fixture_approval",
      actor: MaestroReviewRecords.actor(parent, "maestro"), reviewerID: "lucy", methodVersion: "fixture",
    }, { id: authorizationID })
    yield* events.publish(MaestroEvent.Dispatch.ReservedV2, {
      sessionID: parent.id, projectID: parent.projectID, authorizationID, childSessionID: child.id,
      routedMemberID: backend, taskIntentHash, permission: [],
    }, { id: GovernanceDispatchV2.reservationID(authorizationID) })
    yield* events.publish(SessionEvent.Tool.Progress, {
      sessionID: parent.id, assistantMessageID: SessionMessage.ID.make("msg_hosted_arm"), callID: "call_hosted_arm",
      timestamp: yield* DateTime.now,
      structured: { nativeArsenal: {
        source: "native-host", version: 1, kind: "completion-arm", tool: "maestro_arsenal_execute", token,
        projectID: parent.projectID, directory,
      } },
      content: [],
    })
    const approved = {
      description: "Hosted fixture Task", prompt: dispatchedPrompt, subagent_type: backend, task_id: child.id,
      authorizationID,
      workflow: { documentID, planRevisionID, parameters }, writePaths,
    }
    const bound = {
      executionSessionID: child.id, authorityMessageID: SessionMessage.ID.make("msg_hosted_dispatch"),
      authorityCallID: "call_hosted_dispatch", token,
      binding: {
        definition: acquired.definition, planRevisionID, executionSessionID: child.id, authoritySessionID: parent.id,
        logicalTaskID: "hosted-fixture-task",
      },
    }
    const planListing = yield* command("diff", "--name-status", base, head)
    expect(planListing).toBe(writePaths.map((file) => `M\t${file}`).join("\n"))
    const expectUnadmitted = (reason: string) => Effect.gen(function* () {
      expect(yield* command("diff", "--name-status", base, head)).toBe(planListing)
      const result = yield* workflow.admit(bound, false).pipe(Effect.exit)
      if (!Exit.isFailure(result)) return yield* Effect.die(`Expected Git policy to hold admission: ${reason}`)
      expect(Cause.squash(result.cause)).toMatchObject({ reason })
      expect(yield* WorkflowRecordsV2.read(database.db, child.id)).toBeUndefined()
    })
    delete process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
    yield* expectUnadmitted("WORKFLOW_GIT_ORDER_CHANGED")
    process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
    yield* command("config", "--local", "--unset", "diff.orderFile")
    yield* expectUnadmitted("WORKFLOW_GIT_ORDER_CHANGED")
    const sameOrder = path.join(root, "same-order")
    yield* Effect.promise(() => writeFile(sameOrder, `${writePaths.join("\n")}\n`))
    yield* command("config", "--local", "diff.orderFile", sameOrder)
    process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = sameOrder
    yield* expectUnadmitted("WORKFLOW_GIT_ORDER_CHANGED")
    process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
    yield* command("config", "--local", "diff.orderFile", "/dev/null")
    delete process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE
    yield* expectUnadmitted("WORKFLOW_GUARD_BASE_UNAVAILABLE")
    expect(fixtureRepo.head).not.toBe(base)
    expect(yield* command("cat-file", "-t", fixtureRepo.head)).toBe("commit")
    yield* command("merge-base", "--is-ancestor", fixtureRepo.head, head)
    process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE = fixtureRepo.head
    yield* expectUnadmitted("WORKFLOW_GUARD_BASE_UNAVAILABLE")
    process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE = base
    yield* workflow.admit(bound, false)
    const laterID = EventV2.ID.make("evt_hosted_fixture_later_validation")
    yield* events.publish(MaestroEvent.Validation.RecordedV3, { ...validation, workCardID: "fixture-later-card" }, { id: laterID })
    yield* recordReview("plan", reviewedPlan, planProof, "APPROVE", laterID)
    admission.bind = ({ input, parent: caller }) => {
      if (caller.id !== parent.id || !isDeepStrictEqual(input, approved))
        return Effect.fail(new ToolFailure({ message: "Fixture approval does not match the original Task input" }))
      return Effect.succeed({
        childID: child.id,
        resumeHeld: workflow.admit(bound, true).pipe(
          Effect.andThen(workflow.resumeHeld(bound)),
          Effect.mapError((error) => new ToolFailure({ message: error.reason })),
        ),
      })
    }
    const invoke = (suffix: string) => Effect.gen(function* () {
      const authorizations = calls.taskAuthorization
      const assistantMessageID = SessionMessage.ID.make(`msg_hosted_${suffix}`)
      const callID = `call_hosted_${suffix}`
      const common = { sessionID: parent.id, assistantMessageID, timestamp: yield* DateTime.now }
      yield* events.publish(SessionEvent.Step.Started, { ...common, agent: AgentV2.defaultID, model })
      yield* events.publish(SessionEvent.Tool.Input.Started, { ...common, callID, name: TaskTool.name })
      yield* events.publish(SessionEvent.Tool.Input.Ended, { ...common, callID, text: JSON.stringify(approved) })
      yield* events.publish(SessionEvent.Tool.Called, { ...common, callID, tool: TaskTool.name, input: approved, provider: { executed: false } })
      return yield* settleTool(Context.get(context, ToolRegistry.Service), {
        sessionID: parent.id, agent: AgentV2.defaultID, assistantMessageID, model,
        call: LLMEvent.toolCall({ id: callID, name: TaskTool.name, input: approved }),
      }).pipe(Effect.onExit(() => Effect.sync(() => expect(calls.taskAuthorization).toBe(authorizations + 1))))
    })
    const definition = MaestroEvent.Task.WorkflowPackageVerifiedV2
    const verifiedPackages = () => database.db.select().from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.type, EventV2.versionedType(definition.type, 2))).all().pipe(Effect.orDie)
    const arm = path.join(relay.paths.arms, token)
    const aliasLiteralFile = Effect.fnUntraced(function* (file: string, tree: string) {
      const status = yield* command("--no-optional-locks", "status", "--porcelain=v1", "--untracked-files=all")
      const treeBlob = yield* command("rev-parse", `${tree}:${file}`)
      const counterpart = file === companionFile ? candidateFile : companionFile
      const counterpartBlob = yield* command("rev-parse", `${tree}:${counterpart}`)
      expect(yield* command("hash-object", "--no-filters", "--", counterpart)).toBe(counterpartBlob)
      expect(yield* command("hash-object", "--no-filters", "--", file)).toBe(treeBlob)
      const local = path.join(directory, file)
      yield* Effect.promise(async () => {
        const text = await readFile(local, "utf8")
        await writeFile(local, text.replaceAll("\n", "\r\n"))
      })
      expect(yield* command("hash-object", "--no-filters", "--", file)).not.toBe(treeBlob)
      expect(yield* command("hash-object", `--path=${file}`, "--", file)).toBe(treeBlob)
      expect(yield* command("hash-object", "--no-filters", "--", counterpart)).toBe(counterpartBlob)
      expect(yield* command("--no-optional-locks", "status", "--porcelain=v1", "--untracked-files=all")).toBe(status)
      // The host's normal temporary index still names exactly the independently held/diagnosed tree.
      const recomputed = yield* WorkflowReviewV2.result(git, {
        worktree: directory, base: head, writePaths, maxOutputBytes: 64 * 1024,
      })
      expect(recomputed).toMatchObject({ status: "ready", tree })
    })
    if (rawAliasBeforeHold) providerControl.beforeReply = Effect.gen(function* () {
      if (calls.provider !== 3) return
      expect(prepareExits).toEqual([0])
      const candidate = yield* WorkflowReviewV2.result(git, {
        worktree: directory, base: head, writePaths, maxOutputBytes: 64 * 1024,
      })
      if (candidate.status !== "ready") return yield* Effect.die("Expected the exact prepare result before the raw file alias")
      yield* aliasLiteralFile(rawAliasBeforeHold, candidate.tree)
    }).pipe(Effect.orDie)
    const earlyChallenge = "0".repeat(32)
    const receiptTrace: { early?: { tree: string; file: string; unreadAt: number } } = {}
    if (mode === "resume" && !boundaryControl) providerControl.beforeReply = Effect.gen(function* () {
      const early = yield* WorkflowReviewV2.result(git, { worktree: directory, base: head, writePaths, maxOutputBytes: 64 * 1024 })
      if (early.status !== "ready") return yield* Effect.die(`Expected pre-settlement result, got ${early.status}`)
      const snapshot = yield* command("commit-tree", early.tree, "-p", head, "-m", "Premature hosted C fixture snapshot")
      const digest = yield* proof({ base: head, head: early.tree, tree: early.tree, snapshot, challenge: earlyChallenge, cases: testCases })
      yield* recordReview("code", { baseSHA: head, headSHA: early.tree, sha256: early.sha256, changedPaths: early.changedPaths }, digest)
      const file = path.join(receipts, `${early.tree}.json`)
      const unreadAt = yield* Effect.promise(async () => {
        // Force the next real content read to update Linux relatime. The resume below verifies the witness works.
        await utimes(file, new Date("2000-01-01T00:00:00Z"), new Date())
        return (await stat(file)).atimeMs
      })
      receiptTrace.early = { tree: early.tree, file, unreadAt }
    })
    // The first hold comes from the child's drain. Subsequent holds come through the Task resume hook.
    const first = yield* invoke("first").pipe(Effect.exit)
    if (!Exit.isFailure(first)) return yield* Effect.die("Expected the first Task to hold in the child drain")
    const initialHold = Cause.squash(first.cause)
    expect(initialHold).toBeInstanceOf(RelayWorkflowBinding.Held)
    if (rawAliasBeforeHold) {
      expect(initialHold).toMatchObject({ reason: "WORKFLOW_HOSTED_RESULT_BLOB_MISMATCH",
        detail: `raw-bytes: ${rawAliasBeforeHold}` })
      expect(yield* WorkflowRecordsV2.reviewHolds(database.db, child.id)).toEqual([])
      expect(yield* verifiedPackages()).toEqual([])
      expect(calls).toMatchObject({ provider: 3, transition: 2, package: [], judges: [], reply: undefined })
      expect(yield* relay.currentStep(token, bound.binding)).toMatchObject({ wp: "acceptance.verify", state: "active", attempt: 0 })
      const ledger = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      expect(ledger.filter((entry) => entry.event === "checklist-item")).toEqual([
        expect.objectContaining({ wp: "candidate.prepare", item: "git-pin-and-exact-overlay", verdict: "pass" }),
      ])
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      return
    }
    expect(initialHold).toMatchObject({ reason: WorkflowReviewV2.REQUIRED })
    const holds = yield* WorkflowRecordsV2.reviewHolds(database.db, child.id)
    expect(holds).toHaveLength(1)
    const hold = holds[0]
    if (!hold?.challenge || !hold.target) return yield* Effect.die("Expected a native hosted hold with a challenge")
    expect(hold.target.validationRecordID).toBe(validationRecordID)
    expect(hold.target.validationRecordID).not.toBe(laterID)
    const earlyC = receiptTrace.early
    if (mode === "resume" && !boundaryControl && !earlyC) return yield* Effect.die("Expected C before the original assistant reply")
    if (earlyC) {
      expect(hold.target.resultTree).toBe(earlyC.tree)
      expect(hold.challenge).toMatch(/^[a-f0-9]{32}$/)
      expect(hold.challenge).not.toBe(earlyChallenge)
      expect(yield* Effect.promise(async () => (await stat(earlyC.file)).atimeMs)).toBe(earlyC.unreadAt)
    }
    const result = yield* WorkflowReviewV2.result(git, { worktree: directory, base: head, writePaths, maxOutputBytes: 64 * 1024 })
    if (result.status !== "ready") return yield* Effect.die(`Expected worker result, got ${result.status}`)
    expect(hold.target.resultTree).toBe(result.tree)
    const snapshot = yield* command("commit-tree", result.tree, "-p", head, "-m", "Hosted C fixture snapshot")
    const competingID = SessionMessage.ID.make("msg_competing_hold")
    // Seed a real projected completion without introducing a second provider turn in the fixture.
    const competingReply = Effect.gen(function* () {
      const entry = { sessionID: child.id, assistantMessageID: competingID, timestamp: yield* DateTime.now }
      yield* events.publish(SessionEvent.Step.Started, { ...entry, agent: backend, model })
      yield* events.publish(SessionEvent.Text.Started, { ...entry, textID: "competing" })
      yield* events.publish(SessionEvent.Text.Ended, { ...entry, textID: "competing", text: "Competing reply at the held step." })
      yield* events.publish(SessionEvent.Step.Ended, { ...entry, finish: "stop", cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } })
    })
    if (mode === "competing") yield* competingReply
    const original = yield* store.entries(child.id)
    expect(original.find((entry) => entry.message.id === hold.assistantMessageID)?.message)
      .toMatchObject({
        type: "assistant", finish: "stop", time: { completed: expect.anything() },
        content: expect.arrayContaining([expect.objectContaining({ type: "text", text: workerReply })]),
      })
    if (mode === "competing")
      expect(original.at(-1)?.message).toMatchObject({ id: competingID, type: "assistant", finish: "stop" })
    const admittedRows = () => database.db.select().from(SessionInputTable)
      .where(eq(SessionInputTable.session_id, child.id)).all().pipe(Effect.orDie)
    const admitted = yield* admittedRows()
    expect(admitted).toHaveLength(1)
    expect(original.filter((entry) => entry.message.type === "user")).toHaveLength(1)
    const current = () => workflow.current(bound).pipe(Effect.map((entry) => entry.view))
    const previous = yield* current()
    const codeArtifact = { baseSHA: head, headSHA: result.tree, sha256: result.sha256, changedPaths: result.changedPaths }
    const supplyC = (challenge: string, cases: readonly RelayArm.WorkflowTestCase[], verdict?: "APPROVE" | "FIX_FIRST", reissued = false) =>
      proof({ base: head, head: result.tree, tree: result.tree, snapshot, challenge, cases, reissued }).pipe(
        Effect.flatMap((digest) => recordReview("code", codeArtifact, digest, verdict)),
      )
    const expectResumeHold = (suffix: string, reason: string) => invoke(suffix).pipe(Effect.tap((outcome) =>
      Effect.sync(() => expect(outcome.result).toMatchObject({ type: "error", value: expect.stringContaining(reason) })),
    ))
    const expectUnadvanced = (packageCount = 0) => Effect.gen(function* () {
      const view = yield* current()
      expect(view).toMatchObject({
        position: previous.position, attempt: previous.attempt, ledgerSeq: previous.ledgerSeq, state: previous.state,
      })
      expect(view.pending).toBeUndefined()
      expect(yield* store.entries(child.id)).toEqual(original)
      expect(yield* admittedRows()).toEqual(admitted)
      expect(calls).toMatchObject({ provider: 1, judges: [], transition: 0, reply: undefined })
      expect(calls.package).toHaveLength(packageCount)
    })
    const verifyHeld = (suffix: string, reason: string) => expectResumeHold(suffix, reason).pipe(
      Effect.andThen(expectUnadvanced()),
    )
    if (nativeCodeReview) {
      expect(yield* WorkflowRecordsV2.dispatchValidation(database.db, bound, parent.projectID)).toBe(validationRecordID)
      expect(original.at(-1)?.message).toMatchObject({ type: "assistant",
        error: { message: expect.stringContaining("WORKFLOW_CODE_REVIEW_REQUIRED") } })
      expect(original.at(-1)?.message.id).not.toBe(hold.assistantMessageID)
      expect(yield* WorkflowReviewV2.receiptState(database.db, parent.id, validationRecordID, result.tree)).toEqual({ status: "missing" })
      const candidate = { worktree: directory, base: head, head: result.tree }
      const digest = yield* WorkflowReceiptCustody.hold(directory, proof({
        base: head, head: result.tree, tree: result.tree, snapshot, challenge: hold.challenge, cases: testCases,
      }))
      expect(yield* Effect.promise(() => ReviewRepoCI.capture(candidate))).toMatchObject({
        digest, receipt: { tree: result.tree, holdChallenge: hold.challenge },
      })
      const signedFile = path.join(receipts, `${result.tree}.json`)
      const originalC = yield* Effect.promise(() => readFile(signedFile))
      const fs = yield* FSUtil.Service
      const processes = yield* AppProcess.Service
      const execution = yield* SessionExecution.Service
      const review = qualifiedCodeRound({
        tools: {
          services: { db: database.db, store, events, atlas: { git, fs,
            config: Context.get(context, Config.Service), skills: Context.get(context, SkillV2.Service) } },
          gate: MaestroToolGate.make(agents, MaestroSeats.make([backend, "lucy"])),
          permission: Context.get(context, PermissionV2.Service), workflowHost: Option.some(workflow), processes,
        }, sessions, execution, authoritySessionID: parent.id, validationRecordID, workCard: card, hostedDigest: digest, model,
      })
      if (mode === "code-review-competing") {
        yield* competingReply
        expect((yield* store.entries(child.id)).at(-1)?.message).toMatchObject({ id: competingID, type: "assistant", finish: "stop" })
        const denied = yield* Effect.flip(review)
        expect(denied.message).toContain("WORKFLOW_CODE_REVIEW_TARGET_UNRECORDED")
        expect(yield* WorkflowReviewV2.receiptState(database.db, parent.id, validationRecordID, result.tree)).toEqual({ status: "missing" })
        expect(yield* WorkflowRecordsV2.reviewHolds(database.db, child.id)).toEqual(holds)
        expect(yield* verifiedPackages()).toHaveLength(0)
        expect(calls).toMatchObject({ provider: 1, package: [], judges: [], transition: 0, reply: undefined })
        return
      }
      yield* review
      const recorded = yield* WorkflowReviewV2.receipt(database.db, parent.id, validationRecordID, result.tree)
      if (!recorded) return yield* Effect.die("Native code round did not leave a current approval")
      expect(recorded.data).toMatchObject({
        stage: "code", verdict: "APPROVE", reviewMethodVersion: "review-v2/code/standard", validationRecordID,
        hostRound: { executionTier: "standard" }, hostedChecksDigest: digest, artifact: codeArtifact,
        routingDigest: expect.stringMatching(/^[a-f0-9]{64}$/), catalogDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
      yield* expectUnadvanced()
      const settled = yield* invoke("native_code_review_resume")
      expect(settled.result.type).not.toBe("error")
      expect(Schema.decodeUnknownSync(TaskTool.Output)(settled.output?.structured)).toMatchObject({
        sessionID: child.id, text: workerReply,
      })
      expect((yield* current()).state).toBe("complete")
      expect(yield* store.entries(child.id)).toEqual(original)
      expect(yield* admittedRows()).toEqual(admitted)
      expect(calls).toMatchObject({ provider: 1, judges: [judgeCriterion], transition: 1, reply: hold.assistantMessageID })
      expect(calls.package).toHaveLength(1)
      const proofs = yield* verifiedPackages()
      expect(proofs).toHaveLength(1)
      const saved = Schema.decodeUnknownSync(definition.data)(proofs[0]!.data)
      expect(saved).toMatchObject({ reviewID: recorded.id, hostedChecksDigest: digest, expected: hold.expected,
        target: hold.target, executionSessionID: child.id, assistantMessageID: hold.assistantMessageID, testCases })
      yield* WorkflowSettlementV2.verifyRetainedPackage(fs, directory, saved.reportSHA256)
      expect(yield* Effect.promise(() => readFile(signedFile))).toEqual(originalC)
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      return
    }
    if (mode === "challenge-isolation") {
      if (!isolation) return yield* Effect.die("Expected custody shared by both fixture holds")
      const leaf = path.join(receipts, `${result.tree}.json`)
      const first = isolation.first
      if (first) {
        expect(child.id).not.toBe(first.childID)
        expect(result.tree).toBe(first.tree)
        expect(head).toBe(first.head)
        expect(hold.challenge).toMatch(/^[a-f0-9]{32}$/)
        expect(hold.challenge).not.toBe(first.challenge)
        yield* Effect.promise(() => writeFile(leaf, first.envelope))
        yield* recordReview("code", codeArtifact, first.digest)
        yield* verifyHeld("other_tasks_signed_c", "WORKFLOW_HOSTED_C_CHALLENGE_MISMATCH")
        expect(yield* verifiedPackages()).toHaveLength(0)
      }
      const review = yield* supplyC(hold.challenge, testCases)
      if (!first) {
        const digest = review.data.hostedChecksDigest
        if (!digest) return yield* Effect.die("Expected the signed C digest in the durable approval")
        expect(hold.challenge).toMatch(/^[a-f0-9]{32}$/)
        isolation.first = { childID: child.id, tree: result.tree, head, challenge: hold.challenge, digest,
          envelope: yield* Effect.promise(() => readFile(leaf)) }
      }
      const settled = yield* invoke("own_challenge_c")
      expect(settled.result.type).not.toBe("error")
      expect(Schema.decodeUnknownSync(TaskTool.Output)(settled.output?.structured)).toMatchObject({
        sessionID: child.id, text: workerReply,
      })
      expect((yield* current()).state).toBe("complete")
      expect(yield* verifiedPackages()).toHaveLength(1)
      return
    }
    if (mode === "retained-report-withdrawn") {
      yield* supplyC(hold.challenge, testCases)
      packageControl.onAuthorize = Effect.sync(() => {
        eventControl.beforeCommitBoundary = WorkflowReceiptCustody.hold(directory, Effect.promise(async () => {
          delete eventControl.beforeCommitBoundary
          const reports = (await readdir(receipts)).filter((file) => /^package-report-[a-f0-9]{64}\.xml$/.test(file))
          expect(reports).toHaveLength(1)
          await rename(path.join(receipts, reports[0]!), path.join(root, "withdrawn-initial-report.xml"))
        })).pipe(Effect.orDie)
      })
      yield* expectResumeHold("report_withdrawn_before_first_append", "WORKFLOW_PACKAGE_PROOF_REPORT_UNAVAILABLE")
      expect(yield* Effect.promise(async () => (await stat(path.join(root, "withdrawn-initial-report.xml"))).isFile())).toBe(true)
      yield* expectUnadvanced(1)
      expect(yield* verifiedPackages()).toHaveLength(0)
      return
    }
    if (boundaryControl === "git-order") {
      const candidateListing = yield* command("diff", "--name-status", "HEAD")
      const observedOrder: string[] = []
      yield* supplyC(hold.challenge, testCases)
      processControl.afterGuard = Effect.gen(function* () {
        yield* command("config", "--local", "diff.orderFile", sameOrder)
        expect(yield* command("diff", "--name-status", "HEAD")).toBe(candidateListing)
        expect(yield* command("config", "--get", "diff.orderFile")).toBe(sameOrder)
        // The actual callback reads the wrong value. Restore after the read so only that boundary can reject it.
        gitControl.afterRun = (args) => Effect.gen(function* () {
          if (!isDeepStrictEqual(args, ["--no-optional-locks", "--no-replace-objects", "config", "--get", "diff.orderFile"])) return
          delete gitControl.afterRun
          observedOrder.push(sameOrder)
          yield* command("config", "--local", "diff.orderFile", "/dev/null")
        })
      })
      yield* expectResumeHold("git_order_at_judge", "WORKFLOW_TRANSITION_GATE_FAIL")
      expect(observedOrder).toEqual([sameOrder])
      expect(calls).toMatchObject({ provider: 1, judges: [], transition: 1, reply: undefined })
      expect(yield* verifiedPackages()).toHaveLength(1)
      expect(yield* command("config", "--get", "diff.orderFile")).toBe("/dev/null")
      expect(yield* command("diff", "--name-status", "HEAD")).toBe(candidateListing)
      const restored = yield* current()
      expect(restored).toMatchObject({ state: "active", position: previous.position, attempt: previous.attempt + 1 })
      const ledger = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      expect(ledger.filter((entry) => entry.event === "checklist-item").slice(0, 4)).toEqual([
        expect.objectContaining({ item: "tui-typecheck", verdict: "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "repo-guards", verdict: "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "semantic", verdict: "fail", graded_by: "judge:unavailable(hosted-review)" }),
        expect.objectContaining({ item: "review", verdict: "pass", host_check: "cold-review" }),
      ])
      expect(ledger.at(-1)).toMatchObject({ event: "workflow-disposition",
        checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
        evaluation: { outcome: "gate-fail", failing: ["semantic"] },
      })
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      return
    }
    if (prepare && !publishedGraph) {
      const oracle = createHash("sha256").update(publishedPrepareCommand).digest("hex")
      const earlier = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      expect(earlier).toEqual(expect.arrayContaining([
        expect.objectContaining({ event: "checklist-item", wp: "candidate.prepare", item: "git-pin-and-exact-overlay",
          verdict: "pass", oracle }),
        expect.objectContaining({ event: "workflow-disposition",
          evaluation: expect.objectContaining({ outcome: "advance", wp: "candidate.prepare" }),
          writes: expect.arrayContaining([{ name: "position", value: "acceptance.verify" }]),
        }),
      ]))
      expect(prepareExits).toEqual([0])
      expect(previous.wp).toBe("acceptance.verify")
      const initialReview = yield* supplyC(hold.challenge, testCases)
      const regressed = boundaryControl === "prepare-fail"
      const proofAtRerun: string[] = []
      if (judgeHoldsAfterPrepare) {
        const fs = yield* FSUtil.Service
        const challenge = hold.challenge
        const target = hold.target
        processControl.afterPrepareRerun = Effect.gen(function* () {
          expect(prepareExits).toEqual([0, 0])
          expect(publishedGuardResults).toEqual([])
          expect(calls.judges).toEqual([])
          const proofs = yield* verifiedPackages()
          expect(proofs).toHaveLength(1)
          const event = proofs[0]!
          const saved = Schema.decodeUnknownSync(definition.data)(event.data)
          expect(saved).toMatchObject({ target, testCases, expected: hold.expected,
            assistantMessageID: hold.assistantMessageID, reviewID: initialReview.id,
            hostedChecksDigest: initialReview.data.hostedChecksDigest })
          yield* WorkflowSettlementV2.verifyRetainedPackage(fs, directory, saved.reportSHA256).pipe(Effect.orDie)
          const active = yield* WorkflowReceiptCustody.hold(directory, replaceAfterPrepare
            ? supplyC(challenge, testCases, "APPROVE", true)
            : Effect.promise(() => unlink(path.join(receipts, `package-report-${saved.reportSHA256}.xml`))).pipe(
                Effect.as(initialReview),
              ),
          ).pipe(Effect.orDie)
          if (replaceAfterPrepare) {
            expect(active.id).not.toBe(saved.reviewID)
            expect(active.data.hostedChecksDigest).not.toBe(saved.hostedChecksDigest)
          }
          const current = yield* WorkflowSettlementV2.coldReview({ db: database.db, git, fs }, {
            sessionID: parent.id, projectID: parent.projectID, planID: planRevisionID, validationRecordID,
            taskID: child.id, directory, worktree: directory,
          }, target, challenge).pipe(Effect.orDie)
          expect(current).toMatchObject({ target, reviewID: active.id,
            hostedChecksDigest: active.data.hostedChecksDigest, tests: testCases })
          if (replaceAfterPrepare)
            yield* WorkflowSettlementV2.verifyRetainedPackage(fs, directory, saved.reportSHA256).pipe(Effect.orDie)
          proofAtRerun.push(event.id)
        })
      }
      if (regressed) {
        yield* expectResumeHold("prepare_rerun", "WORKFLOW_TRANSITION_REGRESSION_FAIL")
        expect((yield* current()).state).toBe("active")
      }
      if (judgeHoldsAfterPrepare) {
        yield* expectResumeHold("judge_after_prepare_rerun", "WORKFLOW_TRANSITION_GATE_FAIL")
        expect(judgeBoundaryErrors).toHaveLength(1)
        expect(judgeBoundaryErrors).toMatchObject([{ reason: replaceAfterPrepare
          ? "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED" : "WORKFLOW_PACKAGE_PROOF_REPORT_UNAVAILABLE" }])
        expect((yield* current()).state).toBe("active")
        expect(yield* store.entries(child.id)).toEqual(original)
        expect(yield* admittedRows()).toEqual(admitted)
        expect(calls.reply).toBeUndefined()
      }
      if (!regressed && !judgeHoldsAfterPrepare) {
        const settled = yield* invoke("prepare_rerun_passed")
        expect(Schema.decodeUnknownSync(TaskTool.Output)(settled.output?.structured)).toMatchObject({
          sessionID: child.id, text: workerReply,
        })
        expect((yield* current()).state).toBe("complete")
      }
      expect(prepareExits).toEqual([0, regressed ? 1 : 0])
      expect(terminalOrder).toEqual([
        "tui-typecheck:start", "tui-typecheck:exit:0", "repo-guards:start", "repo-guards:exit:0",
        ...(regressed ? [] : ["judge:boundary", ...(judgeHoldsAfterPrepare ? [] : ["judge:invoke"])]),
      ])
      expect(yield* Effect.promise(() => Bun.file(path.join(directory, candidateFile)).text())).toBe(fixtureTest)
      expect(calls).toMatchObject({ provider: 2, judges: regressed || judgeHoldsAfterPrepare ? [] : [judgeCriterion], transition: 2 })
      expect(calls.package).toHaveLength(1)
      const proofs = yield* verifiedPackages()
      expect(proofs).toHaveLength(1)
      if (judgeHoldsAfterPrepare) expect(proofAtRerun).toEqual([proofs[0]!.id])
      const ledger = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      expect(ledger).toEqual(expect.arrayContaining([
        expect.objectContaining({ event: "regression-item", wp: "acceptance.verify", item: "git-pin-and-exact-overlay",
          verdict: regressed ? "fail" : "pass", oracle }),
        expect.objectContaining({ event: "checklist-item", wp: "acceptance.verify", item: "tui-typecheck", verdict: "pass" }),
        expect.objectContaining({ event: "checklist-item", wp: "acceptance.verify", item: "repo-guards", verdict: "pass" }),
        expect.objectContaining({ event: "checklist-item", wp: "acceptance.verify", item: "review",
          verdict: replaceAfterPrepare ? "fail" : "pass" }),
      ]))
      expect(ledger.some((line) => line.event === "checklist-item" && line.item === "semantic")).toBe(!regressed)
      if (judgeHoldsAfterPrepare) {
        expect(ledger).toEqual(expect.arrayContaining([expect.objectContaining({ event: "checklist-item", wp: "acceptance.verify",
          item: "semantic", verdict: "fail", graded_by: "judge:unavailable(hosted-review)" })]))
      }
      expect(ledger.at(-1)).toMatchObject({ event: "workflow-disposition",
        checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
        evaluation: {
          outcome: regressed ? "regression-fail" : judgeHoldsAfterPrepare ? "gate-fail" : "complete",
          failing: regressed ? ["git-pin-and-exact-overlay"] : replaceAfterPrepare ? ["semantic", "review"] : withdrawAfterPrepare ? ["semantic"] : [],
        },
      })
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      return
    }
    if (usePublishedGuard) {
      const review = yield* supplyC(hold.challenge, testCases)
      const ledgerPath = path.join(arm, RelayArm.Files.ledger)
      const readUnsettledLedger = LedgerRead.entries(ledgerPath).pipe(
        Effect.catchTag("LedgerRead.Missing", () => Effect.succeed([])),
      )
      const beforeTerminal = scopedJudge ? yield* readUnsettledLedger : []
      const prepareResult = beforeTerminal.find((entry) => entry.event === "checklist-item")
      const earlierDispositions = beforeTerminal.filter((entry) => entry.event === "workflow-disposition")
      const contractDisposition = earlierDispositions[0]
      const prepareDisposition = earlierDispositions.at(-1)
      const prepareOracle = createHash("sha256").update(publishedPrepareCommand).digest("hex")
      if (publishedGraph) {
        const earlierReplies = original.filter((entry) =>
          entry.message.id !== hold.assistantMessageID && WorkflowSettlementV2.completedReply(entry.message),
        )
        expect(earlierReplies).toHaveLength(2)
        expect(beforeTerminal.filter((entry) => entry.event === "inject")).toEqual([
          expect.objectContaining({ wp: "candidate.contract", file: "(inline)" }),
        ])
        expect(beforeTerminal.filter((entry) => entry.event === "regression-item")).toEqual([])
        expect(beforeTerminal.filter((entry) => entry.event === "checklist-item")).toEqual([
          expect.objectContaining({ wp: "candidate.prepare", item: "git-pin-and-exact-overlay",
            seq: expect.any(Number), verdict: "pass", oracle: prepareOracle }),
        ])
        expect(earlierDispositions).toEqual([
          expect.objectContaining({
            checkpoint: { binding: bound.binding, phase: "pending", settlement: {
              assistantMessageID: earlierReplies[0]!.message.id,
              expected: { position: "candidate.contract", attempt: 0, ledgerSeq: -1 },
            } },
            evaluation: expect.objectContaining({ outcome: "advance", wp: "candidate.contract" }),
            writes: expect.arrayContaining([{ name: "position", value: "candidate.prepare" }]),
          }),
          expect.objectContaining({ seq: hold.expected.ledgerSeq,
            checkpoint: { binding: bound.binding, phase: "pending", settlement: {
              assistantMessageID: earlierReplies[1]!.message.id,
              expected: { position: "candidate.prepare", attempt: 0, ledgerSeq: contractDisposition?.seq },
            } },
            evaluation: expect.objectContaining({ outcome: "advance", wp: "candidate.prepare" }),
            writes: expect.arrayContaining([{ name: "position", value: "acceptance.verify" }]),
          }),
        ])
        expect(previous).toMatchObject({ wp: "acceptance.verify", state: "active", ...hold.expected })
        expect(prepareExits).toEqual([0])
        expect(calls).toMatchObject({ provider: 3, transition: 2, package: [], judges: [] })
        expect(terminalOrder).toEqual([])
      }
      const proofAtTransition: EventV2.ID[] = []
      const blockedPublicationWrites: string[] = []
      let judgeCustodyAttempts = 0
      const publicationWriter = publishedGraph && busyPublication ? yield* Effect.acquireRelease(
        Effect.promise(async () => {
          const { Database } = await import("bun:sqlite")
          return new Database(path.join(relay.paths.root, "authoring.sqlite3"), { strict: true })
        }),
        (writer) => Effect.sync(() => writer.close()),
      ) : undefined
      const publishedBefore = publicationWriter ? yield* authoring.get(documentID) : undefined
      if (publishedGraph && (withdrawPublication || publicationWriter || rawAliasAfterGuard)) {
        processControl.afterGuard = Effect.gen(function* () {
          // The real terminal guard ran after the prepare rerun. Change only the selected boundary input.
          expect(prepareExits).toEqual([0, 0])
          expect(terminalOrder).toEqual([
            "durable-package-proof", "prepare-rerun:start", "prepare-rerun:exit:0",
            "tui-typecheck:start", "tui-typecheck:exit:0", "repo-guards:start", "repo-guards:exit:0",
          ])
          if (rawAliasAfterGuard) return yield* aliasLiteralFile(rawAliasAfterGuard, result.tree)
          if (publicationWriter) {
            yield* Effect.sync(() => {
              // This independent connection holds a real SQLite write reservation without withdrawing the publication.
              publicationWriter.exec("BEGIN IMMEDIATE")
            })
            expect(yield* authoring.get(documentID)).toEqual(publishedBefore)
            return
          }
          yield* authoring.unpublish(documentID)
          expect(yield* authoring.get(documentID)).toMatchObject({ active: false, activeVersionId: null })
          expect(AuthoringStore.checksum(yield* authoring.version(documentID, SolWorkflowCatalog.versionID)))
            .toBe(publicationChecksum)
        }).pipe(Effect.orDie)
      }
      if (publicationWriter) {
        judgePublicationControl.tracer = Tracer.make({ span: (options) => {
          if (options.name === "WorkflowReceiptCustody.acquire") judgeCustodyAttempts++
          return new Tracer.NativeSpan(options)
        } })
      }
      if (publishedGraph && !withdrawPublication && !rawAliasAfterGuard && !publicationWriter) {
        const { Database } = yield* Effect.promise(() => import("bun:sqlite"))
        const assertWriterBlocked = (stage: string) => {
          using writer = new Database(path.join(relay.paths.root, "authoring.sqlite3"), { strict: true })
          writer.run("PRAGMA busy_timeout=0")
          const withdraw = writer.query(
            "UPDATE documents SET body = json_set(body, '$.active', json('false'), '$.activeVersionId', NULL) WHERE workspace = ? AND id = ?",
          )
          expect(() => withdraw.run(parent.projectID, documentID)).toThrow(/database is locked/)
          blockedPublicationWrites.push(stage)
        }
        judgePublicationControl.tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
          override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
            super.end(time, exit)
            // This tracer wraps only the actual blocking-judge boundary. At the successful receipt-lock acquisition
            // the publication writer must already be excluded, before the final evidence reads or judge call.
            if (this.name === "WorkflowReceiptCustody.acquire" && Exit.isSuccess(exit))
              assertWriterBlocked("receipt-acquire")
          }
        }(options) })
        judgePublicationControl.atProvider = Effect.sync(() => assertWriterBlocked("provider"))
      }
      if (scopedJudge) {
        judgeEvidence.readHead = command("rev-parse", "HEAD")
        expect(yield* verifiedPackages()).toHaveLength(0)
        relayControl.beforeTerminal = Effect.gen(function* () {
          const proofs = yield* verifiedPackages()
          expect(proofs).toHaveLength(1)
          const proof = Schema.decodeUnknownSync(definition.data)(proofs[0]!.data)
          expect(proof).toMatchObject({ reviewID: review.id, hostedChecksDigest: review.data.hostedChecksDigest,
            expected: hold.expected, target: hold.target, assistantMessageID: hold.assistantMessageID, testCases })
          const report = yield* Effect.promise(() => readFile(path.join(receipts, `package-report-${proof.reportSHA256}.xml`)))
          expect(createHash("sha256").update(report).digest("hex")).toBe(proof.reportSHA256)
          expect(yield* readUnsettledLedger).toEqual(beforeTerminal)
          proofAtTransition.push(proofs[0]!.id)
          terminalOrder.push("durable-package-proof")
        }).pipe(Effect.orDie)
      }
      const settled = yield* invoke(withdrawPublication ? "publication_withdrawn_after_guard" : mode)
      if (publishedGraph && (withdrawPublication || rawAliasAfterGuard || publicationWriter)) {
        expect(settled.result).toMatchObject({
          type: "error", value: expect.stringContaining("WORKFLOW_TRANSITION_ESCALATE"),
        })
        expect(judgeBoundaryErrors).toMatchObject([rawAliasAfterGuard
          ? { reason: "WORKFLOW_HOSTED_RESULT_BLOB_MISMATCH", detail: `raw-bytes: ${rawAliasAfterGuard}` }
          : { reason: publicationWriter ? "WORKFLOW_PUBLICATION_ACQUISITION" : "WORKFLOW_PUBLICATION_UNPUBLISHED" }])
        expect(calls).toMatchObject({ provider: 3, transition: 3, judges: [], reply: undefined })
        expect(providerCalls).toEqual([])
        expect(calls.package).toHaveLength(1)
        const proofs = yield* verifiedPackages()
        expect(proofs.map((event) => event.id)).toEqual(proofAtTransition)
        expect(proofs).toHaveLength(1)
        const ledger = yield* LedgerRead.entries(ledgerPath)
        const round = ledger.slice(beforeTerminal.length)
        expect(round.filter((entry) => entry.event === "checklist-item")).toEqual([
          expect.objectContaining({ item: "tui-typecheck", verdict: "pass" }),
          expect.objectContaining({ item: "repo-guards", verdict: "pass" }),
          expect.objectContaining({ item: "diagnostic-regression-judge", verdict: "fail",
            graded_by: "judge:unavailable(hosted-review)" }),
          expect.objectContaining({ item: "package-verification", verdict: "pass", host_check: "package-verification" }),
          expect.objectContaining({ item: "cold-review", verdict: rawAliasAfterGuard ? "fail" : "pass", host_check: "cold-review" }),
        ])
        expect(ledger.at(-1)).toMatchObject({
          event: "workflow-disposition",
          checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
          evaluation: { outcome: "escalate",
            failing: rawAliasAfterGuard ? ["diagnostic-regression-judge", "cold-review"] : ["diagnostic-regression-judge"] },
        })
        expect((yield* relay.audit(token)).chain_intact).toBe(true)
        expect(yield* relay.currentStep(token, bound.binding)).toMatchObject({
          state: "awaiting-human", position: previous.position, attempt: previous.attempt,
        })
        expect(yield* store.entries(child.id)).toEqual(original)
        expect(yield* admittedRows()).toEqual(admitted)
        if (publicationWriter) {
          expect(judgeBoundaryErrors[0]).toBeInstanceOf(RelayWorkflowBinding.Held)
          expect(judgeCustodyAttempts).toBe(0)
          expect(yield* authoring.get(documentID)).toEqual(publishedBefore)
          yield* Effect.sync(() => { publicationWriter.exec("ROLLBACK") })
          const config = Context.get(context, Config.Service)
          const skills = Context.get(context, SkillV2.Service)
          const fs = yield* FSUtil.Service
          const port = yield* WorkflowRelayV2.publication(relay, parent, {
            store, seats: MaestroSeats.make([]), atlas: { config, git, fs, skills },
          })
          // Reacquire both real reservations independently of the already spent terminal checkpoint.
          const reacquired = yield* RelayWorkflowBinding.protect(port, bound.binding.definition,
            WorkflowReceiptCustody.hold(directory, Effect.succeed(true)),
          )
          expect(reacquired).toBe(true)
          expect(yield* LedgerRead.entries(ledgerPath)).toEqual(ledger)
          expect(yield* verifiedPackages()).toEqual(proofs)
          expect(calls.judges).toEqual([])
          expect(providerCalls).toEqual([])
        }
        return
      }
      const bootstrap = mode === "guard-bootstrap"
      if (bootstrap) {
        expect(settled.result).toMatchObject({ type: "error", value: expect.stringContaining("WORKFLOW_TRANSITION_GATE_FAIL") })
        expect(yield* current()).toMatchObject({ state: "active", position: previous.position, attempt: previous.attempt + 1 })
      } else {
        if (settled.result.type === "error") {
          const reasons = typeof settled.result.value === "string"
            ? settled.result.value.match(/\b(?:WORKFLOW|RUNNER)_[A-Z0-9_]+\b/g) ?? [] : []
          const detail = {
            reasons, commands: commandResults, packageProofs: (yield* verifiedPackages()).length,
            judge: judgeEvidence.unavailable ?? (judgeEvidence.observed ? "recorded" : "not-invoked"),
          }
          return yield* Effect.die(`Expected the published guard Task to complete. ${JSON.stringify(detail)}`)
        }
        expect(Schema.decodeUnknownSync(TaskTool.Output)(settled.output?.structured)).toMatchObject({
          sessionID: child.id, text: workerReply,
        })
        expect((yield* current()).state).toBe("complete")
      }
      expect(publishedGuardResults).toEqual([{ exitCode: 0,
        stdout: expect.stringContaining("guards: 1 rules, 2 changed paths, 0 gate and 0 warn findings, 0 errors."),
      }])
      expect(publishedGuardResults[0]?.stdout.includes("BOOTSTRAP: the base has no guard rules yet")).toBe(bootstrap)
      expect(yield* command("ls-tree", "-r", "--name-only", base, "--", "script/guards/rules"))
        .toBe("script/guards/rules/conflict-markers.toml")
      expect(calls).toMatchObject({ provider: publishedGraph ? 3 : 1,
        judges: bootstrap ? [] : [publishedJudge.judge], transition: publishedGraph ? 3 : 1,
        reply: bootstrap ? undefined : hold.assistantMessageID })
      expect(calls.package).toHaveLength(1)
      const proofs = yield* verifiedPackages()
      expect(proofs).toHaveLength(1)
      const ledger = yield* LedgerRead.entries(ledgerPath)
      expect(ledger).toEqual(expect.arrayContaining([
        expect.objectContaining({ event: "checklist-item", item: "tui-typecheck", verdict: "pass" }),
        expect.objectContaining({ event: "checklist-item", item: "repo-guards", verdict: bootstrap ? "fail" : "pass",
          graded_by: "deterministic", oracle: createHash("sha256").update(publishedGuardCommand).digest("hex") }),
        expect.objectContaining({ event: "checklist-item", item: scopedJudge ? "cold-review" : "review", verdict: "pass", host_check: "cold-review" }),
      ]))
      if (bootstrap) expect(ledger.some((entry) => entry.event === "checklist-item" && entry.item === "semantic")).toBe(false)
      if (scopedJudge) {
        const observed = judgeEvidence.observed
        if (!observed) return yield* Effect.die("Missing the scoped judge's native evidence")
        const diff = yield* git.run(["diff", "--no-ext-diff", "--no-textconv", head, "--", ...writePaths], { cwd: directory })
        expect(diff.exitCode).toBe(0)
        expect(diff.truncated).toBe(false)
        expect(observed).toMatchObject({ head, diff: diff.text(),
          worktree: { directory, paths: [...publishedJudge.context], scopePaths: [] },
          commands: [{ item: "tui-typecheck", exitCode: 0 }, { item: "repo-guards", exitCode: 0 }],
        })
        expect(observed.files).toEqual(yield* Effect.promise(() => Promise.all(publishedJudge.context.map(async (file) => ({
          name: path.basename(file), text: await readFile(path.join(directory, file), "utf8"),
        })))))
        expect(providerCalls).toHaveLength(1)
        const request = providerCalls[0]!
        expect(request.tool.name).toBe("submit_verdict")
        expect(request.prompt).toContain(publishedJudge.judge)
        expect(request.prompt).toContain(`--- computed.diff ---\n${diff.text()}`)
        for (const file of observed.files)
          expect(request.prompt).toContain(`--- ${file.name} ---\n${file.text}`)
        expect(proofAtTransition).toEqual([proofs[0]!.id])
        expect(terminalOrder).toEqual(["durable-package-proof",
          ...(publishedGraph ? ["prepare-rerun:start", "prepare-rerun:exit:0"] : []),
          "tui-typecheck:start", "tui-typecheck:exit:0",
          "repo-guards:start", "repo-guards:exit:0", "judge:invoke", "judge:pass",
          "package-verification:start", "package-verification:pass", "cold-review:start", "cold-review:pass"])
        expect(terminalHostChecks).toEqual(["package-verification", "cold-review"].map((name) =>
          expect.objectContaining({
            request: { token, sessionID: child.id, gateID: "acceptance.verify", check: { id: name, hostCheck: name }, revision: head },
            result: expect.objectContaining({ name, status: "pass", provenance: expect.objectContaining({
              source: "host-check", sessionID: parent.id, projectID: parent.projectID, revision: head,
            }) }),
          })))
        const round = ledger.slice(beforeTerminal.length)
        const checks = round.filter((entry) => entry.event === "checklist-item")
        expect(checks).toEqual([
          expect.objectContaining({ item: "tui-typecheck", verdict: "pass", oracle: createHash("sha256").update(publishedTypecheckCommand).digest("hex") }),
          expect.objectContaining({ item: "repo-guards", verdict: "pass", oracle: createHash("sha256").update(publishedGuardCommand).digest("hex") }),
          expect.objectContaining({ item: "diagnostic-regression-judge", verdict: "pass", oracle: createHash("sha256").update(publishedJudge.judge).digest("hex") }),
          ...terminalHostChecks.map(({ request, result }) => expect.objectContaining({
            item: request.check.id, host_check: request.check.hostCheck, verdict: "pass",
            event_id: result.provenance.eventID, revision: head,
          })),
        ])
        expect(checks.map((entry) => entry.item)).toEqual(publishedTerminalControls)
        expect(checks.every((entry) => entry.wp === "acceptance.verify")).toBe(true)
        expect(round.filter((entry) => entry.event === "workflow-disposition")).toHaveLength(1)
        expect(checks[3]?.event_id).not.toBe(proofs[0]!.id)
        if (publishedGraph) {
          const regressions = round.filter((entry) => entry.event === "regression-item")
          expect(regressions).toEqual([expect.objectContaining({ wp: "acceptance.verify", item: "git-pin-and-exact-overlay",
            seq: expect.any(Number), verdict: "pass", oracle: prepareOracle })])
          // The evaluator executes previous commands first, but signs current checks before regression rows.
          expect(round.indexOf(regressions[0]!)).toBeGreaterThan(round.indexOf(checks[4]!))
          expect(prepareExits).toEqual([0, 0])
          expect(yield* Effect.promise(() => Bun.file(path.join(directory, candidateFile)).text())).toBe(fixtureTest)
          expect(yield* store.entries(child.id)).toEqual(original)
          expect(yield* admittedRows()).toEqual(admitted)
          const replay = yield* invoke("published_graph_replay")
          expect(replay.result.type).not.toBe("error")
          expect(Schema.decodeUnknownSync(TaskTool.Output)(replay.output?.structured)).toMatchObject({
            sessionID: child.id, text: workerReply,
          })
          expect(calls).toMatchObject({ provider: 3, transition: 3, judges: [publishedJudge.judge], reply: hold.assistantMessageID })
          expect(calls.package).toHaveLength(1)
          expect(yield* verifiedPackages()).toEqual(proofs)
          expect(yield* LedgerRead.entries(ledgerPath)).toEqual(ledger)
          expect(yield* admittedRows()).toEqual(admitted)
          expect(yield* store.entries(child.id)).toEqual(original)
        }
      }
      expect(ledger.at(-1)).toMatchObject({ event: "workflow-disposition",
        checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
        evaluation: { outcome: bootstrap ? "gate-fail" : "complete", failing: bootstrap ? ["repo-guards"] : [] },
      })
      if (bootstrap) {
        const feedback = yield* Effect.promise(() => readFile(path.join(arm, `feedback_${previous.wp}`), "utf8"))
        expect(JSON.parse(feedback)).toMatchObject({ controls: [{ id: "repo-guards", exitCode: 0,
          output: expect.stringContaining("BOOTSTRAP: the guard runner used the candidate checkout"),
        }] })
      }
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      if (publishedGraph) {
        expect(blockedPublicationWrites).toEqual(["receipt-acquire", "provider"])
        // A real writer succeeds after the protected judge and terminal replay release the reservation.
        yield* authoring.unpublish(documentID)
        expect(yield* authoring.get(documentID)).toMatchObject({ active: false, activeVersionId: null })
        yield* WorkflowReceiptCustody.hold(directory, Effect.void)
        const prepareRerun = ledger.find((entry) => entry.event === "regression-item")
        const terminalDisposition = ledger.at(-1)
        if (!contractDisposition || !prepareResult || !prepareDisposition || !prepareRerun || !terminalDisposition)
          return yield* Effect.die("Missing durable pinned-publication ledger evidence")
        expect(terminalDisposition.checkpoint).toEqual({
          binding: bound.binding, phase: "pending",
          settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected },
        })
        const packageEvent = proofs[0]!
        const packageProof = Schema.decodeUnknownSync(definition.data)(packageEvent.data)
        const publication = acquired.definition.publication
        console.log(`SOL_PUBLISHED_GRAPH_RECEIPT ${JSON.stringify({
          result: "PASS", scope: "synthetic-authority-hosted-native-task",
          publication: {
            documentID: publication.documentID, activeVersionID: publication.activeVersionID,
            immutableVersionBodyChecksum: publication.immutableVersionBodyChecksum,
            rawVersionBodySHA256,
          },
          materializationDigest: acquired.definition.materialization.digest,
          workPackages: acquired.sprint.work_packages.map((item) => item.id),
          contract: { dispositionSequence: contractDisposition.seq },
          prepare: {
            item: prepareResult.item, sequence: prepareResult.seq, oracle: prepareResult.oracle,
            dispositionSequence: prepareDisposition.seq,
          },
          hold: { assistantMessageID: hold.assistantMessageID, ...hold.expected },
          packageProof: { eventID: packageEvent.id, reportSHA256: packageProof.reportSHA256,
            reviewID: packageProof.reviewID, hostedChecksDigest: packageProof.hostedChecksDigest },
          terminal: {
            dispositionSequence: terminalDisposition.seq,
            prepareRerun: { item: prepareRerun.item, sequence: prepareRerun.seq, oracle: prepareRerun.oracle, verdict: prepareRerun.verdict },
            checks: ledger.slice(beforeTerminal.length).filter((entry) => entry.event === "checklist-item")
              .map((entry) => ({ id: entry.item, sequence: entry.seq, verdict: entry.verdict, eventID: entry.event_id })),
            executionOrder: terminalOrder,
            publicationWriterBlockedAt: blockedPublicationWrites,
          },
          actions: { run: actionsRun, job: actionsJob, attempt: actionsAttempt },
        })}`)
      }
      return
    }
    if (mode === "c-replaced") {
      const fs = yield* FSUtil.Service
      const challenge = hold.challenge
      const target = hold.target
      const approvedReview = yield* supplyC(challenge, testCases)
      processControl.afterGuard = Effect.gen(function* () {
        delete processControl.afterGuard
        const proofs = yield* verifiedPackages()
        expect(proofs).toHaveLength(1)
        const saved = Schema.decodeUnknownSync(definition.data)(proofs[0]!.data)
        expect(saved).toMatchObject({ reviewID: approvedReview.id, hostedChecksDigest: approvedReview.data.hostedChecksDigest,
          target, expected: hold.expected, assistantMessageID: hold.assistantMessageID, testCases })
        const replacement = yield* WorkflowReceiptCustody.hold(directory, supplyC(challenge, testCases, "APPROVE", true)).pipe(Effect.orDie)
        expect(replacement.id).not.toBe(saved.reviewID)
        expect(replacement.data.hostedChecksDigest).not.toBe(saved.hostedChecksDigest)
        // The normal cold-review validator accepts the replacement. Only its binding to the durable package proof differs.
        const current = yield* WorkflowSettlementV2.coldReview({ db: database.db, git, fs }, {
          sessionID: parent.id, projectID: parent.projectID, planID: planRevisionID, validationRecordID,
          taskID: child.id, directory, worktree: directory,
        }, target, challenge).pipe(Effect.orDie)
        expect(current).toMatchObject({ target, reviewID: replacement.id,
          hostedChecksDigest: replacement.data.hostedChecksDigest, tests: testCases })
        yield* WorkflowSettlementV2.verifyRetainedPackage(fs, directory, saved.reportSHA256).pipe(Effect.orDie)
      })
      yield* expectResumeHold(mode, "WORKFLOW_TRANSITION_GATE_FAIL")
      expect(judgeBoundaryErrors).toHaveLength(1)
      expect(judgeBoundaryErrors).toMatchObject([{ reason: "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED" }])
      expect(calls).toMatchObject({ provider: 1, judges: [], transition: 1, reply: undefined })
      expect(calls.package).toHaveLength(1)
      const proofs = yield* verifiedPackages()
      expect(proofs).toHaveLength(1)
      expect(Schema.decodeUnknownSync(definition.data)(proofs[0]!.data)).toMatchObject({
        reviewID: approvedReview.id, hostedChecksDigest: approvedReview.data.hostedChecksDigest,
      })
      const ledger = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      expect(ledger.filter((entry) => entry.event === "checklist-item").slice(0, 4)).toEqual([
        expect.objectContaining({ item: "tui-typecheck", verdict: "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "repo-guards", verdict: "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "semantic", verdict: "fail", graded_by: "judge:unavailable(hosted-review)" }),
        expect.objectContaining({ item: "review", verdict: "fail", host_check: "cold-review" }),
      ])
      expect(ledger.at(-1)).toMatchObject({
        event: "workflow-disposition",
        checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
        evaluation: { outcome: "gate-fail", failing: ["semantic", "review"] },
      })
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      expect(yield* store.entries(child.id)).toEqual(original)
      expect(yield* admittedRows()).toEqual(admitted)
      return
    }
    if (withdrawDuringGuard) {
      const digest = yield* proof({ base: head, head: result.tree, tree: result.tree, snapshot,
        challenge: hold.challenge, cases: testCases })
      yield* recordReview("code", codeArtifact, digest)
      processControl.afterGuard = mode === "c-withdrawn"
        ? Effect.promise(() => rename(path.join(receipts, `${result.tree}.json`), path.join(root, "withdrawn.json")))
        : mode === "junit-withdrawn" ? Effect.gen(function* () {
          const proofs = yield* verifiedPackages()
          expect(proofs).toHaveLength(1)
          const proof = Schema.decodeUnknownSync(definition.data)(proofs[0]!.data)
          const exactReport = path.join(receipts, `package-report-${proof.reportSHA256}.xml`)
          yield* Effect.promise(() => rename(exactReport, path.join(root, "withdrawn-junit.xml")))
        }) : recordReview("code", codeArtifact, digest, "FIX_FIRST").pipe(Effect.asVoid, Effect.orDie)
      yield* expectResumeHold(mode, "WORKFLOW_TRANSITION_GATE_FAIL")
      expect(calls).toMatchObject({ provider: 1, judges: [], transition: 1, reply: undefined })
      expect(calls.package).toHaveLength(1)
      expect(yield* verifiedPackages()).toHaveLength(1)
      const ledger = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      expect(ledger.filter((entry) => entry.event === "checklist-item").slice(0, 4)).toEqual([
        expect.objectContaining({ item: "tui-typecheck", verdict: "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "repo-guards", verdict: "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "semantic", verdict: "fail", graded_by: "judge:unavailable(hosted-review)" }),
        expect.objectContaining({ item: "review", verdict: mode === "junit-withdrawn" ? "pass" : "fail", host_check: "cold-review" }),
      ])
      expect(ledger.at(-1)).toMatchObject({
        event: "workflow-disposition",
        checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
        evaluation: { outcome: "gate-fail", failing: mode === "junit-withdrawn" ? ["semantic"] : ["semantic", "review"] },
      })
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      expect(yield* store.entries(child.id)).toEqual(original)
      expect(yield* admittedRows()).toEqual(admitted)
      return
    }
    if (mode === "competing") {
      yield* supplyC(hold.challenge, testCases)
      yield* verifyHeld("real_competing_reply", "WORKFLOW_CODE_REVIEW_COMPETING_REPLY")
      expect(yield* verifiedPackages()).toHaveLength(0)
      return
    }
    if (mode === "guard-failure" || mode === "typecheck-failure") {
      const typecheckFailed = mode === "typecheck-failure"
      const failed = typecheckFailed ? "tui-typecheck" : "repo-guards"
      yield* supplyC(hold.challenge, testCases)
      yield* expectResumeHold(`${failed}_failed_inside_relay`, "WORKFLOW_TRANSITION_GATE_FAIL")
      expect(calls).toMatchObject({ provider: 1, judges: [], transition: 1, reply: undefined })
      expect(calls.package).toHaveLength(1)
      expect(yield* verifiedPackages()).toHaveLength(1)
      const view = yield* current()
      expect(view).toMatchObject({ state: "active", position: previous.position, attempt: previous.attempt + 1 })
      expect(view.pending).toBeUndefined()
      expect(view.ledgerSeq).toBeGreaterThan(previous.ledgerSeq)
      const ledger = yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))
      const verdicts = ledger.filter((entry) => entry.event === "checklist-item")
      expect(verdicts.filter((entry) => entry.item === "tui-typecheck" || entry.item === "repo-guards")).toEqual([
        expect.objectContaining({ item: "tui-typecheck", verdict: typecheckFailed ? "fail" : "pass", graded_by: "deterministic" }),
        expect.objectContaining({ item: "repo-guards", verdict: typecheckFailed ? "pass" : "fail", graded_by: "deterministic" }),
      ])
      expect(verdicts.some((entry) => entry.item === "semantic")).toBe(false)
      expect(ledger.at(-1)).toMatchObject({
        event: "workflow-disposition", seq: view.ledgerSeq,
        checkpoint: { settlement: { assistantMessageID: hold.assistantMessageID, expected: hold.expected } },
        evaluation: { outcome: "gate-fail", failing: [failed] },
      })
      expect((yield* relay.audit(token)).chain_intact).toBe(true)
      const feedback = yield* Effect.promise(() => readFile(path.join(arm, `feedback_${previous.wp}`), "utf8"))
      expect(JSON.parse(feedback)).toMatchObject({ controls: [{
        id: failed, command: typecheckFailed ? typecheckCommand : guardCommand, exitCode: expect.any(Number),
        output: expect.stringContaining(typecheckFailed ? "TS2322" : "trailing whitespace"),
      }] })
      expect(yield* store.entries(child.id)).toEqual(original)
      expect(yield* admittedRows()).toEqual(admitted)
      return
    }
    if (earlyC) {
      yield* verifyHeld("premature_c_after_hold", "WORKFLOW_HOSTED_C_CHALLENGE_MISMATCH")
      expect(yield* Effect.promise(async () => (await stat(earlyC.file)).atimeMs)).toBeGreaterThan(earlyC.unreadAt)
      expect(yield* WorkflowRecordsV2.reviewHolds(database.db, child.id)).toEqual(holds)
      expect(yield* verifiedPackages()).toHaveLength(0)
    }
    yield* supplyC(hold.challenge, testCases, "FIX_FIRST")
    yield* verifyHeld("fix_first", WorkflowReviewV2.NOT_APPROVED)
    const wrongChallenge = `${hold.challenge[0] === "0" ? "1" : "0"}${hold.challenge.slice(1)}`
    yield* supplyC(wrongChallenge, testCases)
    yield* verifyHeld("wrong_challenge", "WORKFLOW_HOSTED_C_CHALLENGE_MISMATCH")
    yield* supplyC(hold.challenge, testCases.slice(0, 1))
    yield* verifyHeld("partial_c", "WORKFLOW_HOSTED_PACKAGE_CASE_ORACLE_MISMATCH")
    const wrongNames = testCases.map((entry, index) => index === 1 ? { ...entry, name: "replacement case" } : entry)
    expect(wrongNames).toHaveLength(testCases.length)
    yield* supplyC(hold.challenge, wrongNames)
    yield* verifyHeld("equal_count_wrong_case", "WORKFLOW_HOSTED_PACKAGE_CASE_ORACLE_MISMATCH")
    expect(yield* verifiedPackages()).toHaveLength(0)
    yield* supplyC(hold.challenge, testCases)
    const position = yield* workflow.current(bound)
    const rejected = yield* workflow.settle(position, {
      assistantMessageID: competingID, expected: hold.expected,
    }).pipe(Effect.exit)
    if (!Exit.isFailure(rejected)) return yield* Effect.die("The competing assistant must never grade the hosted hold")
    expect(Cause.squash(rejected.cause)).toMatchObject({ reason: "WORKFLOW_CODE_REVIEW_REPLY_MISMATCH" })
    const wrongLedger = yield* workflow.settle(position, {
      assistantMessageID: SessionMessage.ID.make(hold.assistantMessageID),
      expected: { ...hold.expected, ledgerSeq: hold.expected.ledgerSeq + 1 },
    }).pipe(Effect.exit)
    if (!Exit.isFailure(wrongLedger)) return yield* Effect.die("A wrong ledger must never grade the hosted hold")
    expect(Cause.squash(wrongLedger.cause)).toMatchObject({ reason: "WORKFLOW_CODE_REVIEW_POSITION_MISMATCH" })
    const retry = path.join(arm, `retry_${previous.wp}`)
    yield* Effect.promise(() => writeFile(retry, `${previous.attempt + 1}\n`, { flag: "wx" }))
    expect((yield* current()).attempt).toBe(previous.attempt + 1)
    const staleView = yield* workflow.settle(position, {
      assistantMessageID: SessionMessage.ID.make(hold.assistantMessageID), expected: hold.expected,
    }).pipe(Effect.exit)
    if (!Exit.isFailure(staleView)) return yield* Effect.die("A captured view must not authorize a stale hosted attempt")
    expect(Cause.squash(staleView.cause)).toMatchObject({ reason: "WORKFLOW_CODE_REVIEW_POSITION_MISMATCH" })
    yield* expectResumeHold("wrong_held_attempt", "WORKFLOW_CODE_REVIEW_POSITION_MISMATCH")
    yield* Effect.promise(() => rm(retry))
    expect((yield* current()).attempt).toBe(previous.attempt)
    const candidateListing = yield* command("diff", "--name-status", head)
    delete process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
    expect(yield* command("diff", "--name-status", head)).toBe(candidateListing)
    yield* expectResumeHold("order_pin_missing", "WORKFLOW_GIT_ORDER_CHANGED")
    process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
    yield* expectUnadvanced()
    delete process.env.ORCHESTRA_REVIEW_CI_REPOSITORY
    yield* verifyHeld("repository_pin_missing", "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED")
    process.env.ORCHESTRA_REVIEW_CI_REPOSITORY = "fixture/unrelated"
    yield* verifyHeld("repository_pin_changed", "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED")
    process.env.ORCHESTRA_REVIEW_CI_REPOSITORY = env.ORCHESTRA_REVIEW_CI_REPOSITORY
    yield* command("config", "--local", "diff.orderFile", sameOrder)
    expect(yield* command("diff", "--name-status", head)).toBe(candidateListing)
    yield* expectResumeHold("same_output_order_changed", "WORKFLOW_GIT_ORDER_CHANGED")
    process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = sameOrder
    expect(yield* command("diff", "--name-status", head)).toBe(candidateListing)
    yield* expectResumeHold("matching_non_null_order", "WORKFLOW_GIT_ORDER_CHANGED")
    process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE = env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
    yield* command("config", "--local", "diff.orderFile", "/dev/null")
    yield* expectUnadvanced()
    delete process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE
    yield* expectResumeHold("guard_pin_missing", "WORKFLOW_GUARD_BASE_UNAVAILABLE")
    process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE = fixtureRepo.head
    yield* expectResumeHold("guard_pin_alternate_ancestor", "WORKFLOW_GUARD_BASE_UNAVAILABLE")
    process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE = base
    yield* expectUnadvanced()
    const guardObject = path.join(directory, ".git", "objects", base.slice(0, 2), base.slice(2))
    const savedGuardObject = path.join(root, "saved-guard-object")
    yield* Effect.promise(() => rename(guardObject, savedGuardObject))
    yield* expectResumeHold("guard_object_missing", "WORKFLOW_GUARD_BASE_UNAVAILABLE")
    yield* Effect.promise(() => rename(savedGuardObject, guardObject))
    const index = yield* command("rev-parse", "--path-format=absolute", "--git-path", "index")
    const originalIndex = yield* Effect.promise(() => readFile(index))
    yield* command("update-index", "--index-version", "4")
    expect(yield* Effect.promise(() => readFile(index))).not.toEqual(originalIndex)
    expect(yield* command("diff", "--cached", "--name-only", head)).toBe("")
    yield* expectResumeHold("index_changed", "WORKFLOW_INDEX_BYTES_CHANGED")
    // Read the arm itself here. The hosted entry point correctly refuses the changed index.
    expect(yield* relay.currentStep(token, bound.binding)).toMatchObject({
      position: previous.position, attempt: previous.attempt, ledgerSeq: previous.ledgerSeq, state: previous.state,
    })
    expect(calls).toMatchObject({ provider: 1, package: [], transition: 0, reply: undefined })
    expect(yield* admittedRows()).toEqual(admitted)
    yield* Effect.promise(() => writeFile(index, originalIndex))
    const signedC = path.join(receipts, `${result.tree}.json`)
    const withdrawnC = path.join(root, "withdrawn-code-receipt.json")
    packageControl.onAuthorize = Effect.promise(() => rename(signedC, withdrawnC))
    yield* expectResumeHold("c_withdrawn_during_package", "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED")
    delete packageControl.onAuthorize
    yield* Effect.promise(() => rename(withdrawnC, signedC))
    yield* expectUnadvanced(1)
    expect(yield* verifiedPackages()).toHaveLength(0)
    // Reissue the exact tree and challenge with a new signed digest and matching code approval during authorization.
    packageControl.onAuthorize = supplyC(hold.challenge, testCases, "APPROVE", true).pipe(Effect.asVoid, Effect.orDie)
    yield* expectResumeHold("c_replaced_during_package", "WORKFLOW_HOSTED_PACKAGE_REVIEW_CHANGED")
    delete packageControl.onAuthorize
    yield* supplyC(hold.challenge, testCases)
    yield* expectUnadvanced(2)
    expect(yield* verifiedPackages()).toHaveLength(0)
    // The runner is already authorized when the pinned Git object disappears. Recheck before the judge or arm advance.
    packageControl.onAuthorize = Effect.promise(() => rename(guardObject, savedGuardObject))
    yield* expectResumeHold("guard_object_lost_during_package", "WORKFLOW_GUARD_BASE_UNAVAILABLE")
    delete packageControl.onAuthorize
    yield* Effect.promise(() => rename(savedGuardObject, guardObject))
    expect(calls).toMatchObject({ provider: 1, transition: 0, reply: undefined })
    expect(calls.package).toHaveLength(3)
    expect(yield* verifiedPackages()).toHaveLength(0)
    const custodyLock = path.join(receipts, ".workflow-custody.lock")
    let driftedInReview = false
    gitControl.afterRun = (args) => Effect.gen(function* () {
      if (args[0] !== "diff" || !args.includes("--binary") || !args.includes(result.tree)) return
      if (!(yield* Effect.promise(() => stat(custodyLock).then((entry) => entry.isDirectory(), () => false)))) return
      delete gitControl.afterRun
      // This deliberately bypasses the operator's lock to exercise the Git check after the awaited code review.
      yield* command("config", "--local", "diff.orderFile", sameOrder)
      driftedInReview = true
    })
    yield* expectResumeHold("git_order_changed_during_final_review", "WORKFLOW_GIT_ORDER_CHANGED")
    expect(driftedInReview).toBe(true)
    expect(yield* command("diff", "--name-status", head)).toBe(candidateListing)
    yield* command("config", "--local", "diff.orderFile", "/dev/null")
    yield* expectUnadvanced(4)
    expect(yield* verifiedPackages()).toHaveLength(0)

    let deniedAtAppend = 0
    yield* events.project(definition, () => Effect.gen(function* () {
      // Event projectors run after the review callback and before the durable insert.
      expect(yield* (database.inTransaction ?? Effect.succeed(false))).toBe(true)
      expect(yield* verifiedPackages()).toHaveLength(0)
      const attempt = yield* Effect.exit(WorkflowReceiptCustody.hold(directory,
        Effect.promise(() => rename(signedC, withdrawnC)),
      ))
      if (!Exit.isFailure(attempt)) return yield* Effect.die("Custodian withdrew C during package append")
      expect(Cause.squash(attempt.cause)).toMatchObject({ reason: "WORKFLOW_HOSTED_CUSTODY_BUSY" })
      deniedAtAppend++
    }))
    // Stop after the proof insert and before invoking Relay, so there is no pending arm checkpoint to reconcile.
    relayControl.interruptBeforePending = true
    yield* expectResumeHold("proof_written_before_relay_interrupt", "WORKFLOW_FIXTURE_INTERRUPTED_BEFORE_RELAY")
    relayControl.interruptBeforePending = false
    const beforeResume = yield* verifiedPackages()
    expect(beforeResume).toHaveLength(1)
    expect(deniedAtAppend).toBe(1)
    yield* WorkflowReceiptCustody.hold(directory, Effect.void)
    expect(calls.package).toHaveLength(5)
    expect((yield* current()).pending).toBeUndefined()
    expect((yield* current()).ledgerSeq).toBe(previous.ledgerSeq)
    process.env.GITHUB_RUN_ATTEMPT = String(Number(actionsAttempt) + 1)
    yield* expectResumeHold("other_attempt_without_recovery_authority", "WORKFLOW_PACKAGE_PROOF_ATTEMPT_CHANGED").pipe(
      Effect.ensuring(Effect.sync(() => { process.env.GITHUB_RUN_ATTEMPT = actionsAttempt })),
    )
    expect(yield* verifiedPackages()).toEqual(beforeResume)
    expect(calls).toMatchObject({ provider: 1, judges: [], transition: 0, reply: undefined })
    expect(calls.package).toHaveLength(5)
    const retainedProof = Schema.decodeUnknownSync(definition.data)(beforeResume[0]!.data)
    const retainedReport = path.join(receipts, `package-report-${retainedProof.reportSHA256}.xml`)
    const savedReport = path.join(root, "saved-package-report.xml")
    yield* Effect.promise(() => rename(retainedReport, savedReport))
    yield* expectResumeHold("retained_report_missing", "WORKFLOW_PACKAGE_PROOF_REPORT_UNAVAILABLE")
    yield* Effect.promise(() => rename(savedReport, retainedReport))
    expect(yield* verifiedPackages()).toEqual(beforeResume)
    expect(calls).toMatchObject({ provider: 1, judges: [], transition: 0, reply: undefined })
    expect(calls.package).toHaveLength(5)
    const settled = yield* invoke("valid_c")
    expect(settled.result.type).not.toBe("error")
    expect(Schema.decodeUnknownSync(TaskTool.Output)(settled.output?.structured)).toMatchObject({
      sessionID: child.id, text: workerReply,
    })
    expect(calls.reply).toBe(hold.assistantMessageID)
    expect(calls.provider).toBe(1)
    expect(calls.package).toHaveLength(5)
    expect(calls.judges).toEqual([judgeCriterion])
    expect(calls.transition).toBe(1)
    expect((yield* current()).state).toBe("complete")
    expect(yield* LedgerRead.entries(path.join(arm, RelayArm.Files.ledger))).toEqual(expect.arrayContaining([
      expect.objectContaining({ event: "checklist-item", item: "tui-typecheck", verdict: "pass", graded_by: "deterministic" }),
      expect.objectContaining({ event: "checklist-item", item: "repo-guards", verdict: "pass", graded_by: "deterministic" }),
      expect.objectContaining({ event: "checklist-item", item: "semantic", verdict: "pass" }),
    ]))
    expect(yield* store.entries(child.id)).toEqual(original)
    expect(yield* admittedRows()).toEqual(admitted)
    yield* competingReply
    const afterCompletion = yield* store.entries(child.id)
    const repeated = yield* invoke("valid_c_replay")
    expect(repeated.result.type).not.toBe("error")
    expect(Schema.decodeUnknownSync(TaskTool.Output)(repeated.output?.structured)).toMatchObject({
      sessionID: child.id, text: workerReply,
    })
    expect(calls.reply).toBe(hold.assistantMessageID)
    expect(calls.provider).toBe(1)
    expect(calls.package).toHaveLength(5)
    expect(calls.judges).toEqual([judgeCriterion])
    expect(calls.transition).toBe(1)
    expect(yield* store.entries(child.id)).toEqual(afterCompletion)
    expect(yield* admittedRows()).toEqual(admitted)
    const verified = yield* verifiedPackages()
    expect(verified).toEqual(beforeResume)
    const packageProof = Schema.decodeUnknownSync(definition.data)(verified[0].data)
    expect(packageProof).toMatchObject({
      executionSessionID: child.id, assistantMessageID: hold.assistantMessageID, target: hold.target,
      actionsRunID: actionsRun, actionsJobID: actionsJob,
      actionsRunAttempt: actionsAttempt,
      testCases,
    })
    const report = yield* Effect.promise(() => readFile(path.join(receipts, `package-report-${packageProof.reportSHA256}.xml`)))
    expect(createHash("sha256").update(report).digest("hex")).toBe(packageProof.reportSHA256)
    expect(report.toString()).toContain(testCases[1].name)
  }).pipe(Effect.provide(graph))
})

test.skipIf(!actionsLinux)("hosted Task preserves the held reply across invalid evidence and settles exactly once with valid C", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root))))
}, 120_000)

test.skipIf(!actionsLinux)("a second native hold on the same tree rejects the first hold's signed C", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const root = yield* worktree
    const isolation = { key: generateKeyPairSync("ed25519") }
    yield* Effect.scoped(fixture(root, "challenge-isolation", isolation))
    // Use the same canonical checkout path and signing key with independent Task Sessions and custody state.
    yield* Effect.promise(async () => {
      await rm(root, { recursive: true, force: true })
      await mkdir(root)
    })
    yield* Effect.scoped(fixture(root, "challenge-isolation", isolation))
  })))
}, 120_000)

test.skipIf(!actionsLinux)("withdrawing retained JUnit before custody prevents the first durable package proof", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "retained-report-withdrawn"))))
}, 120_000)

test.skipIf(!actionsLinux)("valid hosted package reaches Relay but a failing repo guard suppresses its blocking judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "guard-failure"))))
}, 120_000)

test.skipIf(!actionsLinux)("failing TUI typecheck suppresses the hosted blocking judge even when the following guard passes", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "typecheck-failure"))))
}, 120_000)

test.skipIf(!actionsLinux)("hosted Task refuses another completed reply at its active checkpoint even with valid C", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "competing"))))
}, 120_000)

test.skipIf(!actionsLinux)("a signed C withdrawn by the end of the guard run holds before the blocking judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "c-withdrawn"))))
}, 120_000)

test.skipIf(!actionsLinux)("a code APPROVE superseded by the end of the guard run holds before the blocking judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "approval-withdrawn"))))
}, 120_000)

test.skipIf(!actionsLinux)("withdrawing the exact retained JUnit at guard completion holds before the blocking judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "junit-withdrawn"))))
}, 120_000)

test.skipIf(!actionsLinux)("a valid replacement C and code approval cannot use the original package proof at the judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "c-replaced"))))
}, 120_000)

test.skipIf(!actionsLinux)("the published guard using pinned rules reaches the hosted Task judge and appended checks run once in order", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "pinned-guard"))))
}, 120_000)

test.skipIf(!actionsLinux)("the immutable SOL publication settles prepare and all five terminal controls in one native Task", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "published-graph"))))
}, 120_000)

test.skipIf(!actionsLinux)("the exact published hosted Task refuses a blocking judge after real publication withdrawal", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) =>
    fixture(root, "published-graph", undefined, "withdraw-publication"),
  )))
}, 120_000)

test.skipIf(!actionsLinux)("the immutable SOL Task refuses a busy publication before taking judge receipt custody", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) =>
    fixture(root, "published-graph", undefined, "publication-writer-busy"),
  )))
}, 120_000)

test.skipIf(!actionsLinux)("the immutable SOL Task refuses a Git-normalized source before issuing the held tree challenge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) =>
    fixture(root, "published-graph", undefined, "raw-source-before-hold"),
  )))
}, 120_000)

test.skipIf(!actionsLinux)("the immutable SOL Task refuses a Git-normalized test file before issuing the held tree challenge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) =>
    fixture(root, "published-graph", undefined, "raw-test-before-hold"),
  )))
}, 120_000)

test.skipIf(!actionsLinux)("the immutable SOL Task refuses Git-normalized source or test bytes at the blocking judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.forEach(["raw-source-before-judge", "raw-test-before-judge"] as const, (control) =>
    Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "published-graph", undefined, control))),
  ))
}, 120_000)

test.skipIf(!actionsLinux)("a pinned rules-tree read failure bootstraps with exit zero and holds the hosted Task before judgment", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "guard-bootstrap"))))
}, 120_000)

test.skipIf(!actionsLinux)("the final hosted judge refuses literal Git order drift even when the diff order is identical", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "resume", undefined, "git-order"))))
}, 120_000)

test.skipIf(!actionsLinux)("the native terminal gate reruns the accepted published prepare command before judging", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "resume", undefined, "prepare-fail"))))
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "resume", undefined, "prepare-pass"))))
}, 120_000)

test.skipIf(!actionsLinux)("a valid C and APPROVE replaced after the successful published prepare rerun hold before the judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "resume", undefined, "prepare-replace-c"))))
}, 120_000)

test.skipIf(!actionsLinux)("a native Standard code review records authenticated C and resumes the original held Task", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "code-review"))))
}, 120_000)

test.skipIf(!actionsLinux)("native code review rejects a later completed assistant instead of the held reply", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "code-review-competing"))))
}, 120_000)

test.skipIf(!actionsLinux)("withdrawing the exact retained JUnit after the successful published prepare rerun holds before the judge", async () => {
  expectSpawn(import.meta.path)
  await Effect.runPromise(Effect.scoped(Effect.flatMap(worktree, (root) => fixture(root, "resume", undefined, "prepare-withdraw-junit"))))
}, 120_000)
