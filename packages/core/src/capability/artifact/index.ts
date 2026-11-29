export * as CapabilityArtifacts from "./index"

import { randomUUID } from "node:crypto"
import { isAbsolute, join } from "node:path"
import { and, desc, eq, lt, sql } from "drizzle-orm"
import { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors"
import { Cause, Effect, Option, Schema } from "effect"
import { SqlError } from "effect/unstable/sql/SqlError"
import { Capability } from "@orchestra/schema/capability"
import { SessionID } from "@orchestra/schema/session-id"
import { Database } from "../../database/database"
import { Credential } from "../../credential"
import { FSUtil } from "../../fs-util"
import { Global } from "../../global"
import { SessionStore } from "../../session/store"
import type { Tool } from "../../tool/tool"
import { CapabilityPolicy } from "../policy"
import { CapabilityArtifactPinTable, CapabilityArtifactReferenceTable, CapabilityArtifactTable } from "../sql"
import { ArtifactBlobs } from "./blob"
import { ArtifactWorktreePlacement } from "./worktree-placement"
import { ArtifactWorktreePlacementTable } from "./worktree-placement.sql"
import { Failure, failure } from "./error"
import { matchesMime, validMime } from "./mime"
import { checkSelection, snapshotRequirements } from "./selection"
import type { Requirements } from "./selection"

export { Failure }
export { selectionCredentialHash } from "./selection"
export type { Requirements } from "./selection"
// Mixed SQL Causes retain their typed failures alongside defects or interruption.
export type Error = Failure | Capability.Failure | SqlError | EffectDrizzleQueryError

// Fixture adapters may omit storageID. Persistent DB providers must supply it: object identity cannot survive reopening.
const identities = new WeakMap<Database.Interface["db"], string>()

export type Input = {
  readonly data: Uint8Array
  readonly mime: string
  readonly kind: string
  readonly verification: Capability.Verification
  readonly metadata: Schema.Json
}

// A host supplies an authority backed by a durable protected registration/identity pin.
// Neither a path nor a model argument can construct this authority. Publication may succeed before
// readback or SQL commit fails, leaving an untracked blob. A production provider must enforce bounded
// orphan storage and safe recovery/cleanup; this interface does not roll filesystem writes back.
export type { WorktreeProvider } from "./worktree-provider"
import type { WorktreeProvider } from "./worktree-provider"

export type Options = {
  readonly boundedBytes?: number
  /** Logical committed raw + UTF-8 JSON bytes per placement, not a physical disk/orphan-burst cap. */
  readonly quota?: number
  /** Trusted host fixture override; never accepted through a model-facing input. */
  readonly root?: string
  /** Unreferenced revisions, orphan blobs and staging files survive this many milliseconds. */
  readonly scratchTTL?: number
  readonly worktree?: WorktreeProvider
}

export type Record = typeof CapabilityArtifactTable.$inferSelect
type Transaction = Parameters<Parameters<Database.Interface["db"]["transaction"]>[0]>[0]

/** Shared by the model facade and the operator facade so both resolve the same private blob root and bounds. */
export const storage = Effect.fn("CapabilityArtifacts.storage")(function* (options: Options = {}) {
  const database = yield* Database.Service
  const fs = yield* FSUtil.Service
  const global = yield* Global.Service
  const boundedBytes = options.boundedBytes ?? 16 * 1024 * 1024
  const quota = options.quota ?? 256 * 1024 * 1024
  const scratchTTL = options.scratchTTL ?? 24 * 60 * 60 * 1000
  const storageID = database.storageID ?? databaseIdentity(database.db)
  const root = options.root ?? join(global.data, "capability-artifacts", ArtifactBlobs.hash(storageID))
  if (![boundedBytes, quota, scratchTTL].every((n) => Number.isSafeInteger(n) && n > 0) || !isAbsolute(root))
    return yield* failure("invalid_input", "Artifact store options are invalid")
  const blobs = ArtifactBlobs.make({ root, boundedBytes, storageID, fs })
  const worktree = options.worktree
  const placement = ArtifactWorktreePlacement.make(database)
  const readWorktree = (registrationID: string, record: Pick<Record, "hash" | "bytes" | "mime">) => Effect.gen(function* () {
    if (!worktree || !Number.isSafeInteger(record.bytes) || record.bytes < 0 || record.bytes > boundedBytes)
      return yield* failure("artifact_unavailable", "Worktree artifact authority is unavailable")
    const data = yield* Effect.tryPromise({
      try: () => worktree.read({ registrationID, hash: record.hash, bytes: record.bytes }),
      catch: () => failure("artifact_unavailable", "Worktree artifact read failed"),
    })
    if (!(data instanceof Uint8Array)) return yield* failure("artifact_corrupt", "Worktree artifact is corrupt")
    const captured = Uint8Array.from(data)
    if (captured.byteLength !== record.bytes || ArtifactBlobs.hash(captured) !== record.hash ||
      !matchesMime(captured, record.mime)) return yield* failure("artifact_corrupt", "Worktree artifact is corrupt")
    return captured
  })
  const read = (record: Record, tx?: Transaction) => Effect.gen(function* () {
    const location = yield* placement.resolve(record, tx)
    if (location.state === "unavailable") return yield* failure("artifact_unavailable", "Worktree artifact binding is unavailable")
    if (location.state === "worktree") return yield* readWorktree(location.registrationID, record)
    return yield* blobs.read(record.hash, record.bytes, record.mime)
  })
  const publishWorktree = (registrationID: string, input: Input) => Effect.gen(function* () {
    if (!worktree) return yield* failure("artifact_unavailable", "Worktree artifact authority is unavailable")
    const hash = ArtifactBlobs.hash(input.data)
    const outcome = yield* Effect.tryPromise({
      try: () => worktree.publish({ registrationID, hash, data: Uint8Array.from(input.data) }),
      catch: () => failure("artifact_unavailable", "Worktree artifact publication failed"),
    })
    if (outcome !== "published" && outcome !== "existing")
      return yield* failure("artifact_unavailable", "Worktree artifact publication is uncertain")
    yield* readWorktree(registrationID, { hash, bytes: input.data.byteLength, mime: input.mime })
    return hash
  })
  return { boundedBytes, quota, scratchTTL, blobs, placement, read, publishWorktree }
})

export const make = (options: Options = {}) => Effect.gen(function* () {
  const database = yield* Database.Service
  const sessions = yield* SessionStore.Service
  const policy = yield* CapabilityPolicy.make
  const credentials = yield* Effect.serviceOption(Credential.Service)
  const settings = yield* storage(options)
  const boundedBytes = settings.boundedBytes
  const quota = settings.quota
  const scratchTTL = settings.scratchTTL
  const blobs = settings.blobs
  // Repeat persisted identity validation under the storage transaction, without opening an approval queue there.
  const binding = policy.binding

  const authorize = Effect.fn("CapabilityArtifacts.authorize")(function* (
    context: Tool.Context, action: string, resources: readonly string[],
  ) {
    yield* binding(context)
    return yield* policy.authorize(context, { action, resources })
  })

  const resolve = Effect.fn("CapabilityArtifacts.resolve")(function* (
    tx: Transaction, context: Tool.Context, ref: Capability.ArtifactRef,
  ) {
    const issued = yield* binding(context)
    const record = yield* tx.select().from(CapabilityArtifactTable).where(key(ref)).get()
    const reference = yield* tx.select().from(CapabilityArtifactReferenceTable).where(referenceKey(ref, context.sessionID)).get()
    if (!record || !reference) return yield* failure("artifact_not_found", "Artifact reference is unavailable")
    if (!samePlacement(record.owner, issued.owner)) return yield* denied()
    const pinned = yield* tx.select().from(CapabilityArtifactPinTable).where(pinKey(ref, context.sessionID)).get()
    return { record, reference, issued, pinned: reference.pinned || !!pinned }
  })

  const store = Effect.fn("CapabilityArtifacts.store")(function* (
    tx: Transaction, context: Tool.Context, ref: Capability.ArtifactRef, input: Input, required: Requirements, useWorktree: boolean,
  ) {
    const issued = yield* binding(context)
    const rows = yield* tx.select().from(CapabilityArtifactTable)
    const used = rows.filter((row) => samePlacement(row.owner, issued.owner))
      .reduce((n, row) => n + row.bytes + jsonBytes(row.metadata), 0)
    if (used + input.data.byteLength + jsonBytes(input.metadata) > quota) return yield* quotaFailure()
    yield* Effect.forEach(required, (requirement) => checkSelection(tx, context, issued.owner, requirement, credentials))
    // Policy holds actor state before the SQLite writer; GC cannot remove publication before insertion.
    const selected = useWorktree ? yield* settings.placement.selected(tx, issued.owner) : undefined
    const candidate = useWorktree && !selected && options.worktree?.authorize
      ? yield* settings.placement.candidate(tx, issued.owner) : undefined
    const proposed = selected?.id ?? candidate?.id
    const admitted = proposed && options.worktree?.authorize ? yield* Effect.tryPromise({
      try: () => options.worktree!.authorize!({ registrationID: proposed,
        projectID: selected?.projectID ?? candidate?.projectID ?? issued.owner.projectID, directory: issued.owner.location.directory }),
      catch: () => failure("artifact_unavailable", "Worktree artifact authority is unavailable"),
    }) : undefined
    if (selected && admitted === false) return yield* failure("artifact_unavailable", "Worktree artifact registration is unavailable")
    const registrationID = selected?.id ?? (admitted ? candidate?.id : undefined)
    if (registrationID && candidate && !(yield* settings.placement.admit(tx, registrationID, issued.owner)))
      return yield* failure("artifact_unavailable", "Worktree artifact binding changed")
    if (registrationID && !(yield* settings.placement.valid(tx, registrationID, issued.owner)))
      return yield* failure("artifact_unavailable", "Worktree artifact binding changed")
    const hash = registrationID ? yield* settings.publishWorktree(registrationID, input) : yield* blobs.publish(input.data, input.mime)
    const record: Record = {
      ...ref, owner: issued.owner, producer: issued.invocation, mime: input.mime, kind: input.kind,
      verification: input.verification, placement: registrationID ? "worktree" : "global", metadata: input.metadata, hash, bytes: input.data.byteLength, time_created: Date.now(),
    }
    // Drizzle treats JS null as SQL NULL even in a JSON column. Keep JSON null as the non-null JSON text "null".
    yield* tx.insert(CapabilityArtifactTable).values({ ...record, metadata: sql`${JSON.stringify(input.metadata)}` }).run()
    if (registrationID && !(yield* settings.placement.bind(tx, ref, registrationID)))
      return yield* failure("artifact_unavailable", "Worktree artifact binding changed")
    yield* tx.insert(CapabilityArtifactReferenceTable).values({
      artifact_id: ref.id, revision: ref.revision, session_id: context.sessionID,
    }).run()
    return ref
  })

  const publish = Effect.fn("CapabilityArtifacts.publish")(function* (context: Tool.Context, input: Input, requirements: Requirements = [], useWorktree = false) {
    const required = snapshotRequirements(requirements)
    if (required instanceof Capability.Failure) return yield* required
    yield* binding(context)
    const value = yield* snapshot(input, boundedBytes)
    const ref = Capability.ArtifactRef.make({ id: Capability.ArtifactID.create(), revision: 0 })
    const permit = yield* authorize(context, "artifact.write", [resource(ref)])
    const native = yield* Effect.forEach(required, (input) => policy.authorize(context, input))
    return yield* policy.commitMany([permit, ...native], (tx) => store(tx, context, ref, value, required, useWorktree))
      .pipe(storageErrors)
  })

  const update = Effect.fn("CapabilityArtifacts.update")(function* (
    context: Tool.Context, expectedRef: Capability.ArtifactRef, input: Input, requirements: Requirements = [], useWorktree = false,
  ) {
    const required = snapshotRequirements(requirements)
    if (required instanceof Capability.Failure) return yield* required
    const ref = yield* requireRef(expectedRef)
    yield* binding(context)
    const value = yield* snapshot(input, boundedBytes)
    const permit = yield* authorize(context, "artifact.write", [resource(ref)])
    const native = yield* Effect.forEach(required, (input) => policy.authorize(context, input))
    return yield* policy.commitMany([permit, ...native], (tx) => Effect.gen(function* () {
      const previous = yield* resolve(tx, context, ref)
      const previousPlacement = yield* settings.placement.resolve(ref, tx)
      if (previousPlacement.state === "unavailable") return yield* failure("artifact_unavailable", "Worktree artifact binding is unavailable")
      if (previousPlacement.state === "worktree" && (!useWorktree ||
        (yield* settings.placement.selected(tx, previous.issued.owner))?.id !== previousPlacement.registrationID))
        return yield* failure("artifact_unavailable", "Worktree artifact authority is unavailable")
      const latest = yield* tx.select().from(CapabilityArtifactTable).where(eq(CapabilityArtifactTable.id, ref.id))
        .orderBy(desc(CapabilityArtifactTable.revision)).get()
      if (!latest || latest.revision !== ref.revision || !Number.isSafeInteger(ref.revision + 1))
        return yield* failure("revision_conflict", "Artifact revision no longer matches")
      return yield* store(tx, context, Capability.ArtifactRef.make({ id: ref.id, revision: ref.revision + 1 }), value, required, useWorktree)
    })).pipe(storageErrors)
  })

  /** Host-only byte access. Model adapters should expose describe, never paths or this result. */
  const read = Effect.fn("CapabilityArtifacts.read")(function* (context: Tool.Context, supplied: Capability.ArtifactRef) {
    const ref = yield* requireRef(supplied)
    const permit = yield* authorize(context, "artifact.read", [resource(ref)])
    return yield* policy.commit(permit, (tx) => Effect.gen(function* () {
      const found = yield* resolve(tx, context, ref)
      return { metadata: found.record, data: yield* settings.read(found.record, tx) }
    })).pipe(storageErrors)
  })

  const describe = Effect.fn("CapabilityArtifacts.describe")(function* (context: Tool.Context, supplied: Capability.ArtifactRef) {
    const ref = yield* requireRef(supplied)
    const permit = yield* authorize(context, "artifact.read", [resource(ref)])
    return yield* policy.commit(permit, (tx) => Effect.gen(function* () {
      const found = yield* resolve(tx, context, ref)
      yield* settings.read(found.record, tx)
      // User metadata and producer/owner placement are host-only; arbitrary metadata may contain secrets.
      return {
        id: found.record.id, revision: found.record.revision, mime: found.record.mime, kind: found.record.kind,
        hash: found.record.hash, bytes: found.record.bytes, verification: found.record.verification,
        timeCreated: found.record.time_created, pinned: found.pinned,
      }
    })).pipe(storageErrors)
  })

  const share = Effect.fn("CapabilityArtifacts.share")(function* (
    context: Tool.Context, supplied: Capability.ArtifactRef, targetSessionID: SessionID,
  ) {
    const ref = yield* requireRef(supplied)
    const target = Schema.decodeUnknownOption(SessionID)(targetSessionID)
    if (Option.isNone(target)) return yield* failure("invalid_input", "Artifact target Session is invalid")
    const permit = yield* authorize(context, "artifact.share", [resource(ref), `session:${target.value}`])
    yield* policy.commit(permit, (tx) => Effect.gen(function* () {
      const found = yield* resolve(tx, context, ref)
      const session = yield* sessions.get(target.value)
      if (!session || session.projectID !== found.issued.owner.projectID ||
        session.location.directory !== found.issued.owner.location.directory ||
        session.location.workspaceID !== found.issued.owner.location.workspaceID) return yield* denied()
      yield* tx.insert(CapabilityArtifactReferenceTable).values({
        artifact_id: ref.id, revision: ref.revision, session_id: target.value,
      }).onConflictDoNothing().run()
    })).pipe(storageErrors)
  })

  const pin = Effect.fn("CapabilityArtifacts.pin")(function* (
    context: Tool.Context, supplied: Capability.ArtifactRef, pinned: boolean,
  ) {
    const ref = yield* requireRef(supplied)
    if (typeof pinned !== "boolean") return yield* failure("invalid_input", "Artifact pin is invalid")
    const permit = yield* authorize(context, "artifact.write", [resource(ref)])
    yield* policy.commit(permit, (tx) => Effect.gen(function* () {
      const found = yield* resolve(tx, context, ref)
      if (pinned) yield* tx.insert(CapabilityArtifactPinTable).values({
        artifact_id: ref.id, revision: ref.revision, session_id: context.sessionID, owner: found.issued.owner,
      }).onConflictDoNothing().run()
      if (!pinned) yield* tx.delete(CapabilityArtifactPinTable).where(pinKey(ref, context.sessionID)).run()
      yield* tx.update(CapabilityArtifactReferenceTable).set({ pinned }).where(referenceKey(ref, context.sessionID)).run()
    })).pipe(storageErrors)
  })

  const deleteReference = Effect.fn("CapabilityArtifacts.deleteReference")(function* (
    context: Tool.Context, supplied: Capability.ArtifactRef,
  ) {
    const ref = yield* requireRef(supplied)
    const permit = yield* authorize(context, "artifact.write", [resource(ref)])
    yield* policy.commit(permit, (tx) => Effect.gen(function* () {
      const found = yield* resolve(tx, context, ref)
      if (found.pinned) return yield* failure("reference_pinned", "Artifact reference must be unpinned before deletion")
      yield* tx.delete(CapabilityArtifactReferenceTable).where(referenceKey(ref, context.sessionID)).run()
    })).pipe(storageErrors)
  })

  /** Host-only GC. A linked revision keeps the entire immutable revision chain, including its CAS head. */
  const cleanup = Effect.fn("CapabilityArtifacts.cleanup")(function* () {
    yield* database.db.transaction((tx) => Effect.gen(function* () {
      const cutoff = Date.now() - scratchTTL
      const refs = yield* tx.select().from(CapabilityArtifactReferenceTable)
      const pins = yield* tx.select().from(CapabilityArtifactPinTable)
      const linked = new Set([...refs, ...pins].map((ref) => ref.artifact_id))
      const records = yield* tx.select().from(CapabilityArtifactTable)
      // No worktree disposal authority is installed yet; retain placed revisions and their bindings.
      const placed = new Set((yield* tx.select().from(ArtifactWorktreePlacementTable)).map((row) => `${row.artifact_id}:${row.revision}`))
      yield* Effect.forEach(records.filter((row) => row.placement === "global" && !placed.has(`${row.id}:${row.revision}`) && !linked.has(row.id) && row.time_created < cutoff),
        (row) => tx.delete(CapabilityArtifactTable).where(and(key(row), lt(CapabilityArtifactTable.time_created, cutoff))).run())
      const retained = new Set((yield* tx.select({ hash: CapabilityArtifactTable.hash }).from(CapabilityArtifactTable))
        .map((row) => row.hash))
      yield* blobs.cleanup(retained, cutoff)
    }), { behavior: "immediate" }).pipe(storageErrors,
      Effect.catchTag("PlatformError", () => Effect.fail(failure("artifact_io_failed", "Artifact cleanup failed"))))
  })

  return {
    publish: (context: Tool.Context, input: Input, requirements?: Requirements) => publish(context, input, requirements),
    update: (context: Tool.Context, ref: Capability.ArtifactRef, input: Input, requirements?: Requirements) =>
      update(context, ref, input, requirements),
    // Host-internal entry points used only by NativeDocuments after worker verification.
    publishNative: (context: Tool.Context, input: Input, requirements?: Requirements) => publish(context, input, requirements, true),
    updateNative: (context: Tool.Context, ref: Capability.ArtifactRef, input: Input, requirements?: Requirements) =>
      update(context, ref, input, requirements, true),
    read, describe, share, pin, deleteReference, cleanup,
  }
})

function storageErrors<A, E, R>(effect: Effect.Effect<A, E, R>) {
  // Mixed Causes retain their SQL Fail reasons, so their original E must also remain in the inferred error channel.
  return Effect.catchCauseIf(effect,
    (cause: Cause.Cause<E>) => cause.reasons.length > 0 && cause.reasons.every((reason) => reason._tag === "Fail" &&
      (reason.error instanceof SqlError || reason.error instanceof EffectDrizzleQueryError)),
    () => Effect.fail(failure("artifact_storage_failed", "Artifact storage transaction failed")),
  )
}

function denied() {
  return new Capability.Failure({ code: "target_denied", message: "Capability action is not authorized" })
}

function quotaFailure() {
  return new Capability.Failure({ code: "quota_exceeded", message: "Artifact byte budget exceeded" })
}

function resource(ref: Capability.ArtifactRef) {
  return `artifact:${ref.id}:${ref.revision}`
}

function key(ref: Capability.ArtifactRef) {
  return and(eq(CapabilityArtifactTable.id, ref.id), eq(CapabilityArtifactTable.revision, ref.revision))
}

function referenceKey(ref: Capability.ArtifactRef, sessionID: SessionID) {
  return and(eq(CapabilityArtifactReferenceTable.artifact_id, ref.id),
    eq(CapabilityArtifactReferenceTable.revision, ref.revision), eq(CapabilityArtifactReferenceTable.session_id, sessionID))
}

function pinKey(ref: Capability.ArtifactRef, sessionID: SessionID) {
  return and(eq(CapabilityArtifactPinTable.artifact_id, ref.id),
    eq(CapabilityArtifactPinTable.revision, ref.revision), eq(CapabilityArtifactPinTable.session_id, sessionID))
}

function databaseIdentity(db: Database.Interface["db"]) {
  const current = identities.get(db)
  if (current) return current
  const id = randomUUID()
  identities.set(db, id)
  return id
}

function samePlacement(left: Capability.Owner, right: Capability.Owner) {
  return left.projectID === right.projectID && left.location.directory === right.location.directory &&
    left.location.workspaceID === right.location.workspaceID
}

function requireRef(input: Capability.ArtifactRef) {
  const ref = Schema.decodeUnknownOption(Capability.ArtifactRef)(input)
  return Option.isSome(ref) ? Effect.succeed(ref.value) : Effect.fail(failure("invalid_input", "Artifact reference is invalid"))
}

function jsonBytes(value: Schema.Json) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength
}

function snapshot(input: Input, boundedBytes: number) {
  return Effect.try({
    try: () => {
      if (!(input.data instanceof Uint8Array) || !validMime(input.mime) || typeof input.kind !== "string" || !input.kind.trim() ||
        new TextEncoder().encode(input.kind).byteLength > 256 ||
        Option.isNone(Schema.decodeUnknownOption(Capability.Verification)(input.verification)))
        throw failure("invalid_input", "Artifact input is invalid")
      if (input.data.byteLength > boundedBytes) throw quotaFailure()
      // A JSON round trip captures immutable caller data. Non-finite numbers and cycles are rejected, not normalized.
      const metadata = JSON.stringify(input.metadata, (_, value: unknown) => {
        if (typeof value === "number" && !Number.isFinite(value)) throw failure("invalid_input", "Artifact metadata is invalid")
        if (value === undefined || typeof value === "bigint" || typeof value === "function" || typeof value === "symbol")
          throw failure("invalid_input", "Artifact metadata is invalid")
        return value
      })
      if (new TextEncoder().encode(metadata).byteLength > Math.min(boundedBytes, 64 * 1024)) throw quotaFailure()
      const decoded = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(metadata)
      if (Option.isNone(decoded)) throw failure("invalid_input", "Artifact metadata is invalid")
      const json = Schema.decodeUnknownOption(Schema.Json)(decoded.value)
      if (Option.isNone(json)) throw failure("invalid_input", "Artifact metadata is invalid")
      // Buffer.slice() aliases caller memory; the Uint8Array constructor always copies it.
      const data = new Uint8Array(input.data)
      if (!matchesMime(data, input.mime)) throw failure("invalid_input", "Artifact bytes do not match MIME")
      return { data, mime: input.mime, kind: input.kind, verification: input.verification, metadata: json.value }
    },
    catch: (error) => error instanceof Failure || error instanceof Capability.Failure
      ? error : failure("invalid_input", "Artifact input is invalid"),
  })
}
