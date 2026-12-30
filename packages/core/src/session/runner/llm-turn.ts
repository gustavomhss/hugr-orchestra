import { BoardNative } from "../../board/native"
import { BoardTaskWorkflowMandate } from "../../board/task-workflow-mandate"
import { BoardPlanningSession } from "../../board/planning-session"
import { BoardReviewSession } from "../../board/review-session"
import { BoardWorkflowMandate } from "../../board/workflow-mandate"
import { RelayWorkflowBinding } from "../../relay-workflow-binding"
import {
  LLM,
  LLMError,
  LLMEvent,
  TransportReason,
  Message,
  SystemPart,
  ToolChoice,
  isContextOverflowFailure,
  type LLMClientShape,
  type ProviderErrorEvent,
  type ToolCall,
} from "@orchestra/llm"
import { RequestAdmission, RequestExecutor } from "@orchestra/llm/route"
import { Cause, DateTime, Effect, Exit, Fiber, FiberSet, Option, Queue, Schema, Scope, Stream, type Context } from "effect"
import { isDeepStrictEqual } from "node:util"
import type { AgentV2 } from "../../agent"
import { CapabilityInvocation } from "../../capability/invocation"
import { ContextHistory } from "../context-history"
import { WorkingMemoryTurn } from "./working-memory"
import type { Database } from "../../database/database"
import { EventV2 } from "../../event"
import { InstructionContext } from "../../instruction-context"
import { Location } from "../../location"
import type { LocationMutation } from "../../location-mutation"
import { ModelV2 } from "../../model"
import type { PermissionV2 } from "../../permission"
import { SessionTrace } from "../../observability/session"
import { ProviderV2 } from "../../provider"
import type { QuestionV2 } from "../../question"
import type { Relay } from "../../relay"
import type { SystemContext } from "../../system-context/index"
import { ToolDiscovery } from "../../tool/discovery"
import type { ToolRegistry } from "../../tool/registry"
import { ToolSafety } from "../../tool-safety"
import type { TaskGovernance } from "../../tool/task-governance"
import type { Mcp } from "../../mcp"
import type { ToolOutputStore } from "../../tool-output-store"
import type { SessionExecution } from "../execution"
import { SessionContextEpoch } from "../context-epoch"
import type { SessionCompaction } from "../compaction"
import { SessionEvent } from "../event"
import { SessionInput } from "../input"
import { SessionRecovery } from "../recovery"
import { SessionMessage } from "../message"
import type { SessionSchema } from "../schema"
import type { SessionStore } from "../store"
import { SessionScope } from "../scope"
import { SessionTodo } from "../todo"
import type { SessionSubagentModels } from "../subagent-models"
import { INTERRUPTED_TURN } from "./index"
import { SessionRunnerModel } from "./model"
import { SummarySource } from "./summary-source"
import type { ModelExecution } from "../../model-execution"
import { createLLMEventPublisher } from "./publish-llm-event"
import { createJournalPublisher } from "./journal-publisher"
import { validateHostedStream } from "./hosted-stream"
import { Prompt } from "../prompt"
import { ExecutionHost } from "./execution-host"
import { instructionsForTurn, supportsDiscovery } from "./maestro-instructions"
import { VerificationHost } from "./verification-host"
import { Frontier } from "./frontier"
import { annotateContextEnvelope, contextPlanForTurn } from "./context-plan"
import { toLLMMessages } from "./to-llm-message"
import type { SessionTitle } from "./title"
import type { ReadToolFileSystem } from "../../tool/read-filesystem"
import { SessionDirectCommands } from "./direct-commands"
import { createHostedAuthorization } from "./host-authorization"
import { createHostedMemory } from "./host-memory"
import { STEP_TOOL_REFUSAL, narrowStepTools } from "./step-tools"
import { continueAfterCompaction, continueAfterOverflowCompaction } from "./turn-transition"
import { DEFAULT_MAX_STEPS, limitPrompt, RECOVERY_SUMMARY_PROMPT } from "./max-steps"
import type { Snapshot } from "../../snapshot"
import { RelayWorkflowSession } from "../../relay-workflow-session"
import type { FSUtil } from "../../fs-util"

type Dependencies = {
  readonly db: Database.Interface["db"]
  readonly events: EventV2.Interface
  readonly llm: LLMClientShape
  readonly admission: RequestAdmission.Interface | undefined
  readonly agents: AgentV2.Interface
  readonly tools: ToolRegistry.Interface
  readonly mcp: Mcp.Interface
  readonly reader: ReadToolFileSystem.Interface
  readonly models: SessionRunnerModel.Interface
  readonly modelExecution: ModelExecution.Interface
  readonly subagentModels: SessionSubagentModels.Interface
  readonly store: SessionStore.Interface
  readonly location: Location.Interface
  readonly mutations: LocationMutation.Interface
  readonly snapshots: Snapshot.Interface
  readonly permissions: PermissionV2.Interface
  readonly relay: Relay.Interface
  readonly fs: FSUtil.Interface
  readonly questions: QuestionV2.Interface
  readonly verificationHost: Context.Service.Shape<typeof VerificationHost.Service>
  readonly execution: SessionExecution.Interface | undefined
  readonly workflowContext: Context.Context<Database.Service | RelayWorkflowSession.Service>
  readonly governance: TaskGovernance.Interface
  readonly compaction: SessionCompaction.Interface
  readonly hosts: ExecutionHost.Registry
  readonly engineOf: ReturnType<typeof ExecutionHost.engineOf>
  readonly verification: ReturnType<typeof VerificationHost.bindRunner>
  readonly getSession: (sessionID: SessionSchema.ID) => Effect.Effect<SessionSchema.Info, SessionSubagentModels.StorageError>
  readonly eligibleMaintenance: (session: SessionSchema.Info, modelRef: ModelV2.Ref | undefined) => Effect.Effect<boolean>
  readonly sourceDependencies: Omit<Parameters<typeof SummarySource.native>[1], "eligible">
  readonly nameSession: Effect.Success<ReturnType<typeof SessionTitle.scoped>>
  readonly loadSystemContext: (sessionID: SessionSchema.ID, agent: AgentV2.Selection, hosted: boolean) => Effect.Effect<SystemContext.SystemContext>
}

/** One complete native or hosted provider turn, using the runner's existing Location services and scope. */
export function createTurnBody(dependencies: Dependencies) {
  const { db, events, llm, admission, agents, tools, mcp, reader, models, modelExecution, subagentModels, store, location,
    mutations, snapshots, permissions, relay, fs, questions, verificationHost, execution, workflowContext, governance, compaction,
    hosts, engineOf, verification, getSession, eligibleMaintenance, sourceDependencies, nameSession, loadSystemContext } = dependencies
  return Effect.fn("SessionRunner.runTurn")(function* (
    sessionID: SessionSchema.ID,
    promotion: SessionInput.Delivery | undefined,
    step: number,
    attempt: SessionRecovery.Handle,
    cursor: ToolDiscovery.Cursor,
    recoverOverflow?: typeof compaction.compactAfterOverflow,
    deferMaintenance?: (source: Parameters<SessionCompaction.Interface["afterStep"]>[0]) => void,
    maintain = true,
  ) {
    const session = yield* getSession(sessionID)
    const boardPlanning=BoardPlanningSession.requiresCheck(db,session.id,session.parentID)?yield* BoardPlanningSession.checkRun(db,session.id).pipe(Effect.orDie):undefined
    const boardTask=(yield* BoardWorkflowMandate.isTaskReserved(db,session.id))?yield* BoardTaskWorkflowMandate.checkRun(db,session.id).pipe(Effect.orDie):undefined
    const boardNoTools=!!(boardPlanning||boardTask?.mode==='qualification')
    let boardNoAuxiliary=!!(boardPlanning||boardTask)
    if(boardTask&&attempt.terminal)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_OUTCOME_UNKNOWN'}))
    if(boardPlanning&&attempt.terminal)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_RECOVERY_HOLD"}))
    if (session.location.directory !== location.directory || session.location.workspaceID !== location.workspaceID)
      return yield* Effect.interrupt
    yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
      "session.id": session.id, "gen_ai.conversation.id": session.id, "orchestra.parent_session.id": session.parentID,
    }))
    const boardBound=boardTask?undefined:yield* BoardWorkflowMandate.boundForSession(db,session.id).pipe(Effect.orDie)
    const boardWitness=boardBound?yield* BoardWorkflowMandate.checkInbox(db,boardBound).pipe(Effect.orDie):undefined
    if(boardBound&&boardWitness){
      if(attempt.terminal)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_RECOVERY_HOLD"}))
      const witness=boardWitness
      const permission=witness.reservation.permission.map(r=>({action:r.permission,resource:r.pattern,effect:r.action}))
      if(session.parentID!==boardBound.binding.authoritySessionID||session.agent!=="backend"||session.projectID!==boardBound.binding.definition.publication.projectID||!isDeepStrictEqual(session.model,witness.mandate.model)||!isDeepStrictEqual(yield* store.permissions(session.id),permission))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_SESSION_BINDING_MISMATCH"}))
    }
    const reviewTurn=yield* BoardReviewSession.checkInbox(db,session.id).pipe(Effect.orDie)
    const taskReview=!!reviewTurn?.reservation.task,planReview=!!reviewTurn&&!taskReview&&reviewTurn.reservation.stage==="plan";boardNoAuxiliary=boardNoAuxiliary||taskReview
    const explicitPlanning=!!boardPlanning&&BoardPlanningSession.explicitStartActive(db,session.id),explicitPlanReview=planReview&&BoardReviewSession.explicitStartActive(db,session.id)
    boardNoAuxiliary=boardNoAuxiliary||explicitPlanReview
    if(reviewTurn&&attempt.terminal)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_REVIEW_RECOVERY_HOLD"}))
    yield* (boardTask?governance.beforeTurn(session).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_TASK_GOVERNANCE",detail:String(error)})),Effect.orDie):governance.beforeTurn(session))
    const workflow = boardTask?.current??(attempt.terminal ? undefined
      : yield* RelayWorkflowSession.current(session.id).pipe(Effect.provide(workflowContext), Effect.orDie))
    if(boardPlanning?.kind==="general"&&(workflow||boardBound||boardTask||taskReview))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_WP_INTEGRATION_HELD"}))
    if(taskReview&&workflow)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_TASK_REVIEW_NO_WORKFLOW"}))
    if(boardBound&&!workflow)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"WORKFLOW_NATIVE_HOST_UNBOUND"}))
    if(boardBound&&workflow){
      const expected=boardWitness?.currentDispatch.expected
      if(boardWitness?.pendingDispatch&&expected&&(workflow.view.state!=="active"||workflow.view.pending||!isDeepStrictEqual({position:workflow.view.position,attempt:workflow.view.attempt,ledgerSeq:workflow.view.ledgerSeq},expected)))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_REWORK_CURSOR_MISMATCH"}))
      yield* BoardWorkflowMandate.assertNoHeldStep(db,boardBound,workflow.view).pipe(Effect.orDie)
    }
    if (workflow?.view.pending || (workflow?.view.human && workflow.view.state === "active")) {
      const advances = yield* RelayWorkflowSession.reconcile(workflow).pipe(Effect.provide(workflowContext), Effect.orDie)
      if (advances || workflow.view.human || !promotion) return { type: advances ? "workflow-reconciled" : "workflow-complete" } as const
    }
    if (workflow?.view.state === "complete" && !promotion) return { type: "workflow-complete" as const }
    const agent = yield* agents.select(session.agent)
    // A Session's own permission rules, after its agent's as the earlier runtime merged them, so a Session rule wins over the agent's.
    const effectiveRules = [
      ...(agent.info?.permissions.map((rule) => ({ ...rule })) ?? []),
      ...(yield* store.permissions(session.id)),
    ]
    const engine = yield* engineOf(session)
    if(taskReview&&engine)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_TASK_REVIEW_NATIVE_ONLY"}))
    if(boardTask&&engine)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_NATIVE_ONLY'}))
    if(boardPlanning&&engine)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_NATIVE_ONLY"}))
    // A hosted input stays in the inbox until this turn can run, so restoring access can wake the same input.
    const hosted = engine ? yield* modelExecution.assertHost({ session, agent, engine }) : undefined
    const host = hosted?.host
    const orchestraTools = !host || ExecutionHost.supports(host, "orchestra-tools")
    const nativeTools = ExecutionHost.supports(host, "native-tools")
    const systemContextForTurn = loadSystemContext(session.id, agent, ExecutionHost.supports(host, "native-environment"))
    const initialized = yield* SessionContextEpoch.initialize(db, systemContextForTurn, session.id)
    const toolFibers = yield* FiberSet.make<void, ToolOutputStore.Error>()
    let needsToolContinuation = false
    const localToolsWithoutSuccess = new Set<string>()
    let currentStep = step
    let promoted = 0
    if (promotion) {
      const cutoff = yield* EventV2.latestSequence(db, session.id)
      if (!(yield* verification.promote({ session, attempt, seatID: agent.id, promotion, cutoff }, Effect.gen(function* () {
        if (promotion === "steer") promoted = yield* SessionInput.promoteSteers(db, events, session.id, cutoff)
        if (promotion === "queue") {
          // A steer that landed while this turn was prepared stays ahead of the queue.
          const steered = yield* SessionInput.promoteSteers(db, events, session.id, cutoff)
          if(steered>0&&boardPlanning?.kind==="general")throw new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_WP_INTEGRATION_HELD"})
          promoted += steered
          if (steered === 0) promoted += Number(yield* SessionInput.promoteNextQueued(db,events,session.id,id=>{if(boardPlanning?.kind==="general"&&boardPlanning.promptID!==id)throw new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_WP_INTEGRATION_HELD"});if(boardTask&&boardTask.promptID!==id)throw new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_PROMPT_MISMATCH'});if(BoardPlanningSession.isFrameID(id)&&boardPlanning?.promptID!==id)throw new RelayWorkflowBinding.Held({reason:"BOARD_FRAME_HOST_REQUIRED"})}))
        }
        if (promoted > 0) yield* SessionRecovery.step(db, attempt, 1)
      })))) return { type: "verification-stop" as const }
      if (promoted > 0) {
        currentStep = 1
        // Attachments are read once, as they are promoted; the admitted prompt keeps its URIs.
        if(!boardNoAuxiliary)yield* SessionDirectCommands.readMentions({ events, reader, mcp, fs }, session.id, yield* SessionInput.promotedAfter(db, session.id, cutoff))
      }
    }
    if(boardTask)yield* BoardTaskWorkflowMandate.checkPromoted(db,session.id).pipe(Effect.orDie)
    if(boardPlanning)yield* BoardPlanningSession.checkPromoted(db,session.id).pipe(Effect.orDie)
    if(reviewTurn)yield* BoardReviewSession.checkPromoted(db,session.id).pipe(Effect.orDie)
    if(boardBound)yield* BoardWorkflowMandate.checkPromoted(db,boardBound).pipe(Effect.orDie)
    const system =
      initialized ?? (yield* SessionContextEpoch.prepare(db, events, systemContextForTurn, session.id))
    const model = host ? undefined : yield* models.resolve(session)
    const modelRef = model ? SessionRunnerModel.reference(model) : hosted?.ref
    if(taskReview&&(!modelRef||!isDeepStrictEqual(Schema.encodeSync(ModelV2.Ref)(modelRef),Schema.encodeSync(ModelV2.Ref)(reviewTurn!.reservation.model))))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_TASK_REVIEW_MODEL_MISMATCH"}))
    if(boardTask&&(!modelRef||!isDeepStrictEqual(Schema.encodeSync(ModelV2.Ref)(modelRef),Schema.encodeSync(ModelV2.Ref)(boardTask.run.model))))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_MODEL_MISMATCH'}))
    if(boardPlanning&&(!modelRef||!isDeepStrictEqual(Schema.encodeSync(ModelV2.Ref)(modelRef),Schema.encodeSync(ModelV2.Ref)(boardPlanning.model))))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_MODEL_MISMATCH"}))
    yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
      "orchestra.agent.id": agent.id,
      "gen_ai.provider.name": modelRef?.providerID, "gen_ai.request.model": modelRef?.id,
      "orchestra.engine": engine ?? "native", "orchestra.turn.step": currentStep,
    }))
    yield* subagentModels.assert(session.id, modelRef)
    // A scoped Session (SessionScope) whose tool call budget is spent gets this turn as its last.
    const scoped = yield* store.scope(session.id)
    if(taskReview&&!scoped)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_TASK_REVIEW_SCOPE_REQUIRED"}))
    const isLastStep =
      attempt.terminal || currentStep >= (agent.info?.steps ?? DEFAULT_MAX_STEPS) || (scoped !== undefined && SessionScope.exhausted(scoped))
    const terminalPrompt = attempt.terminal ? RECOVERY_SUMMARY_PROMPT : limitPrompt(scoped?.prStage)
    if (!boardNoAuxiliary && !isLastStep && orchestraTools) yield* mcp.ready()
    const stepTools = narrowStepTools(workflow?.view.tools, !boardNoAuxiliary&&workflow?.view.tools?.mcp ? yield* mcp.toolIds() : {})
    // Hosts and fixed/scoped seats retain their existing tool surface.
    const allowed = (id: string) => !boardNoTools && (!taskReview||["code_locate","code_query","code_search","review_history","review_analyze","review_probe","maestro_record_review","skill","discover_tools"].includes(id)) && (!boardTask||(BoardNative.taskQualifiedLocalTools as readonly string[]).includes(id)) && stepTools.advertises(id) && (!scoped || scoped.scope.tools.includes(id))
    const browse = !host && !workflow && !isLastStep && allowed(ToolDiscovery.name) &&
      (!scoped || (!scoped.prStage && scoped.toolCalls + 1 < scoped.scope.budgets.toolCalls)) &&
      currentStep + 1 < (agent.info?.steps ?? DEFAULT_MAX_STEPS)
    if (promoted || !browse) cursor.reset()
    const ordinaryNative = !boardNoAuxiliary && !!model && !host && !workflow && !scoped && !verificationHost.port && !verificationHost.decision
    const authority = { session, agent, rules: effectiveRules, permissions, registry: tools }
    const recallRegistration = yield* WorkingMemoryTurn.earlyRecall(authority,
      ordinaryNative && !isLastStep && !attempt.terminal && !!compaction.projection && allowed("context_recall")).pipe(
        Effect.catch(() => Effect.succeed(undefined)))
    const memoryView = yield* WorkingMemoryTurn.prepare({
      db, session, agent, model, baselineSeq: system.baselineSeq,
      hook: ordinaryNative && !isLastStep && !attempt.terminal ? compaction.projection : undefined,
      recallRegistration, fallback: ordinaryNative,
    })
    const entries = memoryView.entries
    const context = entries.map((entry) => entry.message)
    if(!boardPlanning&&BoardPlanningSession.isFrameID(context.findLast(m=>m.type==="user")?.id))return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_FRAME_HOST_REQUIRED"}))
    const retainedOwner = memoryView.exceptional?.projection &&
      memoryView.exceptional.owner.seq <= memoryView.exceptional.projection.cutSeq ? memoryView.exceptional.owner : undefined
    const rawFallback = !!memoryView.exceptional && !memoryView.exceptional.projection
    const plan = yield* contextPlanForTurn(db, session.id, context, memoryView.through,
      (agent.info?.steps ?? DEFAULT_MAX_STEPS) - currentStep, model, retainedOwner)
    const decision = yield* verification.manual({ session, attempt, agent, provider: !!model, hosted: !!host, workflow: !!workflow, scoped: !!scoped, terminal: isLastStep, browse, active: cursor.budgeting(), rules: effectiveRules })
    if (decision === false) return { type: "verification-stop" as const }
    if(taskReview&&decision)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_TASK_REVIEW_AUXILIARY_UNQUALIFIED"}))
    if(boardTask&&decision)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_VERIFICATION_RESTRICTED'}))
    if(boardPlanning&&decision)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"BOARD_PLANNING_VERIFICATION_RESTRICTED"}))
    const materialized = boardNoTools?undefined:decision?.materialization ?? (isLastStep || !orchestraTools ? undefined : yield* tools.materialize(
      [...effectiveRules, ...stepTools.hidden],
      browse ? { discovery: { seat: agent.id, cursor, budget: scoped ? undefined : plan, accepts: allowed, instructions: supportsDiscovery(agent) } } : undefined,
    ))
    const toolMaterialization = materialized && {
      ...materialized,
      definitions: materialized.definitions.filter((tool) => allowed(tool.name)),
    }
    const offered = toolMaterialization?.definitions ?? []
    const projection = memoryView.exceptional?.projection
    const recallReach = projection ? yield* WorkingMemoryTurn.reachable(authority, projection.recallRegistration,
      toolMaterialization, browse, cursor.budgeting()).pipe(Effect.catch(() => Effect.succeed(undefined))) : undefined
    if (projection && !recallReach) return yield* WorkingMemoryTurn.refusal("recall is not available on the actual tool surface")
    const verificationTurn = verification.turn({ session, attempt, agent, provider: !!model,
      hosted: !!host, workflow: !!workflow, scoped: !!scoped, terminal: isLastStep,
      browse, active: cursor.budgeting(), offered, materialization: toolMaterialization, rules: effectiveRules, decision,
    })
    const promptCacheKey = /^ses_[0-9a-f]{64}$/.test(session.id) ? session.id.slice(4) : session.id
    const { system: instructions, context: contextText } = yield* instructionsForTurn({
      budget: cursor.projecting() ? plan : undefined,
      instructionNames: cursor.instructionNames(),
      agent, system, phase: cursor.guidance(), prStage: scoped?.prStage, tools: offered, history: context,
      workflow: workflow?.view.instructions, terminal: isLastStep, recovery: attempt.terminal, hosted: !!host,
    })
    // A fresh cursor after compaction can restore only the current window, not the evidence that the checkpoint replaced.
    // This is a runner-owned boundary notice, not a recovered instruction or user message.
    const checkpointWindow = cursor.budgeting() && plan.start < 0 && context.some((message) => message.type === "compaction")
    const systemText = checkpointWindow ? [...instructions,
      "Checkpoint history boundary: discover_tools /history restores the transient budget view of the current window only. Originals before the checkpoint have not been restored. For missing archived observations, use context_recall only if it is actually admitted and available; if necessary, open that admitted tool first. Otherwise report the missing evidence or consult an authorized transcript. Do not assume a summary is the original evidence or bypass permission/refusal boundaries.",
    ] : instructions
    yield* Effect.addFinalizer(() => verificationTurn.release); const earlyVerification = verificationTurn.strict ? yield* verificationTurn.prepare : undefined
    const restrictedVerification = verificationTurn.restricted(earlyVerification)
    if (memoryView.exceptional && (restrictedVerification || verificationTurn.held(earlyVerification)))
      return yield* WorkingMemoryTurn.refusal("restricted verification cannot consume typed memory")
    if (verificationTurn.held(earlyVerification)) return { type: "verification-stop" as const }
    const original = model
      ? [...toLLMMessages(context, model), ...(isLastStep ? [Message.assistant(terminalPrompt)] : [])]
      : []
    // The registry, instructions and verification preparation can all
    // await after history capture. Do not let the legacy transform run on
    // a snapshot superseded by a real typed checkpoint during those awaits.
    const nativeMaintenance = compaction.nativeMaintenance && ordinaryNative && !isLastStep && !restrictedVerification && model
      ? yield* SummarySource.native({ session, agent, model, rules: effectiveRules, recallRegistration,
        materialized: toolMaterialization, browse, active: cursor.budgeting(), attemptID: attempt.id },
        { ...sourceDependencies, eligible: (fresh) => eligibleMaintenance(fresh, modelRef) })
      : undefined
    const recallAccess = !boardNoAuxiliary && compaction.nativeMaintenance && model && !restrictedVerification && !memoryView.exceptional
      ? yield* SummarySource.maskAccess({ session, agent, rules: effectiveRules, materialized: toolMaterialization }, sourceDependencies)
      : undefined
    if (model && !restrictedVerification && !memoryView.exceptional)
      yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
    const messages = !boardNoAuxiliary && model && !restrictedVerification && !memoryView.exceptional ? yield* compaction.transform({
      sessionID: session.id, messages: original, model, tools: offered, recallAccess,
    }) : original
    // Membership in an old archive mask map is not proof that a result is
    // masked in this request. Typed and raw exceptional views never mask.
    const originalResults = new Map(compaction.maskedResult && !memoryView.exceptional ? original.flatMap((message) => message.content.flatMap((part) =>
      part.type === "tool-result" ? [[part.id, part] as const] : [])) : [])
    const maskedIDs = new Set(originalResults.size ? messages.flatMap((message) => message.content.flatMap((part) =>
      part.type === "tool-result" && originalResults.has(part.id) && !isDeepStrictEqual(part, originalResults.get(part.id)) ? [part.id] : [])) : [])
    const request = model && LLM.request({
      model,
      http: {
        headers: SessionRunnerModel.sessionHeaders(model, session.id, session.parentID),
      },
      providerOptions: { openai: { promptCacheKey } },
      system: WorkingMemoryTurn.advisory(projection, systemText.map(SystemPart.make)),
      messages,
      tools: offered,
      toolChoice: isLastStep||boardTask?.mode==='qualification' ? ToolChoice.make("none") : undefined,
    })
    const originalSystem = memoryView.exceptional && request ? {
      prefix: JSON.stringify(request.system), prefixLength: request.system.length,
      history: JSON.stringify(original.filter((message) => message.role === "system")),
    } : undefined
    if (restrictedVerification && (!model || !request || !VerificationHost.contextFits(request, model))) return { type: "verification-stop" as const }
    if (!memoryView.exceptional) yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
    if(boardTask)yield* BoardTaskWorkflowMandate.checkPromoted(db,session.id).pipe(Effect.orDie)
    yield* SessionRecovery.dispatch(db, attempt)
    if (!memoryView.exceptional) yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
    const compactionInput = model && request ? {
      sessionID: session.id, entries, model, request, workingMemory: memoryView.marker, native: nativeMaintenance, recallAccess,
    } : undefined
    if (!boardNoAuxiliary && maintain && !restrictedVerification && (!memoryView.exceptional || projection ||
        memoryView.marker.kind === "inactive" && nativeMaintenance) && compactionInput &&
      (yield* compaction.compactIfNeeded(compactionInput)))
      return yield* Effect.die(continueAfterCompaction(currentStep))
    if (isLastStep && !attempt.terminal && scoped?.prStage === "finish")
      yield* store.advancePR(session.id, "limited").pipe(Effect.orDie)
    // Capture overlaps streaming, but joins before host/provider writes and at step end to preserve the revert file list.
    let captured = Option.none<Snapshot.ID | undefined>()
    const captureFiber = yield* snapshots.capture().pipe(
      Effect.tap((snapshot) => Effect.sync(() => { captured = Option.some(snapshot) })),
      Effect.forkChild,
    )
    // A pending capture must be cancellable. An already captured snapshot stays available to masked accounting.
    const snapshotReady = Effect.suspend(() => Option.isSome(captured)
      ? Effect.succeed(captured.value)
      : Fiber.join(captureFiber).pipe(Effect.interruptible))
    const startSnapshot = host ? yield* snapshotReady : undefined
    const modelVariant = host ? modelRef?.variant : session.model?.variant
    const publisher = createLLMEventPublisher(events, {
      sessionID: session.id,
      agent: agent.id,
      model: {
        id: model ? ModelV2.ID.make(model.id) : (modelRef?.id ?? ModelV2.ID.make("default")),
        providerID: model ? ProviderV2.ID.make(model.provider) : (modelRef?.providerID ?? ExecutionHost.providerFor(host?.id, hosts) ?? ProviderV2.ID.make("unknown")),
        ...(modelVariant === undefined ? {} : { variant: modelVariant }),
      },
      snapshot: startSnapshot,
      snapshotReady: host ? undefined : snapshotReady,
    })
    const { publish, withPublication } = createJournalPublisher({ db, events, attempt, publisher,
      hosted: host !== undefined, snapshotReady })
    let overflowFailure: ProviderErrorEvent | undefined
    // MCP preparation and snapshot capture may outlive a change to the ancestor's model policy.
    yield* subagentModels.assert(session.id, modelRef)
    if (!boardNoAuxiliary && !restrictedVerification && !memoryView.exceptional && promoted > 0) {
      yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
      yield* nameSession(session.id)
    }
    const invoke = (call: ToolCall, assistantMessageID: SessionMessage.ID, materialization: ToolRegistry.Materialization) =>
      CapabilityInvocation.withContext(
        {
          issuer: "core",
          owner: {
            projectID: location.project.id,
            location: Location.Ref.make({ directory: location.directory, workspaceID: location.workspaceID }),
            sessionID: session.id,
            agentID: agent.id,
          },
          invocation: { sessionID: session.id, agentID: agent.id, assistantMessageID, callID: call.id },
          rootToolName: call.name,
          effectiveRules,
          // Core selection has configured permissions, not a separate native Permission floor.
          nativeDenyFloor: [],
        },
        Frontier.withCapture(frontier.capture, materialization.settle({ sessionID: session.id, agent: agent.id, model: modelRef, assistantMessageID, call }).pipe(
          Effect.provideService(ContextHistory.Capture, !rawFallback && cursor.budgeting() && call.name === "skill" ? cursor.history.capture : undefined),
        )),
      ).pipe(Effect.catchTag("Capability.Failure", (error) => Effect.die(error)))
    // Every Orchestra tool call of both engines passes here, so the scope's tool allow and call count hold for both.
    const settle = (call: ToolCall, assistantMessageID: SessionMessage.ID, materialization: ToolRegistry.Materialization) =>
      Effect.gen(function* () {
        if(taskReview){if(!allowed(call.name))return STEP_TOOL_REFUSAL;const permitted=yield* Effect.exit(BoardReviewSession.checkTaskTransport(db,session.id));if(Exit.isFailure(permitted))return STEP_TOOL_REFUSAL}
        if(boardTask){const permitted=yield* Effect.exit(BoardTaskWorkflowMandate.checkLocalTool(db,session.id,call.name));if(Exit.isFailure(permitted))return STEP_TOOL_REFUSAL}
        if (stepTools.refuses(call.name, call.input)) return STEP_TOOL_REFUSAL
        if (!scoped) return yield* invoke(call, assistantMessageID, materialization)
        const decision = yield* store.charge(session.id, { type: "tool", name: call.name })
        if (decision.admitted) return yield* invoke(call, assistantMessageID, materialization)
        const refusal: ToolRegistry.Settlement = { result: { type: "error", value: decision.deviation.detail } }
        return refusal
      })
    // An Orchestra tool the host's engine invokes: recorded before side effects, settled through the registry like a
    // local call, persisted provider-executed so no continuation turn is scheduled for it.
    const execute: ExecutionHost.Turn["execute"] = (input) =>
      Effect.gen(function* () {
        if (!orchestraTools) return { result: { type: "error" as const, value: "Host has no qualified Orchestra tool support" } }
        if (!toolMaterialization) return { result: { type: "error" as const, value: "Tools are disabled after the maximum agent steps" } }
        const call = LLMEvent.toolCall({ ...input, providerExecuted: true, providerMetadata: { orchestra: { executor: "orchestra" } } })
        yield* publish(call)
        const settled = yield* settle(call, yield* publisher.assistantMessageID(call.id), toolMaterialization).pipe(Effect.exit)
        const settlement: ToolRegistry.Settlement =
          settled._tag === "Success"
            ? settled.value
            : { result: { type: "error", value: `Tool execution failed: ${messageOf(Cause.squash(settled.cause))}` } }
        yield* publish(
          LLMEvent.toolResult({ id: call.id, name: call.name, result: settlement.result, output: settlement.output, providerExecuted: true }),
          settlement.outputPaths ?? [],
          settled._tag === "Success",
        )
        return settlement
      })
    const authorizeNative = createHostedAuthorization({ isLastStep, stepTools, scoped, store, sessionID: session.id,
      agentID: agent.id, toolkit: agent.info?.toolkit, mutations, permissions, tools, location, fs, scope: yield* Scope.Scope, relay,
      beforeAllow: (input) => SessionRecovery.tool(db, attempt, { callID: input.callID,
        name: input.projectedName ?? input.safety?.tool ?? input.tool, executor: "host" }),
      refused: (input) => SessionRecovery.settleTool(db, attempt, input.callID, "failed", "Authorization refused before engine handoff"),
    })
    const authorize: ExecutionHost.Turn["authorize"] = (input) => nativeTools
      ? authorizeNative(input)
      : Effect.fail(new ToolSafety.Denied({ reason: "host-native-tools-unqualified" }))
    const memory = createHostedMemory(db, events, session.id)
    // Steers promoted live and not yet reported consumed; any left when the host stream ends get a turn of their own.
    const liveSteers = new Set<string>()
    const steers: ExecutionHost.Turn["steers"] = Stream.callback<void>(
      (queue) =>
        Effect.gen(function* () {
          const stop = yield* events.listen((event) => {
            const data = event.data as { sessionID?: unknown; delivery?: unknown }
            return event.type === SessionEvent.PromptAdmitted.type &&
              data.sessionID === session.id &&
              data.delivery === "steer"
              ? Queue.offer(queue, undefined).pipe(Effect.asVoid)
              : Effect.void
          })
          yield* Effect.addFinalizer(() => stop)
          // Steers admitted since the drain's last promotion, now that none can slip between it and the listener.
          yield* Queue.offer(queue, undefined)
        }),
      { bufferSize: 1, strategy: "sliding" },
    ).pipe(
      Stream.mapEffect(() =>
        Effect.gen(function* () {
          const before = yield* EventV2.latestSequence(db, session.id)
          if (attempt.terminal) return []
          yield* events.transact(SessionInput.promoteSteers(db, events, session.id, before).pipe(
            Effect.tap((count) => count > 0 ? SessionRecovery.step(db, attempt, 1) : Effect.void),
          ))
          const promoted = yield* SessionInput.promotedAfter(db, session.id, before)
          if (promoted.length === 0) return []
          // New user input resets the agent's provider-turn allowance (AGENTS "V2 Session Core").
          currentStep = 1
          yield* SessionDirectCommands.readMentions({ events, reader, mcp, fs }, session.id, promoted)
          promoted.forEach((input) => liveSteers.add(input.id))
          return promoted.map((input) => ({ id: input.id, text: input.prompt.text }))
        }),
      ),
      Stream.flatMap((items) => Stream.fromIterable(items)),
    )
    // An event the host's engine sends on its own, after the turn: a steer prompt that wakes the Session.
    const notify: ExecutionHost.Turn["notify"] = (event) =>
      SessionInput.admit(db, events, {
        id: SessionMessage.ID.make(event.id.startsWith("msg_") ? event.id : `msg_${event.id}`),
        sessionID: session.id,
        prompt: Prompt.make({ text: event.text }),
        delivery: "steer",
      }, undefined, true).pipe(Effect.andThen(execution ? execution.wake(session.id) : Effect.void))
    // A transformed copy may mask the later original that justifies folding a duplicate. Keep the strategy's
    // entire view in that case, even when the copies look alike. Recovery and overflow always use the canonical request.
    const view = !boardNoAuxiliary && !rawFallback && model && !restrictedVerification && !isLastStep && cursor.projecting() && original.length === messages.length &&
      original.every((message, index) => message === messages[index])
      ? cursor.history.project(context, plan, agent.id) : undefined
    const frontier = rawFallback ? { wire: request, capture: undefined } : yield* Frontier.apply({
      wire: request && model && view?.folded ? LLM.updateRequest(request, { messages: toLLMMessages(view.history, model) }) : request,
      eligible: !boardNoAuxiliary && (!memoryView.exceptional || !!projection) && browse && cursor.budgeting() && !host && !workflow && !scoped && !isLastStep && !attempt.terminal && !restrictedVerification && !verificationHost.port && !verificationHost.decision,
      session, agent, location, plan, epochSeq: system.baselineSeq, attemptID: attempt.id, db, agents, store, permissions, rules: effectiveRules,
      registry: tools, materialization: toolMaterialization, provider: governance.frontier, maskedResult: compaction.maskedResult &&
        ((callID) => !memoryView.exceptional && maskedIDs.has(callID) ? compaction.maskedResult!(session.id, callID) : undefined), nativeCurrent: (fresh) => Effect.gen(function* () {
        return !(yield* engineOf(fresh).pipe(Effect.orDie)) && !(yield* RelayWorkflowSession.current(fresh.id).pipe(Effect.provide(workflowContext), Effect.orDie))
      }) })
    let wire = frontier.wire
    // This is the trusted actual Frontier output, including any real
    // additive facts. Freeze it now, rather than accepting later edits.
    const approvedSystem = memoryView.exceptional && wire ? JSON.stringify(wire.system) : undefined
    const delegatedSystem = isLastStep && scoped?.prStage && !attempt.terminal ? [...systemText, terminalPrompt] : systemText
    const instructionFiles = host ? InstructionContext.agentsPaths(system.snapshot) : undefined
    yield* annotateContextEnvelope({ plan, wire, hosted: !!(host && agent.info), delegatedSystem, contextText, instructionFiles, history: context, tools: offered, view })
    const preparedVerification = verificationTurn.strict ? earlyVerification : yield* verificationTurn.prepare
    if (!(yield* verificationTurn.beforeProvider(preparedVerification)) || restrictedVerification && (!wire || !model || !VerificationHost.contextFits(wire, model)) || decision && (!(offered.length === 1 && offered[0].name === "verification_evidence") || !(yield* decision.current))) return { type: "verification-stop" as const }
    if (memoryView.exceptional) {
      if (!wire || !originalSystem || approvedSystem === undefined)
        return yield* WorkingMemoryTurn.refusal("native wire is unavailable")
      wire = yield* WorkingMemoryTurn.beforeProvider({ ...authority, db, baselineSeq: system.baselineSeq,
        exceptional: memoryView.exceptional, store, agents, models, materialized: toolMaterialization,
        reach: recallReach, browse, active: cursor.budgeting(), rawMessages: original,
        system: { ...originalSystem, approved: approvedSystem }, nativeCurrent: (fresh) => Effect.gen(function* () {
          return !(yield* engineOf(fresh).pipe(Effect.orDie)) &&
            !(yield* RelayWorkflowSession.current(fresh.id).pipe(Effect.provide(workflowContext), Effect.orDie)) &&
            !verificationHost.port && !verificationHost.decision &&
            (yield* subagentModels.assert(fresh.id, modelRef).pipe(Effect.exit))._tag === "Success"
        }),
      }, wire).pipe(Effect.catch(() => WorkingMemoryTurn.refusal("current native authority unavailable")))
    } else {
      if (compaction.nativeMaintenance && maskedIDs.size > 0 && (!recallAccess || !(yield* recallAccess.current)))
        return yield* WorkingMemoryTurn.refusal("archive recall changed before provider")
      yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
    }
    if(boardTask)yield* BoardTaskWorkflowMandate.checkTransport(db,session.id).pipe(Effect.orDie)
    if(taskReview)yield* BoardReviewSession.checkTaskTransport(db,session.id).pipe(Effect.orDie)
    if(planReview)yield* BoardReviewSession.checkPlanTransport(db,session.id).pipe(Effect.orDie)
    if(boardPlanning?.kind==="general")yield* BoardPlanningSession.checkWPIntegrationTransport(db,session.id).pipe(Effect.orDie)
    if(boardPlanning){yield* BoardPlanningSession.checkRun(db,session.id).pipe(Effect.orDie);yield* BoardPlanningSession.checkPromoted(db,session.id).pipe(Effect.orDie)}
    const source = wire
      ? llm.stream(wire)
      : host && agent.info
        ? host.stream({
            session,
            agent: agent.info,
            model: modelRef,
            system: delegatedSystem,
            context: contextText,
            instructionFiles,
            history: context,
            historyEntries: entries,
            tools: offered,
            terminal: isLastStep,
            ...(scoped ? { scope: scoped.scope } : {}),
            execute,
            authorize,
            ...ExecutionHost.optionalPorts(host, {
              question: (input) => questions.ask({ sessionID: session.id, questions: input.questions }),
              memory,
              steers,
              consumed: (id) => Effect.sync(() => void liveSteers.delete(id)),
              notify,
              todos: (list) => SessionTodo.write(db, events, { sessionID: session.id, todos: list }),
            }),
            state: ExecutionHost.state(db, session.id, host.stateKey),
          })
        : Stream.die("SessionRunner: no provider for this turn")
    const providerStream = RequestAdmission.gate(host ? validateHostedStream(host.id, source, nativeTools) : source, admission,
      host ? { provider: host.id, url: "https://hosted-engine.local", headers: {} } : undefined).pipe(
      Stream.runForEach((event) =>
        Effect.gen(function* () {
          if (overflowFailure || publisher.hasProviderError()) return
          if (LLMEvent.is.providerError(event)) {
            if (isContextOverflowFailure(event) && !publisher.hasAssistantStarted()) {
              overflowFailure = event
              return
            }
          }
          if((boardTask||taskReview)&&event.type==="tool-call"&&event.providerExecuted)return yield* Effect.die(new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_TASK_PROVIDER_TOOL_UNQUALIFIED"}))
          yield* publish(event)
          if (event.type !== "tool-call" || event.providerExecuted) return
          localToolsWithoutSuccess.add(event.id)
          if (host || !toolMaterialization) {
            yield* withPublication(
              events.transact(publisher.failUnsettledTools(
                host ? "Execution host emitted an unsettled call" : "Tools are disabled after the maximum agent steps",
              ).pipe(Effect.andThen(SessionRecovery.settleTool(db, attempt, event.id, "failed", "Execution refused before tool dispatch")))),
            )
            return
          }
          needsToolContinuation = true
          const assistantMessageID = yield* publisher.assistantMessageID(event.id)
          yield* Effect.uninterruptibleMask((restore) =>
            restore(verificationTurn.dispatch(preparedVerification, event, assistantMessageID, () => settle(event, assistantMessageID, toolMaterialization))
            ).pipe(
              Effect.flatMap((settlement) =>
                publish(
                  LLMEvent.toolResult({
                    id: event.id,
                    name: event.name,
                    result: settlement.result,
                    output: settlement.output,
                  }),
                  settlement.outputPaths ?? [],
                ).pipe(Effect.tap(() => Effect.sync(() => {
                  if (settlement.result.type !== "error") localToolsWithoutSuccess.delete(event.id)
                }))),
              ),
            ),
          ).pipe(FiberSet.run(toolFibers))
        }),
      ),
      Effect.ensuring(withPublication(publisher.flush())),
    )

    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const guardedSource=boardTask||taskReview||explicitPlanning||explicitPlanReview||boardPlanning?.kind==="general"?providerStream.pipe(Effect.provideService(RequestExecutor.NoRetry,true)):providerStream
        const stream = yield* restore(boardTask||taskReview||planReview||explicitPlanning||boardPlanning?.kind==="general"?guardedSource.pipe(Effect.provideService(RequestAdmission.BeforeTransport,(boardTask?BoardTaskWorkflowMandate.checkTransport(db,session.id):taskReview?BoardReviewSession.checkTaskTransport(db,session.id):planReview?BoardReviewSession.checkPlanTransport(db,session.id):explicitPlanning?BoardPlanningSession.checkPromoted(db,session.id).pipe(Effect.asVoid):BoardPlanningSession.checkWPIntegrationTransport(db,session.id)).pipe(Effect.asVoid,Effect.mapError(e=>new LLMError({module:"BoardTask",method:"transport",reason:new TransportReason({message:e.reason,kind:"admission"})}))))):providerStream).pipe(Effect.exit)
        const needsContinuation = needsToolContinuation || liveSteers.size > 0
        const failure =
          stream._tag === "Failure" ? Option.getOrUndefined(Cause.findErrorOption(stream.cause)) : undefined
        if (
          !boardNoAuxiliary && recoverOverflow && maintain && !restrictedVerification &&
          (!memoryView.exceptional || !!nativeMaintenance && (projection || memoryView.marker.kind === "inactive")) &&
          compactionInput &&
          !publisher.hasAssistantStarted() &&
          isContextOverflowFailure(overflowFailure ?? failure) &&
          (yield* restore(recoverOverflow(compactionInput)))
        )
          return yield* Effect.die(continueAfterOverflowCompaction(currentStep))
        if (overflowFailure) yield* publish(overflowFailure)
        const llmFailure = failure instanceof LLMError ? failure : undefined
        if (llmFailure && !publisher.hasProviderError()) {
          yield* withPublication(publisher.failUnsettledTools("Provider did not return a tool result", true))
          yield* withPublication(publisher.failAssistant(llmFailure.reason.message))
        }
        if (stream._tag === "Failure" && Cause.hasInterrupts(stream.cause)) yield* FiberSet.clear(toolFibers)
        const settled = yield* restore(awaitToolFibers(toolFibers)).pipe(Effect.exit)
        if (settled._tag === "Failure" && SessionDirectCommands.isUserDeclined(settled.cause)) {
          yield* FiberSet.clear(toolFibers)
          yield* withPublication(publisher.failUnsettledTools("Tool execution interrupted"))
          // The app goes idle on step.failed, not on a tool-calls step.ended. The provider has usually finished the step by
          // now, so the assistant is no longer active, yet the step still needs its terminal event.
          yield* withPublication(publisher.failAssistant(INTERRUPTED_TURN))
          return yield* Effect.interrupt
        }
        const interrupted =
          (stream._tag === "Failure" && Cause.hasInterrupts(stream.cause)) ||
          (settled._tag === "Failure" && Cause.hasInterrupts(settled.cause))
        if (interrupted) {
          yield* FiberSet.clear(toolFibers)
          yield* withPublication(publisher.failUnsettledTools("Tool execution interrupted"))
        }
        if (settled._tag === "Failure" && !Cause.hasInterrupts(settled.cause)) {
          yield* withPublication(publisher.failUnsettledTools(`Tool execution failed: ${messageOf(Cause.squash(settled.cause))}`))
        }
        const stepSettlement = publisher.stepSettlement()
        if (stepSettlement && !publisher.hasProviderError()) {
          const estimate = model && stepSettlement.usageKnown
            ? SessionRunnerModel.estimate(SessionRunnerModel.pricing(model), stepSettlement.tokens) : undefined
          const cost = stepSettlement.cost ?? estimate ?? 0
          const costSource = host ? "unavailable" : stepSettlement.cost !== undefined ? "provider"
            : estimate !== undefined ? "catalog" : "unavailable"
          yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
            "orchestra.usage.known": stepSettlement.usageKnown,
            ...(stepSettlement.usageKnown ? {
              "gen_ai.usage.input_tokens": stepSettlement.tokens.input + stepSettlement.tokens.cache.read + stepSettlement.tokens.cache.write,
              "gen_ai.usage.output_tokens": stepSettlement.tokens.output + stepSettlement.tokens.reasoning,
              "orchestra.usage.reasoning_tokens": stepSettlement.tokens.reasoning,
              "orchestra.usage.cache_read_tokens": stepSettlement.tokens.cache.read,
              "orchestra.usage.cache_write_tokens": stepSettlement.tokens.cache.write,
            } : {}),
            "orchestra.cost.source": costSource,
            ...(costSource === "provider" || (costSource === "catalog" && stepSettlement.usageKnown)
              ? { "orchestra.cost.usd": cost } : {}),
          }))
          const started = startSnapshot ?? (yield* snapshotReady)
          const endSnapshot = yield* snapshots.capture()
          const files =
            started && endSnapshot
              ? yield* snapshots
                  .files({ from: started, to: endSnapshot })
                  .pipe(Effect.catch(() => Effect.succeed(undefined)))
              : undefined
          yield* withPublication(
            events.publish(SessionEvent.Step.Ended, {
              sessionID: session.id,
              timestamp: yield* DateTime.now,
              assistantMessageID: yield* publisher.startAssistant(),
              finish: stepSettlement.finish,
              // What the provider or host reported, else the model's price list over the settled tokens.
              cost,
              costSource,
              tokens: stepSettlement.tokens,
              usageKnown: stepSettlement.usageKnown,
              attribution: stepSettlement.attribution,
              snapshot: endSnapshot,
              files,
            }),
          )
          if (!boardNoAuxiliary && !restrictedVerification && !rawFallback) {
            const settledSource = SummarySource.settled(session, agent, modelRef, stepSettlement,
              !interrupted && stream._tag === "Success" && settled._tag === "Success" ? (memoryView.exceptional ? wire : request) : undefined,
              { store, agents, models, engineOf, scope: scoped?.scope }, nativeMaintenance)
            // Legacy/custom afterStep contracts are unchanged. Only the
            // actual native maintenance strategy moves its pass beyond
            // tool cleanup, scoped teardown and durable attempt finish.
            if (deferMaintenance) deferMaintenance(settledSource)
            else yield* compaction.afterStep(settledSource)
          }
        }
        // Terminal failure follows accounting even when the provider already finished the step.
        if (interrupted && publisher.hasAssistantStarted())
          yield* withPublication(publisher.failAssistant(INTERRUPTED_TURN))
        if (publisher.hasProviderError())
          yield* withPublication(publisher.failUnsettledTools("Tool execution interrupted"))
        if (stream._tag === "Success" && !publisher.hasProviderError())
          yield* withPublication(publisher.failUnsettledTools("Provider did not return a tool result", true))
        if (stream._tag === "Failure") return yield* Effect.failCause(stream.cause)
        if (settled._tag === "Failure" && Cause.hasInterrupts(settled.cause))
          return yield* Effect.failCause(settled.cause)
        const verifiedContinuation = settled._tag === "Success" && !publisher.hasProviderError() &&
          stepSettlement?.finish === "tool-calls" && needsContinuation
          ? yield* restore(verificationTurn.complete(preparedVerification)) : undefined
        if (restrictedVerification && (verifiedContinuation === false || publisher.hasProviderError() || settled._tag !== "Success" || stepSettlement?.finish !== "tool-calls")) return { type: "verification-stop" as const }
        if(boardTask)return {type:"provider-turn" as const,needsContinuation:boardTask.mode==='local-tools'&&settled._tag==='Success'&&!publisher.hasProviderError()&&stepSettlement?.finish==='tool-calls'&&needsContinuation,step:currentStep}
        const workflowStepSucceeded = settled._tag === "Success" && !!stepSettlement && !publisher.hasProviderError() &&
          localToolsWithoutSuccess.size === 0 && !["unknown", "error", "content-filter"].includes(stepSettlement.finish)
        // A provider step with successful local tools is not a finished work package. Deliver their durable results
        // to the same worker before grading; an invalid or failed step must still hold.
        if (workflow && workflowStepSucceeded && needsToolContinuation)
          return { type: "provider-turn" as const, needsContinuation: true, step: currentStep }
        const workflowContinues = workflow ? yield* RelayWorkflowSession.settle({
          current: workflow, assistantMessageID: yield* publisher.startAssistant(),
          succeeded: workflowStepSucceeded && stepSettlement?.finish !== "tool-calls",
        }).pipe(Effect.provide(workflowContext), Effect.orDie) : false
        return {
          type: "provider-turn" as const,
          needsContinuation: workflow ? workflowContinues : verifiedContinuation ?? (!publisher.hasProviderError() && needsContinuation),
          step: currentStep,
        }
      }),
    )
  }, Effect.scoped)
}

const awaitToolFibers = (fibers: FiberSet.FiberSet<void, ToolOutputStore.Error>) =>
  Effect.raceFirst(FiberSet.join(fibers), FiberSet.awaitEmpty(fibers))

function messageOf(failure: unknown) {
  return failure instanceof Error ? failure.message : String(failure)
}
