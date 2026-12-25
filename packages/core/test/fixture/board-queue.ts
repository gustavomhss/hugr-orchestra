import { mkdtempSync, writeFileSync } from "fs"
import fs from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { pathToFileURL } from "url"
import { and, asc, eq } from "drizzle-orm"
import { Effect, Layer, Logger } from "effect"
import { NodeFileSystem } from "@effect/platform-node"
import { Board } from "@orchestra/core/board/board"
import { BoardCi } from "@orchestra/core/board/ci"
import { plan, receipt } from "../../src/board/ci-scope"
import type { BoardRecord } from "@orchestra/core/board/record"
import type { RivetAtlas } from "@orchestra/core/rivet-atlas"
import { BoardActivityTable, BoardAttemptTable, BoardBundleTable, BoardCheckTable, BoardIssueTable, BoardNoteTable, BoardProjectTable, BoardQueueTable } from "@orchestra/core/board/sql"
import { Credential } from "@orchestra/core/credential"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { Logging } from "../../src/observability/logging"
import { AppProcess } from "@orchestra/core/process"
import { ProjectSchema } from "@orchestra/core/project/schema"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "../../src/session/recovery.sql"
import { SessionInputTable, SessionMessageTable, SessionTable } from "../../src/session/sql"
import { CheckID } from "@orchestra/schema/board"
import type { PrRecord } from "@orchestra/schema/board"
import { git } from "./git"
import { testEffect } from "../lib/effect"

// GitHub is a fake keyed by repo name that reads PR heads from each test's bare origin; git itself is real.
// `seeded` branches make a PR's full gate fail when every one of them is in its head; `baseRuns` is the base commit's check-runs.
type Remote = {
  origin: string
  private?: boolean | null
  defaultHostPrivate?: boolean | null
  pulls: Map<number, string>
  bodies: Map<number, string>
  conclusion: string
  seeded: ReadonlyArray<string>
  /** Branches whose full gate comes back CANCELLED (infrastructure, not code) on its first `infraAttempts` attempts. */
  cancelled: ReadonlyArray<string>
  infraAttempts: number
  /** Each PR's run attempt; a PR's gate is one Actions run numbered like the PR, and `gh run rerun` adds an attempt. */
  attempts: Map<number, number>
  /** The name of the one gating job, and the log it returns when it fails. */
  job: string
  log: string
  baseRuns: string
  calls: Array<ReadonlyArray<string>>
  /** Suspend a PR-head read so a test can deliver a receipt during queue admission. */
  beforeHead?: Effect.Effect<void>
  /** Lane gates started with `gh workflow run`; each run's one job concludes with `conclusion`, or fails when its commit holds every `seeded` branch. */
  dispatches: Array<{ id: number; workflow: string; branch: string; sha: string; createdAt: string }>
  /** Labels on a PR, by number. */
  labels: Map<number, ReadonlyArray<string>>
}
const remotes = new Map<string, Remote>()
/** Test-only exact correspondence between the fake GitHub repo and its real local push URL. */
export const fixtureRivetDestination = (url: string, repo: string) => {
  const remote = remotes.get(repo)
  return remote !== undefined && url === pathToFileURL(remote.origin).href
}


export const gh = (args: ReadonlyArray<string>, stdin?: string) =>
  Effect.promise(async () => {
    const repo = args[0] === "api" ? args[1]?.split("/").slice(1, 3).join("/") : args[args.indexOf("--repo") + 1]
    const remote = repo ? remotes.get(repo) : undefined
    if (!remote) return { exitCode: 1, stdout: "", stderr: "unknown repo" }
    remote.calls.push(args)
    if (args[0] === "api" && args[1] === `repos/${repo}` && args[2] === "--jq" && args[3] === ".private") {
      // Visibility on a different default CLI host is not the visibility of
      // the github.com repository corresponding to this bare fixture remote.
      const pinned = args.length === 6 && args[4] === "--hostname" && args[5] === "github.com"
      if (!pinned && args.length !== 4)
        return { exitCode: 1, stdout: "", stderr: "wrong privacy authority" }
      const visible = !pinned && remote.defaultHostPrivate !== undefined ? remote.defaultHostPrivate : remote.private
      return visible === undefined ? { exitCode: 1, stdout: "", stderr: "unknown privacy" }
        : { exitCode: 0, stdout: String(visible), stderr: "" }
    }
    const sha = async (branch: string) => (await Bun.$`git --git-dir ${remote.origin} rev-parse refs/heads/${branch}`.quiet().nothrow().text()).trim()
    const pull = args[0] === "api" ? args[1]?.match(/\/pulls\/(\d+)$/) : null
    if (pull) {
      if (remote.beforeHead) await Effect.runPromise(remote.beforeHead)
      const branch = remote.pulls.get(Number(pull[1])) ?? ""
      const labels = (remote.labels.get(Number(pull[1])) ?? []).map((name) => ({ name }))
      return { exitCode: 0, stdout: JSON.stringify({ head: { sha: await sha(branch), ref: branch }, labels }), stderr: "" }
    }
    if (args[0] === "api" && args[1]?.endsWith("/check-runs")) return { exitCode: 0, stdout: remote.baseRuns, stderr: "" }
    if (args[0] === "pr" && args[1] === "create") {
      const number = 100 + remote.pulls.size
      remote.pulls.set(number, args[args.indexOf("--head") + 1] ?? "")
      remote.bodies.set(number, stdin ?? "")
      return { exitCode: 0, stdout: `https://github.com/${repo}/pull/${number}\n`, stderr: "" }
    }
    if (args[0] === "pr" && args[1] === "view") {
      const headRefOid = await sha(remote.pulls.get(Number(args[2])) ?? "")
      const seededRed = remote.seeded.length > 0 && (await Promise.all(remote.seeded.map((branch) => contains(remote.origin, branch, headRefOid)))).every(Boolean)
      const cancelled = remote.cancelled.includes(remote.pulls.get(Number(args[2])) ?? "") && (remote.attempts.get(Number(args[2])) ?? 1) <= remote.infraAttempts
      const conclusion = seededRed ? "FAILURE" : cancelled ? "CANCELLED" : remote.conclusion
      const done = conclusion !== ""
      const rollup = [
        {
          name: remote.job,
          status: done ? "COMPLETED" : "IN_PROGRESS",
          conclusion: done ? conclusion : null,
          workflowName: "test",
          detailsUrl: `https://github.com/${repo}/actions/runs/${args[2]}/job/${args[2]}`,
        },
      ]
      return { exitCode: 0, stdout: JSON.stringify({ headRefOid, statusCheckRollup: rollup }), stderr: "" }
    }
    if (args[0] === "workflow" && args[1] === "run") {
      const branch = args[args.indexOf("--ref") + 1] ?? ""
      remote.dispatches.push({ id: remote.dispatches.length + 1, workflow: args[2] ?? "", branch, sha: await sha(branch), createdAt: new Date().toISOString() })
      return { exitCode: 0, stdout: "", stderr: "" }
    }
    if (args[0] === "run" && args[1] === "list") {
      const runs = remote.dispatches
        .filter((run) => run.branch === args[args.indexOf("--branch") + 1])
        .map((run) => ({ databaseId: run.id, workflowName: run.workflow.replace(/\.yml$/, ""), headSha: run.sha, createdAt: run.createdAt }))
      return { exitCode: 0, stdout: JSON.stringify(runs), stderr: "" }
    }
    if (args[0] === "run" && args[1] === "view" && args.includes("attempt,status"))
      return { exitCode: 0, stdout: JSON.stringify({ attempt: remote.attempts.get(Number(args[2])) ?? 1, status: "completed" }), stderr: "" }
    if (args[0] === "run" && args[1] === "rerun") remote.attempts.set(Number(args[2]), (remote.attempts.get(Number(args[2])) ?? 1) + 1)
    if (args[0] === "run" && args[1] === "view") {
      const run = remote.dispatches.find((item) => item.id === Number(args[2]))
      const seededRed = run !== undefined && remote.seeded.length > 0 && (await Promise.all(remote.seeded.map((branch) => contains(remote.origin, branch, run.sha)))).every(Boolean)
      const conclusion = seededRed ? "FAILURE" : remote.conclusion
      const done = conclusion !== ""
      const jobs = [
        {
          name: remote.job,
          status: done ? "completed" : "in_progress",
          conclusion: done ? conclusion.toLowerCase() : null,
          url: `https://github.com/${repo}/actions/runs/${args[2]}/job/1`,
        },
      ]
      return { exitCode: 0, stdout: JSON.stringify({ jobs }), stderr: "" }
    }
    if (args[0] === "pr" && args[1] === "edit") remote.bodies.set(Number(args[2]), stdin ?? "")
    if (args[0] === "api" && /\/actions\/jobs\/\d+\/logs$/.test(args[1] ?? "")) return { exitCode: 0, stdout: remote.log, stderr: "" }
    if (args[0] === "api") return { exitCode: 1, stdout: "", stderr: "not found" }
    return { exitCode: 0, stdout: "", stderr: "" }
  })

const GREEN_BASE = JSON.stringify([{ name: "test", status: "COMPLETED", conclusion: "SUCCESS" }])

// A unit job's log with one turbo package group: a bun test file that failed inside `@orchestra/ui:test`.
export const GROUPED = "##[group]@orchestra/ui:test\ntest\\a.test.ts:\r\n(fail) a > b [1.00ms]\r\n##[endgroup]\n"

const contains = async (origin: string, branch: string, sha: string) =>
  (await Bun.$`git --git-dir ${origin} merge-base --is-ancestor refs/heads/${branch} ${sha}`.quiet().nothrow()).exitCode === 0

// Stands in for Atlas's renderer: the bodies are the records themselves, so the test reads what the host filled in.
export const RENDER: BoardRecord.Port = {
  pr: (record) => JSON.stringify(record),
  bundle: (record) => JSON.stringify(record),
  trailer: (trailer) => `WP: ${trailer.WP}\nAttempt: ${trailer.Attempt}`,
}

const boardLayer = (env?: NodeJS.ProcessEnv, affected?: BoardCi.Deps["affected"], rivet?: RivetAtlas.Port, filename?: string) =>
  AppNodeBuilder.build(LayerNode.group([Board.node, Database.node, EventV2.node, Credential.node, AppProcess.node]), [
    ...(filename ? [[Database.node, makeGlobalNode({
      service: Database.Service, layer: Database.layerFromPath(filename), deps: [],
    })] as const] : []),
    [
      Board.node,
      makeGlobalNode({
        service: Board.Service,
        layer: Board.layerWith({ gh, record: RENDER, env, affected, rivet,
          ...(rivet ? { rivetDestination: fixtureRivetDestination } : {}) }),
        deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
      }),
    ],
  ])

const build = (env?: NodeJS.ProcessEnv, affected?: BoardCi.Deps["affected"], rivet?: RivetAtlas.Port) =>
  testEffect(boardLayer(env, affected, rivet))

export const it = build()
export const rivetIt = (rivet: RivetAtlas.Port) => build(undefined, undefined, rivet)
export const rivetRestoreLayer = (rivet: RivetAtlas.Port, filename: string) => boardLayer(undefined, undefined, rivet, filename)

/** Actual configured local file sink and synthetic unregistered remote sink. */
export function observeExportReason<E, R>(file: string, work: Effect.Effect<void, E, R>) {
  return Effect.gen(function* () {
    const remote: unknown[] = []
    const marker = "rivet: explicit context export skipped"
    const external = Logger.make((entry) => {
      if ((JSON.stringify(entry.message) ?? "").includes(marker)) remote.push(entry.message)
    })
    yield* work.pipe(
      Effect.annotateLogs({ fixture: "RIVET_TEST_PRIVATE_ANNOTATION" }),
      Effect.withLogSpan("RIVET_TEST_PRIVATE_SPAN"),
      Effect.provide(Logger.layer([...Logging.loggers(file), external], { mergeWithExisting: false }).pipe(
        Layer.provide(NodeFileSystem.layer), Layer.orDie)),
      Effect.scoped,
    )
    const raw = yield* Effect.promise(() => fs.readFile(file, "utf8"))
    return { local: raw.split("\n").filter((line) => line.includes(marker)), remote }
  })
}

// The scoped rerun scenarios model the one package named by GROUPED, without an installed workspace.
const scopedAffected = () => Effect.succeed(["@orchestra/ui"])
export const scopedIt = build(undefined, scopedAffected)

// A `bun` on PATH that answers turbo's dry run with whatever `affected.json` holds, so a test picks the affected set without a workspace.
// It writes the parents of the commit it ran on and that commit's files to `turbo-head.txt`, so a test sees which tree
// turbo read the workspace graph from.
const turbo = syncDir()
export const AFFECTED = path.join(turbo, "affected.json")
export const TURBO_HEAD = path.join(turbo, "turbo-head.txt")
export const itTurbo = build({ ...process.env, PATH: `${turbo}${path.delimiter}${process.env.PATH ?? ""}` })

function syncDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "orchestra-board-turbo-"))
  writeFileSync(path.join(dir, "bun"), `#!/bin/sh\ngit rev-parse HEAD^1 HEAD^2 > "$(dirname "$0")/turbo-head.txt"\ngit ls-files >> "$(dirname "$0")/turbo-head.txt"\ncat "$(dirname "$0")/affected.json"\n`, { mode: 0o755 })
  return dir
}

// The queue with lanes: `affected` stands in for turbo, mapping every changed `packages/<name>/` path to `<name>`.
const laneAffected = (directory: string, from: string, to: string) =>
  Effect.promise(async () =>
    [
      ...new Set(
        (await Bun.$`git -C ${directory} diff --name-only ${from}...${to}`.quiet().text())
          .split("\n")
          .flatMap((file) => file.match(/^packages\/([^/]+)\//)?.slice(1) ?? []),
      ),
    ].toSorted(),
  )

export const laneIt = testEffect(
  AppNodeBuilder.build(LayerNode.group([Board.node, Database.node, EventV2.node, Credential.node, AppProcess.node]), [
    [
      Board.node,
      makeGlobalNode({
        service: Board.Service,
        layer: Board.layerWith({
          gh,
          record: RENDER,
          affected: laneAffected,
        }),
        deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
      }),
    ],
  ]),
)

export const RECORD = { intent: "Say hello.", decisions: "None worth noting.", not_covered: "Nothing.", risk: { level: "low" as const } }


type Repo = {
  readonly root: string; readonly directory: string; readonly key: string; readonly remote: Remote
  readonly affected: NonNullable<BoardCi.Deps["affected"]>
}

// A repository on main with a contract that bundles two cards, pushed to a bare origin GitHub knows as acme/<key>.
// With `lanes`, base also carries a `turbo.json` (the workspace graph lanes need) and union-merged `.atlas` logs.
export function repository(key: string, size = 2, full?: object, scoped?: "script", lanes?: object) {
  return Effect.gen(function* () {
    const made = yield* Effect.promise(async () => {
      const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), `orchestra-board-queue-${key}-`)))
      const directory = path.join(root, "repo")
      const remote = path.join(root, "origin.git")
      // Forward slashes: on Windows `sh` reads backslashes in these paths as escapes.
      const script = path.join(root, "scoped.sh").replaceAll("\\", "/")
      await git(root, "init", "--bare", remote)
      await git(root, "-c", "init.defaultBranch=main", "init", directory)
      // Isolate synthetic repository bytes from the runner's platform defaults; explicit attributes still apply.
      await git(directory, "config", "--local", "core.autocrlf", "false")
      await fs.mkdir(path.join(directory, ".orchestra"))
      if (scoped) await fs.writeFile(script, `echo "$@" >> ${path.join(root, "runs.log").replaceAll("\\", "/")}\n[ -f fail.txt ] && [ ! -f fix.txt ] && exit 1\n[ -f x.txt ] && [ -f y.txt ] && exit 1\n[ -f packages/a/x.txt ] && [ -f packages/b/y.txt ] && exit 1\nexit 0\n`)
      await fs.writeFile(
        path.join(directory, ".orchestra", "ci.json"),
        JSON.stringify({ bundle: { size, waitMinutes: 600 }, merge: "merge", full, scoped: scoped ? { tests: `sh ${script} {package} {files}` } : undefined, lanes }),
      )
      if (lanes) await fs.writeFile(path.join(directory, "turbo.json"), "{}\n")
      if (lanes) await fs.writeFile(path.join(directory, ".gitattributes"), ".atlas/**/*.jsonl merge=union\n")
      await commit(directory, "base")
      await git(directory, "remote", "add", "origin", pathToFileURL(remote).href)
      await git(directory, "push", "--quiet", "origin", "main")
      return { root, directory, key, remote: { origin: remote, private: undefined as Remote["private"], defaultHostPrivate: undefined as Remote["private"], pulls: new Map<number, string>(), bodies: new Map<number, string>(), conclusion: "", seeded: [] as ReadonlyArray<string>, cancelled: [] as ReadonlyArray<string>, infraAttempts: 1, attempts: new Map<number, number>(), job: "unit (linux)", log: "", baseRuns: GREEN_BASE, calls: [] as Remote["calls"], beforeHead: undefined as Remote["beforeHead"], dispatches: [] as Remote["dispatches"], labels: new Map<number, ReadonlyArray<string>>() } }
    })
    remotes.set(`acme/${key}`, made.remote)
    const database = yield* Database.Service
    yield* database.db
      .insert(ProjectTable)
      .values({ id: ProjectSchema.ID.make(`prj_board_queue_${key}`), worktree: AbsolutePath.make(made.directory), sandboxes: [] })
      .run()
      .pipe(Effect.orDie)
    const board = yield* Board.Service
    yield* board.project({ key, name: key, repo: made.directory, github_repo: `acme/${key}`, reason: "Start." })
    return { ...made, affected: lanes ? laneAffected : scopedAffected }
  })
}

// A Review card whose branch adds `file` and is open as PR `number`.
export function card(repo: Repo, key: string, number: number, file: string, record: PrRecord = RECORD) {
  return Effect.gen(function* () {
    const branch = `card-${number}`
    yield* Effect.promise(async () => {
      const worktree = path.join(repo.root, branch)
      await git(repo.directory, "worktree", "add", "-b", branch, worktree)
      await fs.mkdir(path.dirname(path.join(worktree, file)), { recursive: true })
      await fs.writeFile(path.join(worktree, file), `${file}\n`)
      await commit(worktree, branch)
      await git(worktree, "push", "--quiet", "origin", branch)
    })
    repo.remote.pulls.set(number, branch)
    const board = yield* Board.Service
    const created = yield* board.issue({ project: key, title: branch, branch, pr: number, record, reason: "Plan." })
    if (!created.issue) return yield* Effect.die("The card was not created.")
    const database = yield* Database.Service
    yield* database.db.update(BoardIssueTable).set({ stage: "review" }).where(eq(BoardIssueTable.id, created.issue.id)).run().pipe(Effect.orDie)
  })
}

export function origin(repo: Repo, branch: string) {
  return Effect.promise(async () =>
    (await Bun.$`git --git-dir ${repo.remote.origin} rev-parse --verify --quiet refs/heads/${branch}`.quiet().nothrow().text()).trim(),
  )
}

export function stage(repo: Repo, number: number) {
  return row(repo, number).pipe(Effect.map((found) => found.issue.stage))
}

export function bundleStatuses(repo: Repo) {
  return Effect.gen(function* () {
    const database = yield* Database.Service
    const found = yield* database.db
      .select({ status: BoardBundleTable.status })
      .from(BoardBundleTable)
      .innerJoin(BoardProjectTable, eq(BoardProjectTable.id, BoardBundleTable.project_id))
      .where(eq(BoardProjectTable.key, repo.key))
      .orderBy(asc(BoardBundleTable.n))
      .all()
      .pipe(Effect.orDie)
    return found.map((item) => item.status)
  })
}

export function ejections(repo: Repo, number: number) {
  return Effect.gen(function* () {
    const found = yield* row(repo, number)
    const database = yield* Database.Service
    const activity = yield* database.db
      .select({ reason: BoardActivityTable.reason })
      .from(BoardActivityTable)
      .where(and(eq(BoardActivityTable.issue_id, found.issue.id), eq(BoardActivityTable.action, "bundle.dissolve")))
      .all()
      .pipe(Effect.orDie)
    return activity.map((item) => item.reason)
  })
}

export function notes(repo: Repo, number: number) {
  return Effect.gen(function* () {
    const found = yield* row(repo, number)
    const database = yield* Database.Service
    const rows = yield* database.db
      .select({ body: BoardNoteTable.body })
      .from(BoardNoteTable)
      .where(eq(BoardNoteTable.issue_id, found.issue.id))
      .all()
      .pipe(Effect.orDie)
    return rows.map((item) => item.body)
  })
}

export function queued(repo: Repo, number: number) {
  return row(repo, number).pipe(Effect.map((found) => found.queue))
}

export function row(repo: Repo, number: number) {
  return Effect.gen(function* () {
    const database = yield* Database.Service
    const found = yield* database.db
      .select({ issue: BoardIssueTable, queue: BoardQueueTable })
      .from(BoardIssueTable)
      .innerJoin(BoardProjectTable, eq(BoardProjectTable.id, BoardIssueTable.project_id))
      .leftJoin(BoardQueueTable, eq(BoardQueueTable.issue_id, BoardIssueTable.id))
      .where(and(eq(BoardProjectTable.key, repo.key), eq(BoardIssueTable.number, number)))
      .get()
      .pipe(Effect.orDie)
    if (!found) return yield* Effect.die(`${repo.key}-${number} is not on the board.`)
    return found
  })
}

// Seed one settled native attempt and its exact Board/Session owner and source rows.
export function seedRivetNativeAttempt(repo: Repo, number = 1) {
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

// Seed the prior scoped qualification whose later full-gate failure these queue scenarios diagnose.
// Git, the base-owned contract and receipt planning are real; only the prior pass outcome is fixture data.
export function passed(repo: Repo, number: number) {
  return Effect.gen(function* () {
    const tree = yield* Effect.promise(async () => (await Bun.$`git -C ${repo.directory} rev-parse card-${number}^{tree}`.quiet().text()).trim())
    const found = yield* row(repo, number)
    const database = yield* Database.Service
    const project = yield* database.db.select().from(BoardProjectTable).where(eq(BoardProjectTable.key, repo.key)).get().pipe(Effect.orDie)
    if (!project) return yield* Effect.die("The scoped fixture has no board project.")
    const proc = yield* AppProcess.Service
    const deps = {
      proc, gh, affected: repo.affected,
      quiet: (work) => database.db.transaction(work, { behavior: "immediate" }).pipe(Effect.orDie),
    } satisfies BoardCi.Deps
    const terms = yield* BoardCi.make(deps).contract(repo.directory, project)
    const scope = yield* plan(deps, repo.directory, tree, `card-${number}`, terms)
    if (!scope || !terms.scoped.tests || scope.required.length === 0)
      return yield* Effect.die("The scoped fixture must have a complete, nonempty package plan.")
    const template = terms.scoped.tests
    return yield* Effect.forEach(scope.required, (name) => Effect.gen(function* () {
      const proof = receipt(scope, name, [])
      const check = {
        id: CheckID.create(), issue_id: found.issue.id, attempt: found.issue.attempts, kind: "scoped" as const,
        command: (yield* BoardCi.command(template, { package: name }, `${repo.key}-${number}`)).join(" "),
        tree_sha: tree, outcome: "pass" as const, receipt: proof, failing: [], started_at: 0, ended_at: 120_000,
      }
      yield* database.db.insert(BoardCheckTable).values(check).run().pipe(Effect.orDie)
      return check
    }))
  })
}

// The lines the scoped stand-in logged: one per run, with its package and files.
export function runs(repo: Repo) {
  return Effect.promise(async () =>
    (await fs.readFile(path.join(repo.root, "runs.log"), "utf8").catch(() => "")).split("\n").filter(Boolean),
  )
}

export async function commit(directory: string, message: string) {
  await git(directory, "add", ".")
  await git(directory, "-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "--quiet", "-m", message)
}
