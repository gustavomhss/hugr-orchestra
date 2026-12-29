import { Schema } from "effect"
import { NonNegativeInt, optional, PositiveInt } from "./schema"
import { PrRecord } from "./board-queue"
import { QuestionID, ActivityID, Key, ProjectStatus, GithubState, EpicStatus, IssueType, Stage, Estimate, StepStatus, AttachmentKind, Project, Issue, Option, Read } from "./board-records"

const Text = Schema.Trim.check(Schema.isNonEmpty())
const Reason = Schema.Trim.check(Schema.isNonEmpty()).annotate({
  description: "Why, in one sentence. Required on every write and kept in the board log.",
})

// Maestro tool inputs keep the contract's snake_case names.

export const ReadInput = Schema.Struct({
  project: Key,
  issue: PositiveInt.pipe(optional),
  since: ActivityID.pipe(optional),
}).annotate({ identifier: "Board.ReadInput" })
export type ReadInput = typeof ReadInput.Type

// The tool can also read by the exact card reference used in task dispatch.
export const ReadToolInput = Schema.Struct({
  ...ReadInput.fields,
  project: Key.pipe(optional).annotate({ description: "Project key for a project or numeric issue read." }),
  card: Schema.String.check(Schema.isPattern(/^[A-Z]{2,6}-[1-9][0-9]*$/)).pipe(optional).annotate({
    description: "Copy issue.ref from board_issue verbatim, e.g. APP-12. Omit project and issue.",
  }),
}).annotate({ identifier: "Board.ReadToolInput" })

export const ProjectList = Schema.Struct({
  projects: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      name: Schema.String,
      goal: Schema.String,
      status: ProjectStatus,
      githubRepo: Schema.NullOr(Schema.String),
    }),
  ),
}).annotate({ identifier: "Board.ProjectList" })

export const ReadToolOutput = Schema.Union([Read, ProjectList]).annotate({ identifier: "Board.ReadToolOutput" })

export const ProjectInput = Schema.Struct({
  key: Key,
  name: Text.pipe(optional),
  goal: Schema.String.pipe(optional),
  target_date: Schema.NullOr(Schema.Finite).pipe(optional),
  /** The repo directory (core Project worktree) the agents work in. */
  repo: Schema.NullOr(Schema.String).pipe(optional),
  github_repo: Schema.NullOr(Schema.String.check(Schema.isPattern(/^[\w.-]+\/[\w.-]+$/))).pipe(optional),
  reason: Reason,
}).annotate({ identifier: "Board.ProjectInput" })
export type ProjectInput = typeof ProjectInput.Type

export const EpicInput = Schema.Struct({
  project: Key,
  number: PositiveInt.pipe(optional),
  title: Text.pipe(optional),
  goal: Schema.String.pipe(optional),
  position: Schema.Finite.pipe(optional),
  status: EpicStatus.pipe(optional),
  reason: Reason,
}).annotate({ identifier: "Board.EpicInput" })
export type EpicInput = typeof EpicInput.Type

export const IssueInput = Schema.Struct({
  project: Key,
  number: PositiveInt.pipe(optional),
  title: Text.pipe(optional),
  body: Schema.String.pipe(optional),
  type: IssueType.pipe(optional),
  epic: Schema.NullOr(PositiveInt).pipe(optional),
  estimate: Schema.NullOr(Estimate).pipe(optional),
  seat: Schema.NullOr(Schema.String).pipe(optional),
  session: Schema.NullOr(Schema.String).pipe(optional),
  branch: Schema.NullOr(Schema.String).pipe(optional),
  pr: Schema.NullOr(PositiveInt).pipe(optional),
  /** Issue refs such as `LCH-12` or plain numbers in the same project. Replaces the list. */
  depends_on: Schema.Array(Schema.String).pipe(optional),
  /** Agent attempts so far, out of 3. */
  attempts: NonNegativeInt.pipe(optional),
  /** Why the agent stopped, in plain words; null clears it. */
  crash_reason: Schema.NullOr(Schema.String).pipe(optional),
  /** Id of the guardrail rule that blocked the card; null clears it. */
  guardrail_rule: Schema.NullOr(Schema.String).pipe(optional),
  /** Workspace packages the card is expected to affect, as turbo names them; null clears. */
  area: Schema.NullOr(Schema.Array(Schema.String)).pipe(optional),
  /** The plan's landing order among cards that share an area; null clears. */
  order: Schema.NullOr(Schema.Int).pipe(optional),
  /** The PR record's Maestro fields, merged into the stored record field by field. */
  record: PrRecord.pipe(optional),
  reason: Reason,
}).annotate({ identifier: "Board.IssueInput" })
export type IssueInput = typeof IssueInput.Type

export const MoveInput = Schema.Struct({
  project: Key,
  number: PositiveInt,
  stage: Stage,
  position: Schema.Finite.pipe(optional),
  reason: Reason,
}).annotate({ identifier: "Board.MoveInput" })
export type MoveInput = typeof MoveInput.Type

export const QueueInput = Schema.Struct({
  project: Key,
  number: PositiveInt,
  /** Goes to the front of the next bundle. */
  urgent: Schema.Boolean.pipe(optional),
  /** Cuts a bundle now instead of waiting for the size or the wait time. */
  flush: Schema.Boolean.pipe(optional),
  reason: Reason,
}).annotate({ identifier: "Board.QueueInput" })
export type QueueInput = typeof QueueInput.Type

export const DequeueInput = Schema.Struct({
  project: Key,
  number: PositiveInt,
  reason: Reason,
}).annotate({ identifier: "Board.DequeueInput" })
export type DequeueInput = typeof DequeueInput.Type

export const StepsInput = Schema.Struct({
  project: Key,
  number: PositiveInt,
  steps: Schema.Array(
    Schema.Struct({ title: Text, status: StepStatus, now: Schema.NullOr(Schema.String).pipe(optional) }),
  ),
  reason: Reason,
}).annotate({ identifier: "Board.StepsInput" })
export type StepsInput = typeof StepsInput.Type

export const QuestionInput = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("ask"),
    project: Key,
    issue: PositiveInt.pipe(optional),
    epic: PositiveInt.pipe(optional),
    text: Text,
    options: Schema.Array(Option).check(Schema.isMinLength(2), Schema.isMaxLength(4)),
    recommended: Schema.String,
    cost_of_waiting: Schema.NullOr(Schema.String).pipe(optional),
    blocking: Schema.Boolean.pipe(optional),
    reason: Reason,
  }),
  Schema.Struct({
    action: Schema.Literal("withdraw"),
    project: Key,
    id: QuestionID,
    reason: Reason,
  }),
]).annotate({ identifier: "Board.QuestionInput" })
export type QuestionInput = typeof QuestionInput.Type

// Owner write payloads (section 5). The owner's reason is optional.

export const AnswerInput = Schema.Struct({
  option: Schema.String,
  text: Schema.String.pipe(optional),
}).annotate({ identifier: "Board.AnswerInput" })
export type AnswerInput = typeof AnswerInput.Type

export const NoteInput = Schema.Struct({ body: Text }).annotate({ identifier: "Board.NoteInput" })
export type NoteInput = typeof NoteInput.Type

// Files arrive base64-encoded in JSON; a secret's value goes straight to the credential store and is never echoed.
// A file carries base64 `data`; a secret carries `value` (stored only in the credential store) and `name` is its label.
export const AttachmentInput = Schema.Struct({
  kind: AttachmentKind,
  name: Text,
  mime: Schema.String.pipe(optional),
  data: Schema.String.pipe(optional),
  value: Schema.String.pipe(optional),
}).annotate({ identifier: "Board.AttachmentInput" })
export type AttachmentInput = typeof AttachmentInput.Type

/** Target date, budget and review settings of a project; omitted fields stay, null clears one. Owner route. */
export const SettingsInput = Schema.Struct({
  target_date: Schema.NullOr(Schema.Finite).pipe(optional),
  budget_usd: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))).pipe(optional),
  review_tier: Schema.NullOr(Schema.String).pipe(optional),
  review_accepted_unavailable: Schema.NullOr(Schema.Array(Schema.String)).pipe(optional),
  reason: Schema.String.pipe(optional),
}).annotate({ identifier: "Board.SettingsInput" })
export type SettingsInput = typeof SettingsInput.Type

/** The same settings as a Maestro tool call. */
export const SettingsToolInput = Schema.Struct({
  project: Key,
  target_date: Schema.NullOr(Schema.Finite).pipe(optional),
  budget_usd: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))).pipe(optional),
  review_tier: Schema.NullOr(Schema.String).pipe(optional),
  review_accepted_unavailable: Schema.NullOr(Schema.Array(Schema.String)).pipe(optional),
  reason: Reason,
}).annotate({ identifier: "Board.SettingsToolInput" })
export type SettingsToolInput = typeof SettingsToolInput.Type

/** The owner overturns an earlier answer: the new decision links to the old one and both stay. */
export const DecisionChangeInput = Schema.Struct({
  option: Schema.String,
  text: Schema.String.pipe(optional),
}).annotate({ identifier: "Board.DecisionChangeInput" })
export type DecisionChangeInput = typeof DecisionChangeInput.Type

/** Maestro records what came of a decision. */
export const DecisionOutcomeInput = Schema.Struct({
  project: Key,
  /** The decision's id, or the id of the question it answered (what board_read shows). */
  id: Text,
  outcome: Text,
  reason: Reason,
}).annotate({ identifier: "Board.DecisionOutcomeInput" })
export type DecisionOutcomeInput = typeof DecisionOutcomeInput.Type

export const PauseInput = Schema.Struct({ reason: Schema.String.pipe(optional) }).annotate({
  identifier: "Board.PauseInput",
})
export type PauseInput = typeof PauseInput.Type

export const HoldInput = Schema.Struct({ hold: Schema.Boolean }).annotate({ identifier: "Board.HoldInput" })
export type HoldInput = typeof HoldInput.Type

export const OwnerResult = Schema.Struct({ activity: ActivityID }).annotate({ identifier: "Board.OwnerResult" })
export type OwnerResult = typeof OwnerResult.Type

/** The mirror's state after a manual sync: a fact, with the plain-words error when it is not `ok`. */
export const GithubSync = Schema.Struct({ state: GithubState, error: Schema.NullOr(Schema.String) }).annotate({
  identifier: "Board.GithubSync",
})
export type GithubSync = typeof GithubSync.Type

export const CiRunInput = Schema.Struct({
  project: Key,
  issue: PositiveInt,
  /**
   * Fills `{package}` in the contract's `scoped.tests`. Omitted for a card that changes no workspace package, which then
   * records an explicit `none: no workspace package affected` check instead of running tests.
   */
  package: Schema.String.pipe(optional),
  /** Fills `{files}` in the contract's `scoped.tests`: the test files the Done when names. */
  files: Schema.Array(Schema.String).pipe(optional),
  /** False reports the checks and state on the current tree and starts nothing. */
  run: Schema.Boolean.pipe(optional),
}).annotate({ identifier: "Board.CiRunInput" })
export type CiRunInput = typeof CiRunInput.Type

export const BundleInput = Schema.Struct({
  project: Key,
  /** The bundle number, as in `KEY-B<n>`. */
  bundle: PositiveInt,
  /** `merge` ships a flaky bundle as tested; `retry` cuts a flaky or paused bundle's cards into a new bundle; `release` lets one held card of a dissolved bundle ride a bundle alone. */
  verdict: Schema.Literals(["merge", "retry", "release"]),
  /** The held card to release, by number; only for `release`. */
  card: Schema.optional(PositiveInt),
  reason: Reason,
}).annotate({ identifier: "Board.BundleInput" })
export type BundleInput = typeof BundleInput.Type
