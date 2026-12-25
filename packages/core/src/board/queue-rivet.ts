/** The Board owns admission to the one existing detached bundle record commit.
 * This module has no archive implementation, provider, network or model path. */
import { and, desc, eq, gte, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm"
import path from "node:path"
import { Cause, DateTime, Effect, Option, Schema } from "effect"
import { SessionMessage } from "@orchestra/schema/session-message"
import { SessionEvent } from "@orchestra/schema/session-event"
import { EventTable } from "../event/sql"
import { Location } from "../location"
import { Logging } from "../observability/logging"
import { ProjectTable } from "../project/sql"
import { RivetAtlas } from "../rivet-atlas"
import { AbsolutePath } from "../schema"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "../session/recovery.sql"
import { SessionInputTable, SessionMessageTable, SessionTable } from "../session/sql"
import { BoardAttemptTable, BoardBundleMemberTable, BoardBundleTable, BoardIssueTable, BoardNoteTable, BoardProjectTable, BoardQueueTable } from "./sql"
import type { Context } from "./queue-shared"
import type { IssueRow, ProjectRow, Tx } from "./shared"

export type Member = {
  readonly issue: IssueRow
  readonly head: string
  readonly queuedAt: number
  readonly attempt?: Pick<typeof BoardAttemptTable.$inferSelect,
    "issue_id" | "n" | "seat" | "session_id" | "branch" | "pr_number" | "worktree" | "time_created" | "time_updated">
}
type Binding = {
  readonly location: Location.Ref
  readonly associated: number
  readonly inputCut: number
  readonly settled: string
  readonly started: number
  readonly dispatched: number | null
  readonly step: number
  readonly finished: number
  readonly permission: string | null
  readonly permissionRevision: string | undefined
  readonly sessionUpdated: number
}
const SHA = /^[0-9a-f]{40}(?![\s\S])/

const binding = Effect.fnUntraced(function* (
  tx: Tx, project: ProjectRow, directory: string, member: Member, grant: RivetAtlas.Grant,
) {
  if (!RivetAtlas.granted(grant) || project.repo_project_id !== grant.projectId || project.github_repo !== grant.repo ||
      `${project.key}-${member.issue.number}` !== grant.taskId || !SHA.test(member.head) || !member.attempt ||
      member.issue.project_id !== project.id || member.issue.stage !== "queue" ||
      member.issue.attempts !== grant.attempt || member.issue.session_id !== grant.sessionId ||
      member.issue.seat !== grant.member || member.attempt.issue_id !== member.issue.id ||
      member.attempt.n !== grant.attempt || member.attempt.seat !== grant.member ||
      member.attempt.session_id !== grant.sessionId || member.attempt.branch !== member.issue.branch ||
      member.attempt.pr_number !== member.issue.pr_number) return
  const rows = yield* tx.select({
    board: BoardProjectTable.id, repo: BoardProjectTable.github_repo, project: BoardProjectTable.repo_project_id,
    key: BoardProjectTable.key, projectWorktree: ProjectTable.worktree,
    issue: BoardIssueTable.id, number: BoardIssueTable.number, stage: BoardIssueTable.stage,
    attempts: BoardIssueTable.attempts, issueSession: BoardIssueTable.session_id, issueSeat: BoardIssueTable.seat,
    issueBranch: BoardIssueTable.branch, issuePR: BoardIssueTable.pr_number, issueRevision: BoardIssueTable.ci_pr_revision,
    paused: BoardIssueTable.paused, hold: BoardIssueTable.hold_before_merge,
    queueProject: BoardQueueTable.project_id, head: BoardQueueTable.head_sha, queueHold: BoardQueueTable.hold, queuedAt: BoardQueueTable.queued_at,
    attempt: BoardAttemptTable.n, sessionId: BoardAttemptTable.session_id, seat: BoardAttemptTable.seat,
    branch: BoardAttemptTable.branch, pr: BoardAttemptTable.pr_number, worktree: BoardAttemptTable.worktree,
    outcome: BoardAttemptTable.outcome, conflict: BoardAttemptTable.conflict_base,
    sourceProject: SessionTable.project_id, sourceSeat: SessionTable.agent, directory: SessionTable.directory,
    workspace: SessionTable.workspace_id, parent: SessionTable.parent_id, revert: SessionTable.revert,
    scope: sql<string | null>`json_type(${SessionTable.metadata}, '$.scope')`,
    hosted: sql<number>`case when json_type(${SessionTable.metadata}, '$.claudeCode') is not null
      or json_type(${SessionTable.metadata}, '$.gemini') is not null
      or json_type(${SessionTable.metadata}, '$.zcode') is not null then 1 else 0 end`,
    attemptCreated: BoardAttemptTable.time_created, attemptUpdated: BoardAttemptTable.time_updated,
    permissionSize: sql<number | null>`length(cast(${SessionTable.permission} as blob))`,
    permission: sql<string | null>`case when length(cast(${SessionTable.permission} as blob))
      <= ${RivetAtlas.MAX_METADATA_BYTES} then cast(${SessionTable.permission} as text) else null end`,
    sessionUpdated: SessionTable.time_updated,
  }).from(BoardAttemptTable)
    .innerJoin(BoardIssueTable, eq(BoardIssueTable.id, BoardAttemptTable.issue_id))
    .innerJoin(BoardProjectTable, eq(BoardProjectTable.id, BoardIssueTable.project_id))
    .innerJoin(ProjectTable, eq(ProjectTable.id, BoardProjectTable.repo_project_id))
    .innerJoin(BoardQueueTable, eq(BoardQueueTable.issue_id, BoardIssueTable.id))
    .innerJoin(SessionTable, sql`${SessionTable.id} = ${BoardAttemptTable.session_id}`)
    .where(eq(BoardAttemptTable.session_id, grant.sessionId)).limit(2).all()
  if (rows.length !== 1) return
  const row = rows[0]
  if (row.board !== project.id || row.issue !== member.issue.id || row.project !== grant.projectId ||
      row.repo !== grant.repo || row.key !== project.key || row.projectWorktree !== directory ||
      `${row.key}-${row.number}` !== grant.taskId || row.stage !== "queue" || row.paused || row.hold ||
      row.queueHold === "held" || row.queueProject !== project.id || row.head !== member.head ||
      row.queuedAt !== member.queuedAt || row.issueRevision !== member.issue.ci_pr_revision ||
      row.issueBranch !== member.issue.branch || row.issuePR !== member.issue.pr_number ||
      row.attemptCreated !== member.attempt.time_created || row.attemptUpdated !== member.attempt.time_updated ||
      row.worktree !== member.attempt.worktree || row.branch !== member.attempt.branch || row.pr !== member.attempt.pr_number ||
      row.attempts !== grant.attempt || row.attempt !== grant.attempt || row.outcome !== null || row.conflict !== null ||
      row.issueSession !== grant.sessionId || row.sessionId !== grant.sessionId ||
      row.issueSeat !== grant.member || row.seat !== grant.member || row.sourceSeat !== grant.member ||
      row.sourceProject !== grant.projectId || !row.worktree || row.directory !== row.worktree ||
      row.parent !== null || row.revert !== null || row.scope !== null || row.hosted !== 0 ||
      !row.branch || row.branch !== row.issueBranch || !row.pr || row.pr !== row.issuePR ||
      !Number.isSafeInteger(row.attemptCreated) || row.attemptCreated < 0 || !Number.isSafeInteger(row.sessionUpdated) ||
      (row.permissionSize === null ? row.permission !== null :
        !Number.isSafeInteger(row.permissionSize) || row.permissionSize < 0 || row.permissionSize > RivetAtlas.MAX_METADATA_BYTES ||
        typeof row.permission !== "string" || Buffer.byteLength(row.permission, "utf8") !== row.permissionSize)) return

  // Permission rule changes are durable events. Exact bounded bytes also
  // detect direct row edits; the latest header fences same-bytes A→B→A edits.
  const permissionType = SessionEvent.PermissionChanged.type
  const permissionRevision = yield* tx.select({ seq: EventTable.seq, id: EventTable.id }).from(EventTable)
    .where(and(eq(EventTable.aggregate_id, grant.sessionId), gte(EventTable.type, permissionType),
      lt(EventTable.type, permissionType + "/"))).orderBy(desc(EventTable.seq)).limit(1).get()

  // An inner join alone could hide another claim if its owner has no live queue
  // row. Count ALL direct attempts and cards before accepting the selected one.
  const claims = yield* tx.select({ issue: BoardAttemptTable.issue_id, n: BoardAttemptTable.n })
    .from(BoardAttemptTable).where(eq(BoardAttemptTable.session_id, grant.sessionId)).limit(2).all()
  const cards = yield* tx.select({ id: BoardIssueTable.id }).from(BoardIssueTable)
    .where(eq(BoardIssueTable.session_id, grant.sessionId)).limit(2).all()
  // Notes can also attribute a Session to a Board card/attempt. Read only
  // a conflicting row's identity, never its body; an unbound note on this
  // exact card does not create a competing attempt.
  const noteClaim = yield* tx.select({ id: BoardNoteTable.id }).from(BoardNoteTable)
    .where(and(eq(BoardNoteTable.session_id, grant.sessionId), or(ne(BoardNoteTable.issue_id, member.issue.id),
      and(isNotNull(BoardNoteTable.attempt), ne(BoardNoteTable.attempt, grant.attempt))))).limit(1).get()
  const latest = yield* tx.select({ n: BoardAttemptTable.n, session: BoardAttemptTable.session_id, seat: BoardAttemptTable.seat })
    .from(BoardAttemptTable).where(eq(BoardAttemptTable.issue_id, member.issue.id)).orderBy(desc(BoardAttemptTable.n)).limit(1).get()
  if (claims.length !== 1 || claims[0].issue !== member.issue.id || claims[0].n !== grant.attempt ||
      cards.length !== 1 || cards[0].id !== member.issue.id || noteClaim || !latest || latest.n !== grant.attempt ||
      latest.session !== grant.sessionId || latest.seat !== grant.member) return

  const unsettled = yield* tx.select({ id: SessionExecutionAttemptTable.id }).from(SessionExecutionAttemptTable)
    .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`,
      ne(SessionExecutionAttemptTable.phase, "settled"))).limit(1).get()
  const pending = yield* tx.select({ id: SessionInputTable.id }).from(SessionInputTable)
    .where(and(sql`${SessionInputTable.session_id} = ${grant.sessionId}`, isNull(SessionInputTable.promoted_seq))).limit(1).get()
  const state = yield* tx.select({ attemptId: SessionExecutionStateTable.attempt_id, next: SessionExecutionStateTable.next_step,
    terminal: SessionExecutionStateTable.next_terminal, review: SessionExecutionStateTable.review_attempt_id })
    .from(SessionExecutionStateTable).where(sql`${SessionExecutionStateTable.session_id} = ${grant.sessionId}`).get()
  if (unsettled || pending || !state?.attemptId || state.next !== null || state.terminal || state.review !== null) return
  const settled = yield* tx.select({ phase: SessionExecutionAttemptTable.phase, reason: SessionExecutionAttemptTable.reason,
    finished: SessionExecutionAttemptTable.finished_at, terminal: SessionExecutionAttemptTable.terminal,
    started: SessionExecutionAttemptTable.started_at, dispatched: SessionExecutionAttemptTable.dispatched_at,
    step: SessionExecutionAttemptTable.step, resolution: SessionExecutionAttemptTable.resolution })
    .from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.id, state.attemptId),
      sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`)).get()
  if (!settled || settled.phase !== "settled" || settled.reason !== null || settled.resolution !== null || settled.terminal ||
      settled.finished === null || !Number.isSafeInteger(settled.finished) || settled.finished < row.attemptCreated ||
      settled.finished > 8_640_000_000_000_000) return
  const unsafe = yield* tx.select({ call: SessionExecutionToolTable.call_id }).from(SessionExecutionToolTable)
    .innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
    .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`, or(
      eq(SessionExecutionToolTable.outcome, "unknown"), ne(SessionExecutionToolTable.executor, "orchestra"),
      eq(SessionExecutionToolTable.source, "operator"),
    ))).limit(1).get()
  if (unsafe || !(yield* RivetAtlas.ownerStable(tx, grant.sessionId)) || !RivetAtlas.granted(grant)) return
  const inputCut = yield* RivetAtlas.inputCut(tx, grant.sessionId, row.attemptCreated)
  if (inputCut === undefined || !Number.isSafeInteger(inputCut) || inputCut < 0 || !RivetAtlas.granted(grant)) return
  if (!path.isAbsolute(row.directory)) return
  return { location: Location.Ref.make({ directory: AbsolutePath.make(row.directory), ...(row.workspace ? { workspaceID: row.workspace } : {}) }),
    associated: row.attemptCreated, inputCut, settled: state.attemptId, started: settled.started, dispatched: settled.dispatched,
    step: settled.step, finished: settled.finished, permission: row.permission, sessionUpdated: row.sessionUpdated,
    permissionRevision: permissionRevision ? `${permissionRevision.seq}:${permissionRevision.id}` : undefined } satisfies Binding
})

function same(left: Binding | undefined, right: Binding) {
  return left !== undefined && left.associated === right.associated && left.inputCut === right.inputCut && left.settled === right.settled &&
    left.started === right.started && left.dispatched === right.dispatched && left.step === right.step &&
    left.finished === right.finished && left.permission === right.permission &&
    left.permissionRevision === right.permissionRevision && left.sessionUpdated === right.sessionUpdated &&
    left.location.directory === right.location.directory && left.location.workspaceID === right.location.workspaceID
}

const source = Effect.fnUntraced(function* (tx: Tx, grant: RivetAtlas.Grant, callID: string, binding: Binding) {
  // Select by the owner and call identity FIRST; filtering successes in SQL
  // could hide a second failed/foreign-executor row with the same call ID.
  const rows = yield* tx.select({ name: SessionExecutionToolTable.name, executor: SessionExecutionToolTable.executor,
    outcome: SessionExecutionToolTable.outcome, source: SessionExecutionToolTable.source,
    messageID: SessionExecutionToolTable.assistant_message_id, phase: SessionExecutionAttemptTable.phase,
    reason: SessionExecutionAttemptTable.reason, started: SessionExecutionAttemptTable.started_at, finished: SessionExecutionAttemptTable.finished_at })
    .from(SessionExecutionToolTable)
    .innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
    .where(and(sql`${SessionExecutionAttemptTable.session_id} = ${grant.sessionId}`, eq(SessionExecutionToolTable.call_id, callID)))
    .limit(2).all()
  if (rows.length !== 1) return
  const actual = rows[0]
  if (actual.phase !== "settled" || actual.reason !== null || actual.finished === null ||
      !Number.isSafeInteger(actual.started) || !Number.isSafeInteger(actual.finished) ||
      actual.started < binding.associated || actual.finished < actual.started || actual.finished > binding.finished ||
      actual.executor !== "orchestra" || actual.outcome !== "succeeded" || actual.source !== "runtime" ||
      !actual.messageID || Buffer.byteLength(actual.messageID, "utf8") > 256) return
  const data = yield* tx.select({ seq: SessionMessageTable.seq, created: SessionMessageTable.time_created, body: sql<string | null>`case when length(cast(${SessionMessageTable.data} as blob))
    <= ${RivetAtlas.MAX_METADATA_BYTES} then cast(${SessionMessageTable.data} as text) else null end` })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.id, actual.messageID), sql`${SessionMessageTable.session_id} = ${grant.sessionId}`,
      eq(SessionMessageTable.type, "assistant"))).limit(1).get()
  if (!data || typeof data.body !== "string" || Buffer.byteLength(data.body, "utf8") > RivetAtlas.MAX_METADATA_BYTES ||
      !Number.isSafeInteger(data.seq) || !Number.isSafeInteger(data.created) || data.created < binding.associated) return

  // The shared bounded inputCut proved a committed direct user input
  // admitted/promoted after this exact Board attempt. Never export an older
  // assistant result, even if the same Session contains the matching call.
  if (data.seq <= binding.inputCut) return

  const message = Schema.decodeUnknownOption(SessionMessage.Assistant)({
    ...JSON.parse(data.body), id: actual.messageID, type: "assistant",
  }, { onExcessProperty: "error" })
  if (Option.isNone(message) || message.value.agent !== grant.member ||
      DateTime.toEpochMillis(message.value.time.created) < binding.associated) return
  const parts = message.value.content.filter((part) => part.id === callID)
  if (parts.length !== 1) return
  const tool = parts[0]
  if (tool.type !== "tool" || tool.name !== actual.name || tool.provider?.executed === true || tool.state.status !== "completed") return
  return { messageID: actual.messageID, tool } satisfies RivetAtlas.ProvenTool
})

const unavailable = <A>(effect: Effect.Effect<A>) =>
  effect.pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))

/** Proofs and explicit private publication must use actual local Git objects,
 * not replace refs or implicit missing-object network acquisition. */
export const rivetGitEnv = { GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" }

/** Git may rewrite a literal URL via user/repo configuration. For the
 * explicit private publication only, refuse any configured rewrite and require a
 * single effective push or fetch destination that names this exact repository. */
const effectiveDestination = Effect.fnUntraced(function* (ctx: Context, directory: string, repo: string, kind: "push" | "fetch") {
  const rewrite = yield* ctx.git(directory, ["config", "--get-regexp", "^url\\..*\\.(insteadof|pushinsteadof)$"], rivetGitEnv)
  if (rewrite.code !== 1 || rewrite.out !== "" || rewrite.err !== "") return
  const found = yield* ctx.git(directory, ["remote", "get-url", ...(kind === "push" ? ["--push"] : []), "--all", "origin"], rivetGitEnv)
  if (found.code !== 0 || !found.out || /[\s\x00-\x1f]/.test(found.out) || Buffer.byteLength(found.out) > 1024) return
  const url = found.out
  const canonical = ["https://github.com/", "git@github.com:", "ssh://git@github.com/"]
    .some((prefix) => url === prefix + repo || url === prefix + repo + ".git")
  if (!canonical && ctx.deps.rivetDestination?.(url, repo) !== true) return
  return url
})

export const effectivePushDestination = (ctx: Context, directory: string, repo: string) =>
  effectiveDestination(ctx, directory, repo, "push")
export const effectiveFetchDestination = (ctx: Context, directory: string, repo: string) =>
  effectiveDestination(ctx, directory, repo, "fetch")

/** Only this canonical, exact base fetch may recover a locally absent
 * candidate. No remote-tracking ref, replacement object or lazy fetch
 * provides private landed ancestry. */
export const canonicalBase = Effect.fnUntraced(function* (ctx: Context, directory: string, repo: string, base: string) {
  const source = yield* effectiveFetchDestination(ctx, directory, repo)
  if (!source) return
  const fetched = yield* ctx.git(directory, ["fetch", "--quiet", "--no-tags", "--no-recurse-submodules",
    "--refmap=", source, `refs/heads/${base}`], rivetGitEnv)
  if (fetched.code !== 0) return
  const exact = yield* ctx.git(directory, ["rev-parse", "--verify", "--quiet", "FETCH_HEAD^{commit}"], rivetGitEnv)
  if (exact.code !== 0 || !SHA.test(exact.out) || (yield* effectiveFetchDestination(ctx, directory, repo)) !== source) return
  return { source, tip: exact.out }
})

/** Refetching is not recovery if the current fetch binding or FETCH_HEAD
 * changed during the exact marker/ancestry proof. */
export const baseStillCurrent = Effect.fnUntraced(function* (
  ctx: Context, directory: string, repo: string, proof: { readonly source: string; readonly tip: string },
) {
  if ((yield* effectiveFetchDestination(ctx, directory, repo)) !== proof.source) return false
  const current = yield* ctx.git(directory, ["rev-parse", "--verify", "--quiet", "FETCH_HEAD^{commit}"], rivetGitEnv)
  return current.code === 0 && current.out === proof.tip
})

/** The Rivet destination profile admits github.com only. Bind visibility to
 * the same host, independently of the CLI's default authenticated GitHub host. */
export const knownPrivateRepository = Effect.fnUntraced(function* (gh: Context["deps"]["gh"], repo: string | null) {
  if (!repo) return false
  const visibility = yield* gh(["api", `repos/${repo}`, "--jq", ".private", "--hostname", "github.com"])
  return visibility.exitCode === 0 && visibility.stdout.trim() === "true"
})

/** The record's initial privacy observation can expire during assembly. Obtain
 * fresh positive evidence immediately before candidate publication, then
 * recheck the effective Git destination and let the caller check live consent. */
export const effectivePrivatePushDestination = Effect.fnUntraced(function* (ctx: Context, directory: string, repo: string) {
  if (!(yield* knownPrivateRepository(ctx.deps.gh, repo))) return
  return yield* effectivePushDestination(ctx, directory, repo)
})

type Exported = Extract<RivetAtlas.ExportResult, { status: "exported" }>
/** A writer receipt identifies exact raw bytes, not an assertion that Git
 * has retained them. Reuse the same bounded file proof as landed origin;
 * the writer additionally owes an exact reference count and blob byte sum. */
export function proofFiles(grant: RivetAtlas.Grant, result: Exported): readonly RivetAtlas.FileProof[] | undefined {
  if (!Number.isSafeInteger(result.references) || result.references < 1 || result.references > RivetAtlas.MAX_REFERENCES ||
      !Number.isSafeInteger(result.bytes) || result.bytes < 1 || result.bytes > RivetAtlas.MAX_BYTES ||
      !Number.isSafeInteger(result.appended) || result.appended < 0 ||
      !Array.isArray(result.files) || result.files.length !== result.references + 1 ||
      result.files.some((file) => !file || typeof file.path !== "string" ||
        typeof file.gitSHA1 !== "string" || typeof file.gitSHA256 !== "string") ||
      !RivetAtlas.validFiles(grant, result.files)) return
  const total = result.files.filter((file) => file.path.startsWith(".atlas/blobs/")).reduce((sum, file) => sum + file.bytes, 0)
  return total === result.bytes ? result.files : undefined
}

export const verifyGitProof = Effect.fnUntraced(function* (
  ctx: Context, scratch: string, files: readonly RivetAtlas.FileProof[], index: boolean,
) {
  const paths = files.map((file) => file.path)
  const read = yield* ctx.git(scratch, index
    ? ["--literal-pathspecs", "ls-files", "--stage", "-z", "--", ...paths]
    : ["--literal-pathspecs", "ls-tree", "-z", "HEAD", "--", ...paths], rivetGitEnv)
  return read.code === 0 && Buffer.byteLength(read.out) <= 64 * 1024 &&
    RivetAtlas.matchFileObjects(files, read.out, index ? "index" : "tree")
})

const markerName = "Rivet-Atlas-Context"
export const marker = (grant: RivetAtlas.Grant) => `${markerName}: v1:${RivetAtlas.grantDigest(grant)}`
/** An ordinary prose mention is not a publication trailer. A marker-shaped
 * line, however, must be the sole exact trailer on this one-parent record
 * commit, with the same subject and blank separator as landed-origin proof. */
export function parseMarker(parent: string, body: string, label: string) {
  const lines = body.replace(/\n+$/, "").split("\n")
  const shaped = lines.filter((line) => /^\s*Rivet-Atlas-Context(?=[:\s]|$)/i.test(line))
  if (shaped.length === 0) return { status: "none" as const }
  const parsed = /^Rivet-Atlas-Context: v1:([0-9a-f]{64})(?![\s\S])/.exec(lines[2] ?? "")
  if (!parsed || shaped.length !== 1 || !SHA.test(parent) || lines.length !== 3 ||
      lines[0] !== `chore(queue): record ${label}` || lines[1] !== "") return { status: "invalid" as const }
  return { status: "marked" as const, digest: parsed[1] }
}

export const readMarker = Effect.fnUntraced(function* (ctx: Context, directory: string, head: string, label: string) {
  // Frame both ends so the existing Git runner's stdout trim cannot strip
  // marker whitespace or hide a malformed marker in a root commit subject.
  const read = yield* ctx.git(directory, ["show", "-s", "--no-show-signature", "--no-notes",
    "--format=parents:%P%n%B%nend:rivet-marker", head], rivetGitEnv)
  if (read.code !== 0) return { status: "unavailable" as const }
  if (Buffer.byteLength(read.out, "utf8") > RivetAtlas.MAX_METADATA_BYTES) return { status: "invalid" as const }
  const lines = read.out.split("\n")
  if (!lines[0]?.startsWith("parents:") || lines.at(-1) !== "end:rivet-marker") return { status: "invalid" as const }
  return parseMarker(lines[0].slice("parents:".length), lines.slice(1, -1).join("\n"), label)
})

const authorization = Effect.fnUntraced(function* (
  ctx: Context, project: ProjectRow, directory: string, member: Member, grant: RivetAtlas.Grant,
) {
  const snapshot = () => unavailable(ctx.deps.quiet((tx) => binding(tx, project, directory, member, grant)))
  const before = yield* snapshot()
  if (!before) return undefined
  const current = Effect.suspend(() => snapshot().pipe(Effect.map((value) => same(value, before))))
  return { before, current }
})

/** A marked, not-yet-landed bundle is a second explicit publication boundary.
 * Rebuild the current exact membership from durable Board rows; never invoke
 * archive export again or invent an approval from the opaque trailer. */
export const markedSettlement = Effect.fnUntraced(function* (
  ctx: Context, project: ProjectRow, directory: string,
  bundle: typeof BoardBundleTable.$inferSelect, digest: string,
) {
  const grant = RivetAtlas.currentGrant()
  const authorize = ctx.deps.rivet?.authorize
  if (!grant || !authorize || RivetAtlas.grantDigest(grant) !== digest || project.github_repo !== grant.repo) return
  const select = () => unavailable(ctx.deps.quiet((tx) => Effect.gen(function* () {
    const rows = yield* tx.select({ issue: BoardIssueTable, attempt: BoardAttemptTable, queued: BoardQueueTable,
      member: BoardBundleMemberTable, currentBundle: BoardBundleTable }).from(BoardBundleMemberTable)
      .innerJoin(BoardBundleTable, eq(BoardBundleTable.id, BoardBundleMemberTable.bundle_id))
      .innerJoin(BoardIssueTable, eq(BoardIssueTable.id, BoardBundleMemberTable.issue_id))
      .innerJoin(BoardQueueTable, eq(BoardQueueTable.issue_id, BoardIssueTable.id))
      .innerJoin(BoardAttemptTable, and(eq(BoardAttemptTable.issue_id, BoardIssueTable.id), eq(BoardAttemptTable.n, grant.attempt)))
      .where(and(eq(BoardBundleMemberTable.bundle_id, bundle.id), eq(BoardBundleTable.project_id, project.id),
        eq(BoardBundleTable.head_sha, bundle.head_sha), eq(BoardAttemptTable.session_id, grant.sessionId)))
      .limit(2).all()
    if (rows.length !== 1) return
    const row = rows[0]
    if (row.currentBundle.status !== "open" && row.currentBundle.status !== "accepted") return
    if (`${project.key}-${row.issue.number}` !== grant.taskId || row.queued.head_sha !== row.member.head_sha ||
        row.attempt.time_created > row.member.time_created || row.attempt.time_updated > row.member.time_created ||
        row.queued.queued_at > row.member.time_created) return
    return { issue: row.issue, head: row.member.head_sha, queuedAt: row.queued.queued_at, attempt: row.attempt,
      memberCreated: row.member.time_created } satisfies Member & { memberCreated: number }
  })))
  const member = yield* select()
  if (!member) return
  const witness = yield* authorization(ctx, project, directory, member, grant)
  if (!witness) return
  const current = Effect.suspend(() => Effect.gen(function* () {
    const live = yield* select()
    return !!live && live.issue.id === member.issue.id && live.head === member.head &&
      live.memberCreated === member.memberCreated && (yield* witness.current)
  }))
  if (!(yield* knownPrivateRepository(ctx.deps.gh, grant.repo)) || !(yield* current)) return
  const destination = yield* effectivePushDestination(ctx, directory, grant.repo)
  if (!destination || !(yield* current)) return
  // No network after this point. Fresh Location/permission and Board state
  // after local Git awaits, immediately before the caller starts the push.
  const live = () => unavailable(authorize({ grant, location: witness.before.location, current }))
  if (!(yield* live()) || !RivetAtlas.granted(grant)) return
  return { destination, grant, current, authorize: live }
})

/** Called only from the existing private Board record phase for one newly
 * recorded current attempt. No FS transaction, no source acquisition when off.
 * Once the export port starts, a throw or a stale exported result is fatal to
 * the detached bundle; callers must discard it without committing/pushing. */
export const exportMember = Effect.fnUntraced(function* (
  ctx: Context, project: ProjectRow, directory: string, scratch: string, member: Member, grant: RivetAtlas.Grant,
) {
  const port = ctx.deps.rivet?.export
  const authorize = ctx.deps.rivet?.authorize
  if (!port || !authorize || !RivetAtlas.granted(grant)) return undefined
  const skipped = (reason: RivetAtlas.ExportSkipReason | "unspecified") =>
    Logging.localWarning(reason).pipe(Effect.as(undefined))
  const witness = yield* authorization(ctx, project, directory, member, grant)
  if (!witness) return yield* skipped("authority-unavailable")
  const { before, current } = witness
  const destination = yield* effectivePushDestination(ctx, directory, grant.repo)
  if (!destination || !(yield* current) ||
      !(yield* unavailable(authorize({ grant, location: before.location, current }))) || !(yield* current))
    return yield* skipped("authority-unavailable")
  let calls = 0
  const request: RivetAtlas.ExportRequest = {
    root: scratch, grant, location: before.location, at: new Date(before.finished).toISOString(), current,
    source: (callID) => Effect.suspend(() => {
      if (++calls > RivetAtlas.MAX_REFERENCES || typeof callID !== "string" || !callID ||
          Buffer.byteLength(callID, "utf8") > 256 || callID.includes("\0")) return Effect.succeed(undefined)
      return Effect.gen(function* () {
        if (!(yield* current)) return undefined
        const found = yield* unavailable(ctx.deps.quiet((tx) => source(tx, grant, callID, before)))
        return (yield* current) ? found : undefined
      })
    }),
  }
  if (!(yield* current)) return yield* skipped("authority-unavailable")
  const result = yield* port(request)
  if (result.status === "skipped") {
    // The port is extensible. Never log an unrecognized claim or payload.
    const reason = RivetAtlas.EXPORT_SKIP_REASONS.find((value) => value === result.reason)
    return yield* skipped(reason ?? "unspecified")
  }
  // Retain the independent Board fence around the writer's receipt (including
  // durable mutation during that check). Then assess actual source Location
  // permissions last: authorize itself checks Board current before its live
  // policy, with no intervening async work after the final host grant check.
  const verified = Effect.suspend(() => unavailable(Effect.gen(function* () {
    return (yield* current) && (yield* result.current) && (yield* current) &&
      (yield* authorize({ grant, location: before.location, current })) && RivetAtlas.granted(grant)
  })).pipe(Effect.map((value) => value === true)))
  if (!(yield* verified))
    return yield* new RivetAtlas.ExportError({ reason: "board-context-stale-after-export" })
  const files = proofFiles(grant, result)
  if (!files) return yield* new RivetAtlas.ExportError({ reason: "board-context-invalid-file-proof" })
  return { result, files, grant, destination, current: verified }
})
