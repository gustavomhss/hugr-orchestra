# Maestro: your lead agent

Maestro is the agent you talk to. It understands what you want, sends the work to the right teammate, keeps the
Projects board current, checks what comes back and tells you where things stand. It does not write the plan or do the
research itself: those go to the planning and research teammates.

## What Maestro receives on a turn

The built-in native Maestro always carries the owner’s authority, permission boundaries, independent review,
five work criteria and evidence rules. The session supplies project context. The team directory follows availability
of `task`. The product guide index and skill list follow `skill`. The runner selects procedures for the tools actually
offered after permission, scope and workflow filters. Active workflow instructions and continuity guidance follow
the state of the turn. Final and recovery turns retain their text-only constraints.

A fresh text-only turn can therefore omit catalogs without deleting them from the session. A later request with
tools gets the relevant catalogs back. Older baselines without source boundaries retain the full context until
replacement. Existing updates stay in history. Tool authorization is checked at execution. A custom system prompt
or a hosted engine keeps its own delivery path.

## Your team

Each teammate has a role. You can rename any of them with the setting `agent.<id>.name`; Maestro's name is fixed.

| Teammate id | Does                                                                   |
| ----------- | ---------------------------------------------------------------------- |
| `backend`   | Builds backend changes                                                 |
| `archie`    | Product, architecture, specs, plans and briefs                         |
| `jimmy`     | Discovery and research, at the depth Maestro asks for                  |
| `lucy`      | Cold review of finished work before it ships; records governed reviews |
| `patty`     | Implements scoped interface changes                                    |
| `rosie`     | Updates documentation for established behavior                         |
| `billy`     | Checks security controls against project evidence, read-only           |
| `frankie`   | Checks process records and decisions, read-only                        |
| `live`      | Live meeting copilot you talk to directly                              |

Ask Maestro for a separate assessment when you want a security or process check. Only `lucy` records governed reviews.

Maestro reads its team from a list Orchestra builds on every turn: each teammate's id, the name you gave it, the work
that goes to it and the parts of the project it owns. A new teammate, a rename or an area change reaches Maestro on its
next turn, in Claude mode too. Investigation goes to the research teammate, plans to the planning teammate, and code to
the teammate that owns its area; Maestro checks and integrates the results.

To say which teammate owns which part of a project, set `areas` in the project's config:

```json
{
  "agents": {
    "backend": { "areas": ["packages/core", "packages/server"] }
  }
}
```

## How work is sent out

When a step belongs to a teammate, Maestro starts it as its own Session. You see it as a task row in Maestro's
Session; open it to follow the teammate live. A teammate that changes code works in its own copy of the repository
(a git worktree under `.worktrees` in the project), so its edits never mix with yours or another teammate's.

Orchestra holds Maestro to the team when it sends work out, in Claude mode too:

- A teammate that is not available yet cannot be sent work.
- Work for a teammate that builds code names its card on the board, so every change is tracked. Maestro creates the
  card first when there is none. A card that shipped or was cut takes no new work.
- An agent outside the teammates that can change files gets an explicit list of the files or folders it may change, or
  none for read-only work. It cannot write anywhere else.
- Files in a teammate's areas can only go to that teammate. When Maestro resumes a writing specialist, Orchestra
  checks the new paths against current team ownership. Omitting the paths makes the resumed task read-only.

Orchestra also keeps Maestro conducting rather than doing the work itself, in Claude mode too:

- Before it changes the board or sends a teammate to a card, Maestro reads that project's board in the same turn.
- After ten reads (files, searches, web pages, shell commands) without sending work out, Maestro must hand the
  investigation to the research teammate. Calls already running reserve their slots; a failed or cancelled call
  returns its slot. A settled foreground dispatch starts the next read budget.
- A board read authorizes one successful board mutation. Concurrent mutations cannot share it, and a read that
  overlaps a mutation must be refreshed before it authorizes more work.
- Maestro's own edits stay small: once its changes in a turn pass 20 lines or 2 files, further edits go to the
  teammate that owns the area. This needs snapshots on (the default) in a git project.
- Maestro never merges a pull request itself; it queues the card and Orchestra merges it.

## Reading Maestro's work

Open **Maestro** in the sidebar while a conversation is open to inspect its work and recorded governance. The workspace has four views:

- **Work** shows delegated tasks and commands, with the same current states as Tasks and their retained responses.
- **Plans & context** brings admission, plan revisions, and Atlas / Own records together.
- **Reviews** shows validation and review receipts, including structured findings when the server returned them.
- **Decision history** follows the presentations, decisions, and authorizations recorded in the loaded messages.

Select a record to read it. Switching views preserves the selection, open details, and reading position in each visited view. Expand **Record details** to inspect identifiers, references, source messages, and retained server output. **Show in chat** returns to the originating turn; a held record offers **Inspect the reason**. Session identifiers and paths are available under **Session details**.

These are historical records. The workspace does not establish that an old approval or context is still current, and it does not approve or change work. Approvals still come from your own reply to a presentation in Chat. If the initial read fails, **Retry** recovers the workspace and Chat together. **Load earlier messages** brings older records into the workspace; a failed load keeps the existing records and offers another attempt.

Outside a conversation, Maestro opens a conversation directory. Opening a workspace sends no instruction to a model.

See [Maestro governance](maestro-governance.md) for keyboard navigation and how to read the recorded evidence.

## Before you approve a plan

Ask Maestro to have Archie draft a Task or a Relay work package. Give it the accepted outcomes, the boundaries,
what must stay true and the evidence you would accept. One straightforward change usually needs one Task; use a
work package when one checkpoint's named output is needed by another, or when you need a separate stop and review.
The proposal does not start work.

- **Try a change before adopting it.** Ask “If the vendor's schema slips, which checkpoints and acceptance
  criteria move?” For a proposed Relay workflow, Archie can follow the inputs from each declared producer
  without asking you to reconstruct the graph. Compare the results in the scenario picker. A named path explains
  one reported impact; work outside the projection is not proved independent.
- **Inspect a real choice.** If all listed options are blocked, the shortest set of rules that explains the impasse
  may not be the full set of changes that reopens any particular option. Inspect each option's full blockers and
  unresolved evidence, including options with longer change lists. A missing observation does not violate a rule.
- **Check against your accepted spec.** Keep that list separate from the proposal. Look for missing IDs, altered
  statements, and checks that would also pass on broken code. A matching digest describes the exact proposal
  bytes, not their correctness. Open **Raw result** for the original report.

These views report supplied declarations. They do not read every dependency in a live project, certify a check
ran, approve a waiver, or publish a Relay workflow. Maestro owns the next adoption and execution step through
the existing controls.

## The board

Maestro is the only agent that writes the Projects board. Cards move in two ways:

- **On facts, by Orchestra.** When Maestro sends a teammate to a card, the card shows that teammate and moves to
  Building. When the card's pull request opens, it moves to Review; when the pull request merges, it moves to Shipped.
  This needs the project's GitHub repository set.
- **By Maestro, with a reason.** Moving a card to Ready or Cut, or to Shipped when the project has no GitHub repository.
- **Through the merge queue.** When Maestro has verified a card, it puts the card in the Queue column. Orchestra
  tests queued cards together and merges them when they pass; each card then moves to Shipped. A card that fails goes
  back to Review with a note. See [Checks and the merge queue](merge-queue.md).

Only you move a card out of Intake, and only you archive a project. A paused project takes no board changes except questions, a hold on a card keeps
it from shipping, and a spent budget starts no new work. Questions that change the plan appear on the board with options and Maestro's
recommendation; answer them there.

The screen itself, with its views, issue pages, inbox, money and decisions, is described in [Project Board](project-board.md).

## Long and governed work

For a published workflow Maestro records each step (admission, plan, your approval, review, validation, decision) so
you can see what was agreed and what was checked. Large changes can use its repository and wave planning tools.

An approved governed task must still match its recorded repository and context when it is reserved and before its
first turn starts. If the tree or grounded source changes, or the bound evidence is missing or no longer matches,
execution stops until the evidence is refreshed and you approve again. Replaying an already-consumed receipt after
legitimate edits remains safe to retry; it does not grant another first turn.

Maestro can transfer an unused workflow step to another Task. A running Task, or one with a recorded reply or review
hold, keeps its step and needs a new contract instead. After a transfer, resuming the previous Task cannot continue
that workflow.

Reviews of plans and returned work go to the code review seat, `lucy`. See [Code review](review.md) for its card,
verdicts and tiers.

You can ask Maestro to draft a reusable workflow or an event hook. The planning seat, `archie`, saves an unpublished
proposal in the current project and returns its ID. Review a workflow in Workflows or a hook in Hooks; you publish
and install through the existing controls. Hook drafts can express a narrow trigger, conditions and actions such as
a reminder or approval request. Drafting does not run a check or activate a rule. See [Hooks](hooks.md) for examples
and the draft, publish and install lifecycle.

You can also ask Maestro for an independent audit, diligence or artifact report over committed files. The report
identifies its captured source and original time limit, lists supported findings and unexamined work, and carries
no approval verdict. In the campaign build, Maestro can read a newly completed report's retained evidence from the
same parent Session with `maestro_read_review_evidence`. Exact retries verify those bytes before replaying the
report. Missing or corrupt evidence is reported without rerunning the review; older reports explicitly distinguish
unavailable evidence. The [engagement guide](review.md#independent-engagement-reports) explains scope, limits and
the remaining unsupported work. This does not update an already installed app.

## Evidence and skill measurements

For a migration, ask Maestro to load its modernization playbook. It can assess a pinned evidence packet, connecting
source rules to assertions, test results and output comparisons while keeping execution provenance explicit. A
consistent packet does not by itself prove behavioral equivalence. See [Modernization](modernization.md).

For a skill change, Maestro can compare fresh native child Sessions with deterministic response assertions, positive
and negative trigger cases, and recorded cost/token/duration measurements. Training and holdout cases stay separate;
missing or inconsistent evidence remains visible. See [Skill evaluation](skill-evaluation.md).

Session diagnostics report bounded operational accounting without echoing transcript content. The existing OTLP
exporter can optionally send traces to a compatible endpoint; see [Observability](observability.md).

## Asking Maestro about Orchestra

Maestro carries a guide to every part of Orchestra: the apps, the agents and their skills, engines and Claude mode,
the tools, the board and merge queue, setup, and common errors. Ask it how any part works and it opens the matching page
of the guide and answers from it, in Claude mode too. For how the code behaves right now, it sends the research teammate
to look.

## Claude mode

Maestro is the same in Claude mode: same team, same board, same screens. See [Claude mode](claude-mode.md).
