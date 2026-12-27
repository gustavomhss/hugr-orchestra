import {ReviewScratch} from "@orchestra/core/review-toolkit/scratch-copy"
import {withTaskRunner,taskAnswer} from "./fixture/board-task-runner"
import {BoardNativeInsights} from "../src/v2/board-native-insights"
import {BoardNativePackage} from "../src/v2/board-native-package"
import { Git } from "@orchestra/core/git"
import { ProjectCopy } from "@orchestra/core/project-copy"
import { ProjectDirectories } from "@orchestra/core/project/directories"
import {BoardNativeTaskPlan} from "../src/v2/board-native-task-plan"
import {BoardNativePlanRead} from "../src/v2/board-native-plan-read"
import { MaestroWorkflowHostV2 } from "../src/v2/workflow/host"
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
import { RelayWorkflowTransition } from "@orchestra/core/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "@orchestra/core/relay-workflow-evaluator"
import type { Requirements } from "@orchestra/relay/test/arm-harness"
import { SessionExecution } from "@orchestra/core/session/execution"
import { MaestroReviewTools } from "../src/v2/tools/review"
import { BoardReviewReceipts } from "@orchestra/core/board/review-receipts"
import { BoardNativeIntegration } from "../src/v2/board-native-integration"
import { BoardNativePlanning } from "../src/v2/board-native-planning"
import { BoardNativeAdmission } from "../src/v2/board-native-admission"
import { ProjectTable,ProjectDirectoryTable } from "@orchestra/core/project/sql"
import { ToolFailure,LLMError,TransportReason,LLMEvent } from "@orchestra/llm"
import { BoardNativeEvidence } from "../src/v2/board-native-evidence"
import { BoardNativeReview } from "../src/v2/board-native-review"
import {MaestroBoardPlanningHost} from "../src/v2/board-planning-host"
import {BoardNativeTaskPreparation} from "../src/v2/board-native-task-preparation"
import { HOST_OUTCOMES, HOST_FACTS, line, eligibleEntry } from "./fixture/lucy-governed-data"
import { PermissionV2 } from "@orchestra/core/permission"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { ToolSafetySandboxRuntime } from "@orchestra/core/tool-safety-sandbox-runtime"
import { GateShell } from "@orchestra/relay/gate/shell"
import { ArmCreate } from "@orchestra/relay/arm/create"
import { ArmState } from "@orchestra/relay/arm/state"
import { scratch, run, cleanup } from "@orchestra/relay/test/arm-harness"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayWorkflowCurrentStep } from "@orchestra/core/relay-workflow-currentstep"
import { BoardReviewSession } from "@orchestra/core/board/review-session"
import { Prompt } from "@orchestra/schema/prompt"
import { SessionEvent } from "@orchestra/schema/session-event"
import { TaskTool } from "@orchestra/core/tool/task"
import { SessionExecutionAttemptTable,SessionExecutionToolTable } from "@orchestra/core/session/recovery.sql"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { BoardTaskWorkflowMandate } from "@orchestra/core/board/task-workflow-mandate"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { BoardArmV2 } from "../src/v2/workflow/board-arm"
import { WorkflowRecordsV2 } from "../src/v2/workflow/records"
import { LogicalTaskV2 } from "../src/v2/governance/logical-task"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardNativeMandate } from "../src/v2/board-native-mandate"
import { WriteRootsV2 } from "../src/v2/governance/write-roots"
import { BoardNativeTaskMandate } from "../src/v2/board-native-task-mandate"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { ReviewArtifactsV2 } from "../src/v2/tools/review-artifacts"
import { MaestroApprovalTools } from "../src/v2/tools/approval"
import { AbsolutePath } from "@orchestra/core/schema"
import { GovernanceDispatchV2 } from "../src/v2/governance/dispatch"
import fs from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Config } from "@orchestra/core/config"
import { GitCli } from "@orchestra/core/git-cli"
import { FSUtil } from "@orchestra/core/fs-util"
import { SkillV2 } from "@orchestra/core/skill"
import { AgentV2 } from "@orchestra/core/agent"
import { Tool } from "@orchestra/core/tool/tool"
import { Project } from "@orchestra/core/project"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { atlas,units } from "./fixture/native-board-atlas"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { MaestroAdmissionTools } from "../src/v2/tools/admission"
import { MaestroPlanningTools } from "../src/v2/tools/planning"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { WorkflowAdmissionV2 } from "../src/v2/governance/workflow-admission"
import { UpstreamProvenanceV2 } from "../src/v2/workflow/upstream-provenance"
import { WorkflowRelayV2 } from "../src/v2/workflow/relay"
import type { NativeAction } from "@orchestra/schema/board"
import { afterAll, expect, test } from "bun:test"
import { DateTime, Effect, Exit, Layer, Option, Schema, Stream } from "effect"
import { and, eq, inArray, sql } from "drizzle-orm"
import { AppProcess } from "@orchestra/core/process"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { Database } from "@orchestra/core/database/database"
import { SessionV2, SessionStore, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import {BoardPlanningSession} from "@orchestra/core/board/planning-session"
import { Board } from "@orchestra/core/board/board"
import { WorkflowReviewV2 } from "../src/v2/workflow/review"
import { BoardDependencyTable, BoardProjectTable } from "@orchestra/core/board/sql"
import { EventV2 } from "@orchestra/core/event"
import { Credential } from "@orchestra/core/credential"
import { Global } from "@orchestra/core/global"
import { NativeSession } from "@orchestra/core/board/native-session"
import type { Writer } from "@orchestra/schema/board"
import { BoardNativeSettlement } from "../src/v2/board-native-settlement"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageTable, SessionInputTable, SessionTable } from "@orchestra/core/session/sql"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { governanceLayer, boardExecutionLayer, session, worktree } from "./fixture/v2-governance"
import {reviewSkills,processNode,model,time,upstreamCard,backend,fixtureGit} from './v2-board-legacy-common'
import {runPhase as runChild} from './v2-board-legacy-plan'
const projectID = Project.ID.global
let mandateWitness:
  | ((
      input: Parameters<Board.Interface["nativeCommand"]>[0],
    ) => Effect.Effect<Extract<NativeAction, { kind: "mandate-authorize" }>, Board.RefusedError>)
  | undefined
let nativeClosure: ((input:Parameters<Board.Interface["nativeCommand"]>[0],writer:Writer)=>Effect.Effect<Extract<NativeAction,{kind:"close"}>,Board.RefusedError>) | undefined
let nativeEvidence: ((input:Parameters<Board.Interface["nativeCommand"]>[0],writer:Writer)=>Effect.Effect<Extract<NativeAction,{kind:"result"}>,Board.RefusedError>) | undefined
const boardNode = makeGlobalNode({
  service: Board.Service,
  layer: Board.layerWith({
    poll: false,
    nativeVerifyMandate: (input) =>
      mandateWitness ? mandateWitness(input) : Effect.fail(new Board.RefusedError({ message: "no mandate verifier" })),
    nativeVerifyClose: (input,writer)=>nativeClosure?nativeClosure(input,writer):Effect.fail(new Board.RefusedError({message:"No qualified closure verifier"})),
    nativeVerify: (input,writer) => nativeEvidence?nativeEvidence(input,writer):Effect.fail(new Board.RefusedError({ message: "No production acceptance verifier" })),
  }),
  deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
})
export const prepare=(mode:'revoke'|'complete')=>Effect.gen(function*(){
          const directory = yield* worktree
          const transport = fixtureGit(directory)
          const gitLayer = Layer.mock(GitCli.Service, {
            ...transport,
            branch: (cwd) =>
              transport
                .run(["rev-parse", "--abbrev-ref", "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
            defaultBranch: (cwd) =>
              transport
                .run(["rev-parse", "--verify", "refs/heads/main"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? { name: "main", ref: "refs/heads/main" } : undefined))),
            mergeBase: (cwd, ref, tip) =>
              transport
                .run(["merge-base", ref, tip ?? "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
            status: (cwd) =>
              transport.run(["status", "--porcelain=v1", "-z", "--untracked-files=all"], { cwd }).pipe(
                Effect.map((r) => {
                  if (r.exitCode !== 0) throw Error("fixture status failed")
                  return r
                    .text()
                    .split("\0")
                    .filter(Boolean)
                    .map((line) => ({
                      file: line.slice(3),
                      code: line.slice(0, 2),
                      status:
                        line.slice(0, 2).includes("?") || line.slice(0, 2).includes("A")
                          ? ("added" as const)
                          : line.slice(0, 2).includes("D")
                            ? ("deleted" as const)
                            : ("modified" as const),
                    }))
                }),
              ),
          })
          const entries = [
            new Config.Document({
              type: "document",
              info: new Config.Info({ maestro: { atlas: { projectID: Project.ID.global, directory: "." } } }),
            }),
          ]
          const configLayer = Layer.mock(Config.Service, { entries: () => Effect.succeed(entries) })
          const skillsLayer = Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) })
return {directory,get nativeEvidence(){return nativeEvidence},set nativeEvidence(value){nativeEvidence=value},get nativeClosure(){return nativeClosure},set nativeClosure(value){nativeClosure=value},get mandateWitness(){return mandateWitness},set mandateWitness(value){mandateWitness=value},mode,entries,gitLayer,configLayer,skillsLayer}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(requestedMode:'revoke'|'complete')=>Effect.gen(function*(){const __next=yield* prepare(requestedMode);if(!__next)return;const {directory,mode,entries,gitLayer,configLayer,skillsLayer}=__next

          yield* Effect.gen(function* () {yield* runChild(__next)}).pipe(
            Effect.provide(
              Layer.mergeAll(
                boardExecutionLayer(directory, undefined, entries, [
                  [AppProcess.node, processNode],
                  [Board.node, boardNode],
                ]),
                gitLayer,
                configLayer,
                skillsLayer,
              ),
            ),
          )

})
