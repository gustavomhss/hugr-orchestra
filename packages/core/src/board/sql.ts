import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import type { Board } from "@orchestra/schema/board"
import type { Credential } from "../credential"
import { CredentialTable } from "../credential/sql"
import { Timestamps } from "../database/schema.sql"
import { ProjectTable } from "../project/sql"
import type { ProjectSchema } from "../project/schema"

export const BoardProjectTable = sqliteTable("board_project", {
  id: text().$type<Board.ProjectID>().primaryKey(),
  key: text().notNull().unique(),
  name: text().notNull(),
  goal: text().notNull(),
  target_date: integer(),
  budget_usd: real(),
  repo_project_id: text()
    .$type<ProjectSchema.ID>()
    .references(() => ProjectTable.id, { onDelete: "set null" }),
  github_repo: text(),
  status: text().$type<Board.ProjectStatus>().notNull(),
  paused_reason: text(),
  auto_accept_intake: integer({ mode: "boolean" }).notNull().default(false),
  github_state: text().$type<Board.GithubState>().notNull(),
  github_error: text(),
  github_issues_etag: text(),
  github_comments_etag: text(),
  github_since: integer(),
  github_synced_at: integer(),
  // When the CI minutes were last fetched from GitHub Actions.
  ci_synced_at: integer(),
  next_issue_number: integer().notNull(),
  next_epic_number: integer().notNull(),
  // Consecutive forecast evaluations with P50 past target_date; health turns at_risk at 2.
  forecast_late_streak: integer().notNull().default(0),
  // Where the base branch stood at the last conflict sweep; a move from here is a base advance (section 8.4).
  base_sha: text(),
  // Review settings (`review.tier`, `review.acceptedUnavailable`); ids stay open strings, ReviewSettings reads them.
  review_tier: text(),
  review_accepted_unavailable: text({ mode: "json" }).$type<ReadonlyArray<string>>(),
  ...Timestamps,
})

export const BoardEpicTable = sqliteTable(
  "board_epic",
  {
    id: text().$type<Board.EpicID>().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    title: text().notNull(),
    goal: text().notNull(),
    position: real().notNull(),
    status: text().$type<Board.EpicStatus>().notNull(),
    github_milestone: integer(),
    ...Timestamps,
  },
  (table) => [uniqueIndex("board_epic_number_idx").on(table.project_id, table.number)],
)

export const BoardIssueTable = sqliteTable(
  "board_issue",
  {
    id: text().$type<Board.IssueID>().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    epic_id: text()
      .$type<Board.EpicID>()
      .references(() => BoardEpicTable.id, { onDelete: "set null" }),
    number: integer().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    type: text().$type<Board.IssueType>().notNull(),
    stage: text().$type<Board.Stage>().notNull(),
    position: real().notNull(),
    estimate: text().$type<Board.Estimate>(),
    seat: text(),
    session_id: text(),
    branch: text(),
    pr_number: integer(),
    // Successful current-PR scan of the card's whole included CI history, distinct from each run's association.
    ci_scanned_pr: integer(),
    // Monotonic association revision fences A→B→A edits/undo while CI network reads are in flight.
    ci_pr_revision: integer().notNull().default(0),
    // Nullable so a pre-revision scan watermark cannot become fresh proof during migration.
    ci_scanned_revision: integer(),
    hold_before_merge: integer({ mode: "boolean" }).notNull().default(false),
    paused: integer({ mode: "boolean" }).notNull().default(false),
    stage_entered_at: integer().notNull(),
    github_number: integer(),
    github_node_id: text(),
    // Proof signals the agent reports: attempts out of 3, why it stopped, the guardrail rule that blocked it.
    attempts: integer().notNull().default(0),
    crash_reason: text(),
    guardrail_rule: text(),
    // Mirrored fields changed since the last push to GitHub (slice B2 flushes these).
    github_dirty: integer({ mode: "boolean" }).notNull().default(false),
    // The PR record's Maestro fields (merge-queue spec section 4.5); the host renders it into the PR body.
    record: text({ mode: "json" }).$type<Board.PrRecord>(),
    // Plan shape (merge-queue spec section 4.4): the packages the card means to touch, in turbo's terms, and its landing
    // order among cards that share an area.
    area: text({ mode: "json" }).$type<ReadonlyArray<string>>(),
    order: integer(),
    ...Timestamps,
  },
  (table) => [
    uniqueIndex("board_issue_number_idx").on(table.project_id, table.number),
    index("board_issue_stage_idx").on(table.project_id, table.stage, table.position),
  ],
)

export const BoardDependencyTable = sqliteTable(
  "board_dependency",
  {
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    depends_on_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    ...Timestamps,
  },
  (table) => [primaryKey({ columns: [table.issue_id, table.depends_on_id] })],
)

export const BoardStepTable = sqliteTable(
  "board_step",
  {
    id: text().$type<Board.StepID>().primaryKey(),
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    title: text().notNull(),
    status: text().$type<Board.StepStatus>().notNull(),
    now: text(),
    ...Timestamps,
  },
  (table) => [index("board_step_issue_idx").on(table.issue_id, table.position)],
)

export const BoardQuestionTable = sqliteTable(
  "board_question",
  {
    id: text().$type<Board.QuestionID>().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    issue_id: text()
      .$type<Board.IssueID>()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    epic_id: text()
      .$type<Board.EpicID>()
      .references(() => BoardEpicTable.id, { onDelete: "cascade" }),
    text: text().notNull(),
    options: text({ mode: "json" }).$type<ReadonlyArray<Board.Option>>().notNull(),
    recommended: text().notNull(),
    cost_of_waiting: text(),
    // "budget" for the pre-emptive budget question Maestro raises from the forecast; null otherwise.
    kind: text(),
    blocking: integer({ mode: "boolean" }).notNull(),
    status: text().$type<Board.QuestionStatus>().notNull(),
    answer_option: text(),
    answer_text: text(),
    answered_at: integer(),
    ...Timestamps,
  },
  (table) => [index("board_question_project_idx").on(table.project_id, table.status)],
)

// One row per answered question; overturning an answer adds a row that supersedes the old one, which stays.
export const BoardDecisionTable = sqliteTable(
  "board_decision",
  {
    id: text().$type<Board.DecisionID>().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    issue_id: text()
      .$type<Board.IssueID>()
      .references(() => BoardIssueTable.id, { onDelete: "set null" }),
    epic_id: text()
      .$type<Board.EpicID>()
      .references(() => BoardEpicTable.id, { onDelete: "set null" }),
    question_id: text().$type<Board.QuestionID>().notNull(),
    question: text().notNull(),
    options: text({ mode: "json" }).$type<ReadonlyArray<Board.Option>>().notNull(),
    recommended: text().notNull(),
    chosen: text().notNull(),
    chosen_text: text(),
    answered_by: text().$type<Board.Actor>().notNull(),
    answered_at: integer().notNull(),
    outcome: text(),
    outcome_at: integer(),
    supersedes_id: text().$type<Board.DecisionID>(),
    overturned_by_id: text().$type<Board.DecisionID>(),
    ...Timestamps,
  },
  (table) => [index("board_decision_project_idx").on(table.project_id, table.answered_at)],
)

// GitHub Actions runs of a card's PR with the billable time, fetched on the poll and never per render.
export const BoardCiRunTable = sqliteTable(
  "board_ci_run",
  {
    run_id: integer().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    name: text().notNull(),
    attempt: integer().notNull(),
    // Billable milliseconds across runner kinds, and what they cost at GitHub's per-minute rates.
    billable_ms: integer().notNull(),
    cost_usd: real().notNull(),
    // Old rows may contain synthetic zero/fallback prices. Only an observed, recognized timing map attests these values.
    billing_known: integer({ mode: "boolean" }).notNull().default(false),
    // Legacy scan watermark; retained for storage compatibility, no longer used as association or attestation.
    discovered_pr: integer(),
    // First recorded matching-head PR observation. Never reassign historical evidence when the card links another PR.
    observed_pr: integer(),
    ...Timestamps,
  },
  (table) => [index("board_ci_run_issue_idx").on(table.issue_id)],
)

// The pass or fail ledger (merge-queue spec section 5.2): one row per check, keyed by the tree it ran on, so a result
// stays valid on any commit with the same tree and drops after an edit.
export const BoardCheckTable = sqliteTable(
  "board_check",
  {
    id: text().$type<Board.CheckID>().primaryKey(),
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    attempt: integer().notNull(),
    kind: text().$type<Board.CheckKind>().notNull(),
    // The scoped command after substitution, or the workflow file: same tree and same command is the same check.
    command: text().notNull(),
    tree_sha: text().notNull(),
    commit_sha: text(),
    outcome: text().$type<Board.CheckOutcome>().notNull(),
    receipt: text({ mode: "json" }).$type<Board.CheckReceipt>(),
    url: text(),
    failing: text({ mode: "json" }).$type<string[]>().notNull(),
    started_at: integer().notNull(),
    ended_at: integer(),
    ...Timestamps,
  },
  (table) => [index("board_check_issue_tree_idx").on(table.issue_id, table.tree_sha)],
)

// One row per dispatch of a card (merge-queue spec section 4.2). The host writes it; `board_issue.attempts` is max(n).
export const BoardAttemptTable = sqliteTable(
  "board_attempt",
  {
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    n: integer().notNull(),
    seat: text(),
    session_id: text(),
    worktree: text(),
    branch: text(),
    pr_number: integer(),
    // The Task's declared write set, matched against base advances (section 8.4).
    write_paths: text({ mode: "json" }).$type<string[]>().notNull(),
    // The last snapshot commit pushed to refs/orchestra/wip/<KEY>/a<n>, and its tree.
    snapshot_sha: text(),
    snapshot_tree: text(),
    snapshot_at: integer(),
    // Why the last snapshot was not pushed (a scanner hit, no scanner, a refused push); cleared by the next push.
    snapshot_blocked: text(),
    // The base commit the card last failed to merge with, and the conflicting files; cleared when it merges clean.
    conflict_base: text(),
    conflict_files: text({ mode: "json" }).$type<string[]>(),
    cause: text(),
    outcome: text().$type<Board.AttemptOutcome>(),
    ...Timestamps,
  },
  (table) => [primaryKey({ columns: [table.issue_id, table.n] })],
)

export const BoardNoteTable = sqliteTable(
  "board_note",
  {
    id: text().$type<Board.NoteID>().primaryKey(),
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    author: text().notNull(),
    kind: text().$type<Board.NoteKind>(),
    attempt: integer(),
    session_id: text(),
    body: text().notNull(),
    github_comment_id: integer(),
    ...Timestamps,
  },
  (table) => [index("board_note_issue_idx").on(table.issue_id)],
)

// Exactly one of `path` (a copy under the app data dir) and `credential_id` (a secret) is set.
export const BoardAttachmentTable = sqliteTable(
  "board_attachment",
  {
    id: text().$type<Board.AttachmentID>().primaryKey(),
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    kind: text().$type<Board.AttachmentKind>().notNull(),
    name: text().notNull(),
    mime: text(),
    size: integer(),
    path: text(),
    credential_id: text()
      .$type<Credential.ID>()
      .references(() => CredentialTable.id, { onDelete: "cascade" }),
    ...Timestamps,
  },
  (table) => [index("board_attachment_issue_idx").on(table.issue_id)],
)

export const BoardActivityTable = sqliteTable(
  "board_activity",
  {
    id: text().$type<Board.ActivityID>().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    issue_id: text().$type<Board.IssueID>(),
    actor: text().$type<Board.Actor>().notNull(),
    action: text().$type<Board.Action>().notNull(),
    reason: text(),
    before: text({ mode: "json" }).$type<Record<string, unknown>>(),
    after: text({ mode: "json" }).$type<Record<string, unknown>>(),
    undoes: text().$type<Board.ActivityID>(),
    undone_by: text().$type<Board.ActivityID>(),
    ...Timestamps,
  },
  (table) => [index("board_activity_project_idx").on(table.project_id, table.id)],
)

// One row per card in the queue stage (merge-queue spec section 6). `head_sha` is the PR head the scoped checks passed on.
export const BoardQueueTable = sqliteTable(
  "board_queue",
  {
    issue_id: text()
      .$type<Board.IssueID>()
      .primaryKey()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    head_sha: text().notNull(),
    urgent: integer({ mode: "boolean" }).notNull().default(false),
    flush: integer({ mode: "boolean" }).notNull().default(false),
    hold: text().$type<"held" | "alone">(),
    queued_at: integer().notNull(),
    ...Timestamps,
  },
  (table) => [index("board_queue_project_idx").on(table.project_id, table.queued_at)],
)

// A bundle PR: queued cards merged onto one base tip and tested together (section 6.2). `merged_on` is the base tip it
// merged onto when that differs from `base_sha` (merge-if-disjoint).
export const BoardBundleTable = sqliteTable(
  "board_bundle",
  {
    id: text().$type<Board.BundleID>().primaryKey(),
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    n: integer().notNull(),
    branch: text().notNull(),
    pr_number: integer(),
    base_sha: text().notNull(),
    head_sha: text().notNull(),
    tree_sha: text().notNull(),
    rebuilds: integer().notNull().default(0),
    status: text().$type<"open" | "merged" | "dissolved" | "red" | "base-red" | "probing" | "probe-green" | "infra" | "paused" | "flaky" | "accepted" | "isolated">().notNull(),
    merged_on: text(),
    culprit: text(),
    failing: text({ mode: "json" }).$type<ReadonlyArray<{ readonly package: string; readonly files: ReadonlyArray<string> }>>(),
    fix_issue_id: text().$type<Board.IssueID>(),
    // The lane's affected packages (section 7); null runs the whole suite.
    packages: text({ mode: "json" }).$type<ReadonlyArray<string>>(),
    ...Timestamps,
  },
  (table) => [uniqueIndex("board_bundle_number_idx").on(table.project_id, table.n)],
)

export const BoardBundleMemberTable = sqliteTable(
  "board_bundle_member",
  {
    bundle_id: text()
      .$type<Board.BundleID>()
      .notNull()
      .references(() => BoardBundleTable.id, { onDelete: "cascade" }),
    issue_id: text()
      .$type<Board.IssueID>()
      .notNull()
      .references(() => BoardIssueTable.id, { onDelete: "cascade" }),
    head_sha: text().notNull(),
    position: integer().notNull(),
    ...Timestamps,
  },
  (table) => [primaryKey({ columns: [table.bundle_id, table.issue_id] })],
)

// Section 6.4: a test that failed in a bundle and then passed three scoped reruns of its head. `count` grows each time
// another bundle sees the same test go flaky; `bundle_id` is the latest one.
export const BoardFlakeTable = sqliteTable(
  "board_flake",
  {
    project_id: text()
      .$type<Board.ProjectID>()
      .notNull()
      .references(() => BoardProjectTable.id, { onDelete: "cascade" }),
    test: text().notNull(),
    bundle_id: text()
      .$type<Board.BundleID>()
      .notNull()
      .references(() => BoardBundleTable.id, { onDelete: "cascade" }),
    first_seen: integer().notNull(),
    count: integer().notNull(),
    ...Timestamps,
  },
  (table) => [primaryKey({ columns: [table.project_id, table.test] })],
)
