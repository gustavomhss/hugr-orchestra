import { Board } from "@orchestra/schema/board"
import { NonNegativeInt, PositiveInt } from "@orchestra/schema/schema"
import { Schema, SchemaGetter } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"

export class BoardNotFoundError extends Schema.TaggedErrorClass<BoardNotFoundError>()(
  "BoardNotFoundError",
  { message: Schema.String },
  { httpApiStatus: 404 },
) {}

// A write the board's rules refuse; the message says what to do instead.
export class BoardRefusedError extends Schema.TaggedErrorClass<BoardRefusedError>()(
  "BoardRefusedError",
  { message: Schema.String },
  { httpApiStatus: 409 },
) {}

const errors = [BoardNotFoundError, BoardRefusedError]
const IssueNumber = Schema.NumberFromString.pipe(Schema.decodeTo(PositiveInt))
const JournalSeq = Schema.NumberFromString.pipe(Schema.decodeTo(NonNegativeInt))
const project = { key: Schema.String }
const issue = { key: Schema.String, number: IssueNumber }
const child = { ...issue, id: Schema.String }

const doc = (identifier: string, summary: string, description: string) =>
  OpenApi.annotations({ identifier: `v2.board.${identifier}`, summary, description })

export const BoardGroup = HttpApiGroup.make("server.board")
  .add(HttpApiEndpoint.get('board.nativeScopeOptions','/api/board/native/project/:coreProjectID/scope',{params:{coreProjectID:Schema.String},success:Board.NativeScopeOptions,error:errors}).annotateMerge(doc('nativeScopeOptions','Read available campaign scope','Exact selected project candidates and eligible root authorities; no inference.')))
  .add(HttpApiEndpoint.post('board.nativeScope','/api/board/native/project/:coreProjectID/scope',{params:{coreProjectID:Schema.String},payload:Board.NativeScopeWriteInput,success:Board.NativeScopeReceipt,error:errors}).annotateMerge(doc('nativeScope','Record a campaign or sprint scope','Explicit owner scope selection only; no provider turn, execution or approval.')))
  .add(HttpApiEndpoint.post('board.nativeCapture','/api/board/native/project/:coreProjectID/intent',{params:{coreProjectID:Schema.String},payload:Board.NativeCaptureInput,success:Board.WriteResult,error:errors}).annotateMerge(doc('nativeCapture','Capture a work intention','Owner proposal only, scoped to the selected project and replay-safe; no planning, admission or execution.')))

  .add(HttpApiEndpoint.get('board.nativeInsights','/api/board/native/project/:coreProjectID/insights',{params:{coreProjectID:Schema.String},query:Board.NativeInsightsQuery,success:Board.NativeInsightsRead,error:errors}).annotateMerge(doc('nativeInsights','Read native Board telemetry','Live selected project and scope measurements; missing usage and attribution are explicit.')))
  .add(HttpApiEndpoint.get('board.nativePlan','/api/board/native/project/:coreProjectID/issue/:issueID/plan',{params:{coreProjectID:Schema.String,issueID:Schema.String},query:Schema.Struct({through:JournalSeq}),success:Board.NativePlanRead,error:errors}).annotateMerge(doc('nativePlan','Read exact qualified plan','Historical scoped plan and readiness proof. No inference or workspace mutation.')))
  .add(HttpApiEndpoint.get('board.nativePlanning','/api/board/native/project/:coreProjectID/issue/:issueID/planning',{params:{coreProjectID:Schema.String,issueID:Schema.String},success:Board.NativePlanningOptions,error:errors}).annotateMerge(doc('nativePlanning','Read available planning authority','Host opt-in only, selected project and exact real Maestro Sessions. No provider call.')))
  .add(HttpApiEndpoint.post('board.nativeStage','/api/board/native/project/:coreProjectID/issue/:issueID/planning',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeStageInput,success:Board.NativeStageReceipt,error:errors}).annotateMerge(doc('nativeStage','Stage a retained planning seat','Explicit owner choice of existing authority. Creates no provider turn or execution authorization.')))
  .add(HttpApiEndpoint.post('board.nativePlanningStart','/api/board/native/project/:coreProjectID/issue/:issueID/planning/start',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativePlanningStartInput,success:Board.NativePlanningReconcileReceipt,error:errors}).annotateMerge(doc('nativePlanningStart','Start exact prepared planning','Explicit opt-in owner action. Runs only the queued Maestro admission and, on READY_TO_DRAFT, the exact Archie plan; stops at retained plan review. May invoke configured models. No Task execution, automatic wake or duplicate dispatch.')))
  .add(HttpApiEndpoint.post('board.nativePlanReviewStart','/api/board/native/project/:coreProjectID/issue/:issueID/planning/review/start',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativePlanReviewStartInput,success:Board.NativePlanningReconcileReceipt,error:errors}).annotateMerge(doc('nativePlanReviewStart','Start exact independent plan review','Explicit opt-in owner action. Reviews the retained exact plan with the native independent Lucy runtime; records a verified verdict or blocker. May invoke configured models. No Task execution or automatic wake.')))
  .add(HttpApiEndpoint.post('board.nativePlanningReconcile','/api/board/native/project/:coreProjectID/issue/:issueID/planning/reconcile',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativePlanningReconcileInput,success:Board.NativePlanningReconcileReceipt,error:errors}).annotateMerge(doc('nativePlanningReconcile','Record an existing completed planning checkpoint','Host qualification only; exact native source reply, no inference, input admission or wake.')))
  .add(HttpApiEndpoint.post('board.nativeTaskPrepare','/api/board/native/project/:coreProjectID/issue/:issueID/task/prepare',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskPrepareInput,success:Board.NativeTaskPrepareReceipt,error:errors}).annotateMerge(doc('nativeTaskPrepare','Prepare exact reviewed Task','Qualification only: exact acquired campaign and current reviewed Task generation; records native queue without wake or provider.')))
  .add(HttpApiEndpoint.post('board.nativeTaskStart','/api/board/native/project/:coreProjectID/issue/:issueID/task/start',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskReconcileInput,success:Board.NativeTaskReconcileReceipt,error:errors}).annotateMerge(doc('nativeTaskStart','Start exact queued native Task','Explicit opt-in owner action over the existing delegated Task queue and native isolated Relay arm; constrained local read/write/edit tools only. May invoke the configured model. Records an ungraded turn or genuine held outcome; no automatic retry, review, grade or acceptance.')))
  .add(HttpApiEndpoint.post('board.nativeTaskReconcile','/api/board/native/project/:coreProjectID/issue/:issueID/task/reconcile',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskReconcileInput,success:Board.NativeTaskReconcileReceipt,error:errors}).annotateMerge(doc('nativeTaskReconcile','Reconcile exact recorded native Task outcome','Qualification only: existing durable local-tool result or exact interrupted first dispatch. Never runs or wakes the Task.')))
  .add(HttpApiEndpoint.post('board.nativeTaskReviewPrepare','/api/board/native/project/:coreProjectID/issue/:issueID/task/review/prepare',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskReviewPrepareInput,success:Board.NativeTaskReviewPrepareReceipt,error:errors}).annotateMerge(doc('nativeTaskReviewPrepare','Prepare independent review of recorded Task','Qualification only: freeze the exact recorded candidate and bind one native Lucy lead without wake, prompt, model inference or analyzer.')))
  .add(HttpApiEndpoint.post('board.nativeTaskReviewStart','/api/board/native/project/:coreProjectID/issue/:issueID/task/review/start',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskReviewReconcileInput,success:Board.NativeTaskReviewReconcileReceipt,error:errors}).annotateMerge(doc('nativeTaskReviewStart','Start exact independent Task review','Explicit opt-in review of the actual immutable candidate with its already bound native independent reviewer. May invoke configured models. Records only verified review evidence or a genuine retained blocker; no grade or acceptance.')))
  .add(HttpApiEndpoint.post('board.nativeTaskReviewReconcile','/api/board/native/project/:coreProjectID/issue/:issueID/task/review/reconcile',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskReviewReconcileInput,success:Board.NativeTaskReviewReconcileReceipt,error:errors}).annotateMerge(doc('nativeTaskReviewReconcile','Reconcile retained native Task review','Qualification only: scoped durable Lucy verdict or verified blocked no-tool finish. No analyzer, model inference, wake or grade.')))
  .add(HttpApiEndpoint.post('board.nativeTaskGradeStart','/api/board/native/project/:coreProjectID/issue/:issueID/task/grade/start',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskGradeReconcileInput,success:Board.NativeTaskGradeReconcileReceipt,error:errors}).annotateMerge(doc('nativeTaskGradeStart','Verify independently approved Task delivery','Explicit opt-in signed native grade of the exact previously approved candidate. Requires actual permission, real pinned sandbox and named controls. Does not accept or integrate the Task; unavailable checks remain held.')))
  .add(HttpApiEndpoint.post('board.nativeTaskGradeReconcile','/api/board/native/project/:coreProjectID/issue/:issueID/task/grade/reconcile',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskGradeReconcileInput,success:Board.NativeTaskGradeReconcileReceipt,error:errors}).annotateMerge(doc('nativeTaskGradeReconcile','Reconcile retained signed Task grade','Qualification only: existing signed Relay settlement and exact native review. No transition, package command, analyzer, model, wake or acceptance.')))
  .add(HttpApiEndpoint.post('board.nativeTaskAccept','/api/board/native/project/:coreProjectID/issue/:issueID/task/accept',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskAcceptInput,success:Board.NativeTaskAcceptReceipt,error:errors}).annotateMerge(doc('nativeTaskAccept','Record official local Task acceptance','Qualification only: existing signed grade, exact reviewed local artifact and owner-authorized Maestro closure; no model, evaluation, wake, branch merge or push.')))
  .add(HttpApiEndpoint.post('board.nativeWPIntegrationPrepare','/api/board/native/project/:coreProjectID/issue/:issueID/integration/prepare',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeWPIntegrationPrepareInput,success:Board.NativeWPIntegrationPrepareReceipt,error:errors}).annotateMerge(doc('nativeWPIntegrationPrepare','Prepare accepted WP integration','Qualification only; exact officially accepted local Task chain and queue one General assessment, no wake or closure.')))
  .add(HttpApiEndpoint.post('board.nativeWPAssessmentStart','/api/board/native/project/:coreProjectID/issue/:issueID/integration/start',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeWPAssessmentReconcileInput,success:Board.NativeWPAssessmentReconcileReceipt,error:errors}).annotateMerge(doc('nativeWPAssessmentStart','Start sealed General assessment','Explicit exact sealed General assessment or retained receipt; no closure or automatic redispatch.')))
  .add(HttpApiEndpoint.post('board.nativeWPAssessmentReconcile','/api/board/native/project/:coreProjectID/issue/:issueID/integration/reconcile',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeWPAssessmentReconcileInput,success:Board.NativeWPAssessmentReconcileReceipt,error:errors}).annotateMerge(doc('nativeWPAssessmentReconcile','Reconcile retained General assessment','Exact sealed input and native prior reply only, no wake or closure.')))
  .add(HttpApiEndpoint.post('board.nativeWPClose','/api/board/native/project/:coreProjectID/issue/:issueID/integration/close',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeWPCloseInput,success:Board.NativeWPCloseReceipt,error:errors}).annotateMerge(doc('nativeWPClose','Record official local WP closure','Exact retained General and signed named evidence with reviewed owner policy; no evaluation, wake or branch publication.')))
  .add(HttpApiEndpoint.get('board.nativeProject','/api/board/native/project/:coreProjectID',{params:{coreProjectID:Schema.String},success:Board.NativeProjectRead,error:errors}).annotateMerge(doc('nativeProject','Read the selected project Board','Canonical cards and verified native projection for exactly one Orchestra project; missing/ambiguous associations are explicit.')))
  .add(HttpApiEndpoint.get('board.nativeJournal','/api/board/native/project/:coreProjectID/issue/:issueID/journal',{params:{coreProjectID:Schema.String,issueID:Schema.String},query:Schema.Struct({after:Schema.optional(JournalSeq),through:Schema.optional(JournalSeq)}),success:Board.NativeJournalPage,error:errors}).annotateMerge(doc('nativeJournal','Read a scoped card journal','Redacted committed native journal page through an explicit project sequence. No dispatcher or provider call.')))

  .add(
    HttpApiEndpoint.post("board.create", "/api/board/:key/issue", {
      params: project,
      payload: Board.CreateIssueInput,
      success: Board.WriteResult,
      error: errors,
    }).annotateMerge(doc("create", "Create an issue", "Create an owner proposal in Backlog. The host records authorship; assignment and movement remain Maestro's.")),
  )
  .add(
    HttpApiEndpoint.get("board.execution", "/api/board/:key/issue/:number/execution", {
      params: issue,
      success: Board.ExecutionReport,
      error: BoardNotFoundError,
    }).annotateMerge(doc("execution", "Read issue executions", "Historical attempts, participants and provider-turn telemetry, with immutable terminal receipts. Shared ownership is excluded and marked partial.")),
  )
  .add(
    HttpApiEndpoint.get("board.list", "/api/board", {
      query: Schema.Struct({
        archived: Schema.Literals(["true", "false"])
          .pipe(
            Schema.decodeTo(Schema.Boolean, {
              decode: SchemaGetter.transform((value) => value === "true"),
              encode: SchemaGetter.transform((value) => (value ? ("true" as const) : ("false" as const))),
            }),
            Schema.optional,
          )
          .annotate({ description: "Include archived projects. Defaults to false." }),
      }),
      success: Schema.Array(Board.Summary),
    }).annotateMerge(
      doc(
        "list",
        "List board projects",
        "Board projects with issue counts per stage, open questions, health, forecast and GitHub state.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.get("board.get", "/api/board/:key", {
      params: project,
      success: Board.Snapshot,
      error: BoardNotFoundError,
    }).annotateMerge(
      doc(
        "get",
        "Read a board",
        "A board project's epics, issues with steps, open questions, project and epic forecasts and scope history.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.get("board.issue", "/api/board/:key/issue/:number", {
      params: issue,
      success: Board.IssuePage,
      error: BoardNotFoundError,
    }).annotateMerge(
      doc(
        "issue",
        "Read an issue page",
        "Everything on the card plus notes, attachments, activity, dependencies and the git trail read live from the host.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.get("board.activity", "/api/board/:key/activity", {
      params: project,
      query: Schema.Struct({ since: Schema.optional(Schema.String) }),
      success: Schema.Array(Board.Activity),
      error: BoardNotFoundError,
    }).annotateMerge(doc("activity", "List board activity", "Activity rows after `since`, newest last.")),
  )
  .add(
    HttpApiEndpoint.post("board.answer", "/api/board/:key/question/:id/answer", {
      params: { key: Schema.String, id: Schema.String },
      payload: Board.AnswerInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("answer", "Answer a question", "Answer one of Maestro's open questions with one of its options.")),
  )
  .add(
    HttpApiEndpoint.post("board.note", "/api/board/:key/issue/:number/note", {
      params: issue,
      payload: Board.NoteInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("note", "Add a note", "Add an owner note to an issue.")),
  )
  .add(
    HttpApiEndpoint.patch("board.noteEdit", "/api/board/:key/issue/:number/note/:id", {
      params: child,
      payload: Board.NoteInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("noteEdit", "Edit a note", "Edit one of the owner's notes; GitHub and Maestro notes are refused.")),
  )
  .add(
    HttpApiEndpoint.delete("board.noteDelete", "/api/board/:key/issue/:number/note/:id", {
      params: child,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(
      doc("noteDelete", "Delete a note", "Delete one of the owner's notes; GitHub and Maestro notes are refused."),
    ),
  )
  .add(
    HttpApiEndpoint.post("board.attach", "/api/board/:key/issue/:number/attachment", {
      params: issue,
      payload: Board.AttachmentInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(
      doc(
        "attach",
        "Attach to an issue",
        "Attach a base64 file, or a secret whose value goes only to the credential store and is never returned.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.delete("board.attachmentRemove", "/api/board/:key/issue/:number/attachment/:id", {
      params: child,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(
      doc(
        "attachmentRemove",
        "Remove an attachment",
        "Remove an attachment; a secret's credential is deleted with it and its value is never returned.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.post("board.undo", "/api/board/:key/activity/:id/undo", {
      params: { key: Schema.String, id: Schema.String },
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(
      doc("undo", "Undo a change", "Undo a Maestro plan change; refused when a later change touched the same fields."),
    ),
  )
  .add(
    HttpApiEndpoint.get("board.spend", "/api/board/:key/spend", {
      params: project,
      success: Board.SpendReport,
      error: BoardNotFoundError,
    }).annotateMerge(
      doc(
        "spend",
        "Read project spend",
        "Dollars per card, epic, seat and project from session cost with a breakdown by model, plus cached CI minutes. Anything without a meter says so. Owner only: guest views never include spend.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.get("board.decisions", "/api/board/:key/decisions", {
      params: project,
      success: Schema.Array(Board.Decision),
      error: BoardNotFoundError,
    }).annotateMerge(
      doc("decisions", "List decisions", "Every answered question, newest first, with its outcome and any overturned version."),
    ),
  )
  .add(
    HttpApiEndpoint.post("board.decisionChange", "/api/board/:key/decision/:id", {
      params: { key: Schema.String, id: Schema.String },
      payload: Board.DecisionChangeInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(
      doc("decisionChange", "Overturn a decision", "Answer again; the earlier decision stays, linked to the new one."),
    ),
  )
  .add(
    HttpApiEndpoint.get("board.proof", "/api/board/:key/issue/:number/proof", {
      params: issue,
      success: Board.Proof,
      error: BoardNotFoundError,
    }).annotateMerge(
      doc(
        "proof",
        "Read a card's proof",
        "The pull request, checks by name, attempts, guardrail result, crash reason and when it was verified.",
      ),
    ),
  )
  .add(
    HttpApiEndpoint.post("board.settings", "/api/board/:key/settings", {
      params: project,
      payload: Board.SettingsInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("settings", "Set target date and budget", "Omitted fields stay; null clears one.")),
  )
  .add(
    HttpApiEndpoint.post("board.pause", "/api/board/:key/pause", {
      params: project,
      payload: Board.PauseInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("pause", "Pause a project", "Stop Maestro's writes to the project except questions.")),
  )
  .add(
    HttpApiEndpoint.post("board.resume", "/api/board/:key/resume", {
      params: project,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("resume", "Resume a project", "Let Maestro write to the project again.")),
  )
  .add(
    HttpApiEndpoint.post("board.archive", "/api/board/:key/archive", {
      params: project,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(
      doc("archive", "Archive a project", "Hide a shipped or paused project from the board list; refused otherwise."),
    ),
  )
  .add(
    HttpApiEndpoint.post("board.unarchive", "/api/board/:key/unarchive", {
      params: project,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("unarchive", "Unarchive a project", "Bring an archived project back, paused.")),
  )
  .add(
    HttpApiEndpoint.post("board.githubSync", "/api/board/:key/github/sync", {
      params: project,
      success: Board.GithubSync,
      error: errors,
    }).annotateMerge(doc("githubSync", "Sync with GitHub", "Retry the GitHub Issues mirror now and return its state.")),
  )
  .add(
    HttpApiEndpoint.post("board.pauseIssue", "/api/board/:key/issue/:number/pause", {
      params: issue,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("pauseIssue", "Pause an issue", "Stop Maestro's writes to one issue.")),
  )
  .add(
    HttpApiEndpoint.post("board.resumeIssue", "/api/board/:key/issue/:number/resume", {
      params: issue,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("resumeIssue", "Resume an issue", "Let Maestro write to the issue again.")),
  )
  .add(
    HttpApiEndpoint.post("board.hold", "/api/board/:key/issue/:number/hold", {
      params: issue,
      payload: Board.HoldInput,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("hold", "Set hold before merge", "While held, Maestro cannot ship the issue or merge its PR.")),
  )
  .add(
    HttpApiEndpoint.post("board.accept", "/api/board/:key/intake/:number/accept", {
      params: issue,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("accept", "Accept an intake issue", "Move a GitHub-born issue to Backlog for Maestro to plan.")),
  )
  .add(
    HttpApiEndpoint.post("board.decline", "/api/board/:key/intake/:number/decline", {
      params: issue,
      success: Board.OwnerResult,
      error: errors,
    }).annotateMerge(doc("decline", "Decline an intake issue", "Mark a GitHub-born issue cut.")),
  )
  .add(HttpApiEndpoint.post('board.nativeAnswer','/api/board/native/project/:coreProjectID/issue/:issueID/decision',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeDecisionAnswerInput,success:Board.NativeDecisionAnswerReceipt,error:errors}).annotateMerge(doc('nativeAnswer','Record exact native owner decision','Records the explicit owner answer and resolves only its current native blocking question in one transaction. No inference, dispatch, Task acceptance or WP closure.')))
  .add(HttpApiEndpoint.post('board.nativeAdmissionClarify','/api/board/native/project/:coreProjectID/issue/:issueID/planning/clarify',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeAdmissionClarifyInput,success:Board.NativeAdmissionClarifyReceipt,error:errors}).annotateMerge(doc('nativeAdmissionClarify','Record owner clarification','Explicit owner clarification of the exact current recorded CLARIFY. Retires only unstarted planning generation; no provider, wake or approval.')))
  .add(HttpApiEndpoint.post('board.nativeTaskRepairPrepare','/api/board/native/project/:coreProjectID/issue/:issueID/task/repair/prepare',{params:{coreProjectID:Schema.String,issueID:Schema.String},payload:Board.NativeTaskRepairPrepareInput,success:Board.NativeTaskRepairPrepareReceipt,error:errors}).annotateMerge(doc('nativeTaskRepairPrepare','Prepare exact Task correction','Explicit opt-in correction of a verified current FIX_FIRST candidate using the existing Relay retry ledger. Records the signed negative grade and a no-wake repair queue on the same authorized Task. No provider invocation, acceptance or new execution authority.')))
  .annotateMerge(
    OpenApi.annotations({
      title: "board",
      description: "Projects board: Maestro plans through its tools; the owner reads, answers, comments and steers here.",
    }),
  )
