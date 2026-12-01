import {
  LLM,
  LLMClient,
  LLMError,
  LLMEvent,
  Message,
  SystemPart,
  isContextOverflowFailure,
  type ProviderErrorEvent,
  type ToolCall,
} from "@orchestra/llm"
import { Cause, Context, DateTime, Effect, Fiber, FiberSet, Layer, Option, Queue, Scope, Semaphore, Stream } from "effect"
import { asc, eq } from "drizzle-orm"
import { AgentV2 } from "../../agent"
import { CapabilityInvocation } from "../../capability/invocation"
import { Config } from "../../config"
import { Database } from "../../database/database"
import { EventV2 } from "../../event"
import { InstructionContext } from "../../instruction-context"
import { Location } from "../../location"
import { LocationMutation } from "../../location-mutation"
import { ModelV2 } from "../../model"
import { PermissionV2 } from "../../permission"
import { Project } from "../../project"
import { ProviderV2 } from "../../provider"
import { QuestionV2 } from "../../question"
import { Relay } from "../../relay"
import { SystemContext } from "../../system-context/index"
import { SystemContextRegistry } from "../../system-context/registry"
import { SkillGuidance } from "../../skill/guidance"
import { ReferenceGuidance } from "../../reference/guidance"
import { MeetingContext } from "../meeting-context"
import { ToolRegistry } from "../../tool/registry"
import { ToolSafety } from "../../tool-safety"
import { TaskGovernance } from "../../tool/task-governance"
import { Mcp } from "../../mcp"
import { ToolOutputStore } from "../../tool-output-store"
import { SessionExecution } from "../execution"
import { SessionContextEpoch } from "../context-epoch"
import { SessionCompaction } from "../compaction"
import { SessionEvent } from "../event"
import { SessionHistory } from "../history"
import { SessionInput } from "../input"
import { SessionMessage } from "../message"
import { SessionSchema } from "../schema"
import { SessionStore } from "../store"
import { SessionScope } from "../scope"
import { SessionTodo } from "../todo"
import { TodoTable } from "../sql"
import { SessionSubagentModels } from "../subagent-models"
import { INTERRUPTED_TURN, type RunError, Service } from "./index"
import { SessionRunnerModel } from "./model"
import { ModelExecution } from "../../model-execution"
import { createLLMEventPublisher } from "./publish-llm-event"
import { Prompt } from "../prompt"
import { ExecutionHost } from "./execution-host"
import { toLLMMessages } from "./to-llm-message"
import { SessionTitle } from "./title"
import { ReadToolFileSystem } from "../../tool/read-filesystem"
import { SessionDirectCommands } from "./direct-commands"
import { createAuxiliary } from "./auxiliary"
import { hostedCall, hostedHooks } from "./hosted-call"
import { STEP_TOOL_REFUSAL, narrowStepTools } from "./step-tools"
import { TurnTransitionError, continueAfterCompaction, continueAfterOverflowCompaction } from "./turn-transition"
import { DEFAULT_MAX_STEPS, MAX_STEPS_PROMPT } from "./max-steps"
import { Snapshot } from "../../snapshot"
import { makeLocationNode } from "../../effect/app-node"
import { llmClient } from "../../effect/app-node-platform"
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
 *
 * Use `llm.stream(request)` for each provider turn. Keep tool execution and continuation here.
 * Durable continuation recovery remains a separate future slice with an explicit retry policy.
 *
 * The current slice loads V2 history, translates it, resolves a model through a core service, and persists one
 * provider turn. Registry definitions are advertised, local tool calls are settled durably, and an
 * explicit loop starts the next provider turn after local settlement. Configured agent step limits bound the loop.
 */

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const events = yield* EventV2.Service
    const llm = yield* LLMClient.Service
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
    const relay = yield* Relay.Service
    const fs = yield* FSUtil.Service
    const appProcess = yield* AppProcess.Service
    const skills = yield* SkillV2.Service
    const questions = yield* QuestionV2.Service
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

    const engineOf = ExecutionHost.engineOf(agents, store)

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

    const runTurnAttempt = Effect.fn("SessionRunner.runTurn")(function* (
      sessionID: SessionSchema.ID,
      promotion: SessionInput.Delivery | undefined,
      step: number,
      recoverOverflow?: typeof compaction.compactAfterOverflow,
    ) {
      const session = yield* getSession(sessionID)
      if (session.location.directory !== location.directory || session.location.workspaceID !== location.workspaceID)
        return yield* Effect.interrupt
      // Before agent selection and promotion: a refused turn leaves pending input pending.
      yield* governance.beforeTurn(session)
      const workflow = yield* RelayWorkflowSession.current(session.id).pipe(Effect.provide(workflowContext), Effect.orDie)
      if (workflow?.view.pending) {
        const advances = yield* RelayWorkflowSession.reconcile(workflow).pipe(Effect.provide(workflowContext), Effect.orDie)
        return { type: advances ? "workflow-reconciled" : "workflow-complete" } as const
      }
      if (workflow?.view.state === "complete") return { type: "workflow-complete" as const }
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
      const systemContextForTurn = loadSystemContext(session.id, agent, host?.id === "claude-code")
      const initialized = yield* SessionContextEpoch.initialize(db, systemContextForTurn, session.id)
      const toolFibers = yield* FiberSet.make<void, ToolOutputStore.Error>()
      let needsToolContinuation = false
      let currentStep = step
      let promoted = 0
      if (promotion) {
        const cutoff = yield* EventV2.latestSequence(db, session.id)
        if (promotion === "steer") promoted = yield* SessionInput.promoteSteers(db, events, session.id, cutoff)
        if (promotion === "queue") {
          promoted += Number(yield* SessionInput.promoteNextQueued(db, events, session.id))
          promoted += yield* SessionInput.promoteSteers(db, events, session.id, cutoff)
        }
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
      yield* subagentModels.assert(session.id, modelRef)
      const entries = yield* SessionHistory.entriesForRunner(db, session.id, system.baselineSeq)
      const context = entries.map((entry) => entry.message)
      // An explicit null call budget keeps the full authorized catalog available until the scoped task completes.
      // Numeric scopes and unscoped Sessions retain both existing counter-based endings.
      const scoped = yield* store.scope(session.id)
      const isLastStep =
        scoped?.scope.budgets.toolCalls !== null &&
        (currentStep >= (agent.info?.steps ?? DEFAULT_MAX_STEPS) || (scoped !== undefined && SessionScope.exhausted(scoped)))
      if (!isLastStep) yield* mcp.ready()
      const stepTools = narrowStepTools(workflow?.view.tools, workflow?.view.tools?.mcp ? yield* mcp.toolIds() : {})
      const materialized = isLastStep ? undefined : yield* tools.materialize([...effectiveRules, ...stepTools.hidden])
      // The scope narrows what is advertised; `settle` and `authorize` refuse the rest.
      const toolMaterialization = materialized && {
        ...materialized,
        definitions: materialized.definitions.filter((tool) =>
          stepTools.advertises(tool.name) && (!scoped || scoped.scope.tools.includes(tool.name))),
      }
      const promptCacheKey = /^ses_[0-9a-f]{64}$/.test(session.id) ? session.id.slice(4) : session.id
      const contextText = [system.baseline, workflow?.view.instructions].filter((part): part is string => !!part)
      const systemText = agent.info?.system ? [agent.info.system, ...contextText] : contextText
      // Only provider-model turns pass through the compaction transform; a hosted engine receives its history as is.
      const messages = model
        ? yield* compaction.transform({
            sessionID: session.id,
            messages: [...toLLMMessages(context, model), ...(isLastStep ? [Message.assistant(MAX_STEPS_PROMPT)] : [])],
            model,
            tools: toolMaterialization?.definitions ?? [],
          })
        : []
      const request = model && LLM.request({
        model,
        http: {
          headers: SessionRunnerModel.sessionHeaders(model, session.id, session.parentID),
        },
        providerOptions: { openai: { promptCacheKey } },
        system: systemText.map(SystemPart.make),
        messages: [...messages],
        tools: toolMaterialization?.definitions ?? [],
        toolChoice: isLastStep ? "none" : undefined,
      })
      if (model && request && (yield* compaction.compactIfNeeded({ sessionID: session.id, entries, model, request })))
        return yield* Effect.die(continueAfterCompaction(currentStep))
      // Capture overlaps the provider stream. A host can write during authorize, so that path still joins first.
      // The provider path joins before the first write and again at step end, so the file list revert uses is not dropped.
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
          providerID: model ? ProviderV2.ID.make(model.provider) : (modelRef?.providerID ?? ProviderV2.ID.make("anthropic")),
          ...(modelVariant === undefined ? {} : { variant: modelVariant }),
        },
        snapshot: startSnapshot,
        snapshotReady: host ? undefined : snapshotReady,
      })
      const withPublication = Semaphore.makeUnsafe(1).withPermit
      const publish = (event: LLMEvent, outputPaths: ReadonlyArray<string> = []) =>
        withPublication(publisher.publish(event, outputPaths))
      let overflowFailure: ProviderErrorEvent | undefined
      // MCP preparation and snapshot capture may outlive a change to the ancestor's model policy.
      yield* subagentModels.assert(session.id, modelRef)
      // Title generation can send the admitted prompt to a provider, so wait until the turn is eligible.
      if (promoted > 0) yield* nameSession(session.id)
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
          materialization.settle({ sessionID: session.id, agent: agent.id, model: modelRef, assistantMessageID, call }),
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
          )
          return settlement
        })
      // Orchestra's decision on a call the host's engine runs itself: V2 permission with the agent's and Session's rules
      // (an ask is an ordinary request the app answers), then the Location's ToolSafety for the call as Orchestra's tool
      // would see it, and the sandbox a shell command must run under. The jail lives as long as the turn.
      const scope = yield* Scope.Scope
      const authorize: ExecutionHost.Turn["authorize"] = (input) =>
        Effect.gen(function* () {
          if (input.safety && stepTools.refuses(input.safety.tool, input.safety.args)) return yield* new PermissionV2.BlockedError({ rules: stepTools.bash })
          // An engine's own tool counts against the scope under Orchestra's name for it. The refusal travels as
          // feedback, which the host hands its engine as the reason.
          if (scoped) {
            const decision = yield* store.charge(session.id, { type: "tool", name: input.safety?.tool ?? input.action })
            if (!decision.admitted) return yield* new PermissionV2.CorrectedError({ feedback: decision.deviation.detail })
          }
          const target = input.filesystem
            ? yield* mutations.resolve(input.filesystem).pipe(
                Effect.mapError(() => new ToolSafety.Denied({ reason: "hosted-filesystem-path" })),
              )
            : undefined
          const authorizePermission = Effect.fnUntraced(function* (
            request: Pick<PermissionV2.AssertInput, "action" | "resources" | "save">,
          ) {
            // For hosted file access, a Session rule can narrow the seat's permission.
            if (target) {
              const rules = yield* store.permissions(session.id)
              if (request.resources.some((resource) => PermissionV2.evaluate(request.action, resource, rules).effect === "deny"))
                return yield* new PermissionV2.BlockedError({ rules })
            }
            return yield* permissions.authorize({
              ...request,
              sessionID: session.id,
              agent: agent.id,
              metadata: { tool: input.tool, callID: input.callID },
            }).pipe(Effect.catchTag("Session.NotFoundError", (error) => Effect.die(error)))
          })
          if (target?.externalDirectory)
            yield* authorizePermission(LocationMutation.externalDirectoryPermission(target.externalDirectory))
          const fileResource = input.filesystem?.resource === "path" ? target?.resource : undefined
          const resources = fileResource === undefined ? [...input.resources] : [fileResource]
          yield* authorizePermission({ action: input.action, resources })
          if (!input.safety) return {}
          // The SDK keeps its input. Action permission and ToolSafety judge the same physical target.
          const call = target
            ? {
                ...input.safety,
                args: {
                  ...input.safety.args,
                  ...(input.filesystem?.resource === "path" ? { filePath: target.canonical } : { path: target.canonical }),
                },
              }
            : input.safety
          const hooks = hostedHooks(permissions, {
            sessionID: session.id, agent: agent.id, location, fs,
            callID: input.callID, action: input.action, resources, fileResource,
          })
          const authorization = yield* tools.hosted(
            {
              tool: call.tool,
              args: call.args,
              sessionID: session.id,
              callID: input.callID,
              agent: agent.id,
              directory: location.directory,
              projectID: location.project.id,
              projectDirectory: Project.isRoot(location.project.directory) ? location.directory : location.project.directory,
            },
            hostedCall(call, location.directory, scope, fs),
          ).pipe(
            Effect.provideService(ToolSafety.HostedHooks, hooks),
            Effect.provideService(Relay.Service, relay),
          )
          return hooks.after ? { ...authorization, after: hooks.after } : authorization
        })
      const memory: ExecutionHost.Turn["memory"] = {
        recall: db
          .select()
          .from(TodoTable)
          .where(eq(TodoTable.session_id, session.id))
          .orderBy(asc(TodoTable.position))
          .all()
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.filter((row) => row.status !== "completed" && row.status !== "cancelled")),
            Effect.map((open) =>
              open.length === 0
                ? undefined
                : ["# Orchestra working memory (after the engine's compaction)", "## Todos", ...open.map((row) => `- [${row.status}] ${row.content}`)].join("\n"),
            ),
          ),
        archive: (input) =>
          Effect.gen(function* () {
            yield* events.publish(SessionEvent.Synthetic, {
              sessionID: session.id,
              messageID: input.messageID ?? SessionMessage.ID.create(),
              timestamp: yield* DateTime.now,
              text: `Engine compaction summary (${input.trigger}):\nNative owner: ${input.nativeSessionID}\n\n${input.summary}`,
            })
          }),
      }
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
            yield* SessionInput.promoteSteers(db, events, session.id, before)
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
        }).pipe(Effect.andThen(execution ? execution.wake(session.id) : Effect.void))
      const source = request
        ? llm.stream(request)
        : host && agent.info
          ? host.stream({
              session,
              agent: agent.info,
              model: modelRef,
              system: systemText,
              context: contextText,
              instructionFiles: InstructionContext.agentsPaths(system.snapshot),
              history: context,
              tools: toolMaterialization?.definitions ?? [],
              ...(scoped ? { scope: scoped.scope } : {}),
              execute,
              authorize,
              question: (input) => questions.ask({ sessionID: session.id, questions: input.questions }),
              memory,
              steers,
              consumed: (id) => Effect.sync(() => void liveSteers.delete(id)),
              notify,
              todos: (list) => SessionTodo.write(db, events, { sessionID: session.id, todos: list }),
              state: ExecutionHost.state(db, session.id, host.stateKey),
            })
          : Stream.die("SessionRunner: no provider for this turn")
      const providerStream = source.pipe(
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
                publisher.failUnsettledTools(
                  host ? "Execution host emitted an unsettled call" : "Tools are disabled after the maximum agent steps",
                ),
              )
              return
            }
            needsToolContinuation = true
            const assistantMessageID = yield* publisher.assistantMessageID(event.id)
            yield* Effect.uninterruptibleMask((restore) =>
              restore(settle(event, assistantMessageID, toolMaterialization)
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
          const needsContinuation = needsToolContinuation || liveSteers.size > 0
          const failure =
            stream._tag === "Failure" ? Option.getOrUndefined(Cause.findErrorOption(stream.cause)) : undefined
          if (
            recoverOverflow &&
            model &&
            request &&
            !publisher.hasAssistantStarted() &&
            isContextOverflowFailure(overflowFailure ?? failure) &&
            (yield* restore(recoverOverflow({ sessionID: session.id, entries, model, request })))
          )
            return yield* Effect.die(continueAfterOverflowCompaction(currentStep))
          if (overflowFailure) yield* publish(overflowFailure)
          const llmFailure = failure instanceof LLMError ? failure : undefined
          if (llmFailure && !publisher.hasProviderError()) {
            yield* withPublication(publisher.failUnsettledTools("Provider did not return a tool result", "provider"))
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
            const failure = Cause.squash(settled.cause)
            const message = failure instanceof Error ? failure.message : String(failure)
            yield* withPublication(publisher.failUnsettledTools(`Tool execution failed: ${message}`))
          }
          if (stream._tag === "Success" && !publisher.hasProviderError()) {
            // An interrupted child can leave the fiber set without returning. A continuation needs an outcome for every call.
            yield* withPublication(publisher.failUnsettledTools("Tool execution ended without a result", "app-call"))
          }
          const stepSettlement = publisher.stepSettlement()
          if (stepSettlement && !publisher.hasProviderError()) {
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
                cost: stepSettlement.cost ?? (model ? SessionRunnerModel.cost(SessionRunnerModel.pricing(model), stepSettlement.tokens) : 0),
                costSource: host ? "unavailable" : stepSettlement.cost === undefined ? "catalog" : "provider",
                tokens: stepSettlement.tokens,
                usageKnown: stepSettlement.usageKnown,
                snapshot: endSnapshot,
                files,
              }),
            )
            yield* compaction.afterStep({
              sessionID: session.id,
              tokens: stepSettlement.tokens,
              model: modelRef,
              ...(stepSettlement.contextWindow === undefined ? {} : { contextWindow: stepSettlement.contextWindow }),
            })
          }
          // Terminal failure follows accounting even when the provider already finished the step.
          if (interrupted && publisher.hasAssistantStarted())
            yield* withPublication(publisher.failAssistant(INTERRUPTED_TURN))
          if (publisher.hasProviderError())
            yield* withPublication(publisher.failUnsettledTools("Tool execution interrupted"))
          if (stream._tag === "Success" && !publisher.hasProviderError())
            yield* withPublication(publisher.failUnsettledTools("Provider did not return a tool result", "provider"))
          if (stream._tag === "Failure") return yield* Effect.failCause(stream.cause)
          if (settled._tag === "Failure" && Cause.hasInterrupts(settled.cause))
            return yield* Effect.failCause(settled.cause)
          const succeeded = settled._tag === "Success" && !!stepSettlement && !publisher.hasProviderError() &&
            !["unknown", "error", "content-filter"].includes(stepSettlement.finish)
          // Local tools finish a provider step, not the workflow work package. Let the same worker read their
          // durable results before grading its final reply; an invalid step must still hold rather than retry.
          if (workflow && succeeded && needsToolContinuation)
            return { type: "provider-turn" as const, needsContinuation: true, step: currentStep }
          const workflowContinues = workflow ? yield* RelayWorkflowSession.settle({
            current: workflow, assistantMessageID: yield* publisher.startAssistant(),
            succeeded: succeeded && stepSettlement?.finish !== "tool-calls",
          }).pipe(Effect.provide(workflowContext), Effect.orDie) : false
          return {
            type: "provider-turn" as const,
            needsContinuation: workflow ? workflowContinues : !publisher.hasProviderError() && needsContinuation,
            step: currentStep,
          }
        }),
      )
    }, Effect.scoped)
    type TurnResult =
      | { readonly type: "workflow-reconciled" | "workflow-complete" }
      | { readonly type: "provider-turn"; readonly needsContinuation: boolean; readonly step: number }
    type RunTurn = (
      sessionID: SessionSchema.ID,
      promotion: SessionInput.Delivery | undefined,
      step: number,
    ) => Effect.Effect<TurnResult, RunError>

    const runAfterOverflowCompaction: RunTurn = Effect.fnUntraced(function* (sessionID, promotion, step) {
      return yield* runTurnAttempt(sessionID, promotion, step).pipe(
        Effect.catchDefect(
          Effect.fnUntraced(function* (defect) {
            if (!(defect instanceof TurnTransitionError)) return yield* Effect.die(defect)
            if (defect.transition._tag === "ContinueAfterOverflowCompaction")
              return yield* Effect.die("Post-compaction provider attempt cannot recover another overflow")
            yield* Effect.yieldNow
            return yield* runAfterOverflowCompaction(sessionID, undefined, defect.transition.step)
          }),
        ),
      )
    })

    const runTurn: RunTurn = Effect.fnUntraced(function* (sessionID, promotion, step) {
      return yield* runTurnAttempt(sessionID, promotion, step, compaction.compactAfterOverflow).pipe(
        Effect.catchDefect(
          Effect.fnUntraced(function* (defect) {
            if (!(defect instanceof TurnTransitionError)) return yield* Effect.die(defect)
            yield* Effect.yieldNow
            if (defect.transition._tag === "ContinueAfterOverflowCompaction")
              return yield* runAfterOverflowCompaction(sessionID, undefined, defect.transition.step)
            return yield* runTurn(sessionID, undefined, defect.transition.step)
          }),
        ),
      )
    })

    const drain = Effect.fn("SessionRunner.run")(function* (input: {
      readonly sessionID: SessionSchema.ID
      readonly force: boolean
    }) {
      const hasSteer = yield* SessionInput.hasPending(db, input.sessionID, "steer")
      const hasQueue = hasSteer ? false : yield* SessionInput.hasPending(db, input.sessionID, "queue")
      if (!input.force && !hasSteer && !hasQueue) return
      // `session-idle` hooks run once the drain ends, settled, failed or interrupted; they only record, so the drain ends
      // as it would have.
      yield* Effect.addFinalizer(() => tools.session({ operation: "session-idle", sessionID: input.sessionID }).pipe(Effect.exit))
      yield* SessionDirectCommands.failInterruptedTools({ events, store }, input.sessionID)
      let promotion: SessionInput.Delivery | undefined = hasSteer ? "steer" : hasQueue ? "queue" : undefined
      let shouldRun = input.force || hasSteer || hasQueue
      while (shouldRun) {
        let needsContinuation = true
        let step = 1
        while (needsContinuation) {
          const result = yield* runTurn(input.sessionID, promotion, step)
          if (result.type === "workflow-complete") return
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
      if (failure instanceof LLMError) return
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
      drain(input).pipe(
        Effect.tapCause((cause) =>
          recordFailure(input.sessionID, cause).pipe(Effect.catchCause(() => Effect.void)),
        ),
        Effect.onInterrupt(() =>
          permissions
            .cancelSession(input.sessionID)
            .pipe(Effect.andThen(questions.cancelSession(input.sessionID))),
        ),
      )

    const auxiliary = createAuxiliary({ getSession, db, llm, models, subagentModels, compaction })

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
    AgentV2.node,
    ToolRegistry.node,
    Mcp.node,
    ReadToolFileSystem.node,
    SessionRunnerModel.node,
    ModelExecution.node,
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
    FSUtil.node,
    AppProcess.node,
    SkillV2.node,
    QuestionV2.node,
    ToolSafety.node,
  ],
})

function messageOf(failure: unknown) {
  return failure instanceof Error ? failure.message : String(failure)
}
