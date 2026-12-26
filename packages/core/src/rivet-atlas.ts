export * as RivetAtlas from "./rivet-atlas"

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import type { MemoryRecord, RecordRef } from "@orchestra/atlas-boundary/native-memory"
import { Cause, Context, Effect, Layer, Option, Schema } from "effect"
import { SessionMessage } from "@orchestra/schema/session-message"
import { SessionEvent } from "@orchestra/schema/session-event"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { BoardAttemptTable, BoardBundleMemberTable, BoardBundleTable, BoardIssueTable, BoardNoteTable, BoardProjectTable } from "./board/sql"
import type { Database } from "./database/database"
import { makeGlobalNode } from "./effect/app-node"
import { EventTable } from "./event/sql"
import { Flag } from "./flag/flag"
import type { GitCli } from "./git-cli"
import type { Location } from "./location"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "./session/recovery.sql"
import { SessionInputTable, SessionMessageTable, SessionTable } from "./session/sql"

const Identifier = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}(?![\s\S])/))
const GrantSchema = Schema.Struct({
  projectId: Identifier,
  repo: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}(?![\s\S])/)),
  taskId: Identifier,
  attempt: Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER)),
  member: Identifier,
  sessionId: Schema.String.check(Schema.isPattern(/^ses[A-Za-z0-9_-]{1,125}(?![\s\S])/)),
})
export type Grant = typeof GrantSchema.Type

export const MAX_REFERENCES = 64
export const MAX_BYTES = 2 * 1024 * 1024
export const MAX_CHUNK_BYTES = 128 * 1024
export const MAX_METADATA_BYTES = 256 * 1024

/** A single exact host-controlled grant. Compact canonical JSON rejects duplicate keys before schema admission. */
export function parseGrant(raw: string | undefined): Grant | undefined {
  if (!raw || Buffer.byteLength(raw, "utf8") > 2048) return
  const parsed = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(raw)
  if (Option.isNone(parsed) || JSON.stringify(parsed.value) !== raw) return
  return Option.getOrUndefined(Schema.decodeUnknownOption(GrantSchema, { onExcessProperty: "error" })(parsed.value))
}

export const currentGrant = (): Grant | undefined => parseGrant(Flag.ORCHESTRA_RIVET_ATLAS_CONTEXT)

export function granted(grant: Grant): boolean {
  const found = currentGrant()
  return found !== undefined && found.projectId === grant.projectId && found.repo === grant.repo &&
    found.taskId === grant.taskId && found.attempt === grant.attempt && found.member === grant.member && found.sessionId === grant.sessionId
}

/** Marker in the existing private bundle record commit; not authority. A later settlement must re-prove the live grant. */
export const grantDigest = (grant: Grant): string => createHash("sha256").update(JSON.stringify([
  "rivet-atlas-context-v1", grant.projectId, grant.repo, grant.taskId, grant.attempt, grant.member, grant.sessionId,
])).digest("hex")

export type ProvenTool = { readonly messageID: string; readonly tool: SessionMessage.AssistantTool }
export type FileProof = { readonly path: string; readonly bytes: number; readonly gitSHA1: string; readonly gitSHA256: string }

export function validFiles(grant: Grant, files: readonly FileProof[]): boolean {
  const segment = (value: string) => encodeURIComponent(value).replaceAll(".", "%2E").replaceAll("*", "%2A")
  const log = `.atlas/members/${segment(grant.member)}/context/${segment(grant.sessionId)}.jsonl`
  const paths = new Set(files.map((file) => file.path))
  return files.length >= 2 && files.length <= MAX_REFERENCES + 1 && paths.size === files.length && paths.has(log) &&
    files.every((file) => Number.isSafeInteger(file.bytes) && file.bytes > 0 &&
      /^[0-9a-f]{40}(?![\s\S])/.test(file.gitSHA1) && /^[0-9a-f]{64}(?![\s\S])/.test(file.gitSHA256) &&
      (file.path === log ? file.bytes <= MAX_METADATA_BYTES :
        /^\.atlas\/blobs\/[0-9a-f]{2}\/[0-9a-f]{64}(?![\s\S])/.test(file.path) &&
        file.path.split("/")[2] === file.path.split("/")[3].slice(0, 2) && file.bytes <= MAX_CHUNK_BYTES)) &&
    files.filter((file) => file.path !== log).reduce((sum, file) => sum + file.bytes, 0) <= MAX_BYTES
}

/** Exact NUL-framed regular Git objects; no partial, duplicate, executable, symlink or unmerged entry qualifies. */
export function matchFileObjects(files: readonly FileProof[], text: string, kind: "index" | "tree"): boolean {
  if (!text.endsWith("\0")) return false
  const rows = text.slice(0, -1).split("\0")
  if (rows.length !== files.length) return false
  const byPath = new Map(files.map((file) => [file.path, file]))
  for (const row of rows) {
    const parsed = (kind === "index" ? /^100644 ([0-9a-f]{40}|[0-9a-f]{64}) 0\t([^\r\n]+)(?![\s\S])/ :
      /^100644 blob ([0-9a-f]{40}|[0-9a-f]{64})\t([^\r\n]+)(?![\s\S])/).exec(row)
    if (!parsed) return false
    const file = byPath.get(parsed[2])
    if (!file || parsed[1] !== (parsed[1].length === 40 ? file.gitSHA1 : file.gitSHA256)) return false
    byPath.delete(parsed[2])
  }
  return byPath.size === 0
}
export type ExportRequest = {
  readonly root: string
  readonly grant: Grant
  readonly location: Location.Ref
  readonly at: string
  readonly current: Effect.Effect<boolean>
  readonly source: (callID: string) => Effect.Effect<ProvenTool | undefined>
}
/** Safe host-local status only; never persist or render archive contents or paths. */
export const EXPORT_SKIP_REASONS = ["unsupported-platform", "authority-unavailable", "archive-empty",
  "archive-limit", "source-proof-mismatch", "archive-invalid"] as const
export type ExportSkipReason = typeof EXPORT_SKIP_REASONS[number]
export type ExportResult = { readonly status: "skipped"; readonly reason?: ExportSkipReason } |
  { readonly status: "exported"; readonly appended: number; readonly references: number; readonly bytes: number;
    readonly files: readonly FileProof[];
    /** Live, effectful host/DB/source-Location permission revalidation, never a reusable approval token. */
    readonly current: Effect.Effect<boolean> }
export class ExportError extends Schema.TaggedErrorClass<ExportError>()("RivetAtlasExportError", { reason: Schema.String }) {}
export type AuthorizationRequest = Pick<ExportRequest, "grant" | "location" | "current">
export interface Port {
  readonly authorize?: (request: AuthorizationRequest) => Effect.Effect<boolean>
  readonly export?: (request: ExportRequest) => Effect.Effect<ExportResult, ExportError>
}
export class Service extends Context.Service<Service, Port>()("@orchestra/core/RivetAtlas") {}
export const node = makeGlobalNode({ service: Service, layer: Layer.succeed(Service, {}), deps: [] })

/** Reject a switched owner/placement/model or protected workflow history, even after a return to the same snapshot. */
export const ownerStable = (db: Pick<Database.Interface["db"], "select">, sessionId: string): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    for (const type of [SessionEvent.Moved.type, SessionEvent.AgentSwitched.type, SessionEvent.ModelSwitched.type, MaestroEvent.Task.WorkflowBound.type]) {
      const changed = yield* db.select({ exists: sql<number>`1` }).from(EventTable).where(and(
        eq(EventTable.aggregate_id, sessionId), gte(EventTable.type, type), lt(EventTable.type, type + "/"),
      )).limit(1).get()
      if (changed) return false
    }
    return true
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))

/** A real directly admitted and promoted user input after the Board attached this session. Never relabel a previous
 * unrelated input or a synthetic message as the task. The caller separately binds the current Board attempt. */
export const inputCut = (db: Pick<Database.Interface["db"], "select">, sessionId: string, after: number): Effect.Effect<number | undefined> =>
  Effect.gen(function* () {
    const row = yield* db.select({ seq: SessionMessageTable.seq }).from(SessionInputTable)
      .innerJoin(SessionMessageTable, eq(SessionMessageTable.id, SessionInputTable.id))
      .where(and(sql`${SessionInputTable.session_id} = ${sessionId}`, sql`${SessionMessageTable.session_id} = ${sessionId}`,
        eq(SessionMessageTable.type, "user"), gte(SessionInputTable.time_created, after),
        gte(SessionMessageTable.time_created, after), eq(SessionInputTable.promoted_seq, SessionMessageTable.seq)))
      .orderBy(asc(SessionMessageTable.seq)).limit(1).get()
    return row && Number.isSafeInteger(row.seq) && row.seq >= 0 ? row.seq : undefined
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))

/** A committed attempt log alone is not host authorization. The current canonical board must still bind this landed
 * session, exact task, seat and linked repository, and no other attempt may claim this session. The caller separately
 * verifies actual checkpoint, current native agent/permissions, and archived bytes. */
export type OriginBinding = { readonly head: string; readonly label: string }
const originHead = (db: Database.Interface["db"], grant: Grant): Effect.Effect<OriginBinding | undefined> =>
  db.transaction((tx) => Effect.gen(function* () {
    if (!granted(grant)) return
    const rows = yield* tx.select({
      projectId: BoardProjectTable.repo_project_id, repo: BoardProjectTable.github_repo, key: BoardProjectTable.key,
      boardId: BoardProjectTable.id, issueId: BoardIssueTable.id, attemptCreated: BoardAttemptTable.time_created,
      number: BoardIssueTable.number, stage: BoardIssueTable.stage, issueSeat: BoardIssueTable.seat, attempts: BoardIssueTable.attempts,
      issueSession: BoardIssueTable.session_id, issueBranch: BoardIssueTable.branch, issuePR: BoardIssueTable.pr_number,
      attempt: BoardAttemptTable.n, outcome: BoardAttemptTable.outcome, member: BoardAttemptTable.seat,
      sessionId: BoardAttemptTable.session_id, branch: BoardAttemptTable.branch, pr: BoardAttemptTable.pr_number,
      worktree: BoardAttemptTable.worktree, sourceProject: SessionTable.project_id, sourceSeat: SessionTable.agent,
      directory: SessionTable.directory, parent: SessionTable.parent_id, revert: SessionTable.revert,
      scope: sql<string | null>`json_type(${SessionTable.metadata}, '$.scope')`,
      hosted: sql<number>`case when json_type(${SessionTable.metadata}, '$.claudeCode') is not null
        or json_type(${SessionTable.metadata}, '$.gemini') is not null
        or json_type(${SessionTable.metadata}, '$.zcode') is not null then 1 else 0 end`,
    }).from(BoardAttemptTable)
      .innerJoin(BoardIssueTable, eq(BoardIssueTable.id, BoardAttemptTable.issue_id))
      .innerJoin(BoardProjectTable, eq(BoardProjectTable.id, BoardIssueTable.project_id))
      .innerJoin(SessionTable, sql`${SessionTable.id} = ${BoardAttemptTable.session_id}`)
      .where(eq(BoardAttemptTable.session_id, grant.sessionId)).limit(2).all()
    if (rows.length !== 1) return
    const row = rows[0]
    if (row.projectId !== grant.projectId || row.repo !== grant.repo || `${row.key}-${row.number}` !== grant.taskId ||
      row.stage !== "shipped" || row.outcome !== "merged" || row.attempt !== grant.attempt || row.attempts !== grant.attempt ||
      row.member !== grant.member || row.issueSeat !== grant.member || row.sourceSeat !== grant.member ||
      row.sessionId !== grant.sessionId || row.issueSession !== grant.sessionId || row.sourceProject !== grant.projectId ||
      !row.worktree || row.worktree !== row.directory || !row.branch || row.branch !== row.issueBranch ||
      !row.pr || row.pr !== row.issuePR || row.parent !== null || row.revert !== null || row.scope !== null || row.hosted !== 0 ||
      !Number.isSafeInteger(row.attemptCreated) || row.attemptCreated < 0) return
    const current = yield* tx.select({ n: BoardAttemptTable.n, session: BoardAttemptTable.session_id, seat: BoardAttemptTable.seat })
      .from(BoardAttemptTable).where(eq(BoardAttemptTable.issue_id, row.issueId)).orderBy(desc(BoardAttemptTable.n)).limit(1).get()
    const claims = yield* tx.select({ id: BoardIssueTable.id }).from(BoardIssueTable)
      .where(eq(BoardIssueTable.session_id, grant.sessionId)).limit(2).all()
    const otherNote = yield* tx.select({ id: BoardNoteTable.id }).from(BoardNoteTable)
      .where(and(eq(BoardNoteTable.session_id, grant.sessionId), or(ne(BoardNoteTable.issue_id, row.issueId),
        and(isNotNull(BoardNoteTable.attempt), ne(BoardNoteTable.attempt, grant.attempt))))).limit(1).get()
    if (!current || current.n !== grant.attempt || current.session !== grant.sessionId || current.seat !== grant.member ||
      claims.length !== 1 || claims[0].id !== row.issueId || otherNote) return
    // No live or unresolved execution, pending direct input, or continuation may reopen this origin while it is being read.
    const open = yield* tx.select({ id: SessionExecutionAttemptTable.id }).from(SessionExecutionAttemptTable)
      .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`,
        ne(SessionExecutionAttemptTable.phase, "settled"))).limit(1).get()
    const pending = yield* tx.select({ id: SessionInputTable.id }).from(SessionInputTable)
      .where(and(sql`${SessionInputTable.session_id} = ${grant.sessionId}`, isNull(SessionInputTable.promoted_seq))).limit(1).get()
    const state = yield* tx.select({ attemptId: SessionExecutionStateTable.attempt_id, next: SessionExecutionStateTable.next_step,
      terminal: SessionExecutionStateTable.next_terminal, review: SessionExecutionStateTable.review_attempt_id }).from(SessionExecutionStateTable)
      .where(sql`${SessionExecutionStateTable.session_id} = ${grant.sessionId}`).get()
    if (open || pending || !state?.attemptId || state.next !== null || state.terminal || state.review !== null) return
    const last = yield* tx.select({ phase: SessionExecutionAttemptTable.phase, reason: SessionExecutionAttemptTable.reason,
      finished: SessionExecutionAttemptTable.finished_at, terminal: SessionExecutionAttemptTable.terminal,
      resolution: SessionExecutionAttemptTable.resolution }).from(SessionExecutionAttemptTable)
      .where(and(eq(SessionExecutionAttemptTable.id, state.attemptId),
        sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`)).get()
    if (!last || last.phase !== "settled" || last.reason !== null || last.resolution !== null || last.terminal ||
      last.finished === null || !Number.isSafeInteger(last.finished) || last.finished < row.attemptCreated ||
      last.finished > 8_640_000_000_000_000 || (yield* inputCut(tx, grant.sessionId, row.attemptCreated)) === undefined) return
    const unsafe = yield* tx.select({ id: SessionExecutionToolTable.call_id }).from(SessionExecutionToolTable)
      .innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
      .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`, or(eq(SessionExecutionToolTable.outcome, "unknown"),
        ne(SessionExecutionToolTable.executor, "orchestra"), eq(SessionExecutionToolTable.source, "operator")))).limit(1).get()
    if (unsafe) return
    // A generic terminal stage receipt also covers manual PR movement. The only new Rivet export is a bundle record;
    // require its actual accepted membership, not a superficially similar shipped status.
    const landed = yield* tx.select({ head: BoardBundleMemberTable.head_sha, bundleHead: BoardBundleTable.head_sha,
      bundleNumber: BoardBundleTable.n, recorded: BoardBundleMemberTable.time_created }).from(BoardBundleMemberTable)
      .innerJoin(BoardBundleTable, eq(BoardBundleTable.id, BoardBundleMemberTable.bundle_id))
      .where(and(eq(BoardBundleMemberTable.issue_id, row.issueId), eq(BoardBundleTable.project_id, row.boardId),
        eq(BoardBundleTable.status, "merged"), gte(BoardBundleMemberTable.time_created, row.attemptCreated))).limit(2).all()
    if (landed.length !== 1 || !Number.isSafeInteger(landed[0].recorded) || last.finished > landed[0].recorded || !/^[0-9a-f]{40}(?![\s\S])/.test(landed[0].head) ||
      !/^[0-9a-f]{40}(?![\s\S])/.test(landed[0].bundleHead)) return
    return (yield* ownerStable(tx, grant.sessionId)) && granted(grant) ?
      { head: landed[0].bundleHead, label: `${row.key}-B${landed[0].bundleNumber}` } : undefined
  })).pipe(Effect.map((head) => granted(grant) ? head : undefined),
    Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))

export const originCurrent = (db: Database.Interface["db"], grant: Grant, expected?: OriginBinding): Effect.Effect<boolean> =>
  originHead(db, grant).pipe(Effect.map((found) => found !== undefined &&
    (expected === undefined || (found.head === expected.head && found.label === expected.label)) && granted(grant)))

/** The exact selected native receipt and parsed canonical direct-task record. Never persisted or accepted from a model. */
export type CheckpointWitness = { readonly ref: RecordRef; readonly record: MemoryRecord }
const fatalUTF8 = (bytes: Buffer) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)

/** Local immutable-object proof only; this helper cannot establish Board or current Session authority. */
export const verifyMarkedCheckpointFiles = (git: Pick<GitCli.Interface, "run">, root: string,
  origin: { readonly head: string; readonly label: string }, grant: Grant, files: readonly FileProof[],
  checkpoint: CheckpointWitness): Effect.Effect<boolean> => Effect.gen(function* () {
  if (!granted(grant) || !validFiles(grant, files) || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/.test(origin.head)) return false
  const { MAX_NATIVE_TASK_LOG_BYTES, nativeTaskShardPath, parseNativeTaskFold } =
    yield* Effect.promise(() => import("@orchestra/atlas-boundary/native-memory"))
  if (!granted(grant)) return false
  const path = nativeTaskShardPath(grant.member, grant.taskId)
  if (!path || checkpoint.record.owner !== grant.member || checkpoint.record.kind !== "task") return false
  const options = { cwd: root, env: { GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" }, maxOutputBytes: 64 * 1024, timeout: "10 seconds" as const }
  const marker = yield* git.run(["show", "--no-show-signature", "-s", "--format=%P%n%B", origin.head], options)
  if (marker.exitCode !== 0 || marker.truncated) return false
  const lines = fatalUTF8(marker.stdout).replace(/\n+$/, "").split("\n")
  if (lines.length !== 4 || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/.test(lines[0]) || lines[0].length !== origin.head.length ||
    lines[1] !== `chore(queue): record ${origin.label}` || lines[2] !== "" ||
    lines[3] !== `Rivet-Atlas-Context: v1:${grantDigest(grant)}` || !granted(grant)) return false
  // One exact marked head supplies both the current context file proofs and the selected checkpoint shard.
  const tree = yield* git.run(["--literal-pathspecs", "ls-tree", "-z", origin.head, "--", ...files.map((file) => file.path), path], options)
  if (tree.exitCode !== 0 || tree.truncated) return false
  const text = fatalUTF8(tree.stdout)
  if (!text.endsWith("\0")) return false
  const rows = text.slice(0, -1).split("\0")
  if (rows.length !== files.length + 1) return false
  const selected = rows.filter((row) => row.endsWith("\t" + path))
  const parsed = selected.length === 1 ? /^100644 blob ([0-9a-f]{40}|[0-9a-f]{64})\t([^\r\n]+)(?![\s\S])/.exec(selected[0]) : null
  if (!parsed || parsed[2] !== path || !matchFileObjects(files, rows.filter((row) => row !== selected[0]).join("\0") + "\0", "tree"))
    return false
  const oid = parsed[1]
  const size = yield* git.run(["cat-file", "-s", oid], { ...options, maxOutputBytes: 64 })
  if (size.exitCode !== 0 || size.truncated || !granted(grant)) return false
  const sizeText = fatalUTF8(size.stdout)
  if (!/^[1-9][0-9]{0,6}\n(?![\s\S])/.test(sizeText)) return false
  const bytes = Number(sizeText.trim())
  if (!Number.isSafeInteger(bytes) || bytes > MAX_NATIVE_TASK_LOG_BYTES) return false
  const blob = yield* git.run(["cat-file", "blob", oid], { ...options, maxOutputBytes: MAX_NATIVE_TASK_LOG_BYTES })
  if (blob.exitCode !== 0 || blob.truncated || blob.stdout.length !== bytes || !granted(grant)) return false
  if (createHash(oid.length === 40 ? "sha1" : "sha256").update(`blob ${bytes}\0`).update(blob.stdout).digest("hex") !== oid) return false
  const landed = parseNativeTaskFold(fatalUTF8(blob.stdout), grant.member, grant.taskId, checkpoint.ref)
  return landed.ok && isDeepStrictEqual(landed.record, checkpoint.record) && granted(grant)
}).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))

/** Match current retained bytes and receipt-selected checkpoint to the actual marked immutable Board bundle,
 * not merely a self-consistent working tree. Local Git only; re-prove the actual current Board membership. */
export const verifyLandedFiles = (db: Database.Interface["db"], git: Pick<GitCli.Interface, "run">, root: string,
  grant: Grant, files: readonly FileProof[], checkpoint: CheckpointWitness): Effect.Effect<OriginBinding | undefined> => Effect.gen(function* () {
  if (!granted(grant) || !validFiles(grant, files)) return
  const origin = yield* originHead(db, grant)
  if (!origin || !(yield* verifyMarkedCheckpointFiles(git, root, origin, grant, files, checkpoint))) return
  return (yield* originCurrent(db, grant, origin)) ? Object.freeze(origin) : undefined
}).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))

/** A structured receipt in message text alone cannot certify a native checkpoint. Require the exact same persisted
 * successful runtime journal call, and its canonical assistant message in the granted source session. */
export const checkpointCurrent = (db: Database.Interface["db"], grant: Grant, messageId: string, callId: string): Effect.Effect<boolean> =>
  db.transaction((tx) => Effect.gen(function* () {
    if (!granted(grant)) return false
    const attached = yield* tx.select({ created: BoardAttemptTable.time_created, attempt: BoardAttemptTable.n, seat: BoardAttemptTable.seat })
      .from(BoardAttemptTable).where(eq(BoardAttemptTable.session_id, grant.sessionId)).limit(2).all()
    if (attached.length !== 1 || attached[0].attempt !== grant.attempt || attached[0].seat !== grant.member) return false
    const cut = yield* inputCut(tx, grant.sessionId, attached[0].created)
    if (cut === undefined) return false
    const rows = yield* tx.select({ name: SessionExecutionToolTable.name, executor: SessionExecutionToolTable.executor,
      outcome: SessionExecutionToolTable.outcome, source: SessionExecutionToolTable.source,
      message: SessionExecutionToolTable.assistant_message_id, phase: SessionExecutionAttemptTable.phase,
      started: SessionExecutionAttemptTable.started_at })
      .from(SessionExecutionToolTable)
      .innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
      .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`, eq(SessionExecutionToolTable.call_id, callId)))
      .limit(2).all()
    if (rows.length !== 1 || rows[0].name !== "atlas_memory_emit" || rows[0].executor !== "orchestra" ||
      rows[0].outcome !== "succeeded" || rows[0].source !== "runtime" || rows[0].message !== messageId ||
      rows[0].phase !== "settled" || rows[0].started < attached[0].created) return false
    const message = yield* tx.select({ id: SessionMessageTable.id }).from(SessionMessageTable)
      .where(and(sql`${SessionMessageTable.id} = ${messageId}`, sql`${SessionMessageTable.session_id} = ${grant.sessionId}`,
        eq(SessionMessageTable.type, "assistant"), gte(SessionMessageTable.seq, cut + 1),
        gte(SessionMessageTable.time_created, attached[0].created))).get()
    return message !== undefined && granted(grant)
  })).pipe(Effect.map((current) => current && granted(grant)),
    Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))

export type OriginHistory = { readonly headers: readonly { readonly id: string; readonly type: SessionMessage.Type }[];
  readonly checkpoints: readonly SessionMessage.Assistant[] }

/** Bound only the granted attempt's eligible source headers and actual successful checkpoint messages. Query sizes
 * before decoding all selected canonical rows, inside one short read transaction. Never load ordinary transcript bodies. */
export const checkpointHistory = (db: Database.Interface["db"], grant: Grant): Effect.Effect<OriginHistory | undefined> =>
  db.transaction((tx) => Effect.gen(function* () {
    if (!granted(grant)) return
    const attached = yield* tx.select({ created: BoardAttemptTable.time_created, attempt: BoardAttemptTable.n, seat: BoardAttemptTable.seat })
      .from(BoardAttemptTable).where(eq(BoardAttemptTable.session_id, grant.sessionId)).limit(2).all()
    if (attached.length !== 1 || attached[0].attempt !== grant.attempt || attached[0].seat !== grant.member) return
    const cut = yield* inputCut(tx, grant.sessionId, attached[0].created)
    if (cut === undefined) return
    const headers = yield* tx.select({ id: SessionMessageTable.id, type: SessionMessageTable.type })
      .from(SessionMessageTable).where(and(sql`${SessionMessageTable.session_id} = ${grant.sessionId}`, gte(SessionMessageTable.seq, cut),
        gte(SessionMessageTable.time_created, attached[0].created))).orderBy(asc(SessionMessageTable.seq)).limit(1001).all()
    if (headers.length > 1000 || !headers.length) return
    const journal = yield* tx.select({ id: SessionExecutionToolTable.assistant_message_id })
      .from(SessionExecutionToolTable).innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
      .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`, gte(SessionExecutionAttemptTable.started_at, attached[0].created),
        eq(SessionExecutionAttemptTable.phase, "settled"), eq(SessionExecutionToolTable.executor, "orchestra"),
        eq(SessionExecutionToolTable.source, "runtime"), eq(SessionExecutionToolTable.outcome, "succeeded"),
        eq(SessionExecutionToolTable.name, "atlas_memory_emit"))).limit(MAX_REFERENCES + 1).all()
    if (!journal.length || journal.length > MAX_REFERENCES || journal.some((row) => row.id === null)) return
    const ids = [...new Set(journal.flatMap((row) => row.id === null ? [] : [row.id]))]
    const sizes = yield* tx.select({ id: SessionMessageTable.id, bytes: sql<number>`length(cast(${SessionMessageTable.data} as blob))` })
      .from(SessionMessageTable).where(and(inArray(SessionMessageTable.id, ids),
        sql`${SessionMessageTable.session_id} = ${grant.sessionId}`, eq(SessionMessageTable.type, "assistant"),
        gte(SessionMessageTable.seq, cut), gte(SessionMessageTable.time_created, attached[0].created))).all()
    if (sizes.length !== ids.length || sizes.some((row) => !Number.isSafeInteger(row.bytes) || row.bytes <= 0 || row.bytes > MAX_METADATA_BYTES) ||
      sizes.reduce((total, row) => total + row.bytes, 0) > MAX_BYTES) return
    const rows = yield* tx.select({ id: SessionMessageTable.id, data: SessionMessageTable.data }).from(SessionMessageTable)
      .where(and(inArray(SessionMessageTable.id, ids), sql`${SessionMessageTable.session_id} = ${grant.sessionId}`,
        eq(SessionMessageTable.type, "assistant"))).orderBy(asc(SessionMessageTable.seq)).all()
    const decoded = rows.map((row) => Schema.decodeUnknownOption(SessionMessage.Assistant)({ ...row.data, id: row.id, type: "assistant" }))
    const checkpoints = decoded.flatMap((row) => Option.isSome(row) ? [row.value] : [])
    if (checkpoints.length !== ids.length || !granted(grant)) return
    return { headers, checkpoints }
  })).pipe(Effect.map((history) => granted(grant) ? history : undefined),
    Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))
