import { Schema } from "effect"
import { ascending } from "./identifier"
import { PullRequest } from "./pull-request"
import { NonNegativeInt, optional, PositiveInt, statics } from "./schema"
import { Ledger, PrRecord, PushState, QueueState } from "./board-queue"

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
