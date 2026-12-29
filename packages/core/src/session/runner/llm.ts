import { BoardPlanningSession } from "../../board/planning-session"
import { BoardTaskWorkflowMandate } from "../../board/task-workflow-mandate"
import { BoardWorkflowMandate } from "../../board/workflow-mandate"
import { RelayWorkflowBinding } from "../../relay-workflow-binding"
import { LLMClient, LLMError, type Model } from "@orchestra/llm"
import { RequestAdmission } from "@orchestra/llm/route"
import { Cause, Context, DateTime, Effect, Layer, Option } from "effect"
import { AgentV2 } from "../../agent"
import { WorkingMemoryTurn } from "./working-memory"
import { WorkingMemoryView } from "../working-memory-view"
import { Config } from "../../config"
import { Database } from "../../database/database"
import { EventV2 } from "../../event"
import { Location } from "../../location"
import { LocationMutation } from "../../location-mutation"
import { ModelV2 } from "../../model"
import { PermissionV2 } from "../../permission"
import { Policy } from "../../policy"
import { ProviderV2 } from "../../provider"
import { QuestionV2 } from "../../question"
import { Relay } from "../../relay"
import { SystemContext } from "../../system-context/index"
import { SystemContextRegistry } from "../../system-context/registry"
import { SkillGuidance } from "../../skill/guidance"
import { ReferenceGuidance } from "../../reference/guidance"
import { MeetingContext } from "../meeting-context"
import { ToolDiscovery } from "../../tool/discovery"
import { ToolRegistry } from "../../tool/registry"
import { ToolSafety } from "../../tool-safety"
import { TaskGovernance } from "../../tool/task-governance"
import { Mcp } from "../../mcp"
import { SessionExecution } from "../execution"
import { SessionCompaction } from "../compaction"
import { SessionEvent } from "../event"
import { SessionInput } from "../input"
import { SessionRecovery } from "../recovery"
import { SessionMessage } from "../message"
import { SessionSchema } from "../schema"
import { SessionStore } from "../store"
import { SessionSubagentModels } from "../subagent-models"
import { type RunError, Service } from "./index"
import { SessionRunnerModel } from "./model"
import { SummarySource } from "./summary-source"
import { ModelExecution } from "../../model-execution"
import { ExecutionHost } from "./execution-host"
import { VerificationHost } from "./verification-host"
import { Frontier } from "./frontier"
import { SessionTitle } from "./title"
import { ReadToolFileSystem } from "../../tool/read-filesystem"
import { SessionDirectCommands } from "./direct-commands"
import { createAuxiliary } from "./auxiliary"
import { createTurnBody } from "./llm-turn"
import { TurnTransitionError } from "./turn-transition"
import { Snapshot } from "../../snapshot"
import { makeLocationNode } from "../../effect/app-node"
import { llmClient, requestAdmission } from "../../effect/app-node-platform"
import { RelayWorkflowSession } from "../../relay-workflow-session"
import { FSUtil } from "../../fs-util"
import { AppProcess } from "../../process"
import { SkillV2 } from "../../skill"

/**
 * Runs one durable coding-agent Session until it settles.
 *
 * Keep this as orchestration over smaller collaborators rather than rebuilding the legacy monolith.
 * Historical implementation checklist: `docs/specs/v2/session-runner-backlog.md`.
 * Runtime-context parity: `docs/specs/v2/session.md`.
 * Recovery uses per-attempt evidence and explicit holds; see `docs/specs/v2/session-recovery.md`.
 */

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const events = yield* EventV2.Service
    const llm = yield* LLMClient.Service
    const admission = Option.getOrUndefined(yield* Effect.serviceOption(RequestAdmission.Service))
    const agents = yield* AgentV2.Service
    const tools = yield* ToolRegistry.Service
    const mcp = yield* Mcp.Service
    const reader = yield* ReadToolFileSystem.Service
    const models = yield* SessionRunnerModel.Service
    const modelExecution = yield* ModelExecution.Service
    const subagentModels = yield* SessionSubagentModels.Service
    const store = yield* SessionStore.Service
    const location = yield* Location.Service
    const mutations = yield* LocationMutation.Service
    const systemContext = yield* SystemContextRegistry.Service
    const skillGuidance = yield* SkillGuidance.Service
    const referenceGuidance = yield* ReferenceGuidance.Service
    const meetingContext = yield* MeetingContext.Service
    const config = yield* Config.Service
    const snapshots = yield* Snapshot.Service
    const database = yield* Database.Service
    const permissions = yield* PermissionV2.Service
    const policy = yield* Policy.Service
    const relay = yield* Relay.Service
    const fs = yield* FSUtil.Service
    const appProcess = yield* AppProcess.Service
    const skills = yield* SkillV2.Service
    const questions = yield* QuestionV2.Service
    const verificationHost = yield* VerificationHost.Service
    // The process-global execution, for the wake a host's own event asks for; absent where nothing drains Sessions.
    const execution = Option.getOrUndefined(yield* Effect.serviceOption(SessionExecution.Service))
    const workflowHosts = yield* RelayWorkflowSession.Service
    const nativeHost = yield* RelayWorkflowSession.NativeHost
    const workflowContext = Context.make(Database.Service, database).pipe(
      Context.add(RelayWorkflowSession.Service, workflowHosts),
      Context.add(RelayWorkflowSession.NativeHost, nativeHost),
    )
    const governance = yield* TaskGovernance.Service
    const compaction = yield* SessionCompaction.Service
    const db = database.db
    const nameSession = yield* SessionTitle.scoped({ db, events, store, agents, models, subagentModels, llm })
    const getSession = Effect.fn("SessionRunner.getSession")(function* (sessionID: SessionSchema.ID) {
      const session = yield* store.get(sessionID).pipe(
        Effect.catchDefect((cause) =>
          cause instanceof SessionSubagentModels.StorageError ? Effect.fail(cause) : Effect.die(cause),
        ),
      )
      if (!session) return yield* Effect.die(`Session not found: ${sessionID}`)
      return session
    })

    const hosts = yield* ExecutionHost.Service
    const engineOf = ExecutionHost.engineOf(agents, store, hosts)
    const verification = VerificationHost.bindRunner({ host: verificationHost, db, events, store, agents, tools, location, engineOf,
      currentWorkflow: (id) => RelayWorkflowSession.current(id).pipe(Effect.provide(workflowContext), Effect.orDie),
    })

    const eligibleMaintenance = (fresh: SessionSchema.Info, modelRef: ModelV2.Ref | undefined) => Effect.gen(function* () {
      return fresh.location.directory === location.directory && fresh.location.workspaceID === location.workspaceID &&
        fresh.projectID === location.project.id && !verificationHost.port && !verificationHost.decision &&
        !(yield* engineOf(fresh).pipe(Effect.orDie)) &&
        !(yield* RelayWorkflowSession.current(fresh.id).pipe(Effect.provide(workflowContext), Effect.orDie)) &&
        (yield* subagentModels.assert(fresh.id, modelRef).pipe(Effect.as(true), Effect.catch(() => Effect.succeed(false))))
    })
    const sourceDependencies = { db, store, agents, models, permissions, registry: tools, policy }
    const getContext = Effect.fn("SessionRunner.getContext")(function* (sessionID: SessionSchema.ID) {
      return yield* store.context(sessionID)
    })
    const loadSystemContext = (sessionID: SessionSchema.ID, agent: AgentV2.Selection, hosted: boolean) =>
      Effect.all(
        [
          systemContext.load({ sessionID, agent: agent.id, hosted }),
          skillGuidance.load(agent, sessionID),
          referenceGuidance.load(),
          meetingContext.load(sessionID),
        ],
        { concurrency: "unbounded" },
      ).pipe(Effect.map(SystemContext.combine))

    const runTurnBody = createTurnBody({
      db, events, llm, admission, agents, tools, mcp, reader, models, modelExecution, subagentModels, store, location,
      mutations, snapshots, permissions, relay, fs, questions, verificationHost, execution, workflowContext, governance, compaction,
      hosts, engineOf, verification, getSession, eligibleMaintenance, sourceDependencies, nameSession, loadSystemContext,
    })
    const runTurnAttempt = (sessionID: SessionSchema.ID, promotion: SessionInput.Delivery | undefined, step: number,
      cursor: ToolDiscovery.Cursor, recoverOverflow?: typeof compaction.compactAfterOverflow, maintain = true) => Effect.gen(function* () {
      if (compaction.joinMaintenance) yield* compaction.joinMaintenance(sessionID)
      let deferred: Parameters<SessionCompaction.Interface["afterStep"]>[0] | undefined
      const result = yield* SessionRecovery.track(db, sessionID, step,
        (attempt) => runTurnBody(sessionID, promotion, step, attempt, cursor, recoverOverflow,
          compaction.nativeMaintenance ? (source) => { deferred = source } : undefined, maintain).pipe(
          Effect.provideService(RequestAdmission.Caller, sessionID),
        ))
      if (deferred) yield* compaction.afterStep(deferred)
      return result
    })
    type TurnResult =
      | { readonly type: "workflow-reconciled" | "workflow-complete" | "verification-stop" }
      | { readonly type: "provider-turn"; readonly needsContinuation: boolean; readonly step: number }
    type RunTurn = (
      sessionID: SessionSchema.ID,
      promotion: SessionInput.Delivery | undefined,
      step: number,
      cursor: ToolDiscovery.Cursor,
    ) => Effect.Effect<TurnResult, RunError>

    const runAfterOverflowCompaction: RunTurn = Effect.fnUntraced(function* (sessionID, promotion, step, cursor) {
      return yield* runTurnAttempt(sessionID, promotion, step, cursor, undefined, !compaction.nativeMaintenance).pipe(
        Effect.catchDefect(
          Effect.fnUntraced(function* (defect) {
            if (!(defect instanceof TurnTransitionError)) return yield* Effect.die(defect)
            if (defect.transition._tag === "ContinueAfterOverflowCompaction")
              return yield* Effect.die("Post-compaction provider attempt cannot recover another overflow")
            yield* Effect.yieldNow
            return yield* runAfterOverflowCompaction(sessionID, undefined, defect.transition.step, ToolDiscovery.create())
          }),
        ),
      )
    })

    const runTurn: RunTurn = Effect.fnUntraced(function* (sessionID, promotion, step, cursor) {
      return yield* runTurnAttempt(sessionID, promotion, step, cursor, compaction.compactAfterOverflow).pipe(
        Effect.catchDefect(
          Effect.fnUntraced(function* (defect) {
            if (!(defect instanceof TurnTransitionError)) return yield* Effect.die(defect)
            yield* Effect.yieldNow
            if (defect.transition._tag === "ContinueAfterOverflowCompaction" || compaction.nativeMaintenance)
              return yield* runAfterOverflowCompaction(sessionID, undefined, defect.transition.step, ToolDiscovery.create())
            return yield* runTurn(sessionID, undefined, defect.transition.step, ToolDiscovery.create())
          }),
        ),
      )
    })

    const drain = Effect.fn("SessionRunner.run")(function* (input: {
      readonly sessionID: SessionSchema.ID
      readonly force: boolean
    }) {
      const planningLease=BoardPlanningSession.requiresCheck(db,input.sessionID)?yield* BoardPlanningSession.checkRun(db,input.sessionID).pipe(Effect.orDie):undefined
      const taskLease=(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))?yield* BoardTaskWorkflowMandate.checkRun(db,input.sessionID).pipe(Effect.orDie):undefined
      if (compaction.joinMaintenance) yield* compaction.joinMaintenance(input.sessionID)
      const continuation = yield* SessionRecovery.continuation(db, input.sessionID)
      const steerID=continuation?.terminal?undefined:yield* SessionInput.firstPendingID(db,input.sessionID,"steer")
      const queueID=steerID||continuation?.terminal?undefined:yield* SessionInput.firstPendingID(db,input.sessionID,"queue")
      if(planningLease?.kind==="general"&&(continuation||steerID||queueID!==planningLease.promptID))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_WP_INTEGRATION_HELD"}))
      if(taskLease&&(continuation||steerID||queueID!==taskLease.promptID))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_TASK_RUN_QUEUE_CHANGED"}))
      const hasSteer=steerID!==undefined
      const hasQueue=queueID!==undefined
      if(!planningLease&&BoardPlanningSession.isFrameID(steerID??queueID))yield* BoardPlanningSession.checkRun(db,input.sessionID).pipe(Effect.orDie)
      if (!input.force && !continuation && !hasSteer && !hasQueue) return
      // `session-idle` hooks run once the drain ends, settled, failed or interrupted; they only record, so the drain ends
      // as it would have.
      yield* Effect.addFinalizer(() => tools.session({ operation: "session-idle", sessionID: input.sessionID }).pipe(Effect.exit))
      yield* SessionDirectCommands.failInterruptedTools({ events, store }, input.sessionID).pipe(
        Effect.catchDefect((error) => error instanceof WorkingMemoryView.Refused
          ? SessionRecovery.track(db, input.sessionID, continuation?.step ?? 1, () => Effect.die(error))
          : Effect.die(error)),
      )
      let promotion: SessionInput.Delivery | undefined = hasSteer ? "steer" : hasQueue ? "queue" : undefined
      let shouldRun = input.force || continuation !== undefined || hasSteer || hasQueue
      let resumedStep = continuation?.step ?? 1
      while (shouldRun) {
        const cursor = ToolDiscovery.create()
        let needsContinuation = true
        let step = resumedStep
        resumedStep = 1
        while (needsContinuation) {
          const result = yield* runTurn(input.sessionID, promotion, step, cursor)
          if (continuation?.terminal) {
            if (execution && (yield* SessionRecovery.hasWake(db, input.sessionID))) yield* execution.wake(input.sessionID)
            return
          }
          if (result.type === "workflow-complete" || result.type === "verification-stop") return
          // Reconciliation has not consumed a provider turn or carried out the requested promotion.
          if (result.type !== "provider-turn") continue
          if(planningLease||taskLease&&(taskLease.mode==='qualification'||!result.needsContinuation))return
          needsContinuation = result.needsContinuation
          step = result.step + 1
          promotion = "steer"
          if (!needsContinuation) needsContinuation = yield* SessionInput.hasPending(db, input.sessionID, "steer")
        }
        const nextQueue=yield* SessionInput.firstPendingID(db,input.sessionID,"queue")
        if(!planningLease&&BoardPlanningSession.isFrameID(nextQueue))yield* BoardPlanningSession.checkRun(db,input.sessionID).pipe(Effect.orDie)
        shouldRun=nextQueue!==undefined
        promotion = shouldRun ? "queue" : undefined
      }
    }, Effect.scoped)

    // A drain that fails outside a provider turn (no model, an unsupported API, a blocked context) would otherwise
    // leave the person waiting with nothing on screen. It is recorded as a failed assistant step, as the earlier runtime recorded the
    // error on the turn; a provider failure has already failed its own step.
    const recordFailure = Effect.fnUntraced(function* (sessionID: SessionSchema.ID, cause: Cause.Cause<unknown>) {
      if (Cause.hasInterruptsOnly(cause)) return
      const failure = Cause.squash(cause)
      if(failure instanceof RelayWorkflowBinding.Held&&(failure.reason.startsWith("BOARD_PLANNING_")||failure.reason.startsWith("BOARD_FRAME_")||failure.reason.startsWith("WORKFLOW_BOARD_TASK_")||failure.reason.startsWith("BOARD_TASK_REVIEW_")||failure.reason.startsWith("BOARD_REVIEW_")))return
      if(failure instanceof RelayWorkflowBinding.Held&&failure.reason==="WORKFLOW_CODE_REVIEW_REQUIRED"){const bound=yield* BoardWorkflowMandate.boundForSession(db,sessionID).pipe(Effect.option);if(Option.isSome(bound)&&bound.value)return}
      if (failure instanceof LLMError || failure instanceof SessionRecovery.RequiredError) return
      const session = yield* store.get(sessionID)
      if (!session) return
      const agent = yield* agents.select(session.agent)
      const assistantMessageID = SessionMessage.ID.create()
      yield* events.publish(SessionEvent.Step.Started, {
        sessionID,
        timestamp: yield* DateTime.now,
        assistantMessageID,
        agent: agent.id,
        model: session.model ??
          agent.info?.model ?? { id: ModelV2.ID.make("unknown"), providerID: ProviderV2.ID.make("unknown") },
      })
      yield* events.publish(SessionEvent.Step.Failed, {
        sessionID,
        timestamp: yield* DateTime.now,
        assistantMessageID,
        error: { type: "unknown", message: failure instanceof Error && failure.message ? failure.message : String(failure) },
      })
    })

    // Stop interrupts the drain. The turn ends, so its open permission and question requests end with it.
    const run = (input: { readonly sessionID: SessionSchema.ID; readonly force: boolean }) =>
      Frontier.drain(drain(input), !!compaction.maskedResult).pipe(
        Effect.tapCause((cause) =>
          recordFailure(input.sessionID, cause).pipe(Effect.catchCause(() => Effect.void)),
        ),
        Effect.onInterrupt(() =>
          (compaction.cancelMaintenance?.(input.sessionID) ?? Effect.void).pipe(
            Effect.ensuring(permissions.cancelSession(input.sessionID).pipe(Effect.andThen(questions.cancelSession(input.sessionID)))),
          ),
        ),
      )

    const auxiliary = createAuxiliary({ getSession, db, llm, models, subagentModels, compaction,
      native: Effect.fnUntraced(function* (session: SessionSchema.Info, model: Model) {
        if (!(yield* eligibleMaintenance(session, SessionRunnerModel.reference(model))) || (yield* store.scope(session.id))) return
        const agent = yield* agents.select(session.agent)
        const rules = [...(agent.info?.permissions.map((rule) => ({ ...rule })) ?? []), ...(yield* store.permissions(session.id))]
        const recallRegistration = yield* WorkingMemoryTurn.earlyRecall({ session, agent, rules, permissions, registry: tools }, true)
          .pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (!recallRegistration) return
        // An explicit exclusive SessionV2.compact has no model navigator;
        // materialize exactly the real fixed recall definition.
        const materialized = yield* tools.materialize(rules, { advertisedNames: ["context_recall"] })
        return yield* SummarySource.native({ session, agent, model, rules, recallRegistration,
          materialized, browse: false, active: false },
          { ...sourceDependencies, eligible: (fresh) => eligibleMaintenance(fresh, SessionRunnerModel.reference(model)) })
      }),
    })

    return Service.of({
      run,
      compact: auxiliary.compact,
      generate: auxiliary.generate,
      shell: (input) => SessionDirectCommands.shell({ events, location, config, appProcess }, input),
      skill: (input) => SessionDirectCommands.skill({ events, skills, fs }, input),
    })
  }),
)

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [
    EventV2.node,
    llmClient,
    requestAdmission,
    AgentV2.node,
    ToolRegistry.node,
    Mcp.node,
    ReadToolFileSystem.node,
    SessionRunnerModel.node,
    ModelExecution.node,
    ExecutionHost.node,
    SessionSubagentModels.node,
    SessionStore.node,
    Location.node,
    LocationMutation.node,
    SystemContextRegistry.node,
    SkillGuidance.node,
    ReferenceGuidance.node,
    MeetingContext.node,
    Config.node,
    Snapshot.node,
    Database.node,
    RelayWorkflowSession.node,
    Relay.node,
    TaskGovernance.node,
    SessionCompaction.node,
    PermissionV2.node,
    Policy.node,
    FSUtil.node,
    AppProcess.node,
    SkillV2.node,
    QuestionV2.node,
    ToolSafety.node,
    VerificationHost.node,
  ],
})
