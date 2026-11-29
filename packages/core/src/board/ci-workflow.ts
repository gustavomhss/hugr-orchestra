import { createHash } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { Clock, Effect, Option, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import type { BoardCi } from "./ci"
import { BoardCheckTable } from "./sql"
import type { IssueRow, ProjectRow } from "./shared"

const Branch = Schema.Struct({ commit: Schema.Struct({ sha: Schema.String, commit: Schema.Struct({ tree: Schema.Struct({ sha: Schema.String }) }) }) })
const decodeBranch = Schema.decodeUnknownOption(Schema.fromJsonString(Branch))
const Run = Schema.Struct({
  id: Schema.Number, head_sha: Schema.String, display_title: Schema.String, run_attempt: Schema.Number,
  status: Schema.String, conclusion: Schema.NullOr(Schema.String), html_url: Schema.String,
})
const decodeRuns = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ workflow_runs: Schema.Array(Run) })))
const decodeRun = Schema.decodeUnknownOption(Schema.fromJsonString(Run))
const decodeJobs = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  total_count: Schema.Number,
  jobs: Schema.Array(Schema.Struct({ id: Schema.Number, name: Schema.String, status: Schema.String, conclusion: Schema.NullOr(Schema.String) })),
})))

export function title(receipt: Extract<Board.CheckReceipt, { kind: "workflow" }>) {
  return `orchestra-ci:${receipt.requestId}:${receipt.scopeSha}`
}

export function request(input: {
  readonly id: string; readonly workflow: string; readonly source: string; readonly tree: string;
  readonly jobs: ReadonlyArray<string>;
}): Extract<Board.CheckReceipt, { kind: "workflow" }> {
  const inputs = {}
  const expectedJobs = [...new Set(input.jobs)].sort()
  const scopeSha = createHash("sha256").update(JSON.stringify({ workflow: input.workflow, source: input.source, tree: input.tree, inputs, expectedJobs })).digest("hex")
  return { kind: "workflow", requestId: input.id, scopeSha, workflowSha: input.source, inputs, expectedJobs, runId: null, runAttempt: null, jobs: [] }
}

/** A nonce is a declared workflow capability. Never inject an undeclared input into a consumer's workflow. */
export function makeWorkflowChecks(deps: BoardCi.Deps) {
  const rows = (issue: Board.IssueID) => deps.quiet((tx) => tx.select().from(BoardCheckTable).where(eq(BoardCheckTable.issue_id, issue)).all())
  const update = (row: typeof BoardCheckTable.$inferSelect, values: Partial<typeof BoardCheckTable.$inferInsert>) =>
    deps.quiet((tx) => tx.update(BoardCheckTable).set(values).where(and(eq(BoardCheckTable.id, row.id), eq(BoardCheckTable.outcome, row.outcome))).run())

  const settle = Effect.fnUntraced(function* (repo: string, branch: string, row: typeof BoardCheckTable.$inferSelect) {
    const receipt = row.receipt?.kind === "workflow" ? row.receipt : undefined
    if (!receipt) {
      yield* update(row, { outcome: "error", failing: ["Legacy workflow result has no dispatch identity; run ci_run again."], ended_at: yield* Clock.currentTimeMillis })
      return
    }
    const listed = yield* deps.gh(["api", `repos/${repo}/actions/workflows/${encodeURIComponent(row.command)}/runs?branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=100`])
    const runs = listed.exitCode === 0 ? Option.getOrUndefined(decodeRuns(listed.stdout))?.workflow_runs : undefined
    if (!runs) return
    const matches = runs.filter((run) => run.head_sha === row.commit_sha && run.display_title === title(receipt))
    if (matches.length !== 1) {
      if (matches.length > 1)
        yield* update(row, { outcome: "error", failing: ["More than one run claims this dispatch identity; no result was accepted."], ended_at: yield* Clock.currentTimeMillis })
      return
    }
    const run = matches[0]!
    if (receipt.runId !== null && receipt.runId !== run.id) return
    const observed = { ...receipt, runId: run.id, runAttempt: run.run_attempt, jobs: [] }
    const url = `${run.html_url}/attempts/${run.run_attempt}`
    if (run.status !== "completed") {
      yield* update(row, { outcome: "pending", receipt: observed, url, ended_at: null })
      return
    }
    const jobsResponse = yield* deps.gh(["api", `repos/${repo}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`])
    const jobs = jobsResponse.exitCode === 0 ? Option.getOrUndefined(decodeJobs(jobsResponse.stdout)) : undefined
    if (!jobs || jobs.total_count !== jobs.jobs.length || jobs.jobs.length === 0) return
    // A rerun can start between the two reads. Never attach one attempt's jobs to another attempt's conclusion.
    const currentResponse = yield* deps.gh(["api", `repos/${repo}/actions/runs/${run.id}`])
    const current = currentResponse.exitCode === 0 ? Option.getOrUndefined(decodeRun(currentResponse.stdout)) : undefined
    if (!current || current.run_attempt !== run.run_attempt || current.status !== "completed" || current.head_sha !== row.commit_sha || current.display_title !== title(receipt)) return
    const complete = receipt.expectedJobs.length > 0 && receipt.expectedJobs.every((name) => {
      const matched = jobs.jobs.filter((job) => job.name === name)
      return matched.length === 1 && matched[0]!.status === "completed" && matched[0]!.conclusion === "success"
    })
    const outcome: Board.CheckOutcome = current.conclusion === "success" && complete ? "pass"
      : current.conclusion === "failure" || current.conclusion === "timed_out" ? "fail" : "error"
    yield* update(row, {
      outcome, url, receipt: { ...observed, jobs: jobs.jobs.map((job) => ({ id: job.id, name: job.name, conclusion: job.conclusion })) },
      failing: outcome === "pass" ? [] : [complete ? row.command : "The dispatched workflow did not complete every declared required job successfully."],
      ended_at: yield* Clock.currentTimeMillis,
    })
  })

  return Effect.fnUntraced(function* (input: {
    readonly project: ProjectRow; readonly issue: IssueRow; readonly terms: BoardCi.Contract;
    readonly dispatch: boolean; readonly notes: string[];
  }) {
    const files = input.terms.scoped.workflows
    if (files.length === 0) return
    const repo = input.project.github_repo
    const branch = input.issue.branch
    if (!repo || !branch) {
      input.notes.push("The contract's workflows need a GitHub repository and a branch; none was dispatched.")
      return
    }
    yield* Effect.forEach((yield* rows(input.issue.id)).filter((row) => row.kind === "workflow" && row.outcome !== "error"), (row) => settle(repo, branch, row))
    if (!input.dispatch) return
    const head = yield* deps.gh(["api", `repos/${repo}/branches/${branch}`])
    const pushed = head.exitCode === 0 ? Option.getOrUndefined(decodeBranch(head.stdout)) : undefined
    if (!pushed) {
      input.notes.push(`${branch} is not pushed, so the contract's workflows wait for the push.`)
      return
    }
    const known = yield* rows(input.issue.id)
    const fresh = files.filter((file) => !known.some((row) => row.kind === "workflow" && row.command === file && row.tree_sha === pushed.commit.commit.tree.sha && (row.outcome === "pending" || row.outcome === "pass")))
    yield* Effect.forEach(fresh, (file) => Effect.gen(function* () {
      const capability = input.terms.scoped.receipts?.[file]
      if (!capability || !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(capability.input) || capability.jobs.length === 0) {
        input.notes.push(`${file} has no dispatch receipt capability in scoped.receipts; its identity cannot be proved, so it was not dispatched.`)
        return
      }
      const id = Board.CheckID.create()
      const receipt = request({ id, workflow: file, source: pushed.commit.sha, tree: pushed.commit.commit.tree.sha, jobs: capability.jobs })
      const startedAt = yield* Clock.currentTimeMillis
      const row = {
        id, issue_id: input.issue.id, attempt: input.issue.attempts, kind: "workflow" as const, command: file,
        tree_sha: pushed.commit.commit.tree.sha, commit_sha: pushed.commit.sha, outcome: "pending" as const,
        receipt, url: null, failing: [], started_at: startedAt, ended_at: null,
      }
      // Persist before sending: losing the response cannot lose the request's identity or cause an implicit duplicate.
      yield* deps.quiet((tx) => tx.insert(BoardCheckTable).values(row).run())
      const sent = yield* deps.gh(["workflow", "run", file, "--ref", branch, "-R", repo, "-f", `${capability.input}=${title(receipt)}`])
      if (sent.exitCode !== 0)
        yield* deps.quiet((tx) => tx.update(BoardCheckTable).set({ outcome: "error", failing: [sent.stderr.trim() || `gh workflow run ${file} failed`], ended_at: startedAt }).where(eq(BoardCheckTable.id, id)).run())
    }))
  })
}
