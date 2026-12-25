import { describe, expect, test } from "bun:test"
import fs from "node:fs/promises"
import { createHash } from "node:crypto"
import { pathToFileURL } from "node:url"
import path from "node:path"
import { eq, sql } from "drizzle-orm"
import { Effect } from "effect"
import { Board } from "@orchestra/core/board/board"
import { NoteID } from "@orchestra/schema/board"
import { BoardAttemptTable, BoardBundleMemberTable, BoardIssueTable, BoardNoteTable } from "@orchestra/core/board/sql"
import { Database } from "@orchestra/core/database/database"
import { ProjectSchema } from "@orchestra/core/project/schema"
import { RivetAtlas } from "@orchestra/core/rivet-atlas"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "../src/session/recovery.sql"
import { SessionInputTable, SessionMessageTable, SessionTable } from "../src/session/sql"
import { card, commit, origin, repository, rivetIt, row } from "./fixture/board-queue"
import { git } from "./fixture/git"
import { parseMarker } from "../src/board/queue-rivet"

const KEY = "ORCHESTRA_RIVET_ATLAS_CONTEXT"
type Repo = Effect.Success<ReturnType<typeof repository>>
type Control = { requests: RivetAtlas.ExportRequest[]; source?: RivetAtlas.ProvenTool;
  kind?: "partial-failure" | "revoke" | "permission-revoke" | "durable-revoke" | "limit";
  mutatePermission?: Effect.Effect<void>; afterWrite?: Effect.Effect<void>; foreign?: RivetAtlas.ProvenTool }
const controls = new Map<string, Control>()
const contextPath = (key: string) => `.atlas/members/backend/context/ses_rivet_${key}_1.jsonl`
const fixtureChunk = Buffer.from("fixture native result\r\nsecond line\r\n", "utf8")
const fixtureHash = createHash("sha256").update(fixtureChunk).digest("hex")
const chunkPath = `.atlas/blobs/${fixtureHash.slice(0, 2)}/${fixtureHash}`
const fileProof = (path: string, raw: Buffer): RivetAtlas.FileProof => ({
  path, bytes: raw.length,
  gitSHA1: createHash("sha1").update(`blob ${raw.length}\0`).update(raw).digest("hex"),
  gitSHA256: createHash("sha256").update(`blob ${raw.length}\0`).update(raw).digest("hex"),
})

// The optional instrumentation records the exact production Board request.
// This is not a fake archive qualified as real Rivet: native export is tested
// separately using the actual Continuity contribution and boundary writer.
const it = rivetIt({
  authorize: (request) => request.current,
  export: (request) => Effect.gen(function* () {
    const control = controls.get(request.grant.taskId)
    if (!control) return { status: "skipped" as const }
    control.requests.push(request)
    expect(yield* request.current).toBe(true)
    if (control.kind === "limit") {
      for (let index = 0; index < RivetAtlas.MAX_REFERENCES; index++) expect(yield* request.source("")).toBeUndefined()
      expect(yield* request.source("call_native_read")).toBeUndefined()
      return { status: "skipped" as const }
    }
    control.source = yield* request.source("call_native_read")
    control.foreign = yield* request.source("call_unrelated")
    if (!control.source) return { status: "skipped" as const }
    const log = `.atlas/members/${request.grant.member}/context/${request.grant.sessionId}.jsonl`
    const logBytes = Buffer.from(JSON.stringify({ task: request.grant.taskId, at: request.at }) + "\n", "utf8")
    yield* Effect.tryPromise({
      try: async () => {
        for (const [relative, raw] of [[log, logBytes], [chunkPath, fixtureChunk]] as const) {
          await fs.mkdir(path.dirname(path.join(request.root, relative)), { recursive: true })
          await fs.writeFile(path.join(request.root, relative), raw)
        }
      },
      catch: () => new RivetAtlas.ExportError({ reason: "fixture-write" }),
    })
    if (control.afterWrite) yield* control.afterWrite
    if (control.kind === "partial-failure") return yield* new RivetAtlas.ExportError({ reason: "fixture-after-write" })
    if (control.kind === "revoke") delete process.env[KEY]
    let checks = 0
    const current = control.kind === "permission-revoke"
      ? request.current.pipe(Effect.map((ok) => ok && ++checks < 3))
      : control.kind === "durable-revoke"
        ? Effect.gen(function* () {
          const observed = yield* request.current
          // Revoke *after* a successful check and before returning the witness.
          // Actual durable SQLite permission changes, not a fabricated false result.
          if (++checks === 3 && control.mutatePermission) yield* control.mutatePermission
          return observed
        })
        : request.current
    return { status: "exported" as const, appended: 1, references: 1, bytes: fixtureChunk.length, current,
      files: [fileProof(log, logBytes), fileProof(chunkPath, fixtureChunk)] }
  }),
})

function scopedGrant<A, E, R>(grant: RivetAtlas.Grant | undefined, work: Effect.Effect<A, E, R>) {
  return Effect.acquireUseRelease(Effect.sync(() => {
    const previous = process.env[KEY]
    if (grant) process.env[KEY] = JSON.stringify(grant)
    else delete process.env[KEY]
    return previous
  }), () => work, (previous) => Effect.sync(() => {
    if (previous === undefined) delete process.env[KEY]
    else process.env[KEY] = previous
  }))
}

function seed(repo: Repo, number = 1) {
  return Effect.gen(function* () {
    const { db } = yield* Database.Service
    const found = yield* row(repo, number)
    const session = SessionSchema.ID.make(`ses_rivet_${repo.key}_${number}`)
    const project = ProjectSchema.ID.make(`prj_board_queue_${repo.key}`)
    const directory = path.join(repo.root, `card-${number}`)
    const attempt = `attempt_rivet_${repo.key}_${number}`
    const message = SessionMessage.ID.make(`msg_rivet_${repo.key}_${number}`)
    const grant = { projectId: project, repo: `acme/${repo.key}`, taskId: `${repo.key}-${number}`,
      attempt: 1, member: "backend", sessionId: session } satisfies RivetAtlas.Grant
    yield* db.insert(SessionTable).values({ id: session, project_id: project, slug: session, directory,
      title: "Native board fixture", version: "fixture", agent: grant.member }).run().pipe(Effect.orDie)
    yield* db.update(BoardIssueTable).set({ attempts: 1, seat: grant.member, session_id: session })
      .where(eq(BoardIssueTable.id, found.issue.id)).run().pipe(Effect.orDie)
    yield* db.insert(BoardAttemptTable).values({ issue_id: found.issue.id, n: 1, seat: grant.member,
      session_id: session, worktree: directory, branch: `card-${number}`, pr_number: number,
      write_paths: [], time_created: 100 }).run().pipe(Effect.orDie)
    yield* db.insert(SessionExecutionAttemptTable).values({ id: attempt, session_id: session,
      phase: "settled", step: 1, started_at: 150, dispatched_at: 200, finished_at: 400 }).run().pipe(Effect.orDie)
    yield* db.insert(SessionExecutionStateTable).values({ session_id: session, attempt_id: attempt }).run().pipe(Effect.orDie)
    const owner = SessionMessage.ID.make(`msg_owner_rivet_${repo.key}_${number}`)
    yield* db.insert(SessionInputTable).values({ id: owner, session_id: session,
      prompt: { text: "Current Board attempt input" }, delivery: "queue", admitted_seq: 1, promoted_seq: 2,
      time_created: 150 }).run().pipe(Effect.orDie)
    const userData: Omit<typeof SessionMessage.User.Encoded, "type" | "id"> = {
      text: "Current Board attempt input", files: [], agents: [], time: { created: 160 },
    }
    yield* db.insert(SessionMessageTable).values({ id: owner, session_id: session, type: "user", seq: 2,
      time_created: 160, data: userData }).run().pipe(Effect.orDie)
    const assistantData: Omit<typeof SessionMessage.Assistant.Encoded, "type" | "id"> = {
      agent: grant.member, model: { id: "fixture", providerID: "fixture" },
      content: [{ type: "tool", id: "call_native_read", name: "read", state: {
        status: "completed", input: { path: "a.txt" }, structured: {}, content: [{ type: "text", text: "fixture native result" }],
      }, time: { created: 200, ran: 210, completed: 300 } }],
      time: { created: 200, completed: 350 },
    }
    yield* db.insert(SessionMessageTable).values({ id: message, session_id: session, type: "assistant", seq: 3,
      time_created: 200, data: assistantData }).run().pipe(Effect.orDie)
    yield* db.insert(SessionExecutionToolTable).values({ attempt_id: attempt, call_id: "call_native_read",
      name: "read", executor: "orchestra", outcome: "succeeded", source: "runtime", assistant_message_id: message }).run().pipe(Effect.orDie)
    return { grant, issue: found.issue.id, attempt, message, owner }
  })
}
function open(key: string, privacy: boolean | undefined, size = 1) {
  return Effect.gen(function* () {
    const repo = yield* repository(key, size)
    repo.remote.private = privacy
    yield* card(repo, key, 1, "a.txt")
    const link = yield* seed(repo)
    const control: Control = { requests: [] }
    controls.set(link.grant.taskId, control)
    return { repo, ...link, control }
  })
}
function recorded(repo: Repo) {
  return Effect.promise(() => Bun.$`git --git-dir ${repo.remote.origin} show refs/heads/main:${contextPath(repo.key)}`.quiet().nothrow().text())
}
function presence(repo: Repo) {
  return Effect.promise(async () => (await Bun.$`git --git-dir ${repo.remote.origin} show refs/heads/bundle-${repo.key}-1:${contextPath(repo.key)}`.quiet().nothrow()).exitCode === 0)
}
describe("Rivet Atlas Board-owned commit", () => {
  test("only an exact marker-shaped trailer constitutes a private record marker", () => {
    const parent = "a".repeat(40)
    const digest = "b".repeat(64)
    const label = "RVTEST-B1"
    const subject = `chore(queue): record ${label}`
    const trailer = `Rivet-Atlas-Context: v1:${digest}`
    expect(parseMarker(parent, "Mention Rivet-Atlas-Context in ordinary prose", label)).toEqual({ status: "none" })
    expect(parseMarker(parent, "Rivet-Atlas-Contextual documentation", label)).toEqual({ status: "none" })
    expect(parseMarker(parent, `${subject}\n\n${trailer}\n\n`, label)).toEqual({ status: "marked", digest })
    for (const body of [
      "  Rivet-Atlas-Context", "rivet-atlas-context: invalid", "Rivet-Atlas-Context wrong",
      `${subject}\n${trailer}`, `${subject}\n\n${trailer} `, `${subject}\n\n${trailer}\r`,
      `${subject}\n\n${trailer}\nordinary extra line`, `${subject}\n\n${trailer}\n${trailer}`,
      `chore(queue): record other\n\n${trailer}`,
    ]) expect(parseMarker(parent, body, label)).toEqual({ status: "invalid" })
    expect(parseMarker(`${parent} ${parent}`, `${subject}\n\n${trailer}`, label)).toEqual({ status: "invalid" })
  })

  it.live("one exact current private member calls the port with canonical bounded source and lands its existing record commit", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const fixture = yield* open("RIVETOK", true)
      const { db } = yield* Database.Service
      for (const attempt of [null, fixture.grant.attempt]) yield* db.insert(BoardNoteTable).values({
        id: NoteID.create(), issue_id: fixture.issue, session_id: fixture.grant.sessionId,
        attempt, author: "owner", body: "Same card, no competing attempt.",
      }).run().pipe(Effect.orDie)
      yield* scopedGrant(fixture.grant, Effect.gen(function* () {
        yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
        yield* board.queueTick()
        expect(fixture.control.requests).toHaveLength(1)
        expect(fixture.control.requests[0].grant).toEqual(fixture.grant)
        expect(fixture.control.requests[0].at).toBe(new Date(400).toISOString())
        expect(fixture.control.source).toMatchObject({ messageID: fixture.message,
          tool: { id: "call_native_read", name: "read", state: { status: "completed" } } })
        expect(fixture.control.foreign).toBeUndefined()
        expect(yield* presence(fixture.repo)).toBe(true)
        const head = yield* origin(fixture.repo, "bundle-RIVETOK-1")
        expect(head).toMatch(/^[a-f0-9]{40}$/)
        const trailer = yield* Effect.promise(() => Bun.$`git --git-dir ${fixture.repo.remote.origin} show -s --format=%B ${head}`.quiet().text())
        expect(trailer).toContain(`Rivet-Atlas-Context: v1:${RivetAtlas.grantDigest(fixture.grant)}`)
        yield* board.queueTick()
        expect(fixture.control.requests).toHaveLength(1)
        fixture.repo.remote.conclusion = "SUCCESS"
        yield* board.queueTick()
        expect(yield* origin(fixture.repo, "main")).toBe(head)
        expect(yield* recorded(fixture.repo)).toContain(fixture.grant.taskId)
        expect(fixture.control.requests).toHaveLength(1)
        expect(yield* fixture.control.requests[0].current).toBe(false) // queue membership ended
      }))
    }))

  it.live("host off, public, unknown visibility, stale grant, pending input and ambiguous card/note never call the archive port", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const { db } = yield* Database.Service
      for (const kind of ["OFF", "PUBLIC", "UNKNOWN", "FOREIGN", "STALE", "PENDING", "AMBIGUOUS", "FOREIGNNOTE", "STALENOTE"] as const) {
        const fixture = yield* open("RV" + kind, kind === "PUBLIC" ? false : kind === "UNKNOWN" ? undefined : true)
        if (kind === "STALE") yield* db.insert(BoardAttemptTable).values({ issue_id: fixture.issue, n: 2, write_paths: [] }).run().pipe(Effect.orDie)
        if (kind === "PENDING") yield* db.insert(SessionInputTable).values({
          id: SessionMessage.ID.make("msg_pending_rivet"), session_id: SessionSchema.ID.make(fixture.grant.sessionId),
          prompt: { text: "Unpromoted" }, admitted_seq: 2, delivery: "queue",
        }).run().pipe(Effect.orDie)
        if (kind === "AMBIGUOUS") {
          yield* card(fixture.repo, fixture.repo.key, 2, "other.txt")
          const other = yield* row(fixture.repo, 2)
          yield* db.update(BoardIssueTable).set({ session_id: fixture.grant.sessionId })
            .where(eq(BoardIssueTable.id, other.issue.id)).run().pipe(Effect.orDie)
        }
        if (kind === "FOREIGNNOTE") {
          yield* card(fixture.repo, fixture.repo.key, 2, "foreign-note.txt")
          const other = yield* row(fixture.repo, 2)
          yield* db.insert(BoardNoteTable).values({ id: NoteID.create(), issue_id: other.issue.id,
            session_id: fixture.grant.sessionId, author: "owner", attempt: null, body: "Foreign card claim." }).run().pipe(Effect.orDie)
        }
        if (kind === "STALENOTE") yield* db.insert(BoardNoteTable).values({ id: NoteID.create(), issue_id: fixture.issue,
          session_id: fixture.grant.sessionId, author: "owner", attempt: 2, body: "Different attempt claim." }).run().pipe(Effect.orDie)
        const grant = kind === "OFF" ? undefined : kind === "FOREIGN" ? { ...fixture.grant, member: "lucy" } : fixture.grant
        yield* scopedGrant(grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(0)
          expect(yield* presence(fixture.repo)).toBe(false)
          expect(yield* origin(fixture.repo, `bundle-${fixture.repo.key}-1`)).not.toBe("")
        }))
      }
    }))

  it.live("duplicate journal identity, oversized payload, prior-task sources, missing input and cap deny source", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const { db } = yield* Database.Service
      for (const kind of ["DUP", "LARGE", "PREATTEMPT", "NOINPUT", "OLDINPUT", "LIMIT"] as const) {
        const fixture = yield* open("RV" + kind, true)
        if (kind === "DUP") {
          const other = fixture.attempt + "_old"
          yield* db.insert(SessionExecutionAttemptTable).values({
            id: other, session_id: SessionSchema.ID.make(fixture.grant.sessionId), phase: "settled",
            step: 1, started_at: 101, finished_at: 120,
          }).run().pipe(Effect.orDie)
          yield* db.insert(SessionExecutionToolTable).values({ attempt_id: other, call_id: "call_native_read",
            name: "read", executor: "orchestra", outcome: "failed", source: "runtime" }).run().pipe(Effect.orDie)
        } else if (kind === "LARGE") {
          yield* db.update(SessionMessageTable).set({ data: sql`json_set(${SessionMessageTable.data}, '$.content[1]',
            json_object('type', 'text', 'id', 'oversized', 'text', ${"x".repeat(RivetAtlas.MAX_METADATA_BYTES + 1)}))` })
            .where(eq(SessionMessageTable.id, fixture.message)).run().pipe(Effect.orDie)
        } else if (kind === "PREATTEMPT") {
          yield* db.update(SessionExecutionAttemptTable).set({ started_at: 99 })
            .where(eq(SessionExecutionAttemptTable.id, fixture.attempt)).run().pipe(Effect.orDie)
        } else if (kind === "NOINPUT") {
          yield* db.delete(SessionInputTable).where(eq(SessionInputTable.id, fixture.owner)).run().pipe(Effect.orDie)
        } else if (kind === "OLDINPUT") {
          yield* db.update(SessionInputTable).set({ time_created: 99 })
            .where(eq(SessionInputTable.id, fixture.owner)).run().pipe(Effect.orDie)
        } else fixture.control.kind = "limit"
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(kind === "NOINPUT" || kind === "OLDINPUT" ? 0 : 1)
          expect(fixture.control.source).toBeUndefined()
          expect(yield* presence(fixture.repo)).toBe(false)
        }))
      }
    }))

  it.live("coordinated PR/branch replacement (including A-B-A revision) cannot export the old selected member", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const { db } = yield* Database.Service
      for (const aba of [false, true]) {
        const fixture = yield* open(aba ? "RVPRABA" : "RVPRSWAP", true)
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          let moved = false
          // The real cut already selected the old issue/attempt in its DB
          // snapshot; mutate both durable records during its PR-head await.
          fixture.repo.remote.beforeHead = Effect.gen(function* () {
            if (moved) return
            moved = true
            yield* db.update(BoardIssueTable).set({ branch: "replacement", pr_number: 2,
              ci_pr_revision: sql`${BoardIssueTable.ci_pr_revision} + 1` })
              .where(eq(BoardIssueTable.id, fixture.issue)).run().pipe(Effect.orDie)
            yield* db.update(BoardAttemptTable).set({ branch: "replacement", pr_number: 2 })
              .where(eq(BoardAttemptTable.issue_id, fixture.issue)).run().pipe(Effect.orDie)
            if (aba) {
              yield* db.update(BoardIssueTable).set({ branch: "card-1", pr_number: 1,
                ci_pr_revision: sql`${BoardIssueTable.ci_pr_revision} + 1` })
                .where(eq(BoardIssueTable.id, fixture.issue)).run().pipe(Effect.orDie)
              yield* db.update(BoardAttemptTable).set({ branch: "card-1", pr_number: 1 })
                .where(eq(BoardAttemptTable.issue_id, fixture.issue)).run().pipe(Effect.orDie)
            }
          })
          yield* board.queueTick()
          expect(moved).toBe(true)
          expect(fixture.control.requests).toHaveLength(0)
          expect(yield* presence(fixture.repo)).toBe(false)
        }))
      }
    }))

  it.live("moved PR head is ejected before any record export", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const fixture = yield* open("RVEJECT", true)
      yield* scopedGrant(fixture.grant, Effect.gen(function* () {
        yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
        yield* Effect.promise(async () => {
          const worktree = path.join(fixture.repo.root, "card-1")
          await fs.writeFile(path.join(worktree, "a.txt"), "changed after queue\n")
          await commit(worktree, "late")
          await git(worktree, "push", "--quiet", "origin", "card-1")
        })
        yield* board.queueTick()
        expect(fixture.control.requests).toHaveLength(0)
        expect(yield* origin(fixture.repo, "bundle-RVEJECT-1")).toBe("")
      }))
    }))

  it.live("effective push URL must match the exact fixture repo, single URL, and no rewriting", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      for (const kind of ["WRONGURL", "MULTIURL", "REWRITE"] as const) {
        const fixture = yield* open("RV" + kind, true)
        yield* Effect.promise(async () => {
          // Every alternate target is another isolated local bare repo.
          const other = path.join(fixture.repo.root, "wrong-origin.git")
          await git(fixture.repo.root, "init", "--bare", other)
          if (kind === "WRONGURL") await git(fixture.repo.directory, "remote", "set-url", "--push", "origin", pathToFileURL(other).href)
          if (kind === "MULTIURL") {
            await git(fixture.repo.directory, "remote", "set-url", "--push", "origin", pathToFileURL(fixture.repo.remote.origin).href)
            await git(fixture.repo.directory, "remote", "set-url", "--add", "--push", "origin", pathToFileURL(other).href)
          }
          if (kind === "REWRITE") await git(fixture.repo.directory, "config", `url.${pathToFileURL(other).href}.insteadOf`, "https://fixture-unused.invalid/")
        })
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(0)
          expect(yield* presence(fixture.repo)).toBe(false)
        }))
      }
    }))

  it.live("a Git ignored path or text normalization that changes the actual stage OID aborts the bundle", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      for (const kind of ["IGNORE", "FILTER"] as const) {
        const fixture = yield* open("RV" + kind, true)
        yield* Effect.promise(async () => {
          const worktree = path.join(fixture.repo.root, "card-1")
          await fs.writeFile(path.join(worktree, kind === "IGNORE" ? ".gitignore" : ".gitattributes"),
            kind === "IGNORE" ? ".atlas/blobs/\n" : ".atlas/blobs/** text eol=lf\n")
          await commit(worktree, "exercise fixture Git path treatment")
          await git(worktree, "push", "--quiet", "origin", "card-1")
        })
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(1)
          expect(fixture.control.source).toBeDefined()
          expect(yield* origin(fixture.repo, `bundle-${fixture.repo.key}-1`)).toBe("")
        }))
      }
    }))

  it.live("ordinary off records retain the existing unpinned visibility request", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const fixture = yield* open("RVOFFHOST", true)
      fixture.repo.remote.defaultHostPrivate = false
      yield* scopedGrant(undefined, Effect.gen(function* () {
        yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
        yield* board.queueTick()
        expect(fixture.control.requests).toHaveLength(0)
        const reads = fixture.repo.remote.calls.filter((args) => args.includes(".private"))
        expect(reads).toEqual([["api", `repos/${fixture.grant.repo}`, "--jq", ".private"]])
        expect(yield* presence(fixture.repo)).toBe(false)
        expect(yield* origin(fixture.repo, `bundle-${fixture.repo.key}-1`)).toMatch(/^[0-9a-f]{40}$/)
      }))
    }))

  it.live("the first candidate publication requires fresh positive visibility after the archive write", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      for (const [kind, visibility] of [
        ["STABLE", true], ["PUBLIC", false], ["UNKNOWN", null], ["ERROR", undefined],
      ] as const) {
        const fixture = yield* open("RVCAND" + kind, true)
        // The default host is positively private even when the actual
        // github.com destination becomes public or cannot be established.
        fixture.repo.remote.defaultHostPrivate = true
        const base = yield* origin(fixture.repo, "main")
        const visibilityReads = () => {
          const reads = fixture.repo.remote.calls.filter((args) => args.includes(".private"))
          for (const args of reads)
            expect(args).toEqual(["api", `repos/${fixture.grant.repo}`, "--jq", ".private", "--hostname", "github.com"])
          return reads.length
        }
        fixture.control.afterWrite = Effect.sync(() => {
          expect(visibilityReads()).toBe(1)
          fixture.repo.remote.private = visibility
        })
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(1)
          expect(visibilityReads()).toBe(2)
          const head = yield* origin(fixture.repo, `bundle-${fixture.repo.key}-1`)
          expect(yield* origin(fixture.repo, "main")).toBe(base)
          expect(yield* recorded(fixture.repo)).not.toContain(fixture.grant.taskId)
          expect(yield* presence(fixture.repo)).toBe(visibility === true)
          expect(fixture.repo.remote.calls.some((args) => args[0] === "pr" && args[1] === "create")).toBe(visibility === true)
          if (visibility === true) expect(head).toMatch(/^[0-9a-f]{40}$/)
          else expect(head).toBe("")
          expect((yield* row(fixture.repo, 1)).issue.stage).toBe("queue")
          // Inspect actual bare-origin object custody as well as refs. No
          // candidate branch removal could disguise transferred archive bytes.
          const blobID = fileProof(chunkPath, fixtureChunk).gitSHA1
          const transferred = yield* Effect.promise(async () =>
            (await Bun.$`git --git-dir ${fixture.repo.remote.origin} cat-file -e ${blobID}`.quiet().nothrow()).exitCode === 0)
          expect(transferred).toBe(visibility === true)
          if (visibility === true) {
            fixture.repo.remote.conclusion = "SUCCESS"
            yield* board.queueTick()
            expect(visibilityReads()).toBe(3)
            expect(yield* origin(fixture.repo, "main")).toBe(head)
            expect((yield* row(fixture.repo, 1)).issue.stage).toBe("shipped")
          }
        }))
      }
    }))

  it.live("marked final base publication refuses a grant or private-visibility change after the tested branch", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      for (const kind of ["REVOKEDFINAL", "PUBLICFINAL", "UNKNOWNFINAL"] as const) {
        const fixture = yield* open("RV" + kind, true)
        const base = yield* origin(fixture.repo, "main")
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(1)
          expect(yield* presence(fixture.repo)).toBe(true)
          if (kind === "REVOKEDFINAL") delete process.env[KEY]
          else fixture.repo.remote.private = kind === "PUBLICFINAL" ? false : undefined
          fixture.repo.remote.conclusion = "SUCCESS"
          yield* board.queueTick()
          expect(yield* origin(fixture.repo, "main")).toBe(base)
          expect(fixture.control.requests).toHaveLength(1)
          expect(yield* recorded(fixture.repo)).not.toContain(fixture.grant.taskId)
        }))
      }
    }))

  it.live("marked settlement rejects a later coordinated PR identity even at the identical tested head", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const { db } = yield* Database.Service
      const fixture = yield* open("RVFINALSWAP", true)
      const base = yield* origin(fixture.repo, "main")
      yield* scopedGrant(fixture.grant, Effect.gen(function* () {
        yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
        yield* board.queueTick()
        expect(yield* presence(fixture.repo)).toBe(true)
        const member = yield* db.select().from(BoardBundleMemberTable)
          .where(eq(BoardBundleMemberTable.issue_id, fixture.issue)).get().pipe(Effect.orDie)
        expect(member).toBeDefined()
        if (!member) return
        // Real alternate PR branch at the very same tested commit; both
        // Board identity rows now agree, but their attempted mutation is newer
        // than the immutable selected bundle-member cut.
        yield* Effect.promise(() => git(fixture.repo.remote.origin, "update-ref", "refs/heads/replacement", member.head_sha))
        fixture.repo.remote.pulls.set(2, "replacement")
        yield* db.update(BoardIssueTable).set({ branch: "replacement", pr_number: 2,
          ci_pr_revision: sql`${BoardIssueTable.ci_pr_revision} + 1` })
          .where(eq(BoardIssueTable.id, fixture.issue)).run().pipe(Effect.orDie)
        yield* db.update(BoardAttemptTable).set({ branch: "replacement", pr_number: 2, time_updated: member.time_created + 1 })
          .where(eq(BoardAttemptTable.issue_id, fixture.issue)).run().pipe(Effect.orDie)
        fixture.repo.remote.conclusion = "SUCCESS"
        yield* board.queueTick()
        expect(yield* origin(fixture.repo, "main")).toBe(base)
        expect((yield* row(fixture.repo, 1)).issue.stage).not.toBe("shipped")
        expect(fixture.control.requests).toHaveLength(1)
      }))
    }))

  it.live("marked bookkeeping uses exact fetch origin, and real already-landed base never replays", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      for (const exact of [false, true]) {
        const fixture = yield* open(exact ? "RVRECOVERY" : "RVFETCHSWAP", true)
        const base = yield* origin(fixture.repo, "main")
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(yield* presence(fixture.repo)).toBe(true)
          const head = yield* origin(fixture.repo, `bundle-${fixture.repo.key}-1`)
          yield* Effect.promise(async () => {
            if (exact) {
              // Emulate host loss after the exact authorized base push but
              // before recording the transaction; no archive replay allowed.
              await git(fixture.repo.remote.origin, "update-ref", "refs/heads/main", head)
            } else {
              // A different actual bare fetch origin contains the tested
              // bundle in main; the granted destination's real main does not.
              const other = path.join(fixture.repo.root, "false-landed.git")
              await git(fixture.repo.root, "init", "--bare", other)
              await git(fixture.repo.directory, "push", "--quiet", other, `${head}:refs/heads/main`)
              await git(fixture.repo.directory, "remote", "set-url", "--push", "origin", pathToFileURL(fixture.repo.remote.origin).href)
              await git(fixture.repo.directory, "remote", "set-url", "origin", pathToFileURL(other).href)
            }
          })
          delete process.env[KEY]
          fixture.repo.remote.conclusion = "SUCCESS"
          yield* board.queueTick()
          expect(yield* origin(fixture.repo, "main")).toBe(exact ? head : base)
          expect((yield* row(fixture.repo, 1)).issue.stage === "shipped").toBe(exact)
          expect(fixture.control.requests).toHaveLength(1)
        }))
      }
    }))

  it.live("replacement refs cannot hide the actual marked commit at revoked final publication", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const fixture = yield* open("RVREPLACEFINAL", true)
      const base = yield* origin(fixture.repo, "main")
      yield* scopedGrant(fixture.grant, Effect.gen(function* () {
        yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
        yield* board.queueTick()
        expect(yield* presence(fixture.repo)).toBe(true)
        const head = yield* origin(fixture.repo, "bundle-RVREPLACEFINAL-1")
        yield* Effect.promise(() => git(fixture.repo.directory, "replace", head, base))
        delete process.env[KEY]
        fixture.repo.remote.conclusion = "SUCCESS"
        yield* board.queueTick()
        expect(yield* origin(fixture.repo, "main")).toBe(base)
        expect((yield* row(fixture.repo, 1)).issue.stage).not.toBe("shipped")
        expect(fixture.control.requests).toHaveLength(1)
      }))
    }))

  it.live("partial export failure or revocation after a write aborts the owned scratch and never pushes", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const { db } = yield* Database.Service
      for (const kind of ["partial-failure", "revoke", "permission-revoke", "durable-revoke"] as const) {
        const fixture = yield* open(kind === "partial-failure" ? "RVFAIL" : kind === "revoke" ? "RVREVOKE" :
          kind === "permission-revoke" ? "RVPERM" : "RVDURABLE", true)
        fixture.control.kind = kind
        const denied = [{ permission: "context_recall", pattern: "*", action: "deny" as const }]
        if (kind === "durable-revoke") fixture.control.mutatePermission = db.update(SessionTable).set({ permission: denied })
          .where(eq(SessionTable.id, SessionSchema.ID.make(fixture.grant.sessionId))).run().pipe(Effect.orDie, Effect.asVoid)
        const base = yield* origin(fixture.repo, "main")
        yield* scopedGrant(fixture.grant, Effect.gen(function* () {
          yield* board.queue({ project: fixture.repo.key, number: 1, reason: "Verified." })
          yield* board.queueTick()
          expect(fixture.control.requests).toHaveLength(1)
          expect(fixture.control.source).toBeDefined()
          expect(yield* origin(fixture.repo, `bundle-${fixture.repo.key}-1`)).toBe("")
          expect(yield* origin(fixture.repo, "main")).toBe(base)
          if (kind === "durable-revoke") {
            const saved = yield* db.select({ permission: SessionTable.permission }).from(SessionTable)
              .where(eq(SessionTable.id, SessionSchema.ID.make(fixture.grant.sessionId))).get().pipe(Effect.orDie)
            expect(saved?.permission).toEqual(denied)
          }
          expect(yield* Effect.promise(() => fs.stat(fixture.control.requests[0].root).then(() => true, () => false))).toBe(false)
        }))
      }
    }))
})
