export * as BoardTools from "./tools"

import { Effect, Layer, Schema } from "effect"
import {
  BundleInput,
  BundleResult,
  CiRunInput,
  CiRunResult,
  DecisionOutcomeInput,
  DequeueInput,
  DequeueResult,
  EpicInput,
  Issue,
  IssueInput,
  Key,
  MoveInput,
  ProjectInput,
  QueueInput,
  QueueResult,
  QuestionInput,
  ReadToolInput,
  ReadToolOutput,
  SettingsToolInput,
  StepsInput,
  WriteResult,
} from "@orchestra/schema/board"
import { AgentV2 } from "../agent"
import { makeGlobalNode } from "../effect/app-node"
import { ApplicationTools } from "../tool/application-tools"
import { Tool } from "../tool/tool"
import { Board } from "./board"

// Planning and movement belong to Maestro. Any seat may create a proposal or request a move;
// trusted authorship comes from the invocation, never from the tool payload.

export const node = makeGlobalNode({
  name: "board/tools",
  layer: Layer.effectDiscard(
    Effect.gen(function* () {
      const tools = yield* ApplicationTools.Service
      const board = yield* Board.Service
      yield* tools
        .register({
          board_read: Tool.make({
            description:
              "Read one card by passing its full issue.ref as card (KEY-N), the same value used by task. Alternatively use project with an integer issue. A project alone returns its board, including epics, issues, questions and attachments. Pass the previous cursor as since for recent activity. Empty input lists projects.",
            // Keep the fields directly in parameters.properties for chat providers that only inspect the root.
            input: Schema.Struct(ReadToolInput.fields),
            output: ReadToolOutput,
            execute: (input, context) => {
              if (input.card !== undefined) {
                if (input.project !== undefined || input.issue !== undefined)
                  return Effect.fail(new Tool.Failure({ message: "Pass card alone or use project with issue." }))
                const [project, suffix] = input.card.split("-")
                const issue = Number(suffix)
                if (!Number.isSafeInteger(issue))
                  return Effect.fail(new Tool.Failure({ message: "Card number exceeds the safe integer range." }))
                return guard(context, board.read({ project, issue, since: input.since }))
              }
              const project = input.project
              if (project === undefined && input.issue !== undefined)
                return Effect.fail(new Tool.Failure({ message: "A numeric issue requires its project." }))
              if (project === undefined)
                return guard(
                  context,
                  board.summaries().pipe(
                    Effect.map((summaries) => ({
                      projects: summaries.map((summary) => ({
                        key: summary.project.key,
                        name: summary.project.name,
                        goal: summary.project.goal,
                        status: summary.project.status,
                        githubRepo: summary.project.githubRepo,
                      })),
                    })),
                  ),
                )
              return guard(context, board.read({ ...input, project }))
            },
          }),
          board_project: Tool.make({
            description:
              "Create a board project (needs `name`) or update one by `key`. `repo` is the repo directory the agents work in.",
            input: ProjectInput,
            output: WriteResult,
            execute: (input, context) => guard(context, board.project(input)),
          }),
          board_epic: Tool.make({
            description: "Create an epic (omit `number`; needs `title`) or update one by `number`.",
            input: EpicInput,
            output: WriteResult,
            execute: (input, context) => guard(context, board.epic(input)),
          }),
          board_issue: Tool.make({
            description:
              "Any seat may create an issue in Backlog (omit `number`; needs `title` and `reason`). Only Maestro may update one by `number` or assign execution fields: branch, PR, session, seat, `attempts`, `crash_reason`, `guardrail_rule`. Authorship is captured automatically. `depends_on` replaces the list. `area` (workspace packages, as turbo names them) and `order` (landing order among cards sharing an area) come from archie's plan; null clears.",
            input: IssueInput,
            output: Schema.Struct({
              board_read: Schema.optionalKey(Schema.Struct({ project: Key, issue: Issue.fields.number })),
              ...WriteResult.fields,
            }),
            execute: (input, context) =>
              result(board.issue(input, writer(context))).pipe(
                Effect.map((output) =>
                  output.issue ? { board_read: { project: input.project, issue: output.issue.number }, ...output } : output,
                ),
              ),
          }),
          board_move: Tool.make({
            description:
              "Move an issue to a stage. Review needs a linked PR; Shipped needs that PR merged (or no PR and a reason) and no owner hold. Intake is the owner's.",
            input: MoveInput,
            output: WriteResult,
            execute: (input, context) => result(board.move(input, writer(context))),
          }),
          board_request_move: Tool.make({
            description: "Request that Maestro move an issue, with a reason. Records the request without changing the card's stage; any seat may request.",
            input: MoveInput,
            output: WriteResult,
            execute: (input, context) => result(board.requestMove(input, writer(context))),
          }),
          board_steps: Tool.make({
            description: "Replace an issue's step list. At most one step is active; `now` is the live line on the card.",
            input: StepsInput,
            output: WriteResult,
            execute: (input, context) => guard(context, board.steps(input)),
          }),
          board_question: Tool.make({
            description:
              "Ask the owner a question with 2-4 options and a recommended one, or withdraw an open question by `id`. Works while the project is paused.",
            input: QuestionInput,
            output: WriteResult,
            execute: (input, context) => guard(context, board.question(input)),
          }),
          board_settings: Tool.make({
            description:
              "Set a project's target date (epoch milliseconds), budget in dollars, pinned review tier (review_tier) and the review lanes or checks the owner accepts as unavailable (review_accepted_unavailable). Omitted fields stay; null clears one. At 100% of the budget the board starts no new work.",
            input: SettingsToolInput,
            output: WriteResult,
            execute: (input, context) =>
              guard(
                context,
                board.settings(
                  input.project,
                  {
                    target_date: input.target_date,
                    budget_usd: input.budget_usd,
                    review_tier: input.review_tier,
                    review_accepted_unavailable: input.review_accepted_unavailable,
                    reason: input.reason,
                  },
                  "maestro",
                ),
              ),
          }),
          board_decision: Tool.make({
            description:
              "Record the outcome of an answered decision, by decision id or the answered question's id. Say what came of it; until then it reads \"applied, no result yet\".",
            input: DecisionOutcomeInput,
            output: WriteResult,
            execute: (input, context) => guard(context, board.decisionOutcome(input)),
          }),
          ci_run: Tool.make({
            description:
              "Run a card's scoped checks from .orchestra/ci.json on its current tree. Report required obligations and scoped-green only when every affected package has a complete passing receipt and every required workflow proves its request, inputs, jobs and current attempt. File selections remain diagnostic and retain exact executed files; they do not prove a whole-package obligation. A docs-only card records an explicit passing none. Global changes report all testable workspace obligations without launching the full repository suite. Passing equivalent scoped commands are reused; failed commands can run again. run: false reports without requiring a package selection.",
            input: CiRunInput,
            output: CiRunResult,
            execute: (input, context) => guard(context, board.ciRun(input)),
          }),
          board_queue: Tool.make({
            description:
              "Queue a verified Review card for merge. Needs its PR record (intent, decisions, not covered, risk level) written with board_issue, its PR head scoped-green, and every card it depends on shipped or queued. The host bundles queued cards, runs the full gate on the bundle and merges it; Maestro never merges.",
            input: QueueInput,
            output: QueueResult,
            execute: (input, context) => guard(context, board.queue(input)),
          }),
          board_dequeue: Tool.make({
            description:
              "Take a queued card back to Review with a reason. An open bundle it is in is dissolved; the other members stay queued.",
            input: DequeueInput,
            output: DequeueResult,
            execute: (input, context) => guard(context, board.dequeue(input)),
          }),
          board_bundle: Tool.make({
            description:
              "Decide a held bundle, by its number (KEY-B<n>). merge ships a flaky bundle as tested: its failing tests passed three scoped reruns. retry closes a flaky bundle, or releases a paused one, so the queue cuts its cards into a new bundle. release, with card, lets one held card of a dissolved bundle ride a bundle alone. Give the reason.",
            input: BundleInput,
            output: BundleResult,
            execute: (input, context) => guard(context, board.bundle(input)),
          }),
        })
        .pipe(Effect.orDie)
    }),
  ),
  deps: [ApplicationTools.node, Board.node],
})

function guard<A>(context: Tool.Context, effect: Effect.Effect<A, Board.Error>) {
  if (context.agent !== AgentV2.defaultID)
    return Effect.fail(new Tool.Failure({ message: "The board tools belong to Maestro; ask Maestro to change the board." }))
  return result(effect)
}

function result<A>(effect: Effect.Effect<A, Board.Error>) {
  return effect.pipe(Effect.mapError((error) => new Tool.Failure({ message: error.message })))
}

function writer(context: Tool.Context) {
  return {
    kind: "seat" as const,
    seat: context.agent,
    sessionID: context.sessionID,
    messageID: context.assistantMessageID,
    callID: context.toolCallID,
    model: context.model ?? null,
  }
}
