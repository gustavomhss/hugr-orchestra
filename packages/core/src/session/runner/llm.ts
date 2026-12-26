import {
  LLM,
  LLMClient,
  LLMError,
  LLMEvent,
  Message,
  SystemPart,
  ToolChoice,
  isContextOverflowFailure,
  type Model,
  type ProviderErrorEvent,
  type ToolCall,
} from "@orchestra/llm"
import { RequestAdmission } from "@orchestra/llm/route"
import { Cause, Context, DateTime, Effect, Fiber, FiberSet, Layer, Option, Queue, Scope, Stream } from "effect"
import { isDeepStrictEqual } from "node:util"
import { AgentV2 } from "../../agent"
import { CapabilityInvocation } from "../../capability/invocation"
import { ContextHistory } from "../context-history"
import { WorkingMemoryTurn } from "./working-memory"
import { WorkingMemoryView } from "../working-memory-view"
import { Config } from "../../config"
import { Database } from "../../database/database"
import { EventV2 } from "../../event"
import { InstructionContext } from "../../instruction-context"
import { Location } from "../../location"
import { LocationMutation } from "../../location-mutation"
import { ModelV2 } from "../../model"
import { PermissionV2 } from "../../permission"
import { Policy } from "../../policy"
import { SessionTrace } from "../../observability/session"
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
import { ToolOutputStore } from "../../tool-output-store"
import { SessionExecution } from "../execution"
import { SessionContextEpoch } from "../context-epoch"
import { SessionCompaction } from "../compaction"
import { SessionEvent } from "../event"
import { SessionInput } from "../input"
import { SessionRecovery } from "../recovery"
import { SessionMessage } from "../message"
import { SessionSchema } from "../schema"
import { SessionStore } from "../store"
import { SessionScope } from "../scope"
import { SessionTodo } from "../todo"
import { SessionSubagentModels } from "../subagent-models"
import { INTERRUPTED_TURN, type RunError, Service } from "./index"
import { SessionRunnerModel } from "./model"
import { SummarySource } from "./summary-source"
import { ModelExecution } from "../../model-execution"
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
import { SessionTitle } from "./title"
import { ReadToolFileSystem } from "../../tool/read-filesystem"
import { SessionDirectCommands } from "./direct-commands"
import { createAuxiliary } from "./auxiliary"
import { createHostedAuthorization } from "./host-authorization"
import { createHostedMemory } from "./host-memory"
import { STEP_TOOL_REFUSAL, narrowStepTools } from "./step-tools"
import { TurnTransitionError, continueAfterCompaction, continueAfterOverflowCompaction } from "./turn-transition"
import { DEFAULT_MAX_STEPS, limitPrompt, RECOVERY_SUMMARY_PROMPT } from "./max-steps"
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
    const awaitToolFibers = (fibers: FiberSet.FiberSet<void, ToolOutputStore.Error>) =>
      Effect.raceFirst(FiberSet.join(fibers), FiberSet.awaitEmpty(fibers))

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

    const runTurnBody = Effect.fn("SessionRunner.runTurn")(function* (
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
      if (session.location.directory !== location.directory || session.location.workspaceID !== location.workspaceID)
        return yield* Effect.interrupt
      yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
        "session.id": session.id, "gen_ai.conversation.id": session.id, "orchestra.parent_session.id": session.parentID,
      }))
      yield* governance.beforeTurn(session)
      const workflow = attempt.terminal ? undefined
        : yield* RelayWorkflowSession.current(session.id).pipe(Effect.provide(workflowContext), Effect.orDie)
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
      // A hosted input stays in the inbox until this turn can run, so restoring access can wake the same input.
      const hosted = engine ? yield* modelExecution.assertHost({ session, agent, engine }) : undefined
      const host = hosted?.host
      const orchestraTools = !host || ExecutionHost.supports(host, "orchestra-tools")
      const nativeTools = ExecutionHost.supports(host, "native-tools")
      const systemContextForTurn = loadSystemContext(session.id, agent, ExecutionHost.supports(host, "native-environment"))
      const initialized = yield* SessionContextEpoch.initialize(db, systemContextForTurn, session.id)
      const toolFibers = yield* FiberSet.make<void, ToolOutputStore.Error>()
      let needsContinuation = false
      let currentStep = step
      let promoted = 0
      if (promotion) {
        const cutoff = yield* EventV2.latestSequence(db, session.id)
        if (!(yield* verification.promote({ session, attempt, seatID: agent.id, promotion, cutoff }, Effect.gen(function* () {
          if (promotion === "steer") promoted = yield* SessionInput.promoteSteers(db, events, session.id, cutoff)
          if (promotion === "queue") {
            // A steer that landed while this turn was prepared stays ahead of the queue.
            const steered = yield* SessionInput.promoteSteers(db, events, session.id, cutoff)
            promoted += steered
            if (steered === 0) promoted += Number(yield* SessionInput.promoteNextQueued(db, events, session.id))
          }
          if (promoted > 0) yield* SessionRecovery.step(db, attempt, 1)
        })))) return { type: "verification-stop" as const }
        if (promoted > 0) {
          currentStep = 1
          // Attachments are read once, as they are promoted; the admitted prompt keeps its URIs.
          yield* SessionDirectCommands.readMentions({ events, reader, mcp, fs }, session.id, yield* SessionInput.promotedAfter(db, session.id, cutoff))
        }
      }
      const system =
        initialized ?? (yield* SessionContextEpoch.prepare(db, events, systemContextForTurn, session.id))
      const model = host ? undefined : yield* models.resolve(session)
      const modelRef = model ? SessionRunnerModel.reference(model) : hosted?.ref
      yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
        "orchestra.agent.id": agent.id,
        "gen_ai.provider.name": modelRef?.providerID, "gen_ai.request.model": modelRef?.id,
        "orchestra.engine": engine ?? "native", "orchestra.turn.step": currentStep,
      }))
      yield* subagentModels.assert(session.id, modelRef)
      // A scoped Session (SessionScope) whose tool call budget is spent gets this turn as its last.
      const scoped = yield* store.scope(session.id)
      const isLastStep =
        attempt.terminal || currentStep >= (agent.info?.steps ?? DEFAULT_MAX_STEPS) || (scoped !== undefined && SessionScope.exhausted(scoped))
      const terminalPrompt = attempt.terminal ? RECOVERY_SUMMARY_PROMPT : limitPrompt(scoped?.prStage)
      if (!isLastStep && orchestraTools) yield* mcp.ready()
      const stepTools = narrowStepTools(workflow?.view.tools, workflow?.view.tools?.mcp ? yield* mcp.toolIds() : {})
      // Hosts and fixed/scoped seats retain their existing tool surface.
      const allowed = (id: string) => stepTools.advertises(id) && (!scoped || scoped.scope.tools.includes(id))
      const browse = !host && !workflow && !isLastStep && allowed(ToolDiscovery.name) &&
        (!scoped || (!scoped.prStage && scoped.toolCalls + 1 < scoped.scope.budgets.toolCalls)) &&
        currentStep + 1 < (agent.info?.steps ?? DEFAULT_MAX_STEPS)
      if (promoted || !browse) cursor.reset()
      const ordinaryNative = !!model && !host && !workflow && !scoped && !verificationHost.port && !verificationHost.decision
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
      const retainedOwner = memoryView.exceptional?.projection &&
        memoryView.exceptional.owner.seq <= memoryView.exceptional.projection.cutSeq ? memoryView.exceptional.owner : undefined
      const rawFallback = !!memoryView.exceptional && !memoryView.exceptional.projection
      const plan = yield* contextPlanForTurn(db, session.id, context, memoryView.through,
        (agent.info?.steps ?? DEFAULT_MAX_STEPS) - currentStep, model, retainedOwner)
      const decision = yield* verification.manual({ session, attempt, agent, provider: !!model, hosted: !!host, workflow: !!workflow, scoped: !!scoped, terminal: isLastStep, browse, active: cursor.budgeting(), rules: effectiveRules })
      if (decision === false) return { type: "verification-stop" as const }
      const materialized = decision?.materialization ?? (isLastStep || !orchestraTools ? undefined : yield* tools.materialize(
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
      const recallAccess = compaction.nativeMaintenance && model && !restrictedVerification && !memoryView.exceptional
        ? yield* SummarySource.maskAccess({ session, agent, rules: effectiveRules, materialized: toolMaterialization }, sourceDependencies)
        : undefined
      if (model && !restrictedVerification && !memoryView.exceptional)
        yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
      const messages = model && !restrictedVerification && !memoryView.exceptional ? yield* compaction.transform({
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
        toolChoice: isLastStep ? ToolChoice.make("none") : undefined,
      })
      const originalSystem = memoryView.exceptional && request ? {
        prefix: JSON.stringify(request.system), prefixLength: request.system.length,
        history: JSON.stringify(original.filter((message) => message.role === "system")),
      } : undefined
      if (restrictedVerification && (!model || !request || !VerificationHost.contextFits(request, model))) return { type: "verification-stop" as const }
      if (!memoryView.exceptional) yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
      yield* SessionRecovery.dispatch(db, attempt)
      if (!memoryView.exceptional) yield* WorkingMemoryTurn.assertOrdinary(db, session.id, memoryView.marker)
      const compactionInput = model && request ? {
        sessionID: session.id, entries, model, request, workingMemory: memoryView.marker, native: nativeMaintenance, recallAccess,
      } : undefined
      if (maintain && !restrictedVerification && (!memoryView.exceptional || projection ||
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
      if (!restrictedVerification && !memoryView.exceptional && promoted > 0) {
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
      const view = !rawFallback && model && !restrictedVerification && !isLastStep && cursor.projecting() && original.length === messages.length &&
        original.every((message, index) => message === messages[index])
        ? cursor.history.project(context, plan, agent.id) : undefined
      const frontier = rawFallback ? { wire: request, capture: undefined } : yield* Frontier.apply({
        wire: request && model && view?.folded ? LLM.updateRequest(request, { messages: toLLMMessages(view.history, model) }) : request,
        eligible: (!memoryView.exceptional || !!projection) && browse && cursor.budgeting() && !host && !workflow && !scoped && !isLastStep && !attempt.terminal && !restrictedVerification && !verificationHost.port && !verificationHost.decision,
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
            yield* publish(event)
            if (event.type !== "tool-call" || event.providerExecuted) return
            if (host || !toolMaterialization) {
              yield* withPublication(
                events.transact(publisher.failUnsettledTools(
                  host ? "Execution host emitted an unsettled call" : "Tools are disabled after the maximum agent steps",
                ).pipe(Effect.andThen(SessionRecovery.settleTool(db, attempt, event.id, "failed", "Execution refused before tool dispatch")))),
              )
              return
            }
            needsContinuation = true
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
                  ),
                ),
              ),
            ).pipe(FiberSet.run(toolFibers))
          }),
        ),
        Effect.ensuring(withPublication(publisher.flush())),
      )

      return yield* Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const stream = yield* restore(providerStream).pipe(Effect.exit)
          if (liveSteers.size > 0) needsContinuation = true
          const failure =
            stream._tag === "Failure" ? Option.getOrUndefined(Cause.findErrorOption(stream.cause)) : undefined
          if (
            recoverOverflow && maintain && !restrictedVerification &&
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
            if (!restrictedVerification && !rawFallback) {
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
          const workflowContinues = workflow ? yield* RelayWorkflowSession.settle({
            current: workflow, assistantMessageID: yield* publisher.startAssistant(),
            succeeded: settled._tag === "Success" && !!stepSettlement && !publisher.hasProviderError() &&
              !["unknown", "error", "content-filter"].includes(stepSettlement.finish),
          }).pipe(Effect.provide(workflowContext), Effect.orDie) : false
          return {
            type: "provider-turn" as const,
            needsContinuation: workflow ? workflowContinues : verifiedContinuation ?? (!publisher.hasProviderError() && needsContinuation),
            step: currentStep,
          }
        }),
      )
    }, Effect.scoped)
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
      if (compaction.joinMaintenance) yield* compaction.joinMaintenance(input.sessionID)
      const continuation = yield* SessionRecovery.continuation(db, input.sessionID)
      const hasSteer = continuation?.terminal ? false : yield* SessionInput.hasPending(db, input.sessionID, "steer")
      const hasQueue = hasSteer || continuation?.terminal ? false : yield* SessionInput.hasPending(db, input.sessionID, "queue")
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
          needsContinuation = result.needsContinuation
          step = result.step + 1
          promotion = "steer"
          if (!needsContinuation) needsContinuation = yield* SessionInput.hasPending(db, input.sessionID, "steer")
        }
        shouldRun = yield* SessionInput.hasPending(db, input.sessionID, "queue")
        promotion = shouldRun ? "queue" : undefined
      }
    }, Effect.scoped)

    // A drain that fails outside a provider turn (no model, an unsupported API, a blocked context) would otherwise
    // leave the person waiting with nothing on screen. It is recorded as a failed assistant step, as the earlier runtime recorded the
    // error on the turn; a provider failure has already failed its own step.
    const recordFailure = Effect.fnUntraced(function* (sessionID: SessionSchema.ID, cause: Cause.Cause<unknown>) {
      if (Cause.hasInterruptsOnly(cause)) return
      const failure = Cause.squash(cause)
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

function messageOf(failure: unknown) {
  return failure instanceof Error ? failure.message : String(failure)
}
