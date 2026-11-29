export * as BoardCi from "./ci"

import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import { Clock, Effect, Option, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { Board } from "@orchestra/schema/board"
import type { AppProcess } from "../process"
import { which } from "../util/which"
import type { BoardGithub } from "./github"
import type { BoardQueue } from "./queue"
import { plan, receipt, selected } from "./ci-scope"
import { compatible, makeWorkflowChecks } from "./ci-workflow"
import { BoardCheckTable } from "./sql"
import { loadIssue, loadProject, NotFoundError, RefusedError, worktree } from "./shared"
import type { IssueRow, ProjectRow, Tx } from "./shared"

// CI facts (docs/specs/maestro-lead/merge-queue.md section 5): the `.orchestra/ci.json` contract, `ci_run`, and the
// `board_check` ledger keyed by tree. The scoped state is derived from that ledger on every read and never stored.

export interface Deps {
  readonly quiet: <A>(work: (tx: Tx) => Effect.Effect<A, unknown>) => Effect.Effect<A>
  readonly proc: AppProcess.Interface
  readonly gh: BoardGithub.Gh
  readonly env?: NodeJS.ProcessEnv
  /** Replaces `turbo`'s affected set, as in the queue; tests bind it so they need no installed workspace. */
  readonly affected?: BoardQueue.Deps["affected"]
}

/** The scoped check a card that touches no workspace package records instead of running the tests. */
export const UNTOUCHED = "none: no workspace package affected"

export type Contract = {
  readonly base: string
  readonly scoped: {
    readonly tests: string | null
    readonly workflows: ReadonlyArray<string>
    readonly receipts?: Readonly<Record<string, { readonly input: string; readonly inputs?: Readonly<Record<string, string>>; readonly jobs: ReadonlyArray<string> }>>
  }
  readonly full: {
    readonly label: string | null
    readonly checks: ReadonlyArray<string>
    /** A line the named jobs (name prefixes) always print; such a job that failed with no failing file and without it never ran its tests. */
    readonly control: { readonly line: string; readonly jobs: ReadonlyArray<string> } | null
  }
  readonly bundle: {
    readonly size: number
    readonly max: number
    readonly waitMinutes: number
    readonly onBaseMoved: "merge-if-disjoint" | "retest"
  }
  readonly budget: { readonly jobs: number | null }
  /**
   * Lanes (merge-queue spec section 7): cards whose turbo affected sets do not overlap land in parallel bundles that
   * run only their packages. Null, or no `turbo.json` on the base, keeps one bundle at a time.
   */
  readonly lanes: {
    readonly by: "turbo"
    /** Globs whose change has no lane: such a card overlaps everything and runs the whole suite alone. */
    readonly global: ReadonlyArray<string>
    /** Every Nth lane bundle runs the whole suite anyway; 0 never. */
    readonly fullEvery: number
    /** Jobs one lane bundle's gate uses; with `budget.jobs` it caps lanes in flight. Null leaves them uncapped. */
    readonly jobs: number | null
    /** The workflows a lane bundle dispatches with a `packages` input instead of applying the full label. */
    readonly workflows: ReadonlyArray<string>
  } | null
  /** The remote snapshot refs go to; a private one keeps a public repository's work in progress private. */
  readonly snapshots: { readonly remote: string }
  readonly merge: "merge"
  /** Where the contract came from: the file, or the default for a repository with or without required PR checks. */
  readonly source: "file" | "required-checks" | "no-ci"
}

const Positive = Schema.Int.check(Schema.isGreaterThan(0))
const File = Schema.Struct({
  base: Schema.optional(Schema.String),
  scoped: Schema.optional(
    Schema.Struct({
      tests: Schema.optional(Schema.NullOr(Schema.String)), workflows: Schema.optional(Schema.Array(Schema.String)),
      receipts: Schema.optional(Schema.Record(Schema.String, Schema.Struct({ input: Schema.String, inputs: Schema.optional(Schema.Record(Schema.String, Schema.String)), jobs: Schema.Array(Schema.String) }))),
    }),
  ),
  full: Schema.optional(
    Schema.Struct({
      label: Schema.optional(Schema.NullOr(Schema.String)),
      checks: Schema.optional(Schema.Array(Schema.String)),
      control: Schema.optional(Schema.NullOr(Schema.Struct({ line: Schema.String, jobs: Schema.Array(Schema.String) }))),
    }),
  ),
  bundle: Schema.optional(
    Schema.Struct({
      size: Schema.optional(Positive),
      max: Schema.optional(Positive),
      waitMinutes: Schema.optional(Positive),
      onBaseMoved: Schema.optional(Schema.Literals(["merge-if-disjoint", "retest"])),
    }),
  ),
  budget: Schema.optional(Schema.Struct({ jobs: Schema.optional(Positive) })),
  lanes: Schema.optional(
    Schema.Struct({
      by: Schema.Literal("turbo"),
      global: Schema.optional(Schema.Array(Schema.String)),
      fullEvery: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
      jobs: Schema.optional(Positive),
      workflows: Schema.optional(Schema.Array(Schema.String)),
    }),
  ),
  snapshots: Schema.optional(Schema.Struct({ remote: Schema.optional(Schema.String) })),
  // Squash or rebase would rewrite member SHAs and GitHub would stop marking member PRs merged.
  merge: Schema.optional(Schema.Literal("merge")),
})
const decodeFile = Schema.decodeUnknownResult(Schema.fromJsonString(File))
const Rules = Schema.Array(Schema.Struct({ type: Schema.String }))
const decodeRules = Schema.decodeUnknownOption(Schema.fromJsonString(Rules))

const RUN_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+/g

export function make(deps: Deps) {
  const workflows = makeWorkflowChecks(deps)
  const git = (cwd: string, args: ReadonlyArray<string>, env?: Record<string, string>) =>
    deps.proc
      .run(
        ChildProcess.make("git", ["--no-optional-locks", "-C", cwd, "-c", "core.fsmonitor=false", ...args], {
          cwd,
          env,
          extendEnv: true,
          stdin: "ignore",
        }),
        { maxOutputBytes: 4 * 1024 * 1024, maxErrorBytes: 16 * 1024, timeout: "60 seconds" },
      )
      .pipe(
        Effect.map((result) => ({ code: result.exitCode, out: result.stdout.toString("utf8").trim(), err: result.stderr.toString("utf8").trim() })),
        Effect.catch((error) => Effect.succeed({ code: 1, out: "", err: error.message })),
      )

  /** The contract read from the base branch: a change to it goes through a PR like any other change. */
  const contract = Effect.fnUntraced(function* (directory: string, project: ProjectRow) {
    const origin = yield* git(directory, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])
    const ref = origin.code === 0 ? origin.out : "HEAD"
    const shown = yield* git(directory, ["show", `${ref}:.orchestra/ci.json`])
    const base = origin.code === 0 ? origin.out.replace(/^origin\//, "") : (yield* git(directory, ["rev-parse", "--abbrev-ref", "HEAD"])).out
    if (shown.code !== 0) return yield* defaults(base, project)
    const decoded = decodeFile(shown.out)
    if (decoded._tag === "Failure")
      return yield* new RefusedError({
        message: `.orchestra/ci.json on ${ref} is invalid, so CI is not run: ${decoded.failure.message.split("\n")[0]}. Fix the file on the base branch.`,
      })
    const file = decoded.success
    return {
      base: file.base ?? base,
      scoped: { tests: file.scoped?.tests ?? null, workflows: file.scoped?.workflows ?? [], receipts: file.scoped?.receipts ?? {} },
      full: { label: file.full?.label ?? null, checks: file.full?.checks ?? [], control: file.full?.control ?? null },
      bundle: {
        size: file.bundle?.size ?? 4,
        max: file.bundle?.max ?? 16,
        waitMinutes: file.bundle?.waitMinutes ?? 45,
        onBaseMoved: file.bundle?.onBaseMoved ?? "retest",
      },
      budget: { jobs: file.budget?.jobs ?? null },
      lanes: file.lanes
        ? {
            by: "turbo",
            global: file.lanes.global ?? [],
            fullEvery: file.lanes.fullEvery ?? 0,
            jobs: file.lanes.jobs ?? null,
            workflows: file.lanes.workflows ?? [],
          }
        : null,
      snapshots: { remote: file.snapshots?.remote ?? "origin" },
      merge: "merge",
      source: "file",
    } satisfies Contract
  })

  const defaults = Effect.fnUntraced(function* (base: string, project: ProjectRow) {
    const rules = project.github_repo ? yield* deps.gh(["api", `repos/${project.github_repo}/rules/branches/${base}`]) : undefined
    const required =
      rules?.exitCode === 0 &&
      Option.getOrElse(decodeRules(rules.stdout), () => []).some((rule) => rule.type === "required_status_checks")
    return {
      base,
      scoped: { tests: null, workflows: [] },
      full: { label: null, checks: [], control: null },
      bundle: { size: required ? 4 : 1, max: 16, waitMinutes: 45, onBaseMoved: "retest" },
      budget: { jobs: null },
      lanes: null,
      snapshots: { remote: "origin" },
      merge: "merge",
      source: required ? "required-checks" : "no-ci",
    } satisfies Contract
  })

  /** The tree of the worktree as it stands, from a temporary index so the worktree and its index stay untouched. */
  const snapshot = Effect.fnUntraced(function* (directory: string) {
    const index = yield* git(directory, ["rev-parse", "--path-format=absolute", "--git-path", "index"])
    return yield* Effect.acquireUseRelease(
      Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "orchestra-check-"))),
      (temporary) =>
        Effect.gen(function* () {
          const env = { GIT_INDEX_FILE: path.join(temporary, "index") }
          // The copy keeps the index's mtime: git trusts an entry's stat only when it is older than the index file, so a
          // fresh mtime would hide an edit of the same size made in the same second as the last index write.
          yield* Effect.promise(() => fs.cp(index.out, env.GIT_INDEX_FILE, { preserveTimestamps: true }).catch(() => undefined))
          const added = yield* git(directory, ["add", "-A"], env)
          const tree = yield* git(directory, ["write-tree"], env)
          if (added.code !== 0 || tree.code !== 0)
            return yield* new RefusedError({ message: `Could not read the tree of ${directory}: ${added.err || tree.err}` })
          return tree.out
        }),
      (temporary) => Effect.promise(() => fs.rm(temporary, { recursive: true, force: true })),
    )
  })

  const cardWorktree = Effect.fnUntraced(function* (directory: string, issue: IssueRow, ref: string) {
    if (!issue.branch) return yield* new RefusedError({ message: `${ref} has no branch; link one with board_issue first.` })
    const listed = yield* git(directory, ["worktree", "list", "--porcelain"])
    const found = listed.out
      .split("\n\n")
      .map((block) => block.split("\n"))
      .find((lines) => lines.includes(`branch refs/heads/${issue.branch}`))
      ?.find((line) => line.startsWith("worktree "))
      ?.slice("worktree ".length)
    if (!found) return yield* new RefusedError({ message: `${ref}'s branch ${issue.branch} is checked out in no worktree of ${directory}.` })
    return found
  })

  const rows = (issue: Board.IssueID) =>
    deps.quiet((tx) => tx.select().from(BoardCheckTable).where(eq(BoardCheckTable.issue_id, issue)).all())

  const insert = (row: typeof BoardCheckTable.$inferInsert) =>
    deps.quiet((tx) => tx.insert(BoardCheckTable).values(row).run())

  const runTests = Effect.fnUntraced(function* (input: {
    readonly issue: IssueRow
    readonly cwd: string
    readonly argv: ReadonlyArray<string>
    readonly tree: string
    readonly receipt: Board.CheckReceipt
  }) {
    const startedAt = yield* Clock.currentTimeMillis
    const commit = yield* git(input.cwd, ["rev-parse", "HEAD"])
    const pending = {
      id: Board.CheckID.create(), issue_id: input.issue.id, attempt: input.issue.attempts, kind: "scoped" as const,
      command: input.argv.join(" "), tree_sha: input.tree, commit_sha: commit.code === 0 ? commit.out : null,
      outcome: "pending" as const, receipt: input.receipt, url: null, failing: [], started_at: startedAt, ended_at: null,
    }
    yield* insert(pending)
    const executable = which(input.argv[0] ?? "", deps.env ?? process.env) ?? input.argv[0] ?? ""
    const result = yield* deps.proc
      .run(ChildProcess.make(executable, input.argv.slice(1), { cwd: input.cwd, env: deps.env, extendEnv: true, stdin: "ignore" }), {
        combineOutput: true,
        maxOutputBytes: 16 * 1024 * 1024,
        timeout: "90 minutes",
      })
      .pipe(Effect.result)
    const output = result._tag === "Success" ? (result.success.output?.toString("utf8") ?? "") : ""
    const after = yield* snapshot(input.cwd).pipe(Effect.result)
    const changed = after._tag === "Failure" || after.success !== input.tree
    const outcome: Board.CheckOutcome =
      changed || result._tag === "Failure" ? "error" : result.success.exitCode === 0 ? "pass" : "fail"
    const row = {
      ...pending,
      outcome,
      url: output.match(RUN_URL)?.at(-1) ?? null,
      failing: changed ? ["The worktree changed during the scoped command; its result cannot prove the requested tree."]
        : result._tag === "Failure" ? [result.failure.message] : outcome === "fail" ? failing(output) : [],
      ended_at: yield* Clock.currentTimeMillis,
    }
    yield* deps.quiet((tx) => tx.update(BoardCheckTable).set(row).where(eq(BoardCheckTable.id, row.id)).run())
    return row
  })

  return {
    contract,
    snapshot,
    workflows,
    run: Effect.fnUntraced(function* (input: Board.CiRunInput) {
      const found = yield* deps.quiet((tx) =>
        Effect.gen(function* () {
          const project = yield* loadProject(tx, input.project)
          const issue = yield* loadIssue(tx, project, input.issue)
          return { project, issue, directory: yield* worktree(tx, project) }
        }),
      )
      const ref = `${found.project.key}-${found.issue.number}`
      if (!found.directory) return yield* new RefusedError({ message: `${found.project.key} has no repo; set one with board_project.` })
      const terms = yield* contract(found.directory, found.project)
      const cwd = yield* cardWorktree(found.directory, found.issue, ref)
      const tree = yield* snapshot(cwd)
      const source = yield* git(cwd, ["rev-parse", "HEAD"])
      if (source.code !== 0) return yield* new RefusedError({ message: `Could not identify ${ref}'s source commit.` })
      const scope = yield* plan(deps, cwd, tree, "HEAD", terms)
      const notes: string[] = []
      const dispatch = input.run !== false

      if (terms.scoped.tests === null)
        notes.push(
          terms.source === "required-checks"
            ? "No .orchestra/ci.json: the scoped gate is the PR's own checks."
            : terms.source === "no-ci"
              ? "No .orchestra/ci.json and no required checks: the scoped gate is land's verification only."
              : "The contract has no scoped.tests command.",
        )
      if (terms.scoped.tests !== null && scope) {
        notes.push(`Required scoped obligations for this tree: ${scope.required.join(", ") || "none (no affected workspace)"}. Each package obligation needs its complete configured test command; file-filtered runs remain diagnostic.`)
        if (input.files?.length) notes.push("Selected files will be retained in the receipt, but do not prove a whole-package obligation.")
      }
      if (dispatch && terms.scoped.tests !== null && scope) {
        const name = terms.scoped.tests.includes("{package}") ? yield* selected(scope, input.package, ref) : "repository"
        const untouched = scope.required.length === 0
        const argv = untouched ? [] : yield* command(terms.scoped.tests, input, ref)
        const key = untouched ? UNTOUCHED : argv.join(" ")
        const done = (yield* rows(found.issue.id)).some((row) =>
          row.kind === "scoped" && row.tree_sha === tree && row.command === key && row.outcome === "pass" &&
          row.receipt?.kind === "scoped" && row.receipt.planSha === scope.planSha,
        )
        if (untouched) notes.push(`${ref} changes no workspace package, so there is nothing to test: the scoped tests record \`${UNTOUCHED}\`.`)
        if (!done) {
          const evidence = receipt(scope, name, input.files ?? [])
          if (!untouched) yield* runTests({ issue: found.issue, cwd, argv, tree, receipt: evidence })
          if (untouched) {
            const now = yield* Clock.currentTimeMillis
            yield* insert({
              id: Board.CheckID.create(), issue_id: found.issue.id, attempt: found.issue.attempts, kind: "scoped",
              command: UNTOUCHED, tree_sha: tree, commit_sha: null, outcome: "pass", receipt: evidence,
              url: null, failing: [], started_at: now, ended_at: now,
            })
          }
        }
      }
      yield* workflows({ project: found.project, issue: found.issue, terms, dispatch, notes })

      const checks = (yield* rows(found.issue.id)).filter((row) => row.tree_sha === tree).sort((a, b) => a.started_at - b.started_at)
      return {
        tree,
        state: state(checks, terms, scope, source.out),
        checks: checks.map(toCheck),
        notes,
      } satisfies Board.CiRunResult
    }),
  }
}

export type Interface = ReturnType<typeof make>
export type Error = NotFoundError | RefusedError

/**
 * `scoped-red` when the latest result of any check on the tree failed; `scoped-green` when the contract requires
 * something and every required check passed on the tree. Rows must all be on the one tree.
 */
export function state(
  rows: ReadonlyArray<typeof BoardCheckTable.$inferSelect>,
  terms: Pick<Contract, "scoped">,
  scope?: { readonly planSha: string; readonly required: ReadonlyArray<string> },
  sourceSha?: string,
): Board.ScopedState {
  const latest = [...new Map(rows.toSorted((a, b) => a.started_at - b.started_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((row) => [`${row.kind}:${row.command}`, row])).values()]
  if (latest.some((row) => row.outcome === "fail")) return "scoped-red"
  if (terms.scoped.tests === null && terms.scoped.workflows.length === 0) return null
  const scoped = latest.filter((row) => row.kind === "scoped" && row.receipt?.kind === "scoped" && row.receipt.planSha === scope?.planSha)
  const tests = terms.scoped.tests === null || !!scope && (
    scope.required.length === 0
      ? scoped.some((row) => row.command === UNTOUCHED && row.outcome === "pass")
      : scope.required.every((name) => scoped.some((row) => row.outcome === "pass" && row.receipt?.kind === "scoped" && row.receipt.package === name && row.receipt.files.length === 0))
  )
  if (scoped.some((row) => row.outcome === "error" || row.outcome === "pending")) return null
  const flows = terms.scoped.workflows.every((file) => latest.some((row) => row.kind === "workflow" && row.command === file && row.outcome === "pass" &&
    row.commit_sha === sourceSha &&
    row.receipt?.kind === "workflow" && row.receipt.runId !== null && row.receipt.runAttempt !== null && row.receipt.artifact !== null &&
    compatible(row.receipt, file, row.tree_sha, terms.scoped.receipts?.[file])))
  return tests && flows ? "scoped-green" : null
}

// Split on whitespace with no shell: `{files}` becomes one argument per file and `{package}` is filled in place.
export function command(template: string, input: { readonly package?: string; readonly files?: ReadonlyArray<string> }, ref: string) {
  if (template.includes("{package}") && !input.package)
    return Effect.fail(new RefusedError({ message: `The contract's scoped.tests needs \`package\` for ${ref}.` }))
  return Effect.succeed(
    template
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((token) => (token === "{files}" ? [...(input.files ?? [])] : [token.replaceAll("{package}", input.package ?? "")])),
  )
}

// Bun prints each test file as a header line and `(fail)` under it; vitest prints `FAIL |project| <file> > <test>`; tsc and
// tsgo print each type error with its file path; test:ci prints a failed job as `=== name: failure ===`. Colors are stripped.
export function failing(colored: string) {
  const output = colored.replace(/\x1b\[[0-9;]*m/g, "")
  const bun = output
    .split("\n")
    .reduce(
      (acc, line) => {
        const header = line.trim().match(/^(\S+\.test\.[cm]?[jt]sx?):$/)
        if (header) return { file: header[1], found: acc.found }
        if (line.includes("(fail)") && acc.file) return { file: acc.file, found: acc.found.add(acc.file) }
        return acc
      },
      { file: undefined as string | undefined, found: new Set<string>() },
    ).found
  const types = output.split("\n").flatMap((line) => line.trim().match(/^(\S+\.[cm]?tsx?)(?:\(\d+,\d+\)|:\d+:\d+)(?::| -) error TS\d+/)?.[1] ?? [])
  const vitest = output.split("\n").flatMap((line) => line.trim().match(/^FAIL\s+(?:\|[^|]+\|\s+)?(\S+\.[cm]?[jt]sx?)\b/)?.[1] ?? [])
  const files = [...new Set([...bun, ...vitest, ...types])]
  if (files.length > 0) return files
  return [...output.matchAll(/^=== (.+): failure ===$/gm)].map((match) => match[1] ?? "").filter(Boolean)
}

// A turbo run prints each package's output between `##[group]<package>:test` and `##[endgroup]`; the bun test files
// that failed inside a group belong to that package. Windows paths come back with forward slashes.
export function packaged(colored: string) {
  return colored
    .replace(/\x1b\[[0-9;]*m/g, "")
    .split(/^##\[group\]/m)
    .slice(1)
    .flatMap((section) => {
      const name = section.match(/^(\S+):test\r?$/m)?.[1]
      const files = failing(section.split(/^##\[endgroup\]/m)[0] ?? "")
        .filter((file) => /\.test\.[cm]?[jt]sx?$/.test(file))
        .map((file) => file.replaceAll("\\", "/"))
      return name && files.length > 0 ? [{ package: name, files }] : []
    })
}

function toCheck(row: typeof BoardCheckTable.$inferSelect): Board.Check {
  return {
    id: row.id,
    attempt: row.attempt,
    kind: row.kind,
    command: row.command,
    treeSha: row.tree_sha,
    commitSha: row.commit_sha,
    outcome: row.outcome,
    url: row.url,
    failing: row.failing,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    receipt: row.receipt,
  }
}
