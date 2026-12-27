export * as Board from "./board"

import { Schema } from "effect"
import { define, inventory } from "./event"
import { ascending } from "./identifier"
import { PullRequest } from "./pull-request"
import { NonNegativeInt, optional, PositiveInt, statics } from "./schema"
import { Ledger, PrRecord, PushState, QueueState } from "./board-queue"
import { Writer } from "./board-execution"
import { Model } from "./model"
import {BoardTaskPlacement} from "./board-task-placement"
import {RelayArm} from "./relay-arm"
export * from "./board-queue"
export * from "./board-execution"

// The Projects board: Maestro plans projects, epics, issues and steps; the owner answers, comments, attaches,
// undoes, pauses and holds. "Project" elsewhere is the git repo, so board types are always Board.*.

export const ProjectID = Schema.String.pipe(
  Schema.brand("Board.ProjectID"),
  statics((schema) => ({ create: () => schema.make("bpr_" + ascending()) })),
)
export type ProjectID = typeof ProjectID.Type

export const EpicID = Schema.String.pipe(
  Schema.brand("Board.EpicID"),
  statics((schema) => ({ create: () => schema.make("bep_" + ascending()) })),
)
export type EpicID = typeof EpicID.Type

export const IssueID = Schema.String.pipe(
  Schema.brand("Board.IssueID"),
  statics((schema) => ({ create: () => schema.make("bis_" + ascending()) })),
)
export type IssueID = typeof IssueID.Type

export const StepID = Schema.String.pipe(
  Schema.brand("Board.StepID"),
  statics((schema) => ({ create: () => schema.make("bst_" + ascending()) })),
)
export type StepID = typeof StepID.Type

export const QuestionID = Schema.String.pipe(
  Schema.brand("Board.QuestionID"),
  statics((schema) => ({ create: () => schema.make("bqu_" + ascending()) })),
)
export type QuestionID = typeof QuestionID.Type

export const NoteID = Schema.String.pipe(
  Schema.brand("Board.NoteID"),
  statics((schema) => ({ create: () => schema.make("bno_" + ascending()) })),
)
export type NoteID = typeof NoteID.Type

export const NoteKind = Schema.Literals(["brief", "question", "answer", "return", "review", "rework"])
export type NoteKind = typeof NoteKind.Type

export const AttachmentID = Schema.String.pipe(
  Schema.brand("Board.AttachmentID"),
  statics((schema) => ({ create: () => schema.make("bat_" + ascending()) })),
)
export type AttachmentID = typeof AttachmentID.Type

// Time-ordered, so `since` compares ids.
export const ActivityID = Schema.String.pipe(
  Schema.brand("Board.ActivityID"),
  statics((schema) => ({ create: () => schema.make("bac_" + ascending()) })),
)
export type ActivityID = typeof ActivityID.Type

export const DecisionID = Schema.String.pipe(
  Schema.brand("Board.DecisionID"),
  statics((schema) => ({ create: () => schema.make("bde_" + ascending()) })),
)
export type DecisionID = typeof DecisionID.Type

export const Key = Schema.String.check(Schema.isPattern(/^[A-Z]{2,6}$/)).annotate({ identifier: "Board.Key" })

export const ProjectStatus = Schema.Literals(["active", "paused", "shipped", "archived"]).annotate({
  identifier: "Board.ProjectStatus",
})
export type ProjectStatus = typeof ProjectStatus.Type

export const GithubState = Schema.Literals(["off", "ok", "signed_out", "rate_limited", "error"]).annotate({
  identifier: "Board.GithubState",
})
export type GithubState = typeof GithubState.Type

export const EpicStatus = Schema.Literals(["open", "shipped", "cut"]).annotate({ identifier: "Board.EpicStatus" })
export type EpicStatus = typeof EpicStatus.Type

export const IssueType = Schema.Literals(["feature", "bug", "chore"]).annotate({ identifier: "Board.IssueType" })
export type IssueType = typeof IssueType.Type

// `intake` holds only GitHub-born issues waiting for the owner. Only the host moves a card into or out of `queue`.
export const Stage = Schema.Literals(["intake", "backlog", "ready", "building", "review", "queue", "shipped", "cut"]).annotate({
  identifier: "Board.Stage",
})
export type Stage = typeof Stage.Type

export const Estimate = Schema.Literals(["s", "m", "l"]).annotate({ identifier: "Board.Estimate" })
export type Estimate = typeof Estimate.Type

export const StepStatus = Schema.Literals(["pending", "active", "done", "skipped"]).annotate({
  identifier: "Board.StepStatus",
})
export type StepStatus = typeof StepStatus.Type

export const QuestionStatus = Schema.Literals(["open", "answered", "withdrawn"]).annotate({
  identifier: "Board.QuestionStatus",
})
export type QuestionStatus = typeof QuestionStatus.Type

export const AttachmentKind = Schema.Literals(["file", "image", "video", "doc", "secret"]).annotate({
  identifier: "Board.AttachmentKind",
})
export type AttachmentKind = typeof AttachmentKind.Type

export const Actor = Schema.Literals(["maestro", "owner", "github", "seat"]).annotate({ identifier: "Board.Actor" })
export type Actor = typeof Actor.Type

export const Action = Schema.Literals([
  "project.upsert",
  "epic.upsert",
  "issue.create",
  "issue.update",
  "issue.move",
  "issue.move.request",
  "steps.set",
  "question.ask",
  "question.withdraw",
  "question.answer",
  "note.add",
  "note.edit",
  "note.delete",
  "attachment.add",
  "attachment.remove",
  "intake.accept",
  "intake.decline",
  "hold.set",
  "pause.set",
  "archive.set",
  "github.overwrite",
  "github.state",
  "undo",
  "queue.add",
  "queue.remove",
  "bundle.cut",
  "bundle.merge",
  "bundle.dissolve",
]).annotate({ identifier: "Board.Action" })
export type Action = typeof Action.Type

export const Health = Schema.Literals(["on_track", "at_risk", "waiting_on_owner", "paused"]).annotate({
  identifier: "Board.Health",
})
export type Health = typeof Health.Type

export interface Project extends Schema.Schema.Type<typeof Project> {}
export const Project = Schema.Struct({
  id: ProjectID,
  key: Schema.String,
  name: Schema.String,
  goal: Schema.String,
  /** Epoch milliseconds, date only. */
  targetDate: Schema.NullOr(Schema.Finite),
  budgetUsd: Schema.NullOr(Schema.Finite),
  /** The git repo (core Project) the agents work in. */
  repoProjectID: Schema.NullOr(Schema.String),
  githubRepo: Schema.NullOr(Schema.String),
  status: ProjectStatus,
  pausedReason: Schema.NullOr(Schema.String),
  autoAcceptIntake: Schema.Boolean,
  githubState: GithubState,
  githubError: Schema.NullOr(Schema.String),
  githubSyncedAt: Schema.NullOr(Schema.Finite),
  /** The review tier the owner pinned (`review.tier`); null pins none. */
  reviewTier: Schema.NullOr(Schema.String),
  /** Review lanes or checks the owner accepts as unavailable (`review.acceptedUnavailable`). */
  reviewAcceptedUnavailable: Schema.Array(Schema.String),
}).annotate({ identifier: "Board.Project" })

export interface Epic extends Schema.Schema.Type<typeof Epic> {}
export const Epic = Schema.Struct({
  id: EpicID,
  number: PositiveInt,
  /** `LCH-E1`. */
  ref: Schema.String,
  title: Schema.String,
  goal: Schema.String,
  position: Schema.Finite,
  status: EpicStatus,
  githubMilestone: Schema.NullOr(Schema.Int),
}).annotate({ identifier: "Board.Epic" })

export interface Step extends Schema.Schema.Type<typeof Step> {}
export const Step = Schema.Struct({
  title: Schema.String,
  status: StepStatus,
  /** The live line on a building card, for example "Writing tests". */
  now: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Board.Step" })

export interface Issue extends Schema.Schema.Type<typeof Issue> {}
export const Issue = Schema.Struct({
  id: IssueID,
  number: PositiveInt,
  /** `LCH-58`. */
  ref: Schema.String,
  /** The epic's number in the same project. */
  epic: Schema.NullOr(PositiveInt),
  title: Schema.String,
  body: Schema.String,
  type: IssueType,
  stage: Stage,
  position: Schema.Finite,
  estimate: Schema.NullOr(Estimate),
  /** Agent id of the seat doing the work. */
  seat: Schema.NullOr(Schema.String),
  sessionID: Schema.NullOr(Schema.String),
  branch: Schema.NullOr(Schema.String),
  prNumber: Schema.NullOr(Schema.Int),
  holdBeforeMerge: Schema.Boolean,
  paused: Schema.Boolean,
  stageEnteredAt: Schema.Finite,
  githubNumber: Schema.NullOr(Schema.Int),
  steps: Schema.Array(Step),
  /** Refs of the issues this one waits on, possibly in other projects. */
  dependsOn: Schema.Array(Schema.String),
  /** Workspace packages the plan expects the card to affect; null when the plan did not say. */
  area: Schema.NullOr(Schema.Array(Schema.String)).pipe(optional),
  /** The plan's landing order among cards that share an area; null when the plan did not say. */
  order: Schema.NullOr(Schema.Int).pipe(optional),
  /** Present while the card is in the queue stage. */
  queue: Schema.NullOr(QueueState).pipe(optional),
}).annotate({ identifier: "Board.Issue" })

export interface Option extends Schema.Schema.Type<typeof Option> {}
export const Option = Schema.Struct({
  id: Schema.String.check(Schema.isNonEmpty()),
  label: Schema.String.check(Schema.isNonEmpty()),
  consequence: Schema.String,
}).annotate({ identifier: "Board.Option" })

export interface Question extends Schema.Schema.Type<typeof Question> {}
export const Question = Schema.Struct({
  id: QuestionID,
  issue: Schema.NullOr(PositiveInt),
  epic: Schema.NullOr(PositiveInt),
  text: Schema.String,
  options: Schema.Array(Option),
  recommended: Schema.String,
  costOfWaiting: Schema.NullOr(Schema.String),
  blocking: Schema.Boolean,
  status: QuestionStatus,
  answerOption: Schema.NullOr(Schema.String),
  answerText: Schema.NullOr(Schema.String),
  answeredAt: Schema.NullOr(Schema.Finite),
  timeCreated: Schema.Finite,
}).annotate({ identifier: "Board.Question" })

export interface Note extends Schema.Schema.Type<typeof Note> {}
export const Note = Schema.Struct({
  id: NoteID,
  issue: PositiveInt,
  /** `owner`, `maestro`, `orchestra`, `github:<login>`, or a seat id on a thread note. */
  author: Schema.String,
  /** Null on a plain note; set on a host-written thread note, which is read-only. */
  kind: Schema.NullOr(NoteKind),
  /** Host-recorded association; omitted on old wire payloads and null on unassociated historical notes. */
  attempt: Schema.NullOr(PositiveInt).pipe(optional),
  sessionID: Schema.NullOr(Schema.String).pipe(optional),
  body: Schema.String,
  timeCreated: Schema.Finite,
}).annotate({ identifier: "Board.Note" })

// A secret shows its label as `name` and never its value or where it is stored.
export interface Attachment extends Schema.Schema.Type<typeof Attachment> {}
export const Attachment = Schema.Struct({
  id: AttachmentID,
  issue: PositiveInt,
  kind: AttachmentKind,
  name: Schema.String,
  mime: Schema.NullOr(Schema.String),
  size: Schema.NullOr(NonNegativeInt),
  timeCreated: Schema.Finite,
}).annotate({ identifier: "Board.Attachment" })

const Fields = Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown))

export interface Activity extends Schema.Schema.Type<typeof Activity> {}
export const Activity = Schema.Struct({
  id: ActivityID,
  issue: Schema.NullOr(PositiveInt),
  actor: Actor,
  action: Action,
  reason: Schema.NullOr(Schema.String),
  /** Only the changed fields. */
  before: Fields,
  after: Fields,
  undoes: Schema.NullOr(ActivityID),
  undoneBy: Schema.NullOr(ActivityID),
  timeCreated: Schema.Finite,
}).annotate({ identifier: "Board.Activity" })

// When the remaining work should ship, from a seeded Monte Carlo over the daily shipped throughput. `waits` names the
// issue an epic's remaining work is blocked on; `insufficient` means fewer than `needed` issues shipped so far.
// Dates are UTC midnight epoch milliseconds.
export const Forecast = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("done") }),
  Schema.Struct({ kind: Schema.Literal("waits"), on: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("insufficient"), shipped: NonNegativeInt, needed: PositiveInt }),
  Schema.Struct({
    kind: Schema.Literal("dates"),
    p50: Schema.Finite,
    p85: Schema.Finite,
    /** Whole days each date lands after the target; negative is early. Null without a target date. */
    vsTarget: Schema.NullOr(Schema.Struct({ p50: Schema.Int, p85: Schema.Int })),
  }),
]).annotate({ identifier: "Board.Forecast" })
export type Forecast = typeof Forecast.Type

export interface ProjectForecast extends Schema.Schema.Type<typeof ProjectForecast> {}
export const ProjectForecast = Schema.Struct({
  shipped: NonNegativeInt,
  remaining: NonNegativeInt,
  targetDate: Schema.NullOr(Schema.Finite),
  forecast: Forecast,
}).annotate({ identifier: "Board.ProjectForecast" })

// Epics forecast in position order, so an epic's dates include the open epics before it.
export interface EpicForecast extends Schema.Schema.Type<typeof EpicForecast> {}
export const EpicForecast = Schema.Struct({
  epic: PositiveInt,
  ref: Schema.String,
  shipped: NonNegativeInt,
  remaining: NonNegativeInt,
  forecast: Forecast,
  /** The long pole: the epic with the latest P85 sets the project date. */
  setsDate: Schema.Boolean,
}).annotate({ identifier: "Board.EpicForecast" })

// One point each time the scope total or the shipped count changed; `reason` is the activity reason of a scope step.
export interface ScopePoint extends Schema.Schema.Type<typeof ScopePoint> {}
export const ScopePoint = Schema.Struct({
  at: Schema.Finite,
  scope: NonNegativeInt,
  shipped: NonNegativeInt,
  reason: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Board.ScopePoint" })

export interface Summary extends Schema.Schema.Type<typeof Summary> {}
export const Summary = Schema.Struct({
  project: Project,
  stages: Schema.Record(Schema.String, NonNegativeInt),
  openQuestions: NonNegativeInt,
  health: Health,
  forecast: ProjectForecast,
}).annotate({ identifier: "Board.Summary" })

export interface Snapshot extends Schema.Schema.Type<typeof Snapshot> {}
export const Snapshot = Schema.Struct({
  project: Project,
  epics: Schema.Array(Epic),
  issues: Schema.Array(Issue),
  questions: Schema.Array(Question),
  /** Newest activity id, to pass back as `since`. */
  cursor: Schema.NullOr(ActivityID),
  forecast: ProjectForecast,
  epicForecasts: Schema.Array(EpicForecast),
  scope: Schema.Array(ScopePoint),
  ledger: Ledger.pipe(optional),
}).annotate({ identifier: "Board.Snapshot" })

// The git trail is read live and never stored. Signed out says so instead of showing stale data.
export const Trail = Schema.Union([
  Schema.Struct({ state: Schema.Literal("none"), branch: Schema.NullOr(Schema.String) }),
  Schema.Struct({ state: Schema.Literal("signed_out"), message: Schema.String }),
  Schema.Struct({ state: Schema.Literal("error"), message: Schema.String }),
  Schema.Struct({
    state: Schema.Literal("ok"),
    branch: Schema.String,
    pr: PullRequest.Detail,
    /** When GitHub was last asked; the read may come from the 30 second cache. */
    verifiedAt: Schema.Finite.pipe(optional),
    /** Commits on the PR; `seat` is the issue's seat, since commits carry no agent id. */
    commits: Schema.Array(Schema.Struct({ hash: Schema.String, message: Schema.String, seat: Schema.NullOr(Schema.String) })),
  }),
]).annotate({ identifier: "Board.Trail" })
export type Trail = typeof Trail.Type

// ---- Spend, budget, decisions and proof (docs/specs/projects-board/CONTRACT.md, slice F1) ----

/** A dollar figure from a real meter, or the reason there is none. Never a zero standing in for "unknown". */
export const Meter = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("usd"), usd: Schema.Finite }),
  Schema.Struct({ kind: Schema.Literal("not-metered"), source: Schema.String }),
]).annotate({ identifier: "Board.Meter" })
export type Meter = typeof Meter.Type

export const ModelSpend = Schema.Struct({ model: Schema.String, usd: Schema.Finite }).annotate({
  identifier: "Board.ModelSpend",
})
export type ModelSpend = typeof ModelSpend.Type

/** `models` is session cost, `infra` is CI minutes; `usd` sums the metered parts and `partial` says some work has no meter. */
export interface Spend extends Schema.Schema.Type<typeof Spend> {}
export const Spend = Schema.Struct({
  models: Meter,
  infra: Meter,
  byModel: Schema.Array(ModelSpend),
  usd: Schema.Finite,
  partial: Schema.Boolean,
}).annotate({ identifier: "Board.Spend" })

export interface CardSpend extends Schema.Schema.Type<typeof CardSpend> {}
export const CardSpend = Schema.Struct({
  ...Spend.fields,
  issue: PositiveInt,
  ref: Schema.String,
  epic: Schema.NullOr(PositiveInt),
  seat: Schema.NullOr(Schema.String),
  /** At least 3 times the median of the other metered cards in its epic. */
  flagged: Schema.Boolean,
  epicMedianUsd: Schema.NullOr(Schema.Finite),
}).annotate({ identifier: "Board.CardSpend" })

export interface EpicSpend extends Schema.Schema.Type<typeof EpicSpend> {}
export const EpicSpend = Schema.Struct({
  ...Spend.fields,
  epic: PositiveInt,
  ref: Schema.String,
}).annotate({ identifier: "Board.EpicSpend" })

export interface SeatSpend extends Schema.Schema.Type<typeof SeatSpend> {}
export const SeatSpend = Schema.Struct({
  ...Spend.fields,
  seat: Schema.String,
}).annotate({ identifier: "Board.SeatSpend" })

export const BudgetState = Schema.Literals(["none", "ok", "warn", "paused"]).annotate({ identifier: "Board.BudgetState" })
export type BudgetState = typeof BudgetState.Type

/** `warn` from 80% of the budget, `paused` from 100%: the board then refuses to start new work. */
export interface Budget extends Schema.Schema.Type<typeof Budget> {}
export const Budget = Schema.Struct({
  budgetUsd: Schema.NullOr(Schema.Finite),
  spentUsd: Schema.Finite,
  percent: Schema.NullOr(Schema.Finite),
  state: BudgetState,
  /** Spend at the forecast finish (burn rate times the forecast remaining time); null when there is no forecast. */
  forecastUsd: Schema.NullOr(Schema.Finite),
  forecastPercent: Schema.NullOr(Schema.Finite),
}).annotate({ identifier: "Board.Budget" })

export interface SpendReport extends Schema.Schema.Type<typeof SpendReport> {}
export const SpendReport = Schema.Struct({
  project: Spend,
  budget: Budget,
  cards: Schema.Array(CardSpend),
  epics: Schema.Array(EpicSpend),
  seats: Schema.Array(SeatSpend),
  /** When CI minutes were last fetched from GitHub Actions; null before the first fetch. */
  infraSyncedAt: Schema.NullOr(Schema.Finite),
}).annotate({ identifier: "Board.SpendReport" })

/** A question the owner answered. An overturned decision stays, linked both ways to the one that replaced it. */
export interface Decision extends Schema.Schema.Type<typeof Decision> {}
export const Decision = Schema.Struct({
  id: DecisionID,
  issue: Schema.NullOr(PositiveInt),
  epic: Schema.NullOr(PositiveInt),
  /** Epoch milliseconds the answer was given. */
  date: Schema.Finite,
  question: Schema.String,
  options: Schema.Array(Option),
  recommended: Schema.String,
  chosen: Schema.String,
  chosenLabel: Schema.String,
  text: Schema.NullOr(Schema.String),
  answeredBy: Actor,
  /** What came of it, or "applied, no result yet". */
  outcome: Schema.String,
  outcomeAt: Schema.NullOr(Schema.Finite),
  supersedes: Schema.NullOr(DecisionID),
  overturnedBy: Schema.NullOr(DecisionID),
}).annotate({ identifier: "Board.Decision" })

export const ProofPull = Schema.Struct({
  number: Schema.Int,
  state: Schema.String,
  merged: Schema.Boolean,
  commits: NonNegativeInt,
  lastSha: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Board.ProofPull" })

export const ProofCi = Schema.Struct({
  checks: Schema.Array(PullRequest.Check),
  /** The first failing check by name. */
  failing: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Board.ProofCi" })

/** What backs a card's status: the PR, the checks, the attempts, the guardrail and why an agent stopped. */
export interface Proof extends Schema.Schema.Type<typeof Proof> {}
export const Proof = Schema.Struct({
  issue: PositiveInt,
  ref: Schema.String,
  /** One project-level line when GitHub auth expired; the same for every card. */
  banner: Schema.NullOr(Schema.String),
  pr: Schema.NullOr(ProofPull),
  ci: Schema.NullOr(ProofCi),
  attempts: Schema.Struct({ n: NonNegativeInt, of: PositiveInt }),
  guardrail: Schema.NullOr(Schema.Struct({ rule: Schema.String, summary: Schema.NullOr(Schema.String) })),
  crashReason: Schema.NullOr(Schema.String),
  verifiedAt: Schema.NullOr(Schema.Finite),
  /** The latest decision that was not overturned on this card. */
  decidedBy: Schema.NullOr(Decision),
}).annotate({ identifier: "Board.Proof" })

export interface IssuePage extends Schema.Schema.Type<typeof IssuePage> {}
export const IssuePage = Schema.Struct({
  issue: Issue,
  questions: Schema.Array(Question),
  notes: Schema.Array(Note),
  attachments: Schema.Array(Attachment),
  activity: Schema.Array(Activity),
  dependencies: Schema.Struct({ dependsOn: Schema.Array(Schema.String), blocks: Schema.Array(Schema.String) }),
  trail: Trail,
  record: Schema.NullOr(PrRecord).pipe(optional),
  /** Null when the card has no open attempt or its worktree cannot be read. */
  pushState: PushState.pipe(optional),
}).annotate({ identifier: "Board.IssuePage" })

// What `board_read` gives Maestro: the snapshot, what the owner did since `since`, attachment names and,
// when asked, one issue page.
export interface Read extends Schema.Schema.Type<typeof Read> {}
export const Read = Schema.Struct({
  ...Snapshot.fields,
  since: Schema.Struct({
    activity: Schema.Array(Activity),
    notes: Schema.Array(Note),
    answers: Schema.Array(Question),
  }),
  attachments: Schema.Array(Attachment),
  issue: IssuePage.pipe(optional),
}).annotate({ identifier: "Board.Read" })

export interface WriteResult extends Schema.Schema.Type<typeof WriteResult> {}
export const WriteResult = Schema.Struct({
  activity: ActivityID,
  issue: Issue.pipe(optional),
}).annotate({ identifier: "Board.WriteResult" })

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

// Carries no board content: the app refetches what it shows.
const Changed = define({
  type: "board.changed",
  schema: {
    project: Schema.String,
    issue: Schema.String.pipe(optional),
    activity: Schema.String,
  },
})
export const NativeColumn = Schema.Literals([
  "archie-plan", "jimmy-discovery", "lucy-plan", "backend", "lucy-code", "integration", "finished",
])
export type NativeColumn = typeof NativeColumn.Type

export const NativeOutcome = Schema.Literals([
  "discovery-request", "plan-ready", "discovery-ready", "review-fix", "review-pass", "backend-ready", "integration-ready",
])
export type NativeOutcome = typeof NativeOutcome.Type

export const NativeTaskID=Schema.String.check(Schema.isPattern(/^btk_[a-f0-9]{64}$/))
export const NativeTaskGraph=Schema.Struct({
  validationRef:Schema.NonEmptyString,
  workCardHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  tasks:Schema.Array(Schema.Struct({id:NativeTaskID,definitionHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),dependsOn:Schema.Array(NativeTaskID),executionBindingHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)).pipe(optional)})).check(Schema.isMinLength(1),Schema.isMaxLength(256)),
})
export interface NativeTaskGraph extends Schema.Schema.Type<typeof NativeTaskGraph>{}
export const NativeTaskDependencyBasis=Schema.Struct({taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,commitSHA:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),tree:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),acceptedRef:Schema.NonEmptyString})
export const NativeTaskMandate=Schema.Struct({kind:Schema.Literal('task-mandate'),taskID:NativeTaskID,expectedTaskRevision:Schema.Int,planRef:Schema.NonEmptyString,validationRef:Schema.NonEmptyString,reviewRef:Schema.NonEmptyString,definitionHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),campaignID:Schema.NullOr(Schema.String),model:Model.Ref,prompt:Schema.NonEmptyString,basis:NativeTaskDependencyBasis.pipe(optional)})
export const NativeTaskRevoke=Schema.Struct({kind:Schema.Literal('task-revoke'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,reason:Schema.NonEmptyString})
export const NativeTaskAuthorize=Schema.Struct({kind:Schema.Literal('task-authorize'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,authorizationID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,reservationID:Schema.NonEmptyString})
export const NativeTaskBind=Schema.Struct({kind:Schema.Literal('task-bind'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,model:Model.Ref})
export const NativeTaskQueued=Schema.Struct({kind:Schema.Literal('task-queued'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,workflowEventID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt})
export const NativeTaskPlaceRequest=Schema.Struct({kind:Schema.Literal('task-place-request'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,placement:BoardTaskPlacement.Request})
export const NativeTaskPlaced=Schema.Struct({kind:Schema.Literal('task-placed'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,placement:BoardTaskPlacement.Receipt})
export const NativeTaskLocalStep=Schema.Struct({replyID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,tools:Schema.Array(Schema.Struct({callID:Schema.NonEmptyString,name:Schema.NonEmptyString,calledEventID:Schema.NonEmptyString,settledEventID:Schema.NonEmptyString,outcome:Schema.Literals(['succeeded','failed'])})).check(Schema.isMinLength(1))})
export const NativeTaskTurnProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,replyID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,continuations:Schema.Array(NativeTaskLocalStep).check(Schema.isMinLength(1)).pipe(optional)})
export const NativeTaskTurnRecorded=Schema.Struct({kind:Schema.Literal('task-turn-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,position:Schema.NonEmptyString,receipt:NativeTaskTurnProof})
export const NativeTaskTurnHeldProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,executionAttemptID:Schema.NonEmptyString,attemptPhase:Schema.Literals(['settled','held']),nativeReason:Schema.Literals(['failed','interrupted','provider-outcome-unknown','tool-outcome-unknown'])})
export const NativeTaskTurnHeld=Schema.Struct({kind:Schema.Literal('task-turn-held'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,position:Schema.NonEmptyString,receipt:NativeTaskTurnHeldProof})
export const NativeTaskCandidateProof=Schema.Struct({turnEventID:Schema.NonEmptyString,placementEventID:Schema.NonEmptyString,baseSHA:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),tree:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),sha256:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),changedPaths:Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),artifactRef:Schema.NonEmptyString})
export const NativeTaskCandidateRecorded=Schema.Struct({kind:Schema.Literal('task-candidate-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,position:Schema.NonEmptyString,receipt:NativeTaskCandidateProof})
export const NativeTaskReviewBind=Schema.Struct({kind:Schema.Literal('task-review-bind'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,model:Model.Ref})
export const NativeTaskReviewNativeProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,assistantMessageID:Schema.NonEmptyString,toolCallID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,calledEventID:Schema.NonEmptyString,successEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,finalReplyID:Schema.NonEmptyString,finalStepStartedEventID:Schema.NonEmptyString,finalStepEndedEventID:Schema.NonEmptyString})
export const NativeTaskReviewRecorded=Schema.Struct({kind:Schema.Literal('task-review-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,verdict:Schema.Literals(['APPROVE','FIX_FIRST','REJECT']),settlement:RelayArm.WorkflowSettlement,receipt:NativeTaskReviewNativeProof})
const TaskLedgerHash=Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const NativeTaskReviewBlocker=Schema.Struct({kind:Schema.NonEmptyString,reason:Schema.NonEmptyString,code:Schema.String.pipe(optional),ref:Schema.String.pipe(optional)})
export const NativeTaskReviewBlockedProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,replyID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,factsHash:TaskLedgerHash,replyHash:TaskLedgerHash,blockers:Schema.Array(NativeTaskReviewBlocker).check(Schema.isMinLength(1))})
export const NativeTaskReviewBlocked=Schema.Struct({kind:Schema.Literal('task-review-blocked'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,receipt:NativeTaskReviewBlockedProof})
export const NativeTaskGradeCheck=Schema.Struct({seq:NonNegativeInt,h:TaskLedgerHash,item:Schema.NonEmptyString,verdict:Schema.Literals(['pass','fail']),graded_by:Schema.Literal('deterministic'),oracle:TaskLedgerHash,host_check:Schema.Literals(['package-verification','cold-review']).pipe(optional),event_id:Schema.NonEmptyString.pipe(optional),revision:Schema.String.pipe(optional)})
export const NativeTaskGradeProof=Schema.Struct({anchor:TaskLedgerHash,evaluation:RelayArm.Evaluation,checklist:Schema.Array(NativeTaskGradeCheck).check(Schema.isMinLength(2))})
export const NativeTaskGradeRecorded=Schema.Struct({kind:Schema.Literal('task-grade-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewEventID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,settlement:RelayArm.WorkflowSettlement,proof:NativeTaskGradeProof})
export const NativeTaskAcceptanceProof=Schema.Struct({gradeEventID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,baseSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,sha256:NativeTaskCandidateProof.fields.sha256,candidateRef:Schema.NonEmptyString,commitSHA:NativeTaskCandidateProof.fields.baseSHA,acceptedRef:Schema.NonEmptyString,gradeAnchor:TaskLedgerHash,policy:Schema.Literal('local-immutable-task-v1')})
export const NativeTaskAccepted=Schema.Struct({kind:Schema.Literal('task-accepted'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,proof:NativeTaskAcceptanceProof})
export const NativeWPChainEntry=Schema.Struct({taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,gradeEventID:Schema.NonEmptyString,commitSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,acceptedRef:Schema.NonEmptyString})
export const NativeWPChainProof=Schema.Struct({planRef:Schema.NonEmptyString,validationRef:Schema.NonEmptyString,planReviewRef:Schema.NonEmptyString,campaignID:Schema.NullOr(Schema.String),baseSHA:NativeTaskCandidateProof.fields.baseSHA,headSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,sha256:TaskLedgerHash,changedPaths:Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),sourceDirectory:Schema.NonEmptyString,commonDirectory:Schema.NonEmptyString,acceptances:Schema.Array(NativeWPChainEntry).check(Schema.isMinLength(1),Schema.isMaxLength(256)),policy:Schema.Literal('general-after-reviewed-deltas-v1')})
export const NativeWPChainReady=Schema.Struct({kind:Schema.Literal('wp-chain-ready'),chainRef:Schema.NonEmptyString,proof:NativeWPChainProof})
export const NativeWPChainBind=Schema.Struct({kind:Schema.Literal('wp-chain-bind'),chainEventID:Schema.NonEmptyString,chainRef:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,model:Model.Ref,workCard:Schema.NonEmptyString,deltaText:Schema.NonEmptyString,terminalGradeAnchor:TaskLedgerHash})
export const NativeWPChainQueued=Schema.Struct({kind:Schema.Literal('wp-chain-queued'),chainRef:Schema.NonEmptyString,bindEventID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt})
export const NativeWPAssessmentReport=Schema.Struct({candidateRef:Schema.NonEmptyString,verdict:Schema.Literals(['ready','blocked']),axioms:Schema.Array(Schema.Struct({name:Schema.Literals(['Completeness Criteria','Success Criteria','Invariants','Quality Standards','Definition of Done']),status:Schema.Literals(['satisfied','blocked']),evidence:Schema.Array(Schema.NonEmptyString).check(Schema.isMaxLength(512)),note:Schema.NonEmptyString})).check(Schema.isMinLength(5),Schema.isMaxLength(5)),notes:Schema.Array(Schema.String).check(Schema.isMaxLength(64))})
export const NativeWPAssessmentProof=Schema.Struct({turn:NativeTaskTurnProof,reportHash:TaskLedgerHash,report:NativeWPAssessmentReport})
export const NativeWPChainAssessment=Schema.Struct({kind:Schema.Literal('wp-chain-assessment'),chainRef:Schema.NonEmptyString,bindEventID:Schema.NonEmptyString,queueEventID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,receipt:NativeWPAssessmentProof})
export const NativeWPRequiredCase=Schema.Struct({file:Schema.NonEmptyString,name:Schema.NonEmptyString,minAssertions:PositiveInt.check(Schema.isLessThanOrEqualTo(4096))})
const WPRequiredCases=Schema.Array(NativeWPRequiredCase).check(Schema.isMinLength(1),Schema.isMaxLength(4096))
export const NativeWPCoveragePolicy=Schema.Struct({kind:Schema.Literal('named-package-cases-v1'),policyRef:Schema.NonEmptyString,requiredCases:WPRequiredCases})
export const NativeWPAcceptanceSelection=Schema.Struct({mode:Schema.Literal('local-maestro-linear-named-v1'),requiredCases:WPRequiredCases})
export const NativeWPAcceptanceScope=Schema.Struct({issueID:IssueID,revision:NonNegativeInt,eventID:Schema.String,selection:Schema.NullOr(NativeWPAcceptanceSelection)})
export const NativeWPAcceptancePin=Schema.Struct({policy:NativeWPCoveragePolicy,policyHash:TaskLedgerHash})
export const NativeWPClosureProof=Schema.Struct({chainEventID:Schema.NonEmptyString,assessmentEventID:Schema.NonEmptyString,assessmentReplyID:Schema.NonEmptyString,assessmentHash:TaskLedgerHash,gradeEventID:Schema.NonEmptyString,gradeAnchor:TaskLedgerHash,packageObservationID:Schema.NonEmptyString,packageReportHash:TaskLedgerHash,commitSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,acceptedRef:Schema.NonEmptyString,policy:NativeWPCoveragePolicy,policyHash:TaskLedgerHash})
export const NativeWPChainClose=Schema.Struct({kind:Schema.Literal('wp-chain-close'),chainRef:Schema.NonEmptyString,receiptRef:Schema.NonEmptyString,proof:NativeWPClosureProof})
export const NativeAction = Schema.Union([
  NativeTaskMandate,NativeTaskRevoke,NativeTaskAuthorize,NativeTaskBind,NativeTaskQueued,NativeTaskPlaceRequest,NativeTaskPlaced,NativeTaskTurnRecorded,NativeTaskTurnHeld,NativeTaskCandidateRecorded,NativeTaskReviewBind,NativeTaskReviewBlocked,NativeTaskReviewRecorded,NativeTaskGradeRecorded,NativeTaskAccepted,NativeWPChainReady,NativeWPChainBind,NativeWPChainQueued,NativeWPChainAssessment,NativeWPChainClose,
  Schema.Struct({ kind: Schema.Literal("adopt"), template: Schema.Literals(["standard","report-test-only"]).pipe(optional), policyDecisionID: DecisionID.pipe(optional) }),
  Schema.Struct({ kind: Schema.Literal("bind"), seat: Schema.String, sessionID: Schema.String, model: Model.Ref }),
  Schema.Struct({kind:Schema.Literal('reserve-seat'),seat:Schema.Literal('archie'),sessionID:Schema.String,model:Model.Ref,captureActivityID:ActivityID,prompt:Schema.NonEmptyString}),
  Schema.Struct({kind:Schema.Literal("mandate"),planRef:Schema.NonEmptyString,validationRef:Schema.NonEmptyString,reviewRef:Schema.NonEmptyString,model:Model.Ref,prompt:Schema.NonEmptyString}),
  Schema.Struct({kind:Schema.Literal("mandate-authorize"),mandateID:Schema.NonEmptyString,authorizationID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString}),
  Schema.Struct({kind:Schema.Literal("mandate-revoke"),mandateID:Schema.NonEmptyString,reason:Schema.NonEmptyString}),

  Schema.Struct({ kind: Schema.Literal("message"), toSeat: Schema.String, text: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("result"),
    outcome: NativeOutcome,
    sessionID: Schema.String,
    receiptRef: Schema.String,
    candidateRef: Schema.String.pipe(optional),
    requiresMandate:Schema.Boolean.pipe(optional),
    feedback:Schema.NonEmptyString.pipe(optional),
    taskGraph:NativeTaskGraph.pipe(optional),
  }),
  Schema.Struct({ kind: Schema.Literal("decision-request"), questionID: QuestionID, text: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("decision-resolve"), questionID: QuestionID, decisionID: DecisionID, text: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("close"), candidateRef: Schema.String, receiptRef: Schema.String }),
])
export type NativeAction = typeof NativeAction.Type

const NativeEvent = define({
  type: "board.native.changed",
  durable: { version: 1, aggregate: "aggregateID" },
  schema: {
    aggregateID: Schema.String,
    projectID: ProjectID,
    issueID: IssueID,
    commandID: Schema.String,
    revision: Schema.Int,
    actor: Writer,
    action: NativeAction,
    occurredAt: NonNegativeInt.pipe(optional),
    from: Schema.NullOr(NativeColumn),
    to: NativeColumn,
  },
})
export type NativeEventData = typeof NativeEvent.data.Type
export const CampaignID=Schema.String.pipe(Schema.brand('Board.CampaignID'));export type CampaignID=typeof CampaignID.Type
export const SprintID=Schema.String.pipe(Schema.brand('Board.SprintID'));export type SprintID=typeof SprintID.Type
export const NativeScopeAction=Schema.Union([
 Schema.Struct({kind:Schema.Literal('campaign-create'),campaignID:CampaignID,title:Schema.NonEmptyString,authoritySessionID:Schema.NonEmptyString,memberWPIDs:Schema.Array(IssueID),acquiredWPIDs:Schema.Array(IssueID),budgetUsd:Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)))}),
 Schema.Struct({kind:Schema.Literal('sprint-set'),sprintID:SprintID,title:Schema.NonEmptyString,memberWPIDs:Schema.Array(IssueID),revision:NonNegativeInt}),
 Schema.Struct({kind:Schema.Literal('wp-acceptance-policy-set'),issueID:IssueID,revision:NonNegativeInt,selection:Schema.NullOr(NativeWPAcceptanceSelection)})
]);export type NativeScopeAction=typeof NativeScopeAction.Type
const NativeScopeEvent=define({type:'board.native.scope.changed',durable:{version:1,aggregate:'aggregateID'},schema:{aggregateID:Schema.String,projectID:ProjectID,commandID:Schema.String,actor:Writer,action:NativeScopeAction,occurredAt:NonNegativeInt.pipe(optional)}})
export type NativeScopeEventData=typeof NativeScopeEvent.data.Type
export const Event = { Changed, NativeEvent, NativeScopeEvent, Definitions: inventory(Changed), DurableOnlyDefinitions: inventory(NativeEvent,NativeScopeEvent) }

export const NativeReadState = Schema.Struct({ column:NativeColumn, revision:NonNegativeInt, seat:Schema.NullOr(Schema.String), decisionID:Schema.NullOr(Schema.String), planRef:Schema.NullOr(Schema.String), candidateRef:Schema.NullOr(Schema.String), planReviewRef:Schema.NullOr(Schema.String), backendRef:Schema.NullOr(Schema.String), reviewedRef:Schema.NullOr(Schema.String), integrationRef:Schema.NullOr(Schema.String), closureRef:Schema.NullOr(Schema.String), mandateWaiting:Schema.Boolean }).annotate({identifier:'Board.NativeReadState'})
export interface NativeReadState extends Schema.Schema.Type<typeof NativeReadState> {}
export const NativeCardRead = Schema.Struct({issue:Issue,kind:Schema.Literals(['entry','native','legacy']),native:Schema.NullOr(NativeReadState)}).annotate({identifier:'Board.NativeCardRead'})
export interface NativeCardRead extends Schema.Schema.Type<typeof NativeCardRead> {}
export const NativeCampaignScope=Schema.Struct({campaignID:CampaignID,title:Schema.String,authoritySessionID:Schema.String,memberWPIDs:Schema.Array(IssueID),acquiredWPIDs:Schema.Array(IssueID),activeWPIDs:Schema.Array(IssueID),budgetUsd:Schema.NullOr(Schema.Finite),createdSeq:NonNegativeInt})
export const NativeSprintScope=Schema.Struct({sprintID:SprintID,title:Schema.String,memberWPIDs:Schema.Array(IssueID),revision:NonNegativeInt})
export const NativeScopeOptions=Schema.Struct({coreProjectID:Schema.String,projectID:Schema.NullOr(ProjectID),through:Schema.NullOr(NonNegativeInt),availability:Schema.Literals(['disabled','unavailable','available']),reason:Schema.NullOr(Schema.String),authorities:Schema.Array(Schema.Struct({sessionID:Schema.String,title:Schema.String})),candidates:Schema.Array(Schema.Struct({issueID:IssueID,claimable:Schema.Boolean,reason:Schema.NullOr(Schema.String),claimCampaignID:Schema.NullOr(CampaignID),wpPolicy:Schema.Struct({canSet:Schema.Boolean,canRevoke:Schema.Boolean,reason:Schema.NullOr(Schema.String)}).pipe(optional)})),wpPolicies:Schema.Array(NativeWPAcceptanceScope).pipe(optional)}).annotate({identifier:'Board.NativeScopeOptions'})
export interface NativeScopeOptions extends Schema.Schema.Type<typeof NativeScopeOptions>{}
export const NativeScopeWriteInput=Schema.Struct({projectID:ProjectID,commandID:Schema.String.check(Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)),action:Schema.Union([Schema.Struct({kind:Schema.Literal('campaign-create'),title:Schema.Trim.check(Schema.isNonEmpty()),authoritySessionID:Schema.NonEmptyString,memberWPIDs:Schema.Array(IssueID),acquiredWPIDs:Schema.Array(IssueID),budgetUsd:Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)))}),Schema.Struct({kind:Schema.Literal('sprint-set'),sprintID:Schema.NullOr(SprintID),expectedRevision:Schema.Int,title:Schema.Trim.check(Schema.isNonEmpty()),memberWPIDs:Schema.Array(IssueID)}),Schema.Struct({kind:Schema.Literal('wp-acceptance-policy-set'),issueID:IssueID,expectedRevision:Schema.Int,selection:Schema.NullOr(NativeWPAcceptanceSelection)})])}).annotate({identifier:'Board.NativeScopeWriteInput'})
export interface NativeScopeWriteInput extends Schema.Schema.Type<typeof NativeScopeWriteInput>{}
export const NativeScopeReceipt=Schema.Struct({coreProjectID:Schema.String,projectID:ProjectID,scopeID:Schema.String,kind:Schema.Literals(['campaign','sprint','wp-acceptance-policy']),eventID:Schema.String,through:NonNegativeInt,policyRevision:NonNegativeInt.pipe(optional)}).annotate({identifier:'Board.NativeScopeReceipt'})
export interface NativeScopeReceipt extends Schema.Schema.Type<typeof NativeScopeReceipt>{}
export const NativeProjectRead = Schema.Union([Schema.Struct({kind:Schema.Literals(['missing','conflict']),coreProjectID:Schema.String}),Schema.Struct({kind:Schema.Literal('bound'),coreProjectID:Schema.String,project:Project,epics:Schema.Array(Epic),cards:Schema.Array(NativeCardRead),questions:Schema.Array(Question),campaigns:Schema.Array(NativeCampaignScope),sprints:Schema.Array(NativeSprintScope),through:Schema.NullOr(NonNegativeInt)})]).annotate({identifier:'Board.NativeProjectRead'})
export type NativeProjectRead = typeof NativeProjectRead.Type
export const NativeJournalEntry = Schema.Struct({id:Schema.String,seq:NonNegativeInt,revision:NonNegativeInt,occurredAt:Schema.NullOr(NonNegativeInt),actor:Schema.Struct({kind:Schema.Literals(['owner','seat','github']),seat:Schema.NullOr(Schema.String)}),kind:Schema.Literals(['adopt','bind','reserve-seat','mandate','mandate-authorize','mandate-revoke','task-mandate','task-place-request','task-placed','task-authorize','task-bind','task-queued','task-turn-recorded','task-turn-held','task-candidate-recorded','task-review-bind','task-review-blocked','task-review-recorded','task-grade-recorded','task-accepted','wp-chain-ready','wp-chain-bind','wp-chain-queued','wp-chain-assessment','wp-chain-close','task-revoke','message','result','decision-request','decision-resolve','close']),taskID:Schema.NullOr(NativeTaskID),from:Schema.NullOr(NativeColumn),to:NativeColumn,outcome:Schema.NullOr(NativeOutcome),assessmentVerdict:Schema.Literals(['ready','blocked']).pipe(optional),text:Schema.NullOr(Schema.String),toSeat:Schema.NullOr(Schema.String),receiptRef:Schema.NullOr(Schema.String),candidateRef:Schema.NullOr(Schema.String),questionID:Schema.NullOr(Schema.String),decisionID:Schema.NullOr(Schema.String)}).annotate({identifier:'Board.NativeJournalEntry'})
export interface NativeJournalEntry extends Schema.Schema.Type<typeof NativeJournalEntry> {}
export const NativeJournalPage = Schema.Struct({coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,through:Schema.NullOr(NonNegativeInt),next:Schema.NullOr(NonNegativeInt),entries:Schema.Array(NativeJournalEntry)}).annotate({identifier:'Board.NativeJournalPage'})
export interface NativeJournalPage extends Schema.Schema.Type<typeof NativeJournalPage> {}

export interface NativeCaptureInput extends Schema.Schema.Type<typeof NativeCaptureInput>{}
export const NativeCaptureInput=Schema.Struct({projectID:ProjectID,commandID:Schema.String.check(Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)),title:Schema.Trim.check(Schema.isNonEmpty()),body:Schema.String,epic:Schema.NullOr(PositiveInt)}).annotate({identifier:'Board.NativeCaptureInput'})

export const NativeAdmissionOutcome=Schema.Literals(['ORIENT','READY_TO_DRAFT','CLARIFY'])
export const NativePlanningPreparation=Schema.Struct({planningInputID:Schema.NullOr(Schema.String),planningStatus:Schema.Literals(['not-prepared','queued','promoted']),authorityInputID:Schema.NullOr(Schema.String),authorityStatus:Schema.Literals(['not-prepared','request-recorded','queued','promoted']),admissionOutcome:Schema.NullOr(NativeAdmissionOutcome)}).annotate({identifier:'Board.NativePlanningPreparation'})
export interface NativePlanningPreparation extends Schema.Schema.Type<typeof NativePlanningPreparation>{}
export const NativePlanningOptions=Schema.Struct({coreProjectID:Schema.String,projectID:Schema.NullOr(ProjectID),issueID:Schema.String,availability:Schema.Literals(['disabled','unavailable','available']),reason:Schema.NullOr(Schema.String),authorities:Schema.Array(Schema.Struct({sessionID:Schema.String,title:Schema.String,model:Model.Ref})),preparation:Schema.NullOr(NativePlanningPreparation)}).annotate({identifier:'Board.NativePlanningOptions'})
export interface NativePlanningOptions extends Schema.Schema.Type<typeof NativePlanningOptions>{}
export const NativeStageInput=Schema.Struct({projectID:ProjectID,authoritySessionID:Schema.String}).annotate({identifier:'Board.NativeStageInput'})
export interface NativeStageInput extends Schema.Schema.Type<typeof NativeStageInput>{}
export const NativeStageReceipt=Schema.Struct({coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,authoritySessionID:Schema.String,sessionID:Schema.String,dispatchEventID:Schema.String,inputID:Schema.String,status:Schema.Literals(['queued','promoted']),authorityInputID:Schema.String,authorityStatus:Schema.Literals(['queued','promoted']),admissionOutcome:Schema.NullOr(NativeAdmissionOutcome)}).annotate({identifier:'Board.NativeStageReceipt'})
export interface NativeStageReceipt extends Schema.Schema.Type<typeof NativeStageReceipt>{}
export const NativePlanningReconcileInput=Schema.Struct({projectID:ProjectID,dispatchEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,checkpoint:Schema.Literals(['admission','plan','plan-review'])}).annotate({identifier:'Board.NativePlanningReconcileInput'})
export interface NativePlanningReconcileInput extends Schema.Schema.Type<typeof NativePlanningReconcileInput>{}
const ReconcileScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,dispatchEventID:Schema.NonEmptyString,revision:NonNegativeInt}
export const NativePlanningReconcileReceipt=Schema.Union([Schema.Struct({...ReconcileScope,kind:Schema.Literal('admission-recorded'),receiptID:Schema.NonEmptyString,outcome:NativeAdmissionOutcome}),Schema.Struct({...ReconcileScope,kind:Schema.Literal('plan-ready'),planRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString}),Schema.Struct({...ReconcileScope,kind:Schema.Literal('plan-review-recorded'),planRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString,disposition:Schema.Literals(['pass','repair','rejected']),receiptID:Schema.NonEmptyString}),Schema.Struct({...ReconcileScope,kind:Schema.Literal('plan-review-recorded'),planRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString,disposition:Schema.Literal('blocked'),sourceReplyID:Schema.NonEmptyString})]).annotate({identifier:'Board.NativePlanningReconcileReceipt'})
export type NativePlanningReconcileReceipt=Schema.Schema.Type<typeof NativePlanningReconcileReceipt>
const TaskPrepareGeneration=Schema.Int.check(Schema.isGreaterThanOrEqualTo(-1))
export const NativeTaskPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,planReviewEventID:Schema.NonEmptyString,expectedTaskRevision:TaskPrepareGeneration}).annotate({identifier:'Board.NativeTaskPrepareInput'})
export interface NativeTaskPrepareInput extends Schema.Schema.Type<typeof NativeTaskPrepareInput>{}
export const NativeTaskPrepareReceipt=Schema.Struct({kind:Schema.Literal('task-queue-recorded'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,planRef:Schema.NonEmptyString,planReviewEventID:Schema.NonEmptyString,campaignID:CampaignID,expectedTaskRevision:TaskPrepareGeneration,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,eventID:Schema.NonEmptyString,status:Schema.Literal('queued'),wakeRequested:Schema.Literal(false)}).annotate({identifier:'Board.NativeTaskPrepareReceipt'})
export interface NativeTaskPrepareReceipt extends Schema.Schema.Type<typeof NativeTaskPrepareReceipt>{}
export const NativeTaskReconcileInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,queueEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskReconcileInput'})
export interface NativeTaskReconcileInput extends Schema.Schema.Type<typeof NativeTaskReconcileInput>{}
const TaskReconcileScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,queueEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,eventID:Schema.NonEmptyString}
export const NativeTaskReconcileReceipt=Schema.Union([
 Schema.Struct({...TaskReconcileScope,kind:Schema.Literal('task-turn-recorded'),status:Schema.Literal('recorded-ungraded'),promptID:Schema.NonEmptyString,replyID:Schema.NonEmptyString,stepEventID:Schema.NonEmptyString}),
 Schema.Struct({...TaskReconcileScope,kind:Schema.Literal('task-turn-held'),status:Schema.Literal('outcome-unconfirmed')})
]).annotate({identifier:'Board.NativeTaskReconcileReceipt'})
export type NativeTaskReconcileReceipt=Schema.Schema.Type<typeof NativeTaskReconcileReceipt>
export const NativeTaskReviewPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,turnEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskReviewPrepareInput'})
export interface NativeTaskReviewPrepareInput extends Schema.Schema.Type<typeof NativeTaskReviewPrepareInput>{}
export const NativeTaskReviewPrepareReceipt=Schema.Struct({kind:Schema.Literal('task-review-prepared'),status:Schema.Literal('review-bound'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,turnEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString}).annotate({identifier:'Board.NativeTaskReviewPrepareReceipt'})
export interface NativeTaskReviewPrepareReceipt extends Schema.Schema.Type<typeof NativeTaskReviewPrepareReceipt>{}
export const NativeTaskReviewReconcileInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,reviewBindEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskReviewReconcileInput'})
export interface NativeTaskReviewReconcileInput extends Schema.Schema.Type<typeof NativeTaskReviewReconcileInput>{}
const TaskReviewReconcileScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,reviewBindEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,eventID:Schema.NonEmptyString}
export const NativeTaskReviewReconcileReceipt=Schema.Union([
 Schema.Struct({...TaskReviewReconcileScope,kind:Schema.Literal('task-review-recorded'),status:Schema.Literal('review-recorded-ungraded'),receiptID:Schema.NonEmptyString,verdict:Schema.Literals(['APPROVE','FIX_FIRST','REJECT'])}),
 Schema.Struct({...TaskReviewReconcileScope,kind:Schema.Literal('task-review-blocked'),status:Schema.Literal('review-blocked'),sourceReplyID:Schema.NonEmptyString})
]).annotate({identifier:'Board.NativeTaskReviewReconcileReceipt'})
export type NativeTaskReviewReconcileReceipt=Schema.Schema.Type<typeof NativeTaskReviewReconcileReceipt>
export const NativeTaskGradeReconcileInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskGradeReconcileInput'})
export interface NativeTaskGradeReconcileInput extends Schema.Schema.Type<typeof NativeTaskGradeReconcileInput>{}
export const NativeTaskGradeReconcileReceipt=Schema.Struct({kind:Schema.Literal('task-grade-recorded'),status:Schema.Literal('grade-recorded-not-accepted'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,anchor:TaskLedgerHash,outcome:Schema.Literals(['complete','gate-fail'])}).annotate({identifier:'Board.NativeTaskGradeReconcileReceipt'})
export interface NativeTaskGradeReconcileReceipt extends Schema.Schema.Type<typeof NativeTaskGradeReconcileReceipt>{}
export const NativeTaskAcceptInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,gradeEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskAcceptInput'})
export interface NativeTaskAcceptInput extends Schema.Schema.Type<typeof NativeTaskAcceptInput>{}
export const NativeTaskAcceptReceipt=Schema.Struct({kind:Schema.Literal('task-accepted'),status:Schema.Literal('accepted'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,gradeEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,commitSHA:NativeTaskAcceptanceProof.fields.commitSHA,acceptedRef:Schema.NonEmptyString}).annotate({identifier:'Board.NativeTaskAcceptReceipt'})
export interface NativeTaskAcceptReceipt extends Schema.Schema.Type<typeof NativeTaskAcceptReceipt>{}
export const NativeWPIntegrationPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeWPIntegrationPrepareInput'})
export interface NativeWPIntegrationPrepareInput extends Schema.Schema.Type<typeof NativeWPIntegrationPrepareInput>{}
export const NativeWPIntegrationPrepareReceipt=Schema.Struct({kind:Schema.Literal('wp-integration-queued'),status:Schema.Literal('queued'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,chainEventID:Schema.NonEmptyString,chainRef:Schema.NonEmptyString,bindEventID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,eventID:Schema.NonEmptyString,wakeRequested:Schema.Literal(false)}).annotate({identifier:'Board.NativeWPIntegrationPrepareReceipt'})
export interface NativeWPIntegrationPrepareReceipt extends Schema.Schema.Type<typeof NativeWPIntegrationPrepareReceipt>{}
export const NativeWPAssessmentReconcileInput=Schema.Struct({projectID:ProjectID,queueEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}).annotate({identifier:'Board.NativeWPAssessmentReconcileInput'})
export interface NativeWPAssessmentReconcileInput extends Schema.Schema.Type<typeof NativeWPAssessmentReconcileInput>{}
export const NativeWPAssessmentReconcileReceipt=Schema.Struct({kind:Schema.Literal('wp-assessment-recorded'),status:Schema.Literal('assessment-recorded-not-accepted'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,queueEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,chainRef:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,replyID:Schema.NonEmptyString,reportHash:TaskLedgerHash,verdict:Schema.Literals(['ready','blocked']),coverage:Schema.Literal('declared-controls-only')}).annotate({identifier:'Board.NativeWPAssessmentReconcileReceipt'})
export interface NativeWPAssessmentReconcileReceipt extends Schema.Schema.Type<typeof NativeWPAssessmentReconcileReceipt>{}
export const NativeWPCloseInput=Schema.Struct({projectID:ProjectID,assessmentEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}).annotate({identifier:'Board.NativeWPCloseInput'})
export interface NativeWPCloseInput extends Schema.Schema.Type<typeof NativeWPCloseInput>{}
export const NativeWPCloseReceipt=Schema.Struct({kind:Schema.Literal('wp-officially-closed'),status:Schema.Literal('officially-closed'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,assessmentEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,chainRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString,receiptRef:Schema.NonEmptyString,commitSHA:NativeTaskAcceptanceProof.fields.commitSHA,packageObservationID:Schema.NonEmptyString,policyHash:TaskLedgerHash}).annotate({identifier:'Board.NativeWPCloseReceipt'})
export interface NativeWPCloseReceipt extends Schema.Schema.Type<typeof NativeWPCloseReceipt>{}






const PlanField=Schema.Struct({value:Schema.String,source:Schema.Literals(['stakeholder','maestro','orientation','upstream'])})
const PlanSection=Schema.Struct({title:Schema.Literals(['Definition of Done','Invariants','Quality Standards','Completeness Criteria','Success Criteria']),body:Schema.String})
const PlanProjectionScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,through:NonNegativeInt}
const NativeTaskDefinition=Schema.Struct({id:Schema.String,key:Schema.String,title:Schema.String,goal:Schema.String,dependsOn:Schema.Array(Schema.String),sections:Schema.Array(PlanSection),definitionStatus:Schema.Literals(['proposed','plan-approved','repair-requested']),executionReadiness:Schema.Literals(['graph-unqualified','awaiting-plan-review','changes-required','dependencies-satisfied','waiting-for-closure']).pipe(optional),taskMandateStatus:Schema.Literals(['proposed','placement-reserved','placed','authorized','bound','queued','turn-recorded','turn-held','candidate-recorded','review-bound','review-recorded','grade-recorded','accepted','revoked']).pipe(optional),taskAdmission:Schema.Struct({eventID:Schema.String,promptID:Schema.String,admittedSeq:NonNegativeInt}).pipe(optional),taskTurn:Schema.Struct({eventID:Schema.String,position:Schema.String,receipt:NativeTaskTurnProof}).pipe(optional),taskHeld:Schema.Struct({eventID:Schema.String,position:Schema.String,receipt:NativeTaskTurnHeldProof}).pipe(optional),taskCandidate:Schema.Struct({eventID:Schema.String,position:Schema.String,receipt:NativeTaskCandidateProof}).pipe(optional),taskReview:Schema.Struct({eventID:Schema.String,candidateEventID:Schema.String,reviewerSessionID:Schema.String,model:Model.Ref}).pipe(optional),taskReviewBlocked:Schema.Struct({eventID:Schema.String,candidateEventID:Schema.String,reviewerSessionID:Schema.String,receipt:NativeTaskReviewBlockedProof}).pipe(optional),taskReviewResult:Schema.Struct({eventID:Schema.String,reviewReceiptID:Schema.String,verdict:Schema.Literals(["APPROVE","FIX_FIRST","REJECT"]),receipt:NativeTaskReviewNativeProof}).pipe(optional),taskGradeResult:Schema.Struct({eventID:Schema.String,reviewEventID:Schema.String,reviewReceiptID:Schema.String,proof:NativeTaskGradeProof}).pipe(optional),taskAcceptance:Schema.Struct({eventID:Schema.String,proof:NativeTaskAcceptanceProof}).pipe(optional),taskDependencyBasis:NativeTaskDependencyBasis.pipe(optional),executionWorkflow:Schema.Struct({documentID:Schema.String,versionID:Schema.String,materializationDigest:Schema.String,writePaths:Schema.Array(Schema.String)}).pipe(optional)})
export const NativePlanRead=Schema.Union([
 Schema.Struct({coreProjectID:Schema.String,projectID:Schema.NullOr(ProjectID),issueID:Schema.String,through:NonNegativeInt,kind:Schema.Literal('unsupported')}),
 Schema.Struct({...PlanProjectionScope,kind:Schema.Literal('not-planned')}),
 Schema.Struct({...PlanProjectionScope,kind:Schema.Literal('verified'),planRef:Schema.String,planEventID:Schema.String,revisionHash:Schema.String,goal:PlanField,acceptance:Schema.Array(PlanField),scope:Schema.Array(PlanField),constraints:Schema.Array(PlanField),assumptions:Schema.Array(PlanField),risks:Schema.Array(PlanField),reviewRequirement:PlanField,sections:Schema.Array(PlanSection),tasks:Schema.NullOr(Schema.Array(NativeTaskDefinition)),wpAcceptancePin:NativeWPAcceptancePin.pipe(optional),wpAssessment:Schema.Struct({eventID:Schema.String,replyID:Schema.String,reportHash:TaskLedgerHash,report:NativeWPAssessmentReport,coverage:Schema.Literal('declared-controls-only')}).pipe(optional),wpClosure:Schema.Struct({eventID:Schema.String,receiptRef:Schema.String,proof:NativeWPClosureProof}).pipe(optional),readiness:Schema.Struct({validationID:Schema.String,workCardHash:Schema.String,version:Schema.String,checks:Schema.Array(Schema.Struct({id:Schema.String,status:Schema.Literals(['PASS','FAIL','HOLD']),detail:Schema.String}))}),review:Schema.Struct({status:Schema.Literals(['pending','blocked','rejected','changes-requested','recorded-approval']),eventID:Schema.NullOr(Schema.String),receiptID:Schema.NullOr(Schema.String),blockers:Schema.Array(Schema.Struct({kind:Schema.String,reason:Schema.String,ref:Schema.NullOr(Schema.String)})),findings:Schema.Array(Schema.Struct({path:Schema.String,line:PositiveInt,message:Schema.String,severity:Schema.NullOr(Schema.Literals(['P0','P1','P2','P3']))}))})})
]).annotate({identifier:'Board.NativePlanRead'})
export type NativePlanRead=typeof NativePlanRead.Type

const NativeMetricPeriod = Schema.Literals(["day","week","month","quarter","semester","year","custom"])
const NativeMetricScope = Schema.Literals(["project","epic","campaign","sprint","wp","unassigned"])
export const NativeInsightsQuery = Schema.Struct({
  period: NativeMetricPeriod, timezone: Schema.NonEmptyString,
  fromDate: Schema.String.pipe(optional), toDate: Schema.String.pipe(optional),
  scope: NativeMetricScope, scopeID: Schema.String.pipe(optional),
}).annotate({identifier:"Board.NativeInsightsQuery"})
export interface NativeInsightsQuery extends Schema.Schema.Type<typeof NativeInsightsQuery> {}
export const NativeMetricTotals = Schema.Struct({
  started:NonNegativeInt, settled:NonNegativeInt, errors:NonNegativeInt, toolCalls:NonNegativeInt,
  toolErrors:NonNegativeInt, unmatchedToolErrors:NonNegativeInt, incomplete:NonNegativeInt,
  knownUsage:NonNegativeInt, knownCost:NonNegativeInt, unknownUsage:NonNegativeInt, unknownCost:NonNegativeInt,
  usd:Schema.NullOr(Schema.Finite), durationMs:Schema.NullOr(NonNegativeInt),
  tokens:Schema.NullOr(Schema.Struct({input:NonNegativeInt,output:NonNegativeInt,reasoning:NonNegativeInt,cacheRead:NonNegativeInt,cacheWrite:NonNegativeInt})),
  partial:Schema.Boolean,
}).annotate({identifier:"Board.NativeMetricTotals"})
export interface NativeMetricTotals extends Schema.Schema.Type<typeof NativeMetricTotals> {}
export const NativeInsightsRead = Schema.Union([
  Schema.Struct({kind:Schema.Literal("unsupported"),coreProjectID:Schema.String}),
  Schema.Struct({
    kind:Schema.Literal("bound"),coreProjectID:Schema.String,projectID:ProjectID,through:Schema.NullOr(NonNegativeInt),
    period:NativeMetricPeriod,timezone:Schema.String,from:Schema.Int,to:Schema.Int,asOf:NonNegativeInt,
    scope:NativeMetricScope,scopeID:Schema.NullOr(Schema.String),membership:Schema.Literals(["current-membership","campaign-acquired"]),
    title:Schema.String,memberCount:NonNegativeInt,attributedWPCount:NonNegativeInt,legacyWPCount:NonNegativeInt,sharedWPCount:NonNegativeInt,
    totals:NativeMetricTotals,unallocatedRootActivity:Schema.NullOr(NativeMetricTotals),
    byModel:Schema.Array(Schema.Struct({seat:Schema.String,provider:Schema.String,model:Schema.String,variant:Schema.NullOr(Schema.String),metrics:NativeMetricTotals})),
    byWP:Schema.Array(Schema.Struct({issueID:IssueID,ref:Schema.String,title:Schema.String,metrics:NativeMetricTotals})),
    delivery:Schema.Struct({acceptedWP:NonNegativeInt,reviewFixes:NonNegativeInt,undatedAcceptances:NonNegativeInt,undatedReviewFixes:NonNegativeInt}),
    coverage:Schema.Struct({invalidMetadata:NonNegativeInt,unavailableAttribution:NonNegativeInt,ambiguousFacts:NonNegativeInt,
      taskExecution:Schema.Literal("unqualified"),relayRetries:Schema.Literal("unqualified"),infrastructureCosts:Schema.Literal("unqualified"),budgetEnforcement:Schema.Literal("unqualified")}),
  }),
]).annotate({identifier:"Board.NativeInsightsRead"})
export type NativeInsightsRead = typeof NativeInsightsRead.Type
