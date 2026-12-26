export * as SessionStore from "./store"
// The scope the store keeps, importable beside it from `@orchestra/core/session/store`.
export { SessionScope } from "./scope"

import { asc, eq, sql } from "drizzle-orm"
import { Context, Effect, Layer, Option, Schema, Semaphore } from "effect"
import { ProviderMetadata } from "@orchestra/schema/llm"
import type { Permission } from "@orchestra/schema/permission"
import { Database } from "../database/database"
import { makeGlobalNode } from "../effect/app-node"
import { Location } from "../location"
import { LocationServiceMap } from "../location-service-map"
import type { LocationServices } from "../location-services"
import { ProjectV2 } from "../project"
import { SessionHistory } from "./history"
import { WorkingMemoryView } from "./working-memory-view"
import { MessageDecodeError } from "./error"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionScope } from "./scope"
import { SessionMessageTable, SessionTable } from "./sql"
import { fromRow } from "./info"

export interface Interface {
  readonly get: (sessionID: SessionSchema.ID) => Effect.Effect<SessionSchema.Info | undefined>
  readonly context: (sessionID: SessionSchema.ID) => Effect.Effect<SessionMessage.Message[], MessageDecodeError>
  /** Actual native cut/suffix for interrupted-tool recovery; old fixture stores can retain context. */
  readonly recoveryContext?: (sessionID: SessionSchema.ID) => Effect.Effect<SessionMessage.Message[], MessageDecodeError>
  readonly runnerContext: (
    sessionID: SessionSchema.ID,
    baselineSeq: number,
  ) => Effect.Effect<SessionMessage.Message[], MessageDecodeError>
  /** Every stored message in order with its sequence, including history behind the latest compaction. */
  readonly entries: (
    sessionID: SessionSchema.ID,
  ) => Effect.Effect<ReadonlyArray<{ readonly seq: number; readonly message: SessionMessage.Message }>, MessageDecodeError>
  /**
   * Pending or running tools on assistant rows hidden by the latest compaction.
   * Selects the message id, call id, and provider fields only. Not tool output or other message types.
   */
  readonly unsettledHiddenTools: (sessionID: SessionSchema.ID) => Effect.Effect<ReadonlyArray<UnsettledHiddenTool>>
  readonly message: (
    messageID: SessionMessage.ID,
  ) => Effect.Effect<{ readonly sessionID: SessionSchema.ID; readonly message: SessionMessage.Message } | undefined>
  /** The Session's own permission rules as V2 rules; empty for none or an unknown Session. */
  readonly permissions: (sessionID: SessionSchema.ID) => Effect.Effect<Permission.Ruleset>
  /** The Session's scope and its use so far; undefined for an unscoped or unknown Session. */
  readonly scope: (sessionID: SessionSchema.ID) => Effect.Effect<SessionScope.State | undefined>
  /** One-way host transition for a scoped quick PR lead. Never resets usage or rewrites the grant. */
  readonly advancePR: (sessionID: SessionSchema.ID, next: "finish" | "limited") => Effect.Effect<SessionScope.State, SessionScope.WriteError>
  /** Writes the scope of a Session that has none, once, before its first prompt. */
  readonly narrow: (sessionID: SessionSchema.ID, scope: SessionScope.Scope) => Effect.Effect<void, SessionScope.WriteError>
  /**
   * Decides a skill load or tool call against the Session's scope and records the outcome: the use when admitted, the
   * deviation when refused. Admits everything for an unscoped Session.
   */
  readonly charge: (sessionID: SessionSchema.ID, request: SessionScope.Request) => Effect.Effect<SessionScope.Decision>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/SessionStore") {}

type Placement = Pick<SessionSchema.Info, "projectID" | "location">

export function samePlacement(left: Placement, right: Placement) {
  return left.projectID === right.projectID &&
    left.location.directory === right.location.directory &&
    left.location.workspaceID === right.location.workspaceID
}

export function matchesLocation(session: Placement, location: Location.Info) {
  return samePlacement(session, { projectID: location.project.id, location })
}

export class LocationMismatchError extends Schema.TaggedErrorClass<LocationMismatchError>()(
  "SessionStore.LocationMismatchError",
  { sessionID: SessionSchema.ID },
) {
  override get message() {
    return "The Session's recorded placement is unavailable"
  }
}

const placementUses = new WeakMap<Interface, Map<SessionSchema.ID, number>>()

/** Location users may overlap; a move must own the placement until its durable commit. */
export function withPlacement<A, E>(
  store: Interface,
  sessionID: SessionSchema.ID,
  mode: "read" | "move",
  effect: Effect.Effect<A, E>,
) {
  return Effect.scoped(acquirePlacement(store, sessionID, mode).pipe(
    Effect.flatMap((held) => held ? effect.pipe(Effect.asSome) : Effect.succeedNone),
  ))
}

/** Keep the placement until the enclosing operation exits, including failure and interruption. */
export function acquirePlacement(store: Interface, sessionID: SessionSchema.ID, mode: "read" | "move") {
  return Effect.acquireRelease(
    Effect.sync(() => {
      const active = placementUses.get(store) ?? new Map<SessionSchema.ID, number>()
      const count = active.get(sessionID) ?? 0
      if (count < 0 || (mode === "move" && count > 0)) return undefined
      active.set(sessionID, mode === "move" ? -1 : count + 1)
      placementUses.set(store, active)
      return active
    }),
    (active) => Effect.sync(() => {
      const count = active?.get(sessionID) ?? 0
      if (count > 1) active?.set(sessionID, count - 1)
      if (count === 1 || count === -1) active?.delete(sessionID)
    }),
  ).pipe(Effect.map((active) => active !== undefined))
}

// Only execution and maintenance need the live Location map. Recording-only stores stay independent of it.
const makePlacement = Effect.gen(function* () {
  const store = yield* Service
  const projects = yield* ProjectV2.Service
  const locations = yield* LocationServiceMap.Service
  return {
    provideLocation: <A, E>(session: SessionSchema.Info, effect: Effect.Effect<A, E, LocationServices>) =>
      provideLocation({ store, projects, locations }, session, effect),
  }
})

export class PlacementService extends Context.Service<PlacementService, Effect.Success<typeof makePlacement>>()(
  "@orchestra/v2/SessionPlacement",
) {}

function provideLocation<A, E>(
  services: {
    readonly store: Interface
    readonly projects: ProjectV2.Interface
    readonly locations: Context.Service.Shape<typeof LocationServiceMap.Service>
  },
  session: SessionSchema.Info,
  effect: Effect.Effect<A, E, LocationServices>,
) {
  const mismatch = new LocationMismatchError({ sessionID: session.id })
  return withPlacement(services.store, session.id, "read", Effect.scoped(Effect.gen(function* () {
    const current = yield* services.store.get(session.id)
    if (!current || !samePlacement(current, session)) return yield* mismatch
    const project = yield* services.projects.resolve(current.location.directory)
    if (project.id !== current.projectID) return yield* mismatch
    const context = yield* services.locations.contextEffect(current.location)
    const location = Context.get(context, Location.Service)
    if (matchesLocation(current, location)) return yield* effect.pipe(Effect.provide(context))
    // A cached Location can predate a new project identity at this directory.
    if (location.directory !== current.location.directory || location.workspaceID !== current.location.workspaceID)
      return yield* mismatch
    yield* services.locations.invalidate(current.location)
    const refreshed = yield* services.locations.contextEffect(current.location)
    if (!matchesLocation(current, Context.get(refreshed, Location.Service))) return yield* mismatch
    return yield* effect.pipe(Effect.provide(refreshed))
  }))).pipe(Effect.flatMap(Option.match({
    onNone: () => Effect.fail(mismatch),
    onSome: Effect.succeed,
  })))
}

export interface UnsettledHiddenTool {
  readonly assistantMessageID: SessionMessage.ID
  readonly callID: string
  readonly provider: {
    readonly executed: boolean
    readonly metadata?: ProviderMetadata
  }
}

// json_extract yields SQLite's 0/1 for a JSON boolean, and text for an object.
const hiddenProvider = (row: { readonly executed: unknown; readonly metadata: unknown }) =>
  Effect.gen(function* () {
    if (row.metadata === null || row.metadata === undefined)
      return { executed: row.executed === true || row.executed === 1 }
    const json = typeof row.metadata === "string"
      ? yield* Schema.decodeUnknownEffect(Schema.UnknownFromJsonString)(row.metadata)
      : row.metadata
    const metadata = yield* Schema.decodeUnknownEffect(ProviderMetadata)(json)
    return { executed: row.executed === true || row.executed === 1, metadata }
  }).pipe(Effect.orDie)

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    const decodeMessage = Schema.decodeUnknownEffect(SessionMessage.Message)
    const decodeScope = Schema.decodeUnknownEffect(SessionScope.Scope)
    const decodeState = Schema.decodeUnknownEffect(SessionScope.State)
    // Scope uses are read-modify-writes of one metadata key; concurrent tool calls of a turn must not lose a count.
    const scopeWrites = Semaphore.makeUnsafe(1)
    // A stored scope that does not decode is a defect: reading it as no scope would widen the Session's grant.
    const readScope = Effect.fnUntraced(function* (sessionID: SessionSchema.ID) {
      const row = yield* db
        .select({ metadata: SessionTable.metadata })
        .from(SessionTable)
        .where(eq(SessionTable.id, sessionID))
        .get()
        .pipe(Effect.orDie)
      const stored = row?.metadata?.[SessionScope.KEY]
      return { found: row !== undefined, state: stored === undefined ? undefined : yield* decodeState(stored).pipe(Effect.orDie) }
    })
    // Writes only this key in SQL, so an execution host's own read-modify-write of its key cannot lose a count.
    const writeScope = (sessionID: SessionSchema.ID, state: SessionScope.State) =>
      db
        .update(SessionTable)
        .set({
          metadata: sql`json_set(coalesce(${SessionTable.metadata}, '{}'), ${`$.${SessionScope.KEY}`}, json(${JSON.stringify(state)}))`,
        })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie, Effect.asVoid)

    return Service.of({
      get: Effect.fn("SessionStore.get")(function* (sessionID) {
        const row = yield* db.select().from(SessionTable).where(eq(SessionTable.id, sessionID)).get().pipe(Effect.orDie)
        return row ? fromRow(row) : undefined
      }),
      context: Effect.fn("SessionStore.context")(function* (sessionID) {
        return yield* SessionHistory.load(db, sessionID)
      }),
      recoveryContext: (sessionID) => SessionHistory.recoveryContext(db, sessionID),
      runnerContext: Effect.fn("SessionStore.runnerContext")(function* (sessionID, baselineSeq) {
        return yield* SessionHistory.loadForRunner(db, sessionID, baselineSeq)
      }),
      entries: Effect.fn("SessionStore.entries")(function* (sessionID) {
        const rows = yield* db
          .select()
          .from(SessionMessageTable)
          .where(eq(SessionMessageTable.session_id, sessionID))
          .orderBy(asc(SessionMessageTable.seq))
          .all()
          .pipe(Effect.orDie)
        return yield* Effect.forEach(rows, (row) =>
          decodeMessage({ ...row.data, id: row.id, type: row.type }).pipe(
            Effect.map((message) => ({ seq: row.seq, message })),
            Effect.mapError(
              () =>
                new MessageDecodeError({
                  sessionID: SessionSchema.ID.make(row.session_id),
                  messageID: SessionMessage.ID.make(row.id),
                }),
            ),
          ),
        )
      }),
      unsettledHiddenTools: Effect.fn("SessionStore.unsettledHiddenTools")(function* (sessionID) {
        const marker = yield* WorkingMemoryView.classify(db, sessionID).pipe(
          Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
        // Typed custody's actual suffix (or bounded raw fallback) was read by
        // recoveryContext, including pending tools before the marker itself.
        if (marker.kind === "bound" || marker.kind === "inactive" || marker.kind === "none") return []
        // session_message_session_type_seq_idx is (session_id, type, seq). Old plain hidden history only.
        const rows = yield* db
          .all<{
            assistantMessageID: string
            callID: unknown
            executed: unknown
            metadata: unknown
          }>(sql`SELECT ${SessionMessageTable.id} AS assistantMessageID,
              json_extract(part.value, '$.id') AS callID,
              json_extract(part.value, '$.provider.executed') AS executed,
              json_extract(part.value, '$.provider.metadata') AS metadata
            FROM ${SessionMessageTable} INDEXED BY session_message_session_type_seq_idx
            INNER JOIN json_each(${SessionMessageTable.data}, '$.content') AS part
            WHERE ${SessionMessageTable.session_id} = ${sessionID}
              AND ${SessionMessageTable.type} = 'assistant'
              AND ${SessionMessageTable.seq} < (
                SELECT compaction.seq FROM ${SessionMessageTable} AS compaction INDEXED BY session_message_session_type_seq_idx
                WHERE compaction.session_id = ${sessionID} AND compaction.type = 'compaction'
                ORDER BY compaction.seq DESC
                LIMIT 1
              )
              AND json_extract(part.value, '$.type') = 'tool'
              AND json_extract(part.value, '$.state.status') IN ('pending', 'running')`)
          .pipe(Effect.orDie)
        return yield* Effect.forEach(rows, (row) =>
          Effect.gen(function* () {
            if (typeof row.callID !== "string") return yield* Effect.die("hidden tool call id is not text")
            return {
              assistantMessageID: SessionMessage.ID.make(row.assistantMessageID),
              callID: row.callID,
              provider: yield* hiddenProvider(row),
            }
          }),
        )
      }),
      message: Effect.fn("SessionStore.message")(function* (messageID) {
        const row = yield* db
          .select()
          .from(SessionMessageTable)
          .where(eq(SessionMessageTable.id, messageID))
          .get()
          .pipe(Effect.orDie)
        return row
          ? {
              sessionID: SessionSchema.ID.make(row.session_id),
              message: yield* decodeMessage({ ...row.data, id: row.id, type: row.type }).pipe(Effect.orDie),
            }
          : undefined
      }),
      permissions: Effect.fn("SessionStore.permissions")(function* (sessionID) {
        const row = yield* db
          .select({ permission: SessionTable.permission })
          .from(SessionTable)
          .where(eq(SessionTable.id, sessionID))
          .get()
          .pipe(Effect.orDie)
        // The column keeps legacy rule fields.
        return (row?.permission ?? []).map((rule) => ({
          action: rule.permission,
          resource: rule.pattern,
          effect: rule.action,
        }))
      }),
      scope: Effect.fn("SessionStore.scope")(function* (sessionID) {
        return (yield* readScope(sessionID)).state
      }),
      narrow: Effect.fn("SessionStore.narrow")(function* (sessionID, scope) {
        const decoded = yield* decodeScope(scope).pipe(
          Effect.mapError(() => new SessionScope.WriteError({ sessionID, reason: "invalid-scope" })),
        )
        yield* scopeWrites.withPermit(
          Effect.gen(function* () {
            const current = yield* readScope(sessionID)
            if (!current.found) return yield* new SessionScope.WriteError({ sessionID, reason: "missing-session" })
            if (current.state) return yield* new SessionScope.WriteError({ sessionID, reason: "already-scoped" })
            yield* writeScope(sessionID, SessionScope.initial(decoded))
          }),
        )
      }),
      advancePR: Effect.fn("SessionStore.advancePR")(function* (sessionID, next) {
        return yield* scopeWrites.withPermit(
          Effect.gen(function* () {
            const { state } = yield* readScope(sessionID)
            if (!state?.scope.quickPR || state.prStage !== (next === "finish" ? "entry" : "finish"))
              return yield* new SessionScope.WriteError({ sessionID, reason: "invalid-scope" })
            const updated = { ...state, prStage: next }
            yield* writeScope(sessionID, updated)
            return updated
          }),
        )
      }),
      charge: Effect.fn("SessionStore.charge")(function* (sessionID, request) {
        return yield* scopeWrites.withPermit(
          Effect.gen(function* () {
            const current = yield* readScope(sessionID)
            if (!current.state) return { admitted: true } as const
            const deviation = SessionScope.decide(current.state, request)
            yield* writeScope(
              sessionID,
              deviation
                ? { ...current.state, deviations: [...current.state.deviations, deviation] }
                : SessionScope.admit(current.state, request),
            )
            return deviation ? ({ admitted: false, deviation } as const) : ({ admitted: true } as const)
          }),
        )
      }),
    })
  }),
)

export const node = makeGlobalNode({ service: Service, layer, deps: [Database.node] })

export const placementNode = makeGlobalNode({
  service: PlacementService,
  layer: Layer.effect(PlacementService, makePlacement),
  deps: [node, ProjectV2.node, LocationServiceMap.node],
})
