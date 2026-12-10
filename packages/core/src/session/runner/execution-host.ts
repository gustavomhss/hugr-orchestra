export * as ExecutionHost from "./execution-host"

import type { LLMError, LLMEvent, ToolDefinition } from "@orchestra/llm"
import { Agent } from "@orchestra/schema/agent"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { eq, sql } from "drizzle-orm"
import { Cause, Context, Effect, Layer, Schema, Semaphore, Stream } from "effect"
import type { AgentV2 } from "../../agent"
import type { Database } from "../../database/database"
import { makeLocationNode } from "../../effect/app-node"
import type { ModelV2 } from "../../model"
import type { PermissionV2 } from "../../permission"
import { ProviderV2 } from "../../provider"
import type { QuestionV2 } from "../../question"
import type { ToolSafety } from "../../tool-safety"
import type { ToolRegistry } from "../../tool/registry"
import type { SessionMessage } from "../message"
import type { SessionSchema } from "../schema"
import { SessionScope } from "../scope"
import type { SessionTodo } from "../todo"
import { SessionTable } from "../sql"
import type { SessionStore } from "../store"
import { SessionSubagentModels } from "../subagent-models"

/**
 * What the runner hands an execution host for one provider turn. An agent whose `engine` names a registered host runs
 * that turn through `stream(turn)` instead of `llm.stream(request)`; persistence stays in the runner.
 */
export interface Turn {
  readonly session: SessionSchema.Info
  readonly agent: AgentV2.Info
  /** `session.model ?? agent.model`; the host resolves no credential. */
  readonly model: ModelV2.Ref | undefined
  /** Agent system text, the Context Epoch baseline and workflow instructions, in that order. */
  readonly system: ReadonlyArray<string>
  /** The Context Epoch baseline and workflow instructions alone: `system` without the agent's own text. */
  readonly context: ReadonlyArray<string>
  /** AGENTS files Orchestra supplies through the context, for native import deduplication. */
  readonly instructionFiles?: ReadonlyArray<string>
  /** Projected history the runner reloaded for this turn. */
  readonly history: ReadonlyArray<SessionMessage.Message>
  /** Stable aggregate sequences for incremental host delivery; absent only for legacy embedding adapters. */
  readonly historyEntries?: ReadonlyArray<{ readonly seq: number; readonly message: SessionMessage.Message }>
  /** The agent's permission-filtered Orchestra tools, narrowed to the Session's scope, for the host to offer its engine. */
  readonly tools: ReadonlyArray<ToolDefinition>
  /** Final provider turn: no Orchestra or engine tool may execute, regardless of its ordinary permission. */
  readonly terminal?: boolean
  /**
   * The Session's scope, when the host that created it narrowed it. The host derives its engine's allow-list from it;
   * `execute` and `authorize` enforce it and count its budget either way.
   */
  readonly scope?: SessionScope.Scope
  /**
   * Runs an Orchestra tool the engine invoked: the runner records the call (provider-executed, executor "orchestra"),
   * settles it through the Location registry and records the result. The host never emits these calls itself.
   */
  readonly execute: (call: {
    readonly id: string
    readonly name: string
    readonly input: unknown
  }) => Effect.Effect<ToolRegistry.Settlement>
  /**
   * Orchestra's decision on a call the engine runs itself: resolve any filesystem target and approve external access,
   * then V2 action permission (an ask waits for the owner's reply, a deny or decline fails). When `safety` names the call
   * as Orchestra's tool would see it, apply the Location's
   * ToolSafety under the Session's profile: write roots, never-touch paths, protected writes, the dispatch charge and,
   * for a shell command, the sandbox the profile requires, and the installed hooks' before step. Any refusal fails the
   * effect and the host must deny the call.
   */
  readonly authorize: (input: {
    readonly callID: string
    readonly tool: string
    /** The host's canonical projected name when it differs from the engine's authorization name. */
    readonly projectedName?: string
    readonly action: string
    readonly resources: ReadonlyArray<string>
    /** The engine's original filesystem target; the runner resolves it in the current Location before permission. */
    readonly filesystem?: {
      readonly path: string
      readonly kind: "file" | "directory"
      readonly resource: "path" | "pattern"
    }
    /** The call as ToolSafety reads it: Orchestra's tool name (`bash`, `write`, `edit`, `read`, ...) and argument names. */
    readonly safety?: { readonly tool: string; readonly args: Readonly<Record<string, unknown>> }
  }) => Effect.Effect<Authorization, PermissionV2.Error | PermissionV2.DeclinedError | ToolSafety.Denied>
  /**
   * Asks the owner and waits for the answers: one answer (the chosen labels) per question, in order. A dismissed
   * question fails; the host denies the engine's question tool with that.
   */
  readonly question: (input: {
    readonly callID: string
    readonly questions: ReadonlyArray<QuestionV2.Info>
  }) => Effect.Effect<ReadonlyArray<QuestionV2.Answer>, QuestionV2.RejectedError>
  /**
   * The Session's working memory, for an engine that compacts its own context: `recall` renders what Orchestra
   * keeps that the engine's summary cannot (open todos) so the host can hand it back right after a compaction;
   * `archive` records the engine's own summary in the Session, as a synthetic message, without changing which
   * history later turns see.
   */
  readonly memory: {
    readonly recall: Effect.Effect<string | undefined>
    readonly archive: (input: {
      readonly summary: string
      readonly trigger: string
      readonly nativeSessionID: string
      /** Identity chosen by an engine that already owns this archived context. */
      readonly messageID?: SessionMessage.ID
    }) => Effect.Effect<void>
  }
  /**
   * Steers admitted while this turn runs, promoted into the Session at the moment they arrive and emitted here, so the
   * host can hand them to its running engine through streaming input. The host reports each one it passed on with
   * `consumed`; a steer never reported gets a turn of its own once this one ends. Cold: it runs while subscribed.
   */
  readonly steers: Stream.Stream<Steer>
  readonly consumed: (id: string) => Effect.Effect<void>
  /**
   * An event the engine produces on its own, after the turn that started the work (a background task finishing): it
   * is recorded in the Session as a steer prompt, so it is never lost, and wakes the Session. Idempotent by `id`.
   * Unlike everything else on a Turn it outlives the turn: the host may call it after its stream has ended.
   */
  readonly notify: (input: { readonly id: string; readonly text: string }) => Effect.Effect<void>
  /**
   * Replaces the Session's todo list, as Orchestra's todowrite tool would: the todo panel shows it. For an engine that
   * keeps its own checklist, called when the engine's own todo call succeeds.
   */
  readonly todos: (list: ReadonlyArray<SessionTodo.Info>) => Effect.Effect<void>
  /** The host's durable state, `session.metadata[host.stateKey]`. */
  readonly state: {
    readonly get: Effect.Effect<unknown>
    readonly update: (fn: (value: unknown) => unknown) => Effect.Effect<void>
  }
}

export interface Authorization {
  /** Fields Orchestra replaces in the call's input, merged over it by the host (`command` wrapped in the required sandbox); absent: unchanged. */
  readonly input?: Readonly<Record<string, unknown>>
  /** The web domains the Session's dispatch binds its searches to; absent: unrestricted. The host applies them. */
  readonly domains?: ReadonlyArray<string>
  /** Installed hooks to settle once the engine's built-in returns. The response is untrusted tool data. */
  readonly after?: (outcome: ToolSafety.HostedOutcome) => Effect.Effect<ReadonlyArray<string>, ToolSafety.Denied>
}

export const TERMINAL_TOOLS = "Tools are disabled after the maximum agent steps. Finish with a final response."

/** Shared hosted-execution policy. Each host owns its own bounded set of loaded governed playbooks. */
export const GOVERNED_PLAYBOOK = "maestro-run-governed"
export const GOVERNED_SESSIONS = 256

export function governedPlaybookGate() {
  const loaded = new Set<string>()
  return {
    allows(sessionID: string, tool: string) {
      const governed = tool.startsWith("maestro_") && !tool.startsWith("maestro_arsenal_") && tool !== "maestro_workflows"
      return !governed || loaded.has(sessionID)
    },
    markLoaded(sessionID: string) {
      loaded.delete(sessionID)
      loaded.add(sessionID)
      const oldest = loaded.values().next().value
      if (loaded.size > GOVERNED_SESSIONS && oldest !== undefined) loaded.delete(oldest)
    },
  }
}

/** A steer promoted into the Session while the turn ran. */
export interface Steer {
  /** The promoted user message's id. */
  readonly id: string
  readonly text: string
}

/**
 * Stream rules: exactly one `step-start` and one `step-finish`; every `tool-call` is `providerExecuted` and settles
 * with its `tool-result` or `tool-error` in the same stream; provider failures are `provider-error` events, never
 * retried; interruption runs the stream's finalizer. A host owns its context window: the runner skips compaction and
 * overflow recovery for its turns. A `step-finish` usage may carry the `cost` (USD) and `contextWindow` the engine
 * reports, which the runner records instead of pricing the tokens. A `retract` names blocks and calls of an attempt the
 * engine superseded; the runner blanks them in the Session. Steers reach a running engine through `Turn.steers`, and
 * what the engine produces after its turn ended goes through `Turn.notify`, never as stream events.
 */
/** Capability declarations are supplied by trusted product composition, not a prompt or a provider notification. */
export const CAPABILITIES = [
  "stream", "cancel", "session-identity", "context-delivery", "resume",
  "orchestra-tools", "native-tools", "native-environment", "post-tool-hooks",
  "questions", "live-steering", "native-compaction", "background-notifications",
  "todos", "model-selection", "reasoning-selection", "attachments", "usage",
] as const
export type Capability = (typeof CAPABILITIES)[number]
export interface QualificationProfile {
  readonly documented: ReadonlyArray<Capability>
  readonly qualified: ReadonlyArray<Capability>
}
const knownCapabilities = new Set<string>(CAPABILITIES)
const mandatoryCapabilities = ["stream", "cancel", "session-identity", "context-delivery"] as const

/** Runtime negotiation may remove support; it cannot add unqualified or unknown capabilities. */
export function capabilityEnabled(
  profile: { readonly documented: ReadonlyArray<string>; readonly qualified: ReadonlyArray<string> } | undefined,
  capability: string,
  negotiated?: ReadonlyArray<string>,
): boolean {
  return knownCapabilities.has(capability) && Array.isArray(profile?.documented) &&
    Array.isArray(profile?.qualified) && profile.documented.includes(capability) &&
    profile.qualified.includes(capability) &&
    (negotiated === undefined || Array.isArray(negotiated) && negotiated.includes(capability))
}

// Compatibility for the already shipped Claude host and legacy embeddings only. New adapters must
// provide explicit qualification; this list is frozen to existing behavior, not all future capabilities.
const legacyClaudeCapabilities: QualificationProfile = {
  documented: ["stream", "cancel", "session-identity", "context-delivery", "resume", "orchestra-tools",
    "native-tools", "native-environment", "post-tool-hooks", "questions", "live-steering", "native-compaction",
    "background-notifications", "todos", "model-selection", "reasoning-selection", "attachments", "usage"],
  qualified: ["stream", "cancel", "session-identity", "context-delivery", "resume", "orchestra-tools",
    "native-tools", "native-environment", "post-tool-hooks", "questions", "live-steering", "native-compaction",
    "background-notifications", "todos", "model-selection", "reasoning-selection", "attachments", "usage"],
}

export function supports(host: Interface | undefined, capability: Capability): boolean {
  if (!host) return false
  return capabilityEnabled(
    host.capabilities ?? (host.id === "claude-code" ? legacyClaudeCapabilities : undefined),
    capability,
    host.negotiatedCapabilities,
  )
}

export function qualified(host: Interface): boolean {
  return mandatoryCapabilities.every((capability) => supports(host, capability))
}

/** Installation and authentication are independent observations, not model admission or billing proof. */
export type AccountObservation = ModelExecution.HostAccountObservation

export const UNKNOWN_ACCOUNT: AccountObservation = { installation: "unknown", authentication: "unknown" }

export interface AccountPort {
  /** Provider-owned, credential-free observation. Do not submit a model prompt. */
  readonly observe: Effect.Effect<AccountObservation>
  /** Whether the registered adapter implements an official sign-in action; not an entitlement claim. */
  readonly login: ModelExecution.HostLoginSupport
  /** Optional for legacy adapters. The official harness owns the sign-in process and credential storage. */
  readonly signIn?:
    | {
        readonly kind: "browser-code"
        readonly start: Effect.Effect<{ readonly url: string }, unknown>
        readonly submitCode: (code: string) => Effect.Effect<boolean, unknown>
      }
    | {
        readonly kind: "browser-only"
        /** The account-service owner, not a Location or HTTP request, owns the native lifetime. */
        readonly start: Effect.Effect<{ readonly url: string; readonly id: string }, unknown>
        readonly status: (id: string) => Effect.Effect<ModelExecution.HostLoginAttemptStatus | undefined, unknown>
        readonly cancel: (id: string) => Effect.Effect<Exclude<ModelExecution.HostLoginAttemptStatus, "pending"> | undefined, unknown>
      }
}

export type Status = ModelExecution.HostStatus

/** A public login failure never carries the adapter's stderr, OAuth code, credential or raw error. */
export class LoginError extends Schema.TaggedErrorClass<LoginError>()("ExecutionHost.LoginError", {
  reason: Schema.Literals(["unavailable", "failed", "invalid-response", "invalid-code"]),
}) {
  override get message() {
    switch (this.reason) {
      case "unavailable": return "Official harness sign-in is unavailable"
      case "failed": return "Official harness sign-in failed"
      case "invalid-response": return "The harness returned an invalid sign-in URL"
      case "invalid-code": return "The sign-in code is invalid"
    }
  }
}

export interface Interface {
  readonly id: string
  readonly stateKey: string
  /** Provider whose models this host can inherit and expose without an API connection. */
  readonly providerID?: ProviderV2.ID
  /** Missing qualification is unavailable, except for the existing Claude compatibility profile. */
  readonly capabilities?: QualificationProfile
  /**
   * Adapter-owned runtime capability observation, when a transport negotiates one. It can only narrow the
   * documented/qualified set. Undefined preserves non-negotiating SDKs and legacy embeddings.
   */
  readonly negotiatedCapabilities?: ReadonlyArray<string>
  /** Optional for existing embeddings. Absence means unknown, not signed out. */
  readonly account?: AccountPort
  readonly describeModel: (input: {
    readonly ref?: ModelV2.Ref
    readonly model?: ModelV2.Info
  }) => Effect.Effect<Decision>
  readonly stream: (turn: Turn) => Stream.Stream<LLMEvent, LLMError>
}

type OptionalTurnPorts = Pick<Turn, "question" | "memory" | "steers" | "consumed" | "notify" | "todos">

/** Preserve the shape of legacy Turn ports while refusing operations outside this host's qualified capabilities. */
export function optionalPorts(host: Interface, ports: OptionalTurnPorts): OptionalTurnPorts {
  const unavailable = (capability: Capability) =>
    Effect.die(new Error(`Execution host ${host.id} has no qualified ${capability} capability`))
  const steering = supports(host, "live-steering")
  return {
    question: supports(host, "questions") ? ports.question : () => unavailable("questions"),
    memory: supports(host, "native-compaction") ? ports.memory : {
      recall: unavailable("native-compaction"),
      archive: () => unavailable("native-compaction"),
    },
    // No subscription means steers remain in the ordinary durable inbox rather than being promoted live.
    steers: steering ? ports.steers : Stream.empty,
    consumed: steering ? ports.consumed : () => unavailable("live-steering"),
    notify: supports(host, "background-notifications") ? ports.notify : () => unavailable("background-notifications"),
    todos: supports(host, "todos") ? ports.todos : () => unavailable("todos"),
  }
}

export type Decision =
  | { readonly status: "ready" }
  | {
      readonly status: "unsupported" | "unavailable"
      readonly reason: "host-unavailable" | "host-model-unsupported" | "host-options-unsupported"
    }

export interface Registry {
  readonly get: (engine: string) => Interface | undefined
  /** Legacy embedding registries may only implement lookup. */
  readonly all?: () => ReadonlyArray<Interface>
}

/** Resolve by registered engine identity only, without catalog, execution, or a second registry. */
function signIn(registry: Registry, engine: string) {
  return Effect.suspend(() => {
    const host = registry.get(engine)
    const action = host?.account?.signIn
    return host?.id === engine && host.account?.login === "supported" &&
      (action?.kind === "browser-code" || action?.kind === "browser-only")
      ? Effect.succeed(action)
      : Effect.fail(new LoginError({ reason: "unavailable" }))
  })
}

function safeLogin<A>(effect: Effect.Effect<A, unknown>) {
  return effect.pipe(Effect.catchCause((cause) =>
    Cause.hasInterrupts(cause)
      ? Effect.failCause(cause).pipe(Effect.orDie)
      : Effect.fail(new LoginError({ reason: "failed" })),
  ))
}

export const startLogin = Effect.fn("ExecutionHost.startLogin")(function* (
  registry: Registry, engine: string,
): Effect.fn.Return<ModelExecution.HostLoginStart, LoginError> {
  const action = yield* signIn(registry, engine)
  if (action.kind === "browser-code") {
    const result = yield* safeLogin(action.start)
    return { kind: action.kind, url: yield* loginURL(result.url) }
  }
  const result = yield* safeLogin(action.start)
  if (!Schema.is(ModelExecution.HostLoginAttemptID)(result.id))
    return yield* Effect.fail(new LoginError({ reason: "invalid-response" }))
  const url = yield* loginURL(result.url).pipe(Effect.tapError(() =>
    safeLogin(Effect.suspend(() => action.cancel(result.id))).pipe(Effect.ignore),
  ))
  return { kind: action.kind, url, attemptID: result.id }
})

function loginURL(value: unknown) {
  return Effect.try({
    try: () => {
      if (typeof value !== "string" || value.length > 8192 || /\s|[\x00-\x1f\x7f]/.test(value)) throw new Error("Invalid URL")
      const parsed = new URL(value)
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("Invalid URL")
      return value
    },
    catch: () => new LoginError({ reason: "invalid-response" }),
  })
}

/** Route only the exact browser-only attempt through the already registered account port.
 * Missing or superseded attempts remain null, never a claim about sign-in or a second native attempt.
 */
export const loginAttempt = Effect.fn("ExecutionHost.loginAttempt")(function* (
  registry: Registry, engine: string, attemptID: string, operation: "status" | "cancel",
): Effect.fn.Return<ModelExecution.HostLoginAttemptStatus | null, LoginError> {
  const action = yield* signIn(registry, engine)
  if (action.kind !== "browser-only" || !Schema.is(ModelExecution.HostLoginAttemptID)(attemptID))
    return yield* Effect.fail(new LoginError({ reason: "unavailable" }))
  const observed = yield* safeLogin(Effect.suspend(() =>
    operation === "cancel" ? action.cancel(attemptID) : action.status(attemptID),
  ))
  if (observed === undefined) return null
  if (!Schema.is(ModelExecution.HostLoginAttemptStatus)(observed) || (operation === "cancel" && observed === "pending"))
    return yield* Effect.fail(new LoginError({ reason: "invalid-response" }))
  return observed
})

export const submitLoginCode = Effect.fn("ExecutionHost.submitLoginCode")(function* (
  registry: Registry, engine: string, code: string,
): Effect.fn.Return<boolean, LoginError> {
  const action = yield* signIn(registry, engine)
  if (action.kind !== "browser-code") return yield* Effect.fail(new LoginError({ reason: "unavailable" }))
  // A pasted code belongs to one official sign-in. Do not admit multi-line input or echo it in any error.
  const clean = code.trim()
  if (!clean || clean.length > 4096 || /[\x00-\x1f\x7f]/.test(clean))
    return yield* Effect.fail(new LoginError({ reason: "invalid-code" }))
  return yield* safeLogin(Effect.suspend(() => action.submitCode(clean)))
})

/** The status view uses the execution registry itself; it never owns a second host or credential registry. */
export const status = Effect.fn("ExecutionHost.status")(function* (registry: Registry, engine: string): Effect.fn.Return<Status> {
  const host = registry.get(engine)
  if (!host || host.id !== engine) return { id: engine, registration: "unregistered" }
  const observed = yield* (host.account?.observe ?? Effect.succeed(UNKNOWN_ACCOUNT)).pipe(
    Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.failCause(cause) : Effect.succeed(UNKNOWN_ACCOUNT)),
  )
  const providerID = declaredProvider(host)
  // Deliberately project only the public enum fields, never arbitrary adapter account metadata.
  return {
    id: engine,
    registration: "registered",
    ...(providerID ? { providerID } : {}),
    qualification: qualified(host) ? "qualified" : "unqualified",
    account: { installation: observed.installation, authentication: observed.authentication },
    login: host.account?.login ?? "unknown",
  }
})

/** Undefined means enumeration is not supported by this legacy embedding, not an empty product registry. */
export function statuses(registry: Registry): Effect.Effect<ReadonlyArray<Status> | undefined> {
  return registry.all
    ? Effect.forEach(registry.all(), (host) => status(registry, host.id))
    : Effect.succeed(undefined)
}

export class Service extends Context.Service<Service, Registry>()("@orchestra/v2/ExecutionHost") {}

/** Default: no host. A product registers its hosts by replacing this node (Host.Contribution.replacements). */
export const layer = Layer.succeed(Service, Service.of({ get: () => undefined, all: () => [] }))

/** Existing embeddings may supply the legacy Claude identity without a provider descriptor. */
function declaredProvider(host: Interface): ProviderV2.ID | undefined {
  return host.providerID ?? (host.id === "claude-code" ? ProviderV2.ID.anthropic : undefined)
}

const reservedStateKeys = new Set([SessionScope.KEY, "claudeCodeDispatch", "constructor", "prototype", "__proto__"])
const stateKeyPattern = /^[A-Za-z][A-Za-z0-9_]{0,63}$/

/** Build the product registry once. Registration order must never silently select an owner. */
export function of(hosts: ReadonlyArray<Interface>) {
  const byID = new Map<string, Interface>()
  const states = new Set<string>()
  for (const host of hosts) {
    if (!Schema.is(Agent.EngineID)(host.id) || host.id === "orchestra")
      throw new Error(`Invalid external execution host ID: ${host.id}`)
    if (byID.has(host.id)) throw new Error(`Duplicate execution host ID: ${host.id}`)
    if (!stateKeyPattern.test(host.stateKey) || reservedStateKeys.has(host.stateKey) ||
      (host.stateKey === "claudeCode" && host.id !== "claude-code"))
      throw new Error(`Invalid execution host state namespace: ${host.stateKey}`)
    if (states.has(host.stateKey)) throw new Error(`Duplicate execution host state namespace: ${host.stateKey}`)
    const provider = declaredProvider(host)
    if (!provider?.trim()) throw new Error(`Execution host must declare a provider: ${host.id}`)
    byID.set(host.id, host)
    states.add(host.stateKey)
  }
  return Service.of({ get: (engine) => byID.get(engine), all: () => [...byID.values()] })
}

export const node = makeLocationNode({ service: Service, layer, deps: [] })

/** Existing Claude embeddings predate the provider descriptor; keep their original routing identity. */
export function providerFor(engine: string | undefined, hosts?: Registry): ProviderV2.ID | undefined {
  if (!engine) return undefined
  const host = hosts?.get(engine)
  if (host) return declaredProvider(host)
  // Without a registry, keep the legacy standalone selection behavior. An available registry is authoritative.
  return !hosts && engine === "claude-code" ? ProviderV2.ID.anthropic : undefined
}

/**
 * Explicit engines win. Otherwise inherit the first ancestor's engine only if every intervening recorded model
 * belongs to its declared provider. A different provider starts a native branch; an unknown host is not silently
 * replaced by the native loop. `orchestra` names no host.
 */
export function engineOf(agents: AgentV2.Interface, store: SessionStore.Interface, hosts?: Registry) {
  return (session: SessionSchema.Info) => engineForSelection(agents, store, session, hosts)
}

export const engineForSelection = Effect.fn("ExecutionHost.engineForSelection")(function* (
  agents: AgentV2.Interface,
  store: SessionStore.Interface,
  input: {
    readonly id?: SessionSchema.ID
    readonly agent?: AgentV2.ID
    readonly model?: ModelV2.Ref
    readonly parentID?: SessionSchema.ID
  },
  hosts?: Registry,
) {
  const seen = new Set(input.id ? [input.id] : [])
  const providers = new Set<ProviderV2.ID>()
  let current = input
  while (true) {
    const own = (yield* agents.select(current.agent)).info?.engine
    if (own) {
      if (own === "orchestra") return
      const provider = providerFor(own, hosts)
      return provider && [...providers].some((id) => id !== provider) ? undefined : own
    }
    if (current.model) providers.add(current.model.providerID)
    const parentID = current.parentID
    if (!parentID) return
    const sessionID = input.id ?? input.parentID ?? parentID
    if (seen.has(parentID))
      return yield* new SessionSubagentModels.InvalidChainError({ sessionID, ancestorID: parentID, reason: "cycle" })
    seen.add(parentID)
    const parent = yield* store.get(parentID).pipe(
      Effect.catchDefect((cause) => SessionSubagentModels.recoverStorageRead(parentID, cause)),
    )
    if (!parent)
      return yield* new SessionSubagentModels.InvalidChainError({ sessionID, ancestorID: parentID, reason: "missing-parent" })
    current = parent
  }
})

/**
 * Read-modify-write of one `session.metadata` key. Callbacks within this turn serialize through one permit; the write
 * touches only this key in SQL, so a Session scope's counts (`SessionStore.charge`) written meanwhile are kept.
 */
export function state(db: Database.Interface["db"], sessionID: SessionSchema.ID, key: string): Turn["state"] {
  const updates = Semaphore.makeUnsafe(1)
  const read = db
    .select({ metadata: SessionTable.metadata })
    .from(SessionTable)
    .where(eq(SessionTable.id, sessionID))
    .get()
    .pipe(
      Effect.orDie,
      Effect.map((row) => row?.metadata?.[key]),
    )
  return {
    get: read,
    update: (fn) =>
      updates.withPermit(read.pipe(
        Effect.flatMap((value) => {
          const next = fn(value)
          const metadata = sql`coalesce(${SessionTable.metadata}, '{}')`
          return db
            .update(SessionTable)
            .set({
              metadata:
                next === undefined
                  ? sql`json_remove(${metadata}, ${`$.${key}`})`
                  : sql`json_set(${metadata}, ${`$.${key}`}, json(${JSON.stringify(next)}))`,
            })
            .where(eq(SessionTable.id, sessionID))
            .run()
            .pipe(Effect.orDie)
        }),
        Effect.asVoid,
      )),
  }
}
