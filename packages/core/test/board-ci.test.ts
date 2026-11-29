import { describe, expect, test } from "bun:test"
import fs from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { Effect, Exit } from "effect"
import { Board } from "@orchestra/core/board/board"
import { BoardCi } from "@orchestra/core/board/ci"
import { completion } from "../src/board/ci-identity"
import { request, title } from "../src/board/ci-workflow"
import { Credential } from "@orchestra/core/credential"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { AppProcess } from "@orchestra/core/process"
import { ProjectSchema } from "@orchestra/core/project/schema"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { git } from "./fixture/git"
import { testEffect } from "./lib/effect"

type WorkflowArtifact = { id: number; name: string; expired: boolean; digest: string | null }
type WorkflowRun = { id: number; head_sha: string; display_title: string; run_attempt: number; status: string; conclusion: string | null; html_url: string }
const remotes = new Map<string, {
  sha: string; tree: string; titles: string[]; runs: WorkflowRun[];
  jobs: Array<{ id: number; name: string; status: string; conclusion: string | null }>
  artifacts?: WorkflowArtifact[]; failJobs?: boolean
}>()

const gh = (args: ReadonlyArray<string>) => Effect.sync(() => {
  const repo = args[0] === "api" ? args[1]?.split("/").slice(1, 3).join("/") : args[args.indexOf("-R") + 1]
  const remote = repo ? remotes.get(repo) : undefined
  if (!remote) return { exitCode: 1, stdout: "", stderr: "unknown repository" }
  const response = (value: unknown) => ({ exitCode: 0, stdout: JSON.stringify(value), stderr: "" })
  if (args[0] === "workflow") {
    remote.titles.push((args[args.indexOf("-f") + 1] ?? "").split("=").slice(1).join("="))
    return response({})
  }
  if (args[1]?.includes("/branches/")) return response({ commit: { sha: remote.sha, commit: { tree: { sha: remote.tree } } } })
  if (args[1]?.includes("/workflows/")) return response({ workflow_runs: remote.runs })
  if (args[1]?.includes("/jobs?")) return remote.failJobs ? { exitCode: 1, stdout: "", stderr: "unavailable" } : response({ total_count: remote.jobs.length, jobs: remote.jobs })
  if (args[1]?.includes("/artifacts?")) return response({ total_count: remote.artifacts?.length ?? 0, artifacts: remote.artifacts ?? [] })
  const id = Number(args[1]?.split("/").at(-1))
  return response(remote.runs.find((run) => run.id === id) ?? {})
})

// What turbo would report as the card's affected packages; a test sets it before it runs ci_run.
let touched: ReadonlyArray<string> | undefined = []

// The scoped command is a real script in the card's worktree: it passes while the file `verdict` reads "pass".
const it = testEffect(
  AppNodeBuilder.build(LayerNode.group([Board.node, Database.node, EventV2.node, Credential.node]), [
    [
      Board.node,
      makeGlobalNode({
        service: Board.Service,
        layer: Board.layerWith({ affected: () => Effect.sync(() => touched), gh }),
        deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
      }),
    ],
  ]),
)

const CHECK = `process.exit((await Bun.file(new URL("verdict", import.meta.url)).text()).trim() === "pass" ? 0 : 1)\n`

describe("BoardCi", () => {
  it.live("a scoped green is keyed by tree: it survives a commit with the same tree and drops after an edit", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIT", { scoped: { tests: "bun check.ts {files}", workflows: [] }, merge: "merge" })
      yield* board.project({ key: "CIT", name: "Checks", repo: card.directory, reason: "Start." })
      yield* board.issue({ project: "CIT", title: "Code", branch: "card-1", reason: "Plan." })

      yield* write(card.worktree, "verdict", "pass\n")
      const green = yield* board.ciRun({ project: "CIT", issue: 1 })
      expect(green.state).toBe("scoped-green")
      expect(green.checks).toEqual([expect.objectContaining({ kind: "scoped", command: "bun check.ts", outcome: "pass", treeSha: green.tree })])

      // Maestro's commit in land keeps the tree, so the green stands and nothing runs again.
      yield* Effect.promise(() => commit(card.worktree, "verdict"))
      const committed = yield* board.ciRun({ project: "CIT", issue: 1 })
      expect(committed.tree).toBe(green.tree)
      expect(committed.state).toBe("scoped-green")
      expect(committed.checks.map((check) => check.id)).toEqual(green.checks.map((check) => check.id))

      yield* write(card.worktree, "verdict", "fail\n")
      const edited = yield* board.ciRun({ project: "CIT", issue: 1, run: false })
      expect(edited.tree).not.toBe(green.tree)
      expect(edited.state).toBeNull()
      expect(edited.checks).toEqual([])

      const red = yield* board.ciRun({ project: "CIT", issue: 1 })
      expect(red.state).toBe("scoped-red")
      expect(red.checks).toEqual([expect.objectContaining({ outcome: "fail", treeSha: edited.tree })])
    }),
  )

  it.live("a repository with no contract and no CI runs nothing and says so", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIN")
      yield* board.project({ key: "CIN", name: "None", repo: card.directory, reason: "Start." })
      yield* board.issue({ project: "CIN", title: "Code", branch: "card-1", reason: "Plan." })

      const result = yield* board.ciRun({ project: "CIN", issue: 1 })
      expect(result.state).toBeNull()
      expect(result.checks).toEqual([])
      expect(result.notes.join(" ")).toContain("land's verification only")
    }),
  )

  it.live("a command that passes after changing its input tree cannot record green for the earlier tree", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIDR", { scoped: { tests: "bun check.ts" } })
      yield* board.project({ key: "CIDR", name: "Tree drift", repo: card.directory, reason: "Start." })
      yield* board.issue({ project: "CIDR", title: "Changing inputs", branch: "card-1", reason: "Plan." })
      yield* write(card.worktree, "check.ts", 'await Bun.write(new URL("verdict", import.meta.url), "changed during execution"); process.exit(0)\n')
      const result = yield* board.ciRun({ project: "CIDR", issue: 1 })
      expect(result.state).toBeNull()
      expect(result.checks).toHaveLength(1)
      expect(result.checks[0]?.outcome).toBe("error")
      expect(result.checks[0]?.failing.join(" ")).toContain("worktree changed")
      const current = yield* board.ciRun({ project: "CIDR", issue: 1, run: false })
      expect(current.tree).not.toBe(result.tree)
      expect(current.checks).toEqual([])
    }),
  )

  it.live("a card that changes no workspace package records an explicit none check instead of needing package", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CID", {
        scoped: { tests: "bun run test:ci {package} {files}", workflows: [] },
        lanes: { by: "turbo", global: ["package.json"] },
        merge: "merge",
      })
      yield* board.project({ key: "CID", name: "Docs", repo: card.directory, reason: "Start." })
      yield* board.issue({ project: "CID", title: "Docs", branch: "card-1", reason: "Plan." })
      yield* write(card.worktree, "guide.md", "# Guide\n")

      touched = ["//"]
      const green = yield* board.ciRun({ project: "CID", issue: 1 })
      expect(green.state).toBe("scoped-green")
      expect(green.checks).toEqual([expect.objectContaining({ kind: "scoped", command: BoardCi.UNTOUCHED, outcome: "pass", treeSha: green.tree })])
      expect(green.notes.join(" ")).toContain("nothing to test")
      const again = yield* board.ciRun({ project: "CID", issue: 1 })
      expect(again.checks.map((check) => check.id)).toEqual(green.checks.map((check) => check.id))

      touched = ["@orchestra/core"]
      yield* write(card.worktree, "guide.md", "# Guide, edited\n")
      const code = yield* board.ciRun({ project: "CID", issue: 1 }).pipe(Effect.exit)
      expect(JSON.stringify(code)).toContain("it changes @orchestra/core")

      touched = []
      yield* write(card.worktree, "package.json", "{}\n")
      const global = yield* board.ciRun({ project: "CID", issue: 1 }).pipe(Effect.exit)
      expect(JSON.stringify(global)).toContain("verified affected-package plan")

      touched = undefined
      yield* Effect.promise(() => fs.rm(path.join(card.worktree, "package.json")))
      const unknown = yield* board.ciRun({ project: "CID", issue: 1 }).pipe(Effect.exit)
      expect(JSON.stringify(unknown)).toContain("turbo could not tell")
      touched = []
    }),
  )

  it.live("every affected package needs a receipt and an unrelated package cannot claim coverage", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIP", { scoped: { tests: "bun check.ts {package} {files}" }, merge: "merge" })
      yield* board.project({ key: "CIP", name: "Complete scope", repo: card.directory, reason: "Start." })
      yield* board.issue({ project: "CIP", title: "Two packages", branch: "card-1", reason: "Plan." })
      yield* write(card.worktree, "verdict", "pass\n")
      touched = ["@orchestra/core", "@orchestra/server"]
      const first = yield* board.ciRun({ project: "CIP", issue: 1, package: "core", files: ["test/core.test.ts"] })
      expect(first.state).toBeNull()
      expect(first.checks[0]?.receipt).toMatchObject({ kind: "scoped", package: "@orchestra/core", required: ["@orchestra/core", "@orchestra/server"] })
      const wrong = yield* board.ciRun({ project: "CIP", issue: 1, package: "unrelated" }).pipe(Effect.exit)
      expect(JSON.stringify(wrong)).toContain("does not identify one required CI obligation")
      const report = yield* board.ciRun({ project: "CIP", issue: 1, run: false })
      expect(report.notes.join(" ")).toContain("@orchestra/core, @orchestra/server")
      const server = yield* board.ciRun({ project: "CIP", issue: 1, package: "server" })
      expect(server.state).toBeNull()
      const complete = yield* board.ciRun({ project: "CIP", issue: 1, package: "core" })
      expect(complete.state).toBe("scoped-green")
      expect(complete.checks).toHaveLength(3)
      touched = []
    }),
  )

  it.live("a prior partial run never satisfies a full dispatch, and reruns retain attempt identity", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIW", { scoped: { workflows: ["typecheck.yml"], receipts: { "typecheck.yml": { input: "orchestra_request", inputs: { packages: "" }, jobs: ["typecheck"] } } }, merge: "merge" })
      yield* board.project({ key: "CIW", name: "Workflow identity", repo: card.directory, github_repo: "acme/CIW", reason: "Start." })
      yield* board.issue({ project: "CIW", title: "Full check", branch: "card-1", reason: "Plan." })
      const sha = (yield* Effect.promise(() => fs.readFile(path.join(card.directory, ".git", "refs", "heads", "card-1"), "utf8"))).trim()
      const tree = (yield* board.ciRun({ project: "CIW", issue: 1, run: false })).tree
      const run: WorkflowRun = { id: 10, head_sha: sha, display_title: "partial core check", run_attempt: 1, status: "completed", conclusion: "success", html_url: "https://github.com/acme/CIW/actions/runs/10" }
      const remote = { sha, tree, titles: [] as string[], runs: [run], artifacts: [] as WorkflowArtifact[], failJobs: false,
        jobs: [{ id: 1, name: "typecheck", status: "completed", conclusion: "success" as string | null }] }
      remotes.set("acme/CIW", remote)
      const sent = yield* board.ciRun({ project: "CIW", issue: 1 })
      expect(sent.state).toBeNull()
      expect(remote.titles).toHaveLength(1)
      expect(remote.titles[0]).toMatch(/^orchestra-ci:bck_.*:[a-f0-9]{64}$/)
      const waiting = yield* board.ciRun({ project: "CIW", issue: 1, run: false })
      expect(waiting.state).toBeNull()
      expect(waiting.checks[0]?.url).toBeNull()
      const actual = { ...run, id: 20, display_title: remote.titles[0]!, html_url: "https://github.com/acme/CIW/actions/runs/20" }
      remote.runs.push(actual)
      const proof = completion({ request: remote.titles[0]!, workflow: "typecheck.yml", source: sha, tree, requestInput: "orchestra_request",
        inputs: { packages: "" }, jobs: ["typecheck"], runId: actual.id, attempt: actual.run_attempt })
      remote.artifacts.push({ id: 70, name: proof.name, expired: false, digest: `sha256:${"c".repeat(64)}` })
      const passed = yield* board.ciRun({ project: "CIW", issue: 1, run: false })
      expect(passed.state).toBe("scoped-green")
      expect(passed.checks[0]?.receipt).toMatchObject({ runId: 20, runAttempt: 1, workflowSha: sha })
      actual.run_attempt = 2
      remote.failJobs = true
      const unavailable = yield* board.ciRun({ project: "CIW", issue: 1, run: false })
      expect(unavailable.state).toBeNull()
      expect(unavailable.checks[0]?.receipt).toMatchObject({ runAttempt: 2, artifact: null })
      remote.failJobs = false
      actual.status = "in_progress"
      actual.conclusion = null
      const retrying = yield* board.ciRun({ project: "CIW", issue: 1, run: false })
      expect(retrying.state).toBeNull()
      expect(retrying.checks[0]?.url?.endsWith("/attempts/2")).toBe(true)
      actual.status = "completed"
      actual.conclusion = "failure"
      remote.jobs[0]!.conclusion = "failure"
      const failed = yield* board.ciRun({ project: "CIW", issue: 1, run: false })
      expect(failed.state).toBe("scoped-red")
      expect(failed.checks[0]?.receipt).toMatchObject({ runId: 20, runAttempt: 2 })
      remotes.delete("acme/CIW")
    }),
  )

  it.live("a consumer workflow without receipt support is not sent an undeclared input", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIU", { scoped: { workflows: ["legacy.yml"] }, merge: "merge" })
      yield* board.project({ key: "CIU", name: "Unsupported", repo: card.directory, github_repo: "acme/CIU", reason: "Start." })
      yield* board.issue({ project: "CIU", title: "Check", branch: "card-1", reason: "Plan." })
      const remote = { sha: "a".repeat(40), tree: "b".repeat(40), titles: [] as string[], runs: [], jobs: [] }
      remotes.set("acme/CIU", remote)
      const result = yield* board.ciRun({ project: "CIU", issue: 1 })
      expect(result.state).toBeNull()
      expect(result.notes.join(" ")).toContain("no valid dispatch receipt capability")
      expect(remote.titles).toEqual([])
      remotes.delete("acme/CIU")
    }),
  )

  it.live("a completed workflow with a missing matrix member cannot prove its obligation", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const jobs = ["unit (1)", "unit (2)"]
      const card = yield* repository("CIM", { scoped: { workflows: ["matrix.yml"], receipts: { "matrix.yml": { input: "request", jobs } } } })
      yield* board.project({ key: "CIM", name: "Matrix", repo: card.directory, github_repo: "acme/CIM", reason: "Start." })
      yield* board.issue({ project: "CIM", title: "Matrix proof", branch: "card-1", reason: "Plan." })
      const sha = (yield* Effect.promise(() => fs.readFile(path.join(card.directory, ".git", "refs", "heads", "card-1"), "utf8"))).trim()
      const tree = (yield* board.ciRun({ project: "CIM", issue: 1, run: false })).tree
      const remote = { sha, tree, titles: [] as string[], runs: [] as WorkflowRun[], artifacts: [] as WorkflowArtifact[],
        jobs: [{ id: 1, name: jobs[0]!, status: "completed", conclusion: "success" }] }
      remotes.set("acme/CIM", remote)
      yield* board.ciRun({ project: "CIM", issue: 1 })
      remote.runs.push({ id: 30, head_sha: sha, display_title: remote.titles[0]!, run_attempt: 1, status: "completed", conclusion: "success", html_url: "https://github.com/acme/CIM/actions/runs/30" })
      const proof = completion({ request: remote.titles[0]!, workflow: "matrix.yml", source: sha, tree, requestInput: "request", inputs: {}, jobs, runId: 30, attempt: 1 })
      remote.artifacts.push({ id: 90, name: proof.name, expired: false, digest: `sha256:${"e".repeat(64)}` })
      const incomplete = yield* board.ciRun({ project: "CIM", issue: 1, run: false })
      expect(incomplete.state).toBeNull()
      expect(incomplete.checks[0]?.outcome).toBe("error")
      remote.jobs.push({ id: 2, name: jobs[1]!, status: "completed", conclusion: "success" })
      remote.artifacts[0]!.digest = null
      expect((yield* board.ciRun({ project: "CIM", issue: 1, run: false })).state).toBeNull()
      remote.artifacts[0]!.digest = `sha256:${"e".repeat(64)}`
      remote.artifacts[0]!.expired = true
      expect((yield* board.ciRun({ project: "CIM", issue: 1, run: false })).state).toBeNull()
      remote.artifacts[0]!.expired = false
      expect((yield* board.ciRun({ project: "CIM", issue: 1, run: false })).state).toBe("scoped-green")
      remotes.delete("acme/CIM")
    }),
  )

  it.live("a contract that asks for any merge but merge is refused", () =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      const card = yield* repository("CIS", { scoped: { tests: "bun check.ts" }, merge: "squash" })
      yield* board.project({ key: "CIS", name: "Squash", repo: card.directory, reason: "Start." })
      yield* board.issue({ project: "CIS", title: "Code", branch: "card-1", reason: "Plan." })

      const refused = yield* board.ciRun({ project: "CIS", issue: 1 }).pipe(Effect.exit)
      expect(Exit.isFailure(refused)).toBe(true)
      expect(JSON.stringify(refused)).toContain("Board.RefusedError")
    }),
  )
})

// A repository on main with the contract committed, and a card worktree on branch card-1.
function repository(name: string, contract?: unknown) {
  return Effect.gen(function* () {
    const made = yield* Effect.promise(async () => {
      const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), `orchestra-board-ci-${name}-`)))
      const directory = path.join(root, "repo")
      await git(root, "-c", "init.defaultBranch=main", "init", directory)
      await fs.writeFile(path.join(directory, "check.ts"), CHECK)
      await fs.writeFile(path.join(directory, "verdict"), "fail\n")
      if (contract) {
        await fs.mkdir(path.join(directory, ".orchestra"))
        await fs.writeFile(path.join(directory, ".orchestra", "ci.json"), JSON.stringify(contract))
      }
      await commit(directory, ".")
      await git(directory, "worktree", "add", "-b", "card-1", path.join(root, "card-1"))
      return { directory, worktree: path.join(root, "card-1") }
    })
    const database = yield* Database.Service
    yield* database.db
      .insert(ProjectTable)
      .values({ id: ProjectSchema.ID.make(`prj_board_ci_${name}`), worktree: AbsolutePath.make(made.directory), sandboxes: [] })
      .run()
      .pipe(Effect.orDie)
    return made
  })
}

function write(directory: string, file: string, text: string) {
  return Effect.promise(() => fs.writeFile(path.join(directory, file), text))
}

async function commit(directory: string, file: string) {
  await git(directory, "add", file)
  await git(directory, "-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-m", "change")
}

test("failing reads the file of a TypeScript error", () => {
  expect(BoardCi.failing("src/x.ts:4:2 - error TS2345: y")).toEqual(["src/x.ts"])
})

test("the workflow producer refuses divergent inputs and separates simultaneous requests on one SHA", () => {
  const input = { workflow: "typecheck.yml", source: "a".repeat(40), tree: "b".repeat(40), capability: { input: "orchestra_request", inputs: { packages: "" }, jobs: ["typecheck"] } }
  const first = request({ ...input, id: "bck_first" })
  const second = request({ ...input, id: "bck_second" })
  const actual = { ...input, requestInput: input.capability.input, inputs: input.capability.inputs, jobs: input.capability.jobs, runId: 1, attempt: 1 }
  const one = completion({ ...actual, request: title(first) })
  const two = completion({ ...actual, request: title(second) })
  expect(one.name).not.toBe(two.name)
  expect(one.receipt.requestId).toBe("bck_first")
  expect(two.receipt.requestId).toBe("bck_second")
  expect(() => completion({ ...actual, request: title(first), inputs: { packages: "@orchestra/core" } })).toThrow("CI_RECEIPT_INPUT_SCOPE_MISMATCH")
  expect(() => completion({ ...actual, request: title(first), jobs: ["partial"] })).toThrow("CI_RECEIPT_INPUT_SCOPE_MISMATCH")
  expect(completion({ ...actual, request: title(first), attempt: 2 }).name).not.toBe(one.name)
})
