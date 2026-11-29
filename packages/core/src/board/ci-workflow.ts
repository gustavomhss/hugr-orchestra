import { and, eq, isNull } from "drizzle-orm"
import { Clock, Effect, Option, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import type { BoardCi } from "./ci"
import { artifact, scope } from "./ci-identity"
import { BoardCheckTable } from "./sql"
import type { IssueRow, ProjectRow } from "./shared"

type Receipt = Extract<Board.CheckReceipt, { kind: "workflow" }>
type Capability = NonNullable<BoardCi.Contract["scoped"]["receipts"]>[string]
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
const decodeArtifacts = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  total_count: Schema.Number,
  artifacts: Schema.Array(Schema.Struct({ id: Schema.Number, name: Schema.String, expired: Schema.Boolean, digest: Schema.NullOr(Schema.String) })),
})))

export function title(receipt: Receipt) {
  return `orchestra-ci:${receipt.requestId}:${receipt.scopeSha}`
}

export function request(input: {
  readonly id: string; readonly workflow: string; readonly source: string; readonly tree: string; readonly capability: Capability;
}): Receipt {
  const measured = scope({ ...input, requestInput: input.capability.input, inputs: input.capability.inputs ?? {}, jobs: input.capability.jobs })
  return { kind: "workflow", requestId: input.id, requestInput: input.capability.input, ...measured,
    workflowSha: input.source, runId: null, runAttempt: null, jobs: [], artifact: null }
}

export function compatible(receipt: Board.CheckReceipt | null | undefined, workflow: string, tree: string, capability: Capability | undefined) {
  if (receipt?.kind !== "workflow" || !capability) return false
  return receipt.scopeSha === scope({ workflow, tree, source: receipt.workflowSha, requestInput: capability.input,
    inputs: capability.inputs ?? {}, jobs: capability.jobs }).scopeSha
}

/** The completion artifact proves effective inputs; a nonce is sent only to workflows that declare the protocol. */
export function makeWorkflowChecks(deps: BoardCi.Deps) {
  const rows = (issue: Board.IssueID) => deps.quiet((tx) => tx.select().from(BoardCheckTable).where(eq(BoardCheckTable.issue_id, issue)).all())
  const latest = (checks: ReadonlyArray<typeof BoardCheckTable.$inferSelect>) => [...new Map(checks
    .filter((row) => row.kind === "workflow")
    .toSorted((a, b) => a.started_at - b.started_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((row) => [`${row.command}:${row.tree_sha}:${row.commit_sha}`, row])).values()]
  const update = (row: Pick<typeof BoardCheckTable.$inferSelect, "id" | "outcome" | "receipt">, values: Partial<typeof BoardCheckTable.$inferInsert>) =>
    deps.quiet((tx) => tx.update(BoardCheckTable).set(values).where(and(eq(BoardCheckTable.id, row.id), eq(BoardCheckTable.outcome, row.outcome),
      row.receipt ? eq(BoardCheckTable.receipt, row.receipt) : isNull(BoardCheckTable.receipt))).run())

  const settle = Effect.fnUntraced(function* (repo: string, branch: string, previous: typeof BoardCheckTable.$inferSelect, capability: Capability | undefined) {
    const receipt = previous.receipt?.kind === "workflow" ? previous.receipt : undefined
    if (!receipt || !compatible(receipt, previous.command, previous.tree_sha, capability)) {
      yield* update(previous, { outcome: "error", failing: ["Workflow receipt does not prove the current contract; run ci_run again."], ended_at: yield* Clock.currentTimeMillis })
      return
    }
    // A pass is a claim about the current attempt. If refreshing it fails, absence of evidence is pending.
    const row = { ...previous, outcome: "pending" as const, ended_at: null }
    yield* update(previous, { outcome: row.outcome, ended_at: null })
    const run = yield* Effect.gen(function* () {
      if (receipt.runId !== null) {
        const response = yield* deps.gh(["api", `repos/${repo}/actions/runs/${receipt.runId}`])
        return response.exitCode === 0 ? Option.getOrUndefined(decodeRun(response.stdout)) : undefined
      }
      const response = yield* deps.gh(["api", `repos/${repo}/actions/workflows/${encodeURIComponent(row.command)}/runs?branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=100`])
      const runs = response.exitCode === 0 ? Option.getOrUndefined(decodeRuns(response.stdout))?.workflow_runs : undefined
      if (!runs) return undefined
      const matches = runs.filter((run) => run.head_sha === row.commit_sha && run.display_title === title(receipt))
      if (matches.length > 1) {
        yield* update(row, { outcome: "error", failing: ["More than one run claims this dispatch identity; no result was accepted."], ended_at: yield* Clock.currentTimeMillis })
        return undefined
      }
      if (matches.length === 0 && (yield* Clock.currentTimeMillis) - row.started_at > 15 * 60_000)
        yield* update(row, { outcome: "error", failing: ["No run acknowledged this request within 15 minutes; an explicit ci_run can issue a new request."], ended_at: yield* Clock.currentTimeMillis })
      return matches[0]
    })
    if (!run || run.head_sha !== row.commit_sha || run.display_title !== title(receipt) ||
        receipt.runId !== null && receipt.runId !== run.id || receipt.runAttempt !== null && run.run_attempt < receipt.runAttempt) return
    const observed = { ...receipt, runId: run.id, runAttempt: run.run_attempt, jobs: [], artifact: null }
    const url = `${run.html_url}/attempts/${run.run_attempt}`
    yield* update(row, { receipt: observed, url, failing: [] })
    const pending = { ...row, receipt: observed }
    if (run.status !== "completed") return
    const jobsResponse = yield* deps.gh(["api", `repos/${repo}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`])
    const jobs = jobsResponse.exitCode === 0 ? Option.getOrUndefined(decodeJobs(jobsResponse.stdout)) : undefined
    if (!jobs || jobs.total_count !== jobs.jobs.length || jobs.jobs.length === 0) return
    const artifactsResponse = yield* deps.gh(["api", `repos/${repo}/actions/runs/${run.id}/artifacts?name=${artifact(receipt.requestId, receipt.scopeSha, run.run_attempt)}&per_page=100`])
    const artifacts = artifactsResponse.exitCode === 0 ? Option.getOrUndefined(decodeArtifacts(artifactsResponse.stdout)) : undefined
    if (!artifacts || artifacts.total_count !== artifacts.artifacts.length) return
    const proofs = artifacts.artifacts.filter((item) => item.name === artifact(receipt.requestId, receipt.scopeSha, run.run_attempt) && !item.expired && item.digest?.match(/^sha256:[a-f0-9]{64}$/))
    // A rerun can start between the reads. Never attach one attempt's jobs or artifact to another conclusion.
    const currentResponse = yield* deps.gh(["api", `repos/${repo}/actions/runs/${run.id}`])
    const current = currentResponse.exitCode === 0 ? Option.getOrUndefined(decodeRun(currentResponse.stdout)) : undefined
    if (!current || current.run_attempt !== run.run_attempt || current.status !== "completed" || current.head_sha !== row.commit_sha || current.display_title !== title(receipt)) return
    const complete = receipt.expectedJobs.length > 0 && receipt.expectedJobs.every((name) => {
      const matched = jobs.jobs.filter((job) => job.name === name)
      return matched.length === 1 && matched[0]!.status === "completed" && matched[0]!.conclusion === "success"
    })
    const proof = proofs.length === 1 ? proofs[0] : undefined
    const outcome: Board.CheckOutcome = current.conclusion === "success" && complete && proof ? "pass"
      : current.conclusion === "failure" || current.conclusion === "timed_out" ? "fail" : "error"
    yield* update(pending, {
      outcome, url, receipt: { ...observed, jobs: jobs.jobs.map((job) => ({ id: job.id, name: job.name, conclusion: job.conclusion })),
        artifact: proof?.digest ? { id: proof.id, digest: proof.digest } : null },
      failing: outcome === "pass" ? [] : [complete && proof ? row.command : "The workflow did not prove its input scope and every declared required job."],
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
    yield* Effect.forEach(latest(yield* rows(input.issue.id)).filter((row) => files.includes(row.command)),
      (row) => settle(repo, branch, row, input.terms.scoped.receipts?.[row.command]))
    if (!input.dispatch) return
    const head = yield* deps.gh(["api", `repos/${repo}/branches/${branch}`])
    const pushed = head.exitCode === 0 ? Option.getOrUndefined(decodeBranch(head.stdout)) : undefined
    if (!pushed) {
      input.notes.push(`${branch} is not pushed, so the contract's workflows wait for the push.`)
      return
    }
    const known = latest(yield* rows(input.issue.id))
    const fresh = files.filter((file) => !known.some((row) => row.kind === "workflow" && row.command === file && row.tree_sha === pushed.commit.commit.tree.sha && row.commit_sha === pushed.commit.sha &&
      compatible(row.receipt, file, row.tree_sha, input.terms.scoped.receipts?.[file]) && (row.outcome === "pending" || row.outcome === "pass")))
    yield* Effect.forEach(fresh, (file) => Effect.gen(function* () {
      const capability = input.terms.scoped.receipts?.[file]
      if (!capability || !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(capability.input) || capability.jobs.length === 0 ||
          capability.jobs.some((name) => !name.trim()) || Object.keys(capability.inputs ?? {}).some((key) => !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key) || key === capability.input)) {
        input.notes.push(`${file} has no valid dispatch receipt capability in scoped.receipts; its identity cannot be proved, so it was not dispatched.`)
        return
      }
      const id = Board.CheckID.create()
      const receipt = request({ id, workflow: file, source: pushed.commit.sha, tree: pushed.commit.commit.tree.sha, capability })
      const startedAt = yield* Clock.currentTimeMillis
      const row = {
        id, issue_id: input.issue.id, attempt: input.issue.attempts, kind: "workflow" as const, command: file,
        tree_sha: pushed.commit.commit.tree.sha, commit_sha: pushed.commit.sha, outcome: "pending" as const,
        receipt, url: null, failing: [], started_at: startedAt, ended_at: null,
      }
      yield* deps.quiet((tx) => tx.insert(BoardCheckTable).values(row).run())
      const sent = yield* deps.gh(["workflow", "run", file, "--ref", branch, "-R", repo, "-f", `${capability.input}=${title(receipt)}`,
        ...Object.entries(receipt.inputs).flatMap(([key, value]) => ["-f", `${key}=${value}`])])
      if (sent.exitCode !== 0)
        yield* update(row, { outcome: "error", failing: [sent.stderr.trim() || `gh workflow run ${file} failed`], ended_at: startedAt })
    }))
  })
}
