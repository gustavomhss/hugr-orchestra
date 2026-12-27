export * as ContinuityStrategy from "./strategy"

import { LLMClient, type LLMError, type LLMEvent, type LLMRequest, type Message, type Model } from "@orchestra/llm"
import { Cause, Context, Deferred, Effect, Fiber, Layer, Scope, Stream } from "effect"
import { Config } from "@orchestra/core/config"
import { makeLocationNode } from "@orchestra/core/effect/app-node"
import { llmClient } from "@orchestra/core/effect/app-node-platform"
import { EventV2 } from "@orchestra/core/event"
import { Database } from "@orchestra/core/database/database"
import { SessionCompaction, SessionEvent, SessionSubagentModels, SessionV2, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { estimate } from "../masking-rules"
import { ContinuityArchive } from "./archive"
import { ContinuityMaskingV2 } from "./masking"
import { NativeProjectionState } from "./working-memory/native-projection"
import { produceNativeWorkingMemory } from "./working-memory/native-producer"

// A background summary starts once a step's usage reaches this share of the context window.
export const DEFAULT_TRIGGER = 0.4

// Past this share the request is in bad shape: old tool output is masked before it is sent. Not configurable; a model
// whose output reservation leaves less room lowers it to its input limit.
export const HARD_LIMIT = 0.7

// After this many consecutive failed background summaries, stop starting them for the Session.
export const MAX_FAILURES = 3

export type Settings = { readonly enabled: boolean; readonly trigger: number }

/** Both names identify the same engine. The latest document specifying
 * either wins wholesale; disagreement within that document disables it. */
export function settings(entries: readonly Config.Entry[]): Settings {
  const info = entries.findLast((entry): entry is Config.Document =>
    entry.type === "document" && (entry.info.rivet !== undefined || entry.info.continuity !== undefined))?.info
  if (info?.rivet === undefined) return normalize(info?.continuity)
  const current = normalize(info.rivet)
  if (info.continuity === undefined) return current
  const legacy = normalize(info.continuity)
  return current.enabled === legacy.enabled && current.trigger === legacy.trigger
    ? current : { enabled: false, trigger: DEFAULT_TRIGGER }
}

function normalize(value: Config.Info["continuity"]): Settings {
  const trigger = value?.trigger
  return {
    enabled: value?.enabled !== false,
    trigger:
      trigger !== undefined && Number.isFinite(trigger) && trigger > 0 && trigger < HARD_LIMIT
        ? trigger
        : DEFAULT_TRIGGER,
  }
}

/** Request size at which old tool output is masked before the request is sent; Infinity without a known window. */
export function hardLimit(model: Model) {
  const context = model.route.defaults.limits?.context
  if (context === undefined || context <= 0) return Infinity
  const output = model.route.defaults.limits?.output ?? 0
  return Math.max(0, Math.floor(Math.min(HARD_LIMIT * context, context - output)))
}

/** Whether the request offers the tool that restores masked output. */
export function canRecall(tools: LLMRequest["tools"]) {
  return tools.some((tool) => tool.name === ContinuityMaskingV2.RECALL)
}

/** The context a settled step used: input, cache and output, as the provider reported it. */
export function tokenCount(tokens: EventV2.Data<typeof SessionEvent.Step.Ended>["tokens"]) {
  const safe = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0)
  return safe(tokens.input) + safe(tokens.cache.read) + safe(tokens.cache.write) + safe(tokens.output) + safe(tokens.reasoning)
}

export type Session = {
  readonly masks: Map<string, string>
  /** A complete persisted map was loaded or published under current authority. */
  loaded: boolean
  /** Observable mask membership is unavailable during I/O or on refusal. */
  masksLoaded: boolean
  /** The running background summary; it resolves true when it recorded a summary. */
  running?: Deferred.Deferred<boolean>
  /** Exact owned Location worker (foreground work has no separate fiber). */
  background?: { readonly owner: Deferred.Deferred<boolean>; readonly fiber: Fiber.Fiber<boolean, never> }
  /** A completed background pass is consumed before the next history read. */
  landed: boolean
  /** One actual native maintenance pass per provider attempt. */
  lastAttemptID?: string
  failures: number
  /** A requested compaction (`context_compact`) waiting for the next provider turn. */
  requested: boolean
}

export interface Interface {
  readonly settings: Settings
  readonly native: NativeProjectionState
  readonly session: (sessionID: SessionV2.ID) => Session
  /** Only membership of already-loaded local state; no creation, archive
   * acquisition, reference disclosure, freshness or recall authorization. */
  readonly maskedResult: (sessionID: SessionV2.ID, callID: string) => true | undefined
}

/** Per-Location continuity state shared by the compaction strategy and the context tools. */
export class Service extends Context.Service<Service, Interface>()("@orchestra/continuity/v2/State") {}

/** Continuity state for one Location: settings and per-Session masks, summaries and requests. */
export function state(value: Settings): Interface {
  const sessions = new Map<SessionV2.ID, Session>()
  return {
    settings: value,
    native: new NativeProjectionState(),
    maskedResult: (sessionID, callID) => {
      const found = sessions.get(sessionID)
      return value.enabled && found?.masksLoaded && found.masks.has(callID) ? true : undefined
    },
    session: (sessionID) => {
      const found = sessions.get(sessionID)
      if (found) return found
      const created: Session = { masks: new Map(), loaded: false, masksLoaded: false, failures: 0, requested: false, landed: false }
      sessions.set(sessionID, created)
      return created
    },
  }
}

export const stateNode = makeLocationNode({
  service: Service,
  layer: Layer.effect(
    Service,
    Effect.gen(function* () {
      const config = yield* Config.Service
      return Service.of(state(settings(yield* config.entries())))
    }),
  ),
  deps: [Config.node],
})

type Dependencies = {
  readonly database: Database.Interface
  readonly db: Database.Interface["db"]
  readonly events: EventV2.Interface
  readonly llm: { readonly stream: (request: LLMRequest) => Stream.Stream<LLMEvent, LLMError> }
  readonly config: readonly Config.Entry[]
  readonly readConfig: () => Effect.Effect<readonly Config.Entry[]>
  readonly subagentModels: SessionSubagentModels.Interface
  readonly state: Interface
  /** Owns background summaries; closing it interrupts them. */
  readonly scope: Scope.Scope
}

export function make(dependencies: Dependencies): SessionCompaction.Interface {
  const core = SessionCompaction.make(dependencies)
  if (!dependencies.state.settings.enabled)
    return { ...core, transform: (input) => Effect.succeed(input.messages), afterStep: () => Effect.void }
  const trigger = dependencies.state.settings.trigger
  const legacyAllowed = (sessionID: SessionV2.ID) => Host.markerKind(dependencies.db, sessionID).pipe(
    Effect.map((kind) => kind === "none" || kind === "legacy"), Effect.catch(() => Effect.succeed(false)))
  const nativeEnabled = () => dependencies.state.settings.enabled
  const canonicalRecall = () => dependencies.state.native.currentRecall()
  const archiveAllowed = (sessionID: SessionV2.ID, tools: LLMRequest["tools"], access: SessionCompaction.RecallAccess | undefined) =>
    Effect.gen(function* () {
      return !!access && nativeEnabled() && canonicalRecall() === access.registration && canRecall(tools) &&
        (yield* access.current) && canonicalRecall() === access.registration &&
        (yield* legacyAllowed(sessionID)) && canonicalRecall() === access.registration
    })

  const load = Effect.fnUntraced(function* (sessionID: SessionV2.ID, session: Session, allowed: Effect.Effect<boolean>) {
    if (session.loaded && session.masksLoaded) return
    // Keep a cold/dormant map unobservable throughout the read. Initial
    // authorization cannot vouch for the result of asynchronous archive I/O.
    session.loaded = false
    session.masksLoaded = false
    session.masks.clear()
    const stored = yield* ContinuityArchive.readMasks(sessionID).pipe(
      Effect.map((masks) => ({ masks, available: true })),
      Effect.catch((error) =>
        Effect.logWarning("continuity masks unavailable", { sessionID, reason: error.reason })
          .pipe(Effect.as({ masks: [], available: false })),
      ),
    )
    if (!stored.available || !(yield* allowed)) return
    for (const [call, reference] of stored.masks) session.masks.set(call, reference)
    session.loaded = true
    session.masksLoaded = true
  })

  // Archive every selected result before its mask exists: a mask always points at recoverable output.
  const mask = Effect.fnUntraced(function* (
    sessionID: SessionV2.ID,
    session: Session,
    messages: readonly Message[],
    select: typeof ContinuityMaskingV2.candidates,
    allowed: Effect.Effect<boolean>,
  ) {
    // An unavailable mask file is not an empty previous map to overwrite.
    if (!session.masksLoaded) return
    const found = select(messages, session.masks)
    if (found.length === 0) return 0
    const written = found.map((candidate) => ({ candidate, chunks: ContinuityMaskingV2.chunks(sessionID, candidate) }))
      .filter(({ chunks }) => chunks.length > 0 && chunks.length <= ContinuityArchive.MAX_SERIES_CHUNKS &&
        chunks.reduce((bytes, chunk) => bytes + chunk.bytes, 0) <= ContinuityArchive.MAX_SERIES_BYTES)
    if (!written.length) return 0
    const next = new Map(session.masks)
    for (const item of written) next.set(item.candidate.result.id, item.chunks[0]!.id)
    return yield* Effect.gen(function* () {
      if (!(yield* allowed)) return
      yield* ContinuityArchive.publish(
        sessionID,
        written.flatMap((item) => item.chunks),
        written.map((item) => item.chunks),
      )
      // A completed archive alone grants no right to expose a mask. The
      // marker or recall grant can have changed during actual archive I/O.
      if (!(yield* allowed)) return
      // Invalidate the observable cache before the write: even interruption
      // during the filesystem operation or final check leaves no active mask
      // membership. A later authorized ordinary turn must reload the map.
      session.loaded = false
      session.masksLoaded = false
      session.masks.clear()
      yield* ContinuityArchive.writeMasks(sessionID, [...next])
      if (!(yield* allowed)) return
      for (const [call, reference] of next) session.masks.set(call, reference)
      session.loaded = true
      session.masksLoaded = true
      return written.length
    }).pipe(Effect.catch((error) =>
      Effect.logWarning("continuity masking skipped", { sessionID, reason: error.reason }).pipe(Effect.as(0)),
    ))
  })

  /** Full ordinary request pressure includes the system and tool definitions.
   * Only actual new archive masks request an internal rebuild; this is not a
   * working-memory commit, manual compaction or overflow recovery success. */
  const relieve = Effect.fnUntraced(function* (input: SessionCompaction.Input, session: Session, measured?: number) {
    if (input.workingMemory?.kind === "bound" || input.workingMemory?.kind === "inactive" || !input.recallAccess) return false
    const limit = hardLimit(input.model)
    const size = (messages: readonly Message[]) => estimate({ system: input.request.system, messages, tools: input.request.tools })
    // No archive acquisition just to discover that the actual request fits.
    if ((measured ?? size(input.request.messages)) < limit) return false
    const allowed = archiveAllowed(input.sessionID, input.request.tools, input.recallAccess)
    if (!(yield* allowed)) return false
    yield* load(input.sessionID, session, allowed)
    if (!session.masksLoaded || !(yield* allowed)) return false
    const fits = () => size(ContinuityMaskingV2.apply(input.request.messages, session.masks)) < limit
    if (fits()) return false
    const masked = yield* mask(input.sessionID, session, input.request.messages, ContinuityMaskingV2.candidates, allowed)
    if (masked === undefined || !(yield* allowed)) return false
    if (fits()) return masked > 0
    const urgent = yield* mask(input.sessionID, session, input.request.messages, ContinuityMaskingV2.urgent, allowed)
    return urgent !== undefined && (yield* allowed) && masked + urgent > 0
  })

  const join = (sessionID: SessionV2.ID, session: Session) =>
    Effect.suspend(() => (session.running ? Deferred.await(session.running) : Effect.void).pipe(
      Effect.andThen(Effect.gen(function* () {
        const value = session.landed
        session.landed = false
        return value && (yield* Host.markerKind(dependencies.db, sessionID).pipe(
          Effect.map((kind) => kind === "bound"), Effect.catch(() => Effect.succeed(false))))
      })),
    ))
  const settlePass = (session: Session, owner: Deferred.Deferred<boolean>, committed: boolean) => Effect.sync(() => {
    if (session.running === owner) {
      session.running = undefined
      if (session.background?.owner === owner) session.background = undefined
    }
    Deferred.doneUnsafe(owner, Effect.succeed(committed))
  })
  const cancel = (session: Session) => Effect.uninterruptible(Effect.gen(function* () {
    const background = session.background
    if (!background || session.running !== background.owner || background.fiber.id === (yield* Effect.fiberId)) return
    yield* Fiber.interrupt(background.fiber)
    // The worker is joined; cover cancellation even before its own effect
    // entered the onExit hook, without touching a different new owner.
    if (session.running === background.owner) yield* settlePass(session, background.owner, false)
    yield* Deferred.await(background.owner)
  }))
  const config = SessionCompaction.settings(dependencies.config)
  const keepTokens = config.tokens
  const pass = (sessionID: SessionV2.ID, session: Session, native: SessionCompaction.NativeMaintenance | undefined,
    reason: "auto" | "manual", background: boolean, preventive = reason === "auto") => Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
      if (!native || native.sessionID !== sessionID || canonicalRecall() !== native.recallRegistration ||
        !nativeEnabled() || preventive && !core.automaticEnabled() || reason === "auto" && session.failures >= MAX_FAILURES ||
        native.attemptID !== undefined && session.lastAttemptID === native.attemptID) return false
      if (session.running) return yield* restore(Deferred.await(session.running))
      const done = Deferred.makeUnsafe<boolean>()
      session.running = done
      if (native.attemptID !== undefined) session.lastAttemptID = native.attemptID
      // Actual Config.entries rereads global documents and uses the opened
      // project snapshot. Only maintenance observes it, including the last
      // read-only publication authority callback; ordinary cache hits do not.
      const liveEnabled = dependencies.readConfig().pipe(Effect.map((entries) => {
        const live = settings(entries), current = SessionCompaction.settings(entries)
        return live.enabled && current.tokens === keepTokens && current.buffer === config.buffer &&
          (!preventive || live.trigger === trigger && current.auto && core.automaticEnabled())
      }), Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))
      const operation = produceNativeWorkingMemory({
        ...dependencies, enabled: () => nativeEnabled() && (!preventive || core.automaticEnabled()), liveEnabled, canonicalRecall,
      }, { native, reason, keepTokens }).pipe(
        Effect.tap((outcome) => Effect.gen(function* () {
          if (outcome === "committed") {
            session.failures = 0
            if (background) session.landed = true
          } else if (outcome === "failed") {
            session.failures++
            if (session.failures === MAX_FAILURES) yield* Effect.logWarning("continuity circuit open", { sessionID })
          }
        })),
        Effect.map((outcome) => outcome === "committed"),
        Effect.onExit((exit) => settlePass(session, done, exit._tag === "Success" && exit.value)),
      )
      if (!background) return yield* restore(operation)
      const fiber = yield* operation.pipe(Effect.interruptible, Effect.forkIn(dependencies.scope, { startImmediately: true }),
        Effect.onExit((exit) => exit._tag === "Failure" ? settlePass(session, done, false) : Effect.void))
      if (session.running === done) session.background = { owner: done, fiber }
      return false
    }))

  return {
    nativeMaintenance: true,
    joinMaintenance: (sessionID) => join(sessionID, dependencies.state.session(sessionID)),
    cancelMaintenance: (sessionID) => cancel(dependencies.state.session(sessionID)),
    maskedResult: dependencies.state.maskedResult,
    projection: (input) => dependencies.state.native.projection(dependencies.db, input, nativeEnabled),
    compact: Effect.fn("ContinuityStrategy.compact")(function* (input) {
      const session = dependencies.state.session(input.sessionID)
      if (yield* join(input.sessionID, session)) return true
      session.requested = false
      return yield* pass(input.sessionID, session, input.native, "manual", false)
    }),
    compactIfNeeded: Effect.fn("ContinuityStrategy.compactIfNeeded")(function* (input) {
      const session = dependencies.state.session(input.sessionID)
      if (yield* join(input.sessionID, session)) return true
      if (session.requested) {
        session.requested = false
        return yield* pass(input.sessionID, session, input.native, "manual", false)
      }
      let measured: number | undefined
      const context = input.model.route.defaults.limits?.context
      if (input.native && core.automaticEnabled() && context !== undefined && context > 0) {
        const output = input.request.generation?.maxTokens ?? input.model.route.defaults.limits?.output ?? 0
        const limit = SessionCompaction.usable(input.model.route.defaults.limits, context, output, config.buffer)
        measured = estimate({ system: input.request.system, messages: input.request.messages, tools: input.request.tools })
        if ((input.workingMemory?.kind === "inactive" || measured > limit) &&
          (yield* pass(input.sessionID, session, input.native, "auto", false))) return true
      }
      // Independently authorized archive pressure relief also applies below
      // the preventive threshold, with auto disabled, or without native
      // producer eligibility. Never lower a typed/inactive history to masks.
      return yield* relieve(input, session, measured)
    }),
    compactAfterOverflow: Effect.fn("ContinuityStrategy.compactAfterOverflow")(function* (input) {
      const session = dependencies.state.session(input.sessionID)
      if (yield* join(input.sessionID, session)) return true
      // Actual provider overflow is explicit recovery, not preventive
      // compaction; the existing disable-auto flag does not forbid it.
      return yield* pass(input.sessionID, session, input.native, "auto", false, false)
    }),
    transform: Effect.fn("ContinuityStrategy.transform")(function* (input) {
      const allowed = archiveAllowed(input.sessionID, input.tools, input.recallAccess)
      if (!(yield* allowed)) return input.messages
      const session = dependencies.state.session(input.sessionID)
      yield* load(input.sessionID, session, allowed)
      if (!session.masksLoaded || !(yield* allowed)) return input.messages
      const limit = hardLimit(input.model)
      const fits = () => estimate(ContinuityMaskingV2.apply(input.messages, session.masks)) < limit
      if (!fits() && (yield* mask(input.sessionID, session, input.messages, ContinuityMaskingV2.candidates, allowed)) === undefined)
        return input.messages
      if (!(yield* allowed)) return input.messages
      if (!fits() && (yield* mask(input.sessionID, session, input.messages, ContinuityMaskingV2.urgent, allowed)) === undefined)
        return input.messages
      if (!(yield* allowed)) return input.messages
      return ContinuityMaskingV2.apply(input.messages, session.masks)
    }),
    afterStep: Effect.fn("ContinuityStrategy.afterStep")(function* (input) {
      const native = input.native?.maintenance
      if (!native) return
      const session = dependencies.state.session(input.sessionID)
      if (session.running) return
      if (session.requested && session.lastAttemptID !== native.attemptID) {
        session.requested = false
        yield* pass(input.sessionID, session, native, "manual", true)
        return
      }
      if (!core.automaticEnabled() || session.failures >= MAX_FAILURES) return
      const context = input.native!.request.model.route.defaults.limits?.context
      if (context === undefined || context <= 0 || tokenCount(input.tokens) < context * trigger) return
      yield* pass(input.sessionID, session, native, "auto", true)
    }),
  }
}

/** Replaces core `SessionCompaction.node`; with Rivet disabled it behaves exactly as the core default. */
export const node = makeLocationNode({
  service: SessionCompaction.Service,
  layer: Layer.effect(
    SessionCompaction.Service,
    Effect.gen(function* () {
      const database = yield* Database.Service
      const { db } = database
      const events = yield* EventV2.Service
      const llm = yield* LLMClient.Service
      const subagentModels = yield* SessionSubagentModels.Service
      const config = yield* Config.Service
      const shared = yield* Service
      const scope = yield* Scope.Scope
      return SessionCompaction.Service.of(
        make({ database, db, events, llm, subagentModels, config: yield* config.entries(),
          readConfig: config.entries, state: shared, scope }),
      )
    }),
  ),
  deps: [Database.node, EventV2.node, llmClient, SessionSubagentModels.node, Config.node, stateNode],
})
