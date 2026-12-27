import { describe, expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import { BundleID } from "@orchestra/schema/board-queue"
import { SessionID } from "@orchestra/schema/session-id"
import { SessionMessage } from "@orchestra/schema/session-message"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { Database } from "../src/database/database"
import { BoardAttemptTable, BoardBundleMemberTable, BoardBundleTable, BoardIssueTable, BoardNoteTable, BoardProjectTable } from "../src/board/sql"
import { ProjectV2 } from "../src/project"
import { ProjectTable } from "../src/project/sql"
import { AbsolutePath } from "../src/schema"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "../src/session/recovery.sql"
import { SessionInputTable, SessionMessageTable, SessionTable } from "../src/session/sql"
import { EventTable, EventSequenceTable } from "../src/event/sql"
import { EventV2 } from "../src/event"
import { RivetAtlas } from "../src/rivet-atlas"
import { testEffect } from "./lib/effect"

const grant = {
  projectId: "project-fixture",
  repo: "fixture/private",
  taskId: "ATLAS-12",
  attempt: 2,
  member: "backend",
  sessionId: "ses_fixture",
}

describe("Rivet–Atlas explicit host consent", () => {
  test("only a compact exact task/attempt/session grant is admitted", () => {
    expect(RivetAtlas.parseGrant(JSON.stringify(grant))).toEqual(grant)
    for (const raw of [
      undefined, "", "off", "true", "[]", "{}", JSON.stringify([grant]),
      JSON.stringify({ ...grant, attempt: 0 }), JSON.stringify({ ...grant, attempt: -1 }),
      JSON.stringify({ ...grant, attempt: 1.5 }), JSON.stringify({ ...grant, attempt: "2" }),
      JSON.stringify({ ...grant, attempt: Number.MAX_SAFE_INTEGER + 1 }),
      JSON.stringify({ ...grant, repo: "fixture/*" }), JSON.stringify({ ...grant, repo: "../private" }),
      JSON.stringify({ ...grant, member: "*" }), JSON.stringify({ ...grant, taskId: "ATLAS-*" }),
      JSON.stringify({ ...grant, projectId: "" }), JSON.stringify({ ...grant, sessionId: "other" }),
      JSON.stringify({ ...grant, sessionId: "ses_x\n" }), JSON.stringify({ ...grant, allow: true }),
      JSON.stringify(grant, null, 2),
      JSON.stringify(grant).replace('"attempt":2', '"attempt":1,"attempt":2'),
      JSON.stringify(grant).replace('"repo":"fixture/private"', '"repo":"fixture/public","repo":"fixture/private"'),
      JSON.stringify({ ...grant, taskId: "x".repeat(4096) }),
    ]) expect(RivetAtlas.parseGrant(raw)).toBeUndefined()
    const { attempt: _, ...missing } = grant
    expect(RivetAtlas.parseGrant(JSON.stringify(missing))).toBeUndefined()
  })

  test("host grant is live, exact and revocable; no broad authorization is implied", () => {
    const previous = process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
    try {
      delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
      expect(RivetAtlas.granted(grant)).toBe(false)
      process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify(grant)
      expect(RivetAtlas.granted(grant)).toBe(true)
      for (const different of [
        { ...grant, projectId: "foreign" }, { ...grant, repo: "fixture/other" },
        { ...grant, taskId: "ATLAS-13" }, { ...grant, attempt: 1 },
        { ...grant, member: "maestro" }, { ...grant, sessionId: "ses_other" },
      ]) expect(RivetAtlas.granted(different)).toBe(false)
      process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify({ ...grant, attempt: 3 })
      expect(RivetAtlas.granted(grant)).toBe(false)
      delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
      expect(RivetAtlas.currentGrant()).toBeUndefined()
    } finally {
      if (previous === undefined) delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
      else process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = previous
    }
  })

  test("Git custody proof is exact, bounded, unique and regular", () => {
    const log = `.atlas/members/${grant.member}/context/${grant.sessionId}.jsonl`
    const blob = `.atlas/blobs/aa/${"a".repeat(64)}`
    const files = [
      { path: log, bytes: 123, gitSHA1: "1".repeat(40), gitSHA256: "2".repeat(64) },
      { path: blob, bytes: 456, gitSHA1: "3".repeat(40), gitSHA256: "4".repeat(64) },
    ]
    expect(RivetAtlas.validFiles(grant, files)).toBe(true)
    expect(RivetAtlas.validFiles(grant, [files[0], files[0]])).toBe(false)
    expect(RivetAtlas.validFiles(grant, [{ ...files[0], path: log + ".extra" }, files[1]])).toBe(false)
    expect(RivetAtlas.validFiles(grant, [files[0], { ...files[1], bytes: RivetAtlas.MAX_CHUNK_BYTES + 1 }])).toBe(false)
    const index = files.map((f) => `100644 ${f.gitSHA1} 0\t${f.path}\0`).join("")
    const tree = files.map((f) => `100644 blob ${f.gitSHA256}\t${f.path}\0`).join("")
    expect(RivetAtlas.matchFileObjects(files, index, "index")).toBe(true)
    expect(RivetAtlas.matchFileObjects(files, tree, "tree")).toBe(true)
    expect(RivetAtlas.matchFileObjects(files, index.replace("100644", "100755"), "index")).toBe(false)
    expect(RivetAtlas.matchFileObjects(files, index.replace(" 0\t", " 1\t"), "index")).toBe(false)
    expect(RivetAtlas.matchFileObjects(files, tree.replace("blob", "tree"), "tree")).toBe(false)
    expect(RivetAtlas.matchFileObjects(files, tree.replace(files[0].gitSHA256, "e".repeat(64)), "tree")).toBe(false)
    expect(RivetAtlas.matchFileObjects(files, tree.slice(0, -1), "tree")).toBe(false)
  })
})

const it = testEffect(Database.layerFromPath(":memory:"))
it.effect("canonical origin and checkpoint gates reject stale, competing, unsettled and forged journal identities", () =>
  Effect.gen(function* () {
    const database = yield* Database.Service
    const db = database.db
    const project = ProjectV2.ID.make(grant.projectId)
    const board = Board.ProjectID.create()
    const issue = Board.IssueID.create()
    const other = Board.IssueID.create()
    const bundle = BundleID.create()
    const session = SessionID.make(grant.sessionId)
    const newer = SessionID.make("ses_newer")
    const message = SessionMessage.ID.make("msg_checkpoint")
    const direct = SessionMessage.ID.make("msg_direct")
    const directory = "/fixture/source"
    yield* db.insert(ProjectTable).values({ id: project, worktree: AbsolutePath.make("/fixture"), sandboxes: [] }).run()
    yield* db.insert(SessionTable).values([session, newer].map((id) => ({
      id, project_id: project, slug: id, directory, title: id, version: "test", agent: grant.member,
    }))).run()
    yield* db.insert(BoardProjectTable).values({ id: board, key: "ATLAS", name: "Fixture", goal: "Test", repo_project_id: project,
      github_repo: grant.repo, status: "active", github_state: "ok", next_issue_number: 14, next_epic_number: 1 }).run()
    const card = { id: issue, project_id: board, number: 12, title: "Test", body: "", type: "feature" as const, stage: "shipped" as const,
      position: 0, stage_entered_at: 3, seat: grant.member, session_id: session, branch: "task", pr_number: 4, attempts: grant.attempt }
    yield* db.insert(BoardIssueTable).values(card).run()
    yield* db.insert(BoardAttemptTable).values({ issue_id: issue, n: grant.attempt, seat: grant.member, session_id: session,
      worktree: directory, branch: "task", pr_number: 4, write_paths: [], outcome: "merged", time_created: 1 }).run()
    yield* db.insert(BoardBundleTable).values({ id: bundle, project_id: board, n: 1, branch: "bundle", head_sha: "b".repeat(40),
      base_sha: "a".repeat(40), tree_sha: "c".repeat(40), status: "merged" }).run()
    yield* db.insert(BoardBundleMemberTable).values({ bundle_id: bundle, issue_id: issue, head_sha: "d".repeat(40),
      position: 0, time_created: 2 }).run()
    yield* db.insert(SessionExecutionAttemptTable).values({ id: "settled", session_id: session, phase: "settled", step: 1,
      started_at: 1, dispatched_at: 1, finished_at: 2 }).run()
    yield* db.insert(SessionExecutionStateTable).values({ session_id: session, attempt_id: "settled" }).run()
    yield* db.insert(SessionInputTable).values({ id: direct, session_id: session, prompt: { text: "actual fixture task" },
      delivery: "queue", admitted_seq: 1, promoted_seq: 2, time_created: 1 }).run()
    const { id: _userId, type: _userType, ...userData } = Schema.encodeSync(SessionMessage.User)(
      Schema.decodeUnknownSync(SessionMessage.User)({ id: direct, type: "user", text: "actual fixture task", files: [], agents: [], time: { created: 1 } }))
    const { id: _assistantId, type: _assistantType, ...assistantData } = Schema.encodeSync(SessionMessage.Assistant)(
      Schema.decodeUnknownSync(SessionMessage.Assistant)({ id: message, type: "assistant", agent: grant.member,
        model: { id: "fixture", providerID: "fixture" }, content: [], time: { created: 1 } }))
    yield* db.insert(SessionMessageTable).values({ id: direct, session_id: session, type: "user", seq: 2, time_created: 1, data: userData }).run()
    yield* db.insert(SessionMessageTable).values({ id: message, session_id: session, type: "assistant", seq: 3, time_created: 2, data: assistantData }).run()
    // This isolates the SQL proof predicate; the separate native behavioral fixture establishes actual publication.
    yield* db.insert(SessionExecutionToolTable).values({ attempt_id: "settled", call_id: "emit", name: "atlas_memory_emit",
      executor: "orchestra", assistant_message_id: message, outcome: "succeeded", source: "runtime" }).run()
    yield* Effect.acquireUseRelease(
      Effect.sync(() => {
        const previous = process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
        process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify(grant)
        return previous
      }),
      () => Effect.gen(function* () {
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(true)
        expect(yield* RivetAtlas.checkpointCurrent(db, grant, message, "emit")).toBe(true)
        const history = yield* RivetAtlas.checkpointHistory(db, grant)
        expect(history?.headers.map((header) => header.id)).toEqual([direct, message])
        expect(history?.checkpoints.map((candidate) => candidate.id)).toEqual([message])
        yield* db.update(SessionInputTable).set({ time_created: 0 }).where(eq(SessionInputTable.id, direct)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        expect(yield* RivetAtlas.checkpointHistory(db, grant)).toBeUndefined()
        expect(yield* RivetAtlas.checkpointCurrent(db, grant, message, "emit")).toBe(false)
        yield* db.update(SessionInputTable).set({ time_created: 1 }).where(eq(SessionInputTable.id, direct)).run()
        expect(yield* RivetAtlas.checkpointCurrent(db, grant, "msg_forged", "emit")).toBe(false)
        yield* db.update(SessionExecutionToolTable).set({ source: "operator" }).where(eq(SessionExecutionToolTable.call_id, "emit")).run()
        expect(yield* RivetAtlas.checkpointCurrent(db, grant, message, "emit")).toBe(false)
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(SessionExecutionToolTable).set({ source: "runtime" }).where(eq(SessionExecutionToolTable.call_id, "emit")).run()
        yield* db.update(SessionExecutionAttemptTable).set({ terminal: true }).where(eq(SessionExecutionAttemptTable.id, "settled")).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(SessionExecutionAttemptTable).set({ terminal: false, finished_at: 3 }).where(eq(SessionExecutionAttemptTable.id, "settled")).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(SessionExecutionAttemptTable).set({ finished_at: 2 }).where(eq(SessionExecutionAttemptTable.id, "settled")).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(true)
        yield* db.update(BoardBundleTable).set({ status: "open" }).where(eq(BoardBundleTable.id, bundle)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(BoardBundleTable).set({ status: "merged" }).where(eq(BoardBundleTable.id, bundle)).run()
        yield* db.insert(BoardIssueTable).values({ ...card, id: other, number: 13 }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(BoardIssueTable).set({ session_id: null }).where(eq(BoardIssueTable.id, other)).run()
        const note = Board.NoteID.create()
        yield* db.insert(BoardNoteTable).values({ id: note, issue_id: other, author: grant.member, session_id: session, body: "competing" }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.delete(BoardNoteTable).where(eq(BoardNoteTable.id, note)).run()
        yield* db.delete(BoardIssueTable).where(eq(BoardIssueTable.id, other)).run()
        yield* db.insert(BoardNoteTable).values({ id: note, issue_id: issue, author: grant.member, session_id: session, attempt: 1, body: "other attempt" }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(BoardNoteTable).set({ attempt: grant.attempt }).where(eq(BoardNoteTable.id, note)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(true)
        yield* db.delete(BoardNoteTable).where(eq(BoardNoteTable.id, note)).run()
        yield* db.insert(BoardAttemptTable).values({ issue_id: issue, n: 3, seat: grant.member, session_id: newer, write_paths: [] }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.delete(BoardAttemptTable).where(eq(BoardAttemptTable.n, 3)).run()
        yield* db.update(SessionExecutionStateTable).set({ next_step: 2 }).where(eq(SessionExecutionStateTable.session_id, session)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(SessionExecutionStateTable).set({ next_step: null }).where(eq(SessionExecutionStateTable.session_id, session)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(true)
        yield* db.update(SessionTable).set({ revert: { messageID: message } }).where(eq(SessionTable.id, session)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.update(SessionTable).set({ revert: null }).where(eq(SessionTable.id, session)).run()
        const pending = SessionMessage.ID.make("msg_pending")
        yield* db.insert(SessionInputTable).values({ id: pending, session_id: session,
          prompt: { text: "pending" }, delivery: "queue", admitted_seq: 10 }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.delete(SessionInputTable).where(eq(SessionInputTable.id, pending)).run()
        yield* db.insert(SessionExecutionAttemptTable).values({ id: "open", session_id: session, phase: "dispatching",
          step: 2, started_at: 3 }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.delete(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, "open")).run()
        yield* db.insert(SessionExecutionToolTable).values({ attempt_id: "settled", call_id: "unknown",
          name: "read", executor: "orchestra", outcome: "unknown" }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.delete(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.call_id, "unknown")).run()
        yield* db.insert(SessionExecutionAttemptTable).values({ id: "duplicate", session_id: session, phase: "settled",
          step: 2, started_at: 3, finished_at: 4 }).run()
        yield* db.insert(SessionExecutionToolTable).values({ attempt_id: "duplicate", call_id: "emit", name: "atlas_memory_emit",
          executor: "orchestra", outcome: "succeeded", source: "runtime" }).run()
        expect(yield* RivetAtlas.checkpointCurrent(db, grant, message, "emit")).toBe(false)
        yield* db.delete(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, "duplicate")).run()
        // Even an unknown-version protected-workflow marker must prevent promotion; no event body is trusted here.
        yield* db.insert(EventSequenceTable).values({ aggregate_id: session, seq: 1 }).run()
        yield* db.insert(EventTable).values({ id: EventV2.ID.make("evt_workflow"), aggregate_id: session, seq: 1,
          type: EventV2.versionedType(MaestroEvent.Task.WorkflowBound.type, 99), data: {} }).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        yield* db.delete(EventSequenceTable).where(eq(EventSequenceTable.aggregate_id, session)).run()
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(true)
        delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
        expect(yield* RivetAtlas.originCurrent(db, grant)).toBe(false)
        expect(yield* RivetAtlas.checkpointCurrent(db, grant, message, "emit")).toBe(false)
      }),
      (previous) => Effect.sync(() => {
        if (previous === undefined) delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
        else process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = previous
      }),
    )
  }))
