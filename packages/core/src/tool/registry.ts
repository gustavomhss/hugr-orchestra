export * as ToolRegistry from "./registry"

import { ToolFailure, ToolOutput, type ToolCall, type ToolDefinition, type ToolResultValue } from "@orchestra/llm"
import { Cause, Context, DateTime, Effect, Exit, Layer, Option, Redacted, Scope } from "effect"
import { SessionEvent } from "@orchestra/schema/session-event"
import { AgentV2 } from "../agent"
import { PermissionV2 } from "../permission"
import { SessionTrace } from "../observability/session"
import { SessionMessage } from "../session/message"
import { SessionSchema } from "../session/schema"
import { SessionStore } from "../session/store"
import type { ModelV2 } from "../model"
import { ToolOutputStore } from "../tool-output-store"
import { Wildcard } from "../util/wildcard"
import { ApplicationTools } from "./application-tools"
import { catalogText, definition, isOnDemand, permission, settle, validateName, type AnyTool, RegistrationError } from "./tool"
import { Tools } from "./tools"
import { ToolDiscovery } from "./discovery"
import { FileReads } from "./file-reads"
import { ReadEvidence } from "./read-evidence"
import { FrontierRead } from "./frontier-read"
import { TaskGovernance } from "./task-governance"
import { ReadReferences } from "./read-references"
import { McpIdentity } from "../mcp/identity"
import { makeLocationNode } from "../effect/app-node"
import { ToolSafety } from "../tool-safety"
import { Location } from "../location"
import { Project } from "../project"
import { EventV2 } from "../event"
import { ToolSafetyOutput } from "../tool-safety-output"
import { LeanOutput } from "./lean-output"
import { LeanSummary } from "./lean-summary"
import { ToolModelCapture } from "./model-capture"
import { ProcessProvenance } from "../process-provenance"
import * as VerificationD1 from "./verification-d1"

export type ExecuteInput = {
  readonly sessionID: SessionSchema.ID
  readonly agent: AgentV2.ID
  readonly assistantMessageID: SessionMessage.ID
  readonly call: ToolCall
  readonly model?: ModelV2.Ref
}

export interface Interface {
  /** Host-only current effective registration token; synchronous metadata, never authorization. */
  readonly currentRegistrationIdentity: (name: string, expectedTool?: AnyTool) => object | undefined
  /** Actual marked canonical Maestro registration, never a grant. */
  readonly currentFrontierRegistration?: (name: string) => object | undefined
  readonly materialize: (
    permissions?: PermissionV2.Ruleset,
    options?: { readonly advertisedNames?: readonly string[]; readonly discovery?: ToolDiscovery.Request },
  ) => Effect.Effect<Materialization>
  /** Internal registration capability exposed publicly only through Tools.Service. */
  readonly registerMcp: Tools.Interface["registerMcp"]
  readonly register: (tools: Readonly<Record<string, AnyTool>>) => Effect.Effect<void, RegistrationError, Scope.Scope>
  /** Installed hooks on a Session event of this Location, over the profile its tool calls load. */
  readonly session: (
    input: Pick<ToolSafety.SessionEvent, "operation" | "sessionID" | "agent" | "text" | "messageID">,
  ) => Effect.Effect<ReadonlyArray<string>, ToolSafety.Denied>
  /**
   * ToolSafety's run of a call a host's engine runs itself, over the profile this Location's tool calls load (its
   * installed hooks included); `effect` prepares the engine's call. Nothing is observed: the host's stream records it.
   */
  readonly hosted: <A, E, R>(input: ToolSafety.Invocation, effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E | ToolSafety.Denied, R>
}

export interface Materialization {
  readonly definitions: ReadonlyArray<ToolDefinition>
  /** Captured eligible metadata, including unadvertised tools; not execution authorization. */
  readonly definition: (name: string) => ToolDefinition | undefined
  /** Host-only captured registration token, including unadvertised eligible tools.
   * Metadata, not authorization or a current-liveness query. Callers must compare against
   * the authoritative current materialization and generations.
   */
  readonly registrationIdentity: (name: string) => object | undefined
  /** Actual synthesized navigator's admitted exact-name surface, not all registrations. */
  readonly discoveryRegistrationIdentity?: (name: string) => object | undefined
  readonly settle: (input: ExecuteInput) => Effect.Effect<Settlement, ToolOutputStore.Error>
}

export interface Settlement {
  readonly result: ToolResultValue
  readonly output?: ToolOutput
  readonly outputPaths?: ReadonlyArray<string>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/ToolRegistry") {}

const CapturedMaterialization = Context.Reference<Materialization | undefined>("@orchestra/ToolRegistry/CapturedMaterialization", {
  defaultValue: () => undefined,
})

/** Host-only issuing snapshot, available inside canonical settlement. Metadata is never an execution grant. */
export const captured = Effect.gen(function* () { return yield* CapturedMaterialization })

const NativeBinding = Context.Reference<{
  location: Location.Interface
  events: EventV2.Interface
} | undefined>("@orchestra/ToolRegistry/NativeSafetyBinding", { defaultValue: () => undefined })

const registryLayer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const applications = yield* ApplicationTools.Service
    const identities = yield* McpIdentity.Service
    const resources = yield* ToolOutputStore.Service
    const reads = yield* FileReads.Service
    const references = yield* ReadReferences.Service
    const safety = yield* ToolSafety.Service
    const native = yield* NativeBinding
    const capturedProfile = yield* ToolSafety.RuntimeProfile
    const profileLoader = yield* ToolSafety.RuntimeProfileLoader
    const sessions = yield* SessionStore.Service
    type Registration = { readonly identity: object; readonly tool: AnyTool; readonly label?: string; readonly origin?: Redacted.Redacted<string> }
    const local = new Map<string, Array<{ readonly token: object; readonly registration: Registration }>>()
    const fatalToolCause = (cause: Cause.Cause<ToolFailure>) => Effect.failCause(Cause.fromReasons<never>(
      cause.reasons.flatMap((reason) => reason._tag === "Fail"
        ? Cause.die(reason.error).reasons.map((next) => next.annotate(Context.makeUnsafe(new Map(reason.annotations)))) : [reason]),
    ))

    const settleWith = Effect.fn("ToolRegistry.settle")(function* (input: ExecuteInput, advertised?: object, navigator?: Registration) {
      yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
        "session.id": input.sessionID, "gen_ai.conversation.id": input.sessionID,
        "orchestra.agent.id": input.agent, "orchestra.message.id": input.assistantMessageID,
        "orchestra.tool.name": input.call.name, "orchestra.tool.call_id": input.call.id,
        "gen_ai.provider.name": input.model?.providerID, "gen_ai.request.model": input.model?.id,
      }))
      const registration =
        local.get(input.call.name)?.at(-1)?.registration ?? applications.entries().get(input.call.name) ?? navigator
      if (!registration)
        return {
          result: {
            type: "error" as const,
            value: advertised ? `Stale tool call: ${input.call.name}` : `Unknown tool: ${input.call.name}`,
          },
        }
      if (advertised && registration.identity !== advertised)
        return { result: { type: "error" as const, value: `Stale tool call: ${input.call.name}` } }
      const location = native?.location ?? Option.getOrUndefined(yield* Effect.serviceOption(Location.Service))
      const events = native?.events ?? Option.getOrUndefined(yield* Effect.serviceOption(EventV2.Service))
      const effectiveProfile = capturedProfile ?? (yield* ToolSafety.RuntimeProfile)
      const effectiveLoader = profileLoader ?? (yield* ToolSafety.RuntimeProfileLoader)
      if ((capturedProfile || profileLoader) && (!location || !events))
        return { result: { type: "error" as const, value: "Tool safety HOLD: native-placement-or-events-missing" } }
      const invocation = {
        tool: input.call.name,
        args: input.call.input,
        sessionID: input.sessionID,
        callID: input.call.id,
        assistantMessageID: input.assistantMessageID,
        agent: input.agent,
        directory: location?.directory,
        projectID: location?.project.id,
        projectDirectory: location && Project.isRoot(location.project.directory) ? location.directory : location?.project.directory,
      }
      const acquire = safety.acquire
      const settlement = Effect.gen(function* () {
          const attempted = yield* settle(registration.tool, input.call, {
            sessionID: input.sessionID,
            agent: input.agent,
            assistantMessageID: input.assistantMessageID,
            toolCallID: input.call.id,
            model: input.model,
          }).pipe(
            Effect.provideService(ProcessProvenance.Current, {
              sessionID: input.sessionID,
              assistantMessageID: input.assistantMessageID,
              agentID: input.agent,
              tool: input.call.name,
              callID: input.call.id,
            }),
            // Read through the captured store at spawn time; metadata failures leave the owner empty.
            Effect.provideService(
              ProcessProvenance.Owner,
              sessions.get(input.sessionID).pipe(
                Effect.map((session) => session?.title ?? ""),
                Effect.catchCauseIf(
                  (cause) => !Cause.hasInterrupts(cause),
                  () => Effect.succeed(""),
                ),
              ),
            ),
            Effect.exit,
          )
          if (Exit.isFailure(attempted)) {
            // A declared tool failure may be projected; a mixed Cause must retain its defects/interruption.
            if (!attempted.cause.reasons.every((reason) => reason._tag === "Fail" && reason.error instanceof ToolFailure))
              return yield* fatalToolCause(attempted.cause)
            const reason = attempted.cause.reasons[0]
            if (!reason || reason._tag !== "Fail") return yield* fatalToolCause(attempted.cause)
            if (reason.error.error instanceof ToolSafety.Denied) return yield* reason.error.error
            yield* safety.inspect(reason.error)
            return { result: { type: "error" as const, value: reason.error.message } }
          }
          const output = attempted.value
          yield* safety.inspect(output)
          const bounded = yield* resources.bound({ sessionID: input.sessionID, toolCallID: input.call.id, output })
          const readObservation = yield* ReadEvidence.Current
          const candidate = readObservation?.candidate
          const recovery = bounded.outputPaths.length && candidate ? yield* Effect.gen(function* () {
            const owner = { sessionID: input.sessionID, callID: input.call.id }
            const artifact = yield* references.retain(owner, candidate.acquisition.content)
            const ref = yield* references.prepare(owner, {
              kind: "retained",
              source: candidate.acquisition.source,
              revision: candidate.acquisition.revision,
              representation: candidate.acquisition.representation,
              requested: candidate.acquisition.requested,
              maximum: candidate.maximum,
              artifact,
              position: candidate.view.start,
              end: candidate.acquisition.content.length,
              ...(candidate.nextOperation ? { next: candidate.nextOperation } : {}),
              evidence: ReadEvidence.snapshot(candidate.acquisition),
            })
            candidate.replay = ref
            return "Output truncated. Recover retained content: read(" + JSON.stringify({ ref }) + ")."
          }).pipe(Effect.mapError((cause) => new ToolOutputStore.StorageError({ operation: "write", cause }))) : undefined
          // Lean selects the model view of a complete result only; a bounded result already points at its full file.
          const projected = bounded.outputPaths.length
            ? ToolSafetyOutput.nudge(bounded.output, bounded.outputPaths, yield* resources.limits(), recovery)
            : location ? yield* lean(input, output, bounded.output, location) : bounded.output
          const result = ToolOutput.toResultValue(projected)
          if (result.type === "error")
            return bounded.outputPaths.length > 0 ? { result, outputPaths: bounded.outputPaths } : { result }
          return bounded.outputPaths.length > 0
            ? { result, output: projected, outputPaths: bounded.outputPaths }
            : { result, output: projected }
        })
      return yield* safety.run(
        invocation,
        acquire ? acquire(invocation, settlement) : settlement,
        (observation) => events ? Effect.gen(function* () {
          yield* events.publish(SessionEvent.Tool.Progress, {
            timestamp: yield* DateTime.now,
            sessionID: input.sessionID,
            assistantMessageID: input.assistantMessageID,
            callID: input.call.id,
            structured: { toolSafety: observation },
            content: [],
          }, { location })
        }) : Effect.void,
        (settlement) => settlement.result.type === "error" ? "failure" : ToolSafetyOutput.outcome(settlement.output),
      ).pipe(
        Effect.provideService(ToolSafety.RuntimeProfileLoader, effectiveLoader),
        Effect.provideService(ToolSafety.RuntimeProfile, effectiveProfile),
        Effect.catchTag("ToolSafety.Denied", (error) =>
          Effect.succeed({ result: { type: "error" as const, value: error.message } }),
        ),
      )
    })

    // The earlier runtime's Lean projection over the settled view; the metadata reaches the tool part through LeanOutput.take.
    const lean = Effect.fn("ToolRegistry.lean")(function* (
      input: ExecuteInput,
      native: ToolOutput,
      approved: ToolOutput,
      location: Location.Interface,
    ) {
      const owner = { sessionID: input.sessionID, callID: input.call.id }
      const scope = { projectID: location.project.id, directory: location.directory }
      const settings = yield* resources.lean(scope)
      const limits = yield* resources.limits()
      const result = yield* Effect.promise(() => LeanOutput.project({
        output: approved,
        binding: ToolModelCapture.bind(native, approved, owner),
        owner,
        tool: input.call.name,
        args: typeof input.call.input === "object" && input.call.input !== null && !Array.isArray(input.call.input)
          ? input.call.input as Record<string, unknown> : {},
        enabled: settings.enabled,
        unavailable: settings.unavailable,
        items: settings.items,
        limits,
        // Deliberate since the Lean port (713fdf84d8): the discovery seat quotes sources exactly, so it gets no lossy
        // summary. This is not an output bound: without a store Lean only keeps the lossless projection, and the
        // size bound every tool result passes (`resources.bound`) still applies to this agent like any other.
        store: input.agent === "jimmy" ? undefined : LeanSummary.store(scope, settings.root),
        telemetry: input.model ? {
          owner: { projectID: scope.projectID, location: scope.directory, ...owner },
          model: { provider: input.model.providerID, id: input.model.id },
          ...(settings.profileID ? { orchestraProfile: settings.profileID } : {}),
        } : undefined,
      }))
      if (result.lean) LeanOutput.offer(owner, { lean: result.lean })
      return result.output
    })

    // The placement and profile a tool call of this Location gets, for a Session event.
    const session = Effect.fn("ToolRegistry.session")(function* (
      input: Pick<ToolSafety.SessionEvent, "operation" | "sessionID" | "agent" | "text" | "messageID">,
    ) {
      const location = native?.location ?? Option.getOrUndefined(yield* Effect.serviceOption(Location.Service))
      const events = native?.events ?? Option.getOrUndefined(yield* Effect.serviceOption(EventV2.Service))
      const effectiveProfile = capturedProfile ?? (yield* ToolSafety.RuntimeProfile)
      const effectiveLoader = profileLoader ?? (yield* ToolSafety.RuntimeProfileLoader)
      if (!effectiveProfile && !effectiveLoader) return []
      if (!location || !events) return yield* new ToolSafety.Denied({ reason: "native-placement-or-events-missing" })
      return yield* safety
        .session({
          ...input,
          directory: location.directory,
          projectID: location.project.id,
          projectDirectory: Project.isRoot(location.project.directory) ? location.directory : location.project.directory,
        })
        .pipe(
          Effect.provideService(ToolSafety.RuntimeProfileLoader, effectiveLoader),
          Effect.provideService(ToolSafety.RuntimeProfile, effectiveProfile),
        )
    })

    const hosted: Interface["hosted"] = (input, effect) =>
      Effect.gen(function* () {
        const effectiveProfile = capturedProfile ?? (yield* ToolSafety.RuntimeProfile)
        const effectiveLoader = profileLoader ?? (yield* ToolSafety.RuntimeProfileLoader)
        return yield* safety.run(input, effect, () => Effect.void).pipe(
          Effect.provideService(ToolSafety.RuntimeProfileLoader, effectiveLoader),
          Effect.provideService(ToolSafety.RuntimeProfile, effectiveProfile),
        )
      })
    const refusal = () => new RegistrationError({ name: "mcp_", message: "MCP tool registration refused" })
    const install = (prepare: () => ReadonlyArray<readonly [string, Registration]>) =>
      Effect.uninterruptible(
        Effect.gen(function* () {
          // Check, construct and publish in one synchronous effect; no scheduler handoff can cross the collision check.
          const owned = yield* Effect.try({
            try: () => {
              const token = {}
              const entries = prepare()
              for (const [name, registration] of entries)
                local.set(name, [...(local.get(name) ?? []), { token, registration }])
              return { token, entries }
            },
            catch: refusal,
          })
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              for (const [name] of owned.entries) {
                const remaining = local.get(name)?.filter((entry) => entry.token !== owned.token) ?? []
                if (remaining.length) local.set(name, remaining)
                else local.delete(name)
              }
            }),
          )
        }),
      )

    return Service.of({
      session,
      hosted,
      currentRegistrationIdentity: (name, expectedTool) => {
        const registration = local.get(name)?.at(-1)?.registration ?? applications.entries().get(name)
        return registration && (expectedTool === undefined || registration.tool === expectedTool) ? registration.identity : undefined
      },
      currentFrontierRegistration: (name) => {
        const current = local.get(name)?.at(-1)?.registration ?? applications.entries().get(name)
        return current && TaskGovernance.isFrontierTool(name, current.tool) ? current.identity : undefined
      },
      register: Effect.fn("ToolRegistry.register")(function* (tools) {
        const entries = Object.entries(tools)
        yield* Effect.forEach(entries, ([name]) => Tools.validateOrdinaryName(name), { discard: true })
        if (!entries.length) return
        yield* install(() => entries.map(([name, tool]) => {
          const identity = {}
          if (name === "bash") VerificationD1.registration(tool, identity)
          if (name === "read") FrontierRead.registration(tool, identity)
          if (name === "verification_evidence") VerificationD1.registerReader(tool, identity)
          return [name, { identity, tool }] as const
        }))
      }),
      registerMcp: Effect.fn("ToolRegistry.registerMcp")(function* (authority, rawToolName, make) {
        const derived = yield* identities.identify(authority, rawToolName).pipe(Effect.mapError(refusal))
        const checked: Effect.Effect<void, RegistrationError> = validateName(derived.id)
        yield* checked.pipe(Effect.mapError(refusal))
        yield* install(() => {
          if (
            applications.entries().has(derived.id) ||
            local
              .get(derived.id)
              ?.some(
                (entry) =>
                  !entry.registration.origin ||
                  Redacted.value(entry.registration.origin) !== Redacted.value(derived.origin),
              )
          )
            throw refusal()
          return [[derived.id, { identity: {}, tool: make(derived.id), origin: derived.origin, label: rawToolName.slice(0, 128) }]]
        })
        return derived.id
      }),
      materialize: Effect.fn("ToolRegistry.materialize")(function* (permissions = [], options) {
        const registrations = new Map<string, Registration>(applications.entries())
        for (const [name, entries] of local) {
          const registration = entries.at(-1)?.registration
          if (registration) registrations.set(name, registration)
        }
        const collision = registrations.has(ToolDiscovery.name)
        for (const [name, registration] of registrations)
          if (whollyDisabled(permission(registration.tool, name), permissions)) registrations.delete(name)
        const advertised = options?.advertisedNames === undefined ? undefined : new Set(options.advertisedNames)
        const request = options?.discovery
        const eligible = new Map([...registrations].filter(([name, registration]) =>
          advertised ? advertised.has(name) : !isOnDemand(registration.tool) && (!request || request.accepts(name))))
        // Exact host projections, small sets and name collisions keep their original surface.
        const browser = request && !advertised && eligible.size > 8 && !collision &&
          !whollyDisabled(ToolDiscovery.name, permissions) ? request.cursor.project(request.seat, eligible, request.instructions, request.budget) : undefined
        if (!browser) request?.cursor.reset()
        const navigator = browser ? { identity: {}, tool: browser.tool } : undefined
        if (navigator) registrations.set(ToolDiscovery.name, navigator)
        const lookup = (name: string) => {
          const entry = registrations.get(name)
          return entry && definition(name, entry.tool)
        }
        const visible = browser?.select(lookup, (id) => {
          const entry = eligible.get(id)
          return entry && { label: entry.label, description: catalogText(entry.tool) }
        })
        const materialization: Materialization = {
          definitions: [
            ...[...eligible].flatMap(([name, entry]) =>
              !visible || visible.has(name) ? [definition(name, entry.tool)] : []),
            ...(navigator ? [definition(ToolDiscovery.name, navigator.tool)] : []),
          ],
          definition: lookup,
          registrationIdentity: (name) => registrations.get(name)?.identity,
          discoveryRegistrationIdentity: (name) => navigator ? eligible.get(name)?.identity : undefined,
          settle: (input) => Effect.suspend(() => {
            const observation: FileReads.Observation = { sessionID: input.sessionID, callID: input.call.id, closed: false }
            const readObservation: ReadEvidence.Observation = { sessionID: input.sessionID, callID: input.call.id, closed: false }
            const referenceInvocation = ReadReferences.invocation({ sessionID: input.sessionID, callID: input.call.id })
            return Effect.gen(function* () {
              const registration = registrations.get(input.call.name)
              const settlement: Settlement = registration ? yield* settleWith(input, registration.identity,
                registration === navigator ? navigator : undefined)
                : { result: { type: "error", value: `Unknown tool: ${input.call.name}` } }
              if (settlement.result.type !== "error") {
                browser?.accepted(input.call.name, input.call.input)
                // A re-used name or third-party tool cannot attest that a result was a navigation page.
                const content = settlement.output?.content
                if (navigator && registration === navigator && request?.cursor.budgeting() &&
                  !settlement.outputPaths?.length && content?.length === 1 && content[0]?.type === "text")
                  request.cursor.history.capturePage({ message: input.assistantMessageID, call: input.call.id, text: content[0].text })
                const receipt = settlement.output ? ReadEvidence.receipt(readObservation, settlement.output) : undefined
                if (!receipt || !settlement.output) return settlement
                const native = settlement.output.structured
                const output = {
                  ...settlement.output,
                  structured: { ...(native && typeof native === "object" ? native : {}), read: receipt },
                }
                const final = { ...settlement, output, result: ToolOutput.toResultValue(output) }
                if (input.call.name === "read" && registration && FrontierRead.canonical(registration.identity) &&
                  local.get("read")?.at(-1)?.registration.identity === registration.identity) {
                  const capture = yield* FrontierRead.Current
                  if (capture) FrontierRead.offer(capture, input, registration.identity, readObservation, receipt, final)
                }
                return final
              }
              // Failure text uses the same dynamic output budget and retention boundary as successful text.
              const bounded = yield* resources.bound({ sessionID: input.sessionID, toolCallID: input.call.id,
                output: { structured: {}, content: [{ type: "text", text: String(settlement.result.value) }] } })
              const paths = [...new Set([...(settlement.outputPaths ?? []), ...bounded.outputPaths])]
              return { result: { type: "error" as const, value: bounded.output.content
                .flatMap((part) => part.type === "text" ? [part.text] : []).join("") },
                ...(paths.length ? { outputPaths: paths } : {}) }
            }).pipe(
              // Only the final canonical outcome can advance the read guard. Errors, defects and interruption discard it.
              Effect.onExit((outcome) => Effect.uninterruptible(Effect.gen(function* () {
                const succeeded = Exit.isSuccess(outcome) && outcome.value.result.type !== "error"
                yield* references.finish(referenceInvocation, succeeded)
                yield* reads.finish(observation, succeeded)
                readObservation.closed = true
                readObservation.candidate = undefined
              }))),
              Effect.provideService(FileReads.CurrentObservation, observation),
              Effect.provideService(ReadEvidence.Current, readObservation),
              Effect.provideService(ReadReferences.CurrentInvocation, referenceInvocation),
              Effect.provideService(CapturedMaterialization, materialization),
            )
          }),
        }
        return materialization
      }),
    })
  }),
)

const layer = Layer.effect(
  Tools.Service,
  Service.use((registry) => Effect.succeed(Tools.Service.of({ register: registry.register, registerMcp: registry.registerMcp }))),
).pipe(Layer.provideMerge(registryLayer))

const nativeLayer = Layer.unwrap(Effect.gen(function* () {
  const location = yield* Location.Service
  const events = yield* EventV2.Service
  return layer.pipe(Layer.provide(Layer.succeed(NativeBinding, { location, events })))
}))

/** True when the ruleset denies every one of `actions` on every resource, so a tool asking only for them is hidden. */
export function whollyDisabled(actions: string | ReadonlyArray<string>, rules: PermissionV2.Ruleset) {
  return (typeof actions === "string" ? [actions] : actions).every((action) => {
    const rule = rules.findLast((rule) => Wildcard.match(action, rule.action))
    return rule?.resource === "*" && rule.effect === "deny"
  })
}

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [ApplicationTools.node, McpIdentity.node, ToolOutputStore.node, FileReads.node, ReadReferences.node, ToolSafety.node, SessionStore.node],
})

/** Native host composition replacements: captures real Location/Event services while constructing the registry. */
export const nativeNode = makeLocationNode({
  service: Service, layer: nativeLayer,
  deps: [ApplicationTools.node, McpIdentity.node, ToolOutputStore.node, FileReads.node, ReadReferences.node, ToolSafety.node, Location.node, EventV2.node, SessionStore.node],
})
export const nativeToolsNode = makeLocationNode({
  service: Tools.Service, layer: nativeLayer,
  deps: [ApplicationTools.node, McpIdentity.node, ToolOutputStore.node, FileReads.node, ReadReferences.node, ToolSafety.node, Location.node, EventV2.node, SessionStore.node],
})

export const toolsNode = makeLocationNode({
  service: Tools.Service,
  layer,
  deps: [ApplicationTools.node, McpIdentity.node, ToolOutputStore.node, FileReads.node, ReadReferences.node, ToolSafety.node, SessionStore.node],
})
