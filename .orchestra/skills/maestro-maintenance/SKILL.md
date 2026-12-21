---
name: maestro-maintenance
description: How to change Maestro (Orchestra's lead agent) safely — where each kind of change goes (prompt, roster, seat, task field, board tool, playbook, arsenal operation, Claude mode), the traps that already bit, and the exact test:ci gates per area. Use before editing maestro.txt, roster.ts, seats, task.ts or governance, board tools, playbooks or the claude-code host.
---

# Maestro maintenance

Read `maestro-ownership` first (map, invariants, owner decisions). Runtime behavior: `maestro-usage`. Seat skill trees:
`seat-skill-tree-maintenance`. Claude Code host: `claude-mode-maintenance`.

## Where a change goes

- Prompt wording: `packages/core/src/agent/prompt/maestro.txt`. Say only what tools and guards cannot; a rule the code
  enforces stays out of prose. Benchmark against production prompts before growing it.
- Native Maestro procedure headings are selected in `packages/core/src/session/runner/maestro-instructions.ts`.
  Unrecognized sections stay permanent. Keep protections in the permanent text. Project catalog ranges only through
  System Context source metadata, never by searching user text. Cover each change in `test/maestro-instructions.test.ts`.
- Which tool does what, which seat owns what: the shipped map `modules/maestro/coordination/playbooks/maestro-orchestra/SKILL.md`,
  not the prompt.
- New seat or role change: `seats/<id>.ts` default-exporting `define({...})` from `seats/seat.ts`, charter `seats/prompt/<id>.txt`, list in `seats/index.ts`,
  profile and default label in `roster.ts`. Add tree leaves only when the seat is being built. Start one with
  `bun script/seat.ts add <id> --role "..." --routing "..."` from `modules/maestro/coordination`.
- Every routed seat carries a one-line `routing` (which work goes to it); `define()` refuses a seat without one. A seat
  whose skills are not built yet sets `staffed: false`. The planner (`planner`), approver (`approves`) and research seat
  (`research`) are flags on one seat each, read through `Seats.planner()`, `Seats.approver()`, `Seats.research()`, never
  by hardcoded id. Per-project areas are config, `agents.<id>.areas`, never code.
- Maestro's team list (`<team>`) is generated in `src/v2/team-source.ts` from those fields, the agents of the Location
  and config areas. Never list seats, names or routing in `maestro.txt`, the Claude note in `host/options.ts` or the
  `maestro-orchestra` map; those point at the list. A display name appears only through `agent.name`.
- Dispatch gates (`v2/governance.ts`, fresh dispatches by Maestro only; resumes, governed and workflow dispatches keep
  their own checks): `seat-unstaffed` for every caller; `card-required` for `Seats.requiresCard` seats; a shipped or cut
  card is refused in `claim`; `write-paths-required` for a non-seat agent that `writes()` (edit, or bash outside
  `BashTool.READ_ONLY_SHELL`), whose `writePaths` then bind it like a write-roots seat; `area-owned` when a path overlaps
  another staffed agent's config `areas` (globs included). Seats skip the paths gate: their profile already confines
  them. Tests in `v2-task-governance.test.ts` use caller `custom` when a case is not about Maestro's gates.
- Conductor limits (`v2/conductor.ts`, wrapped around every Maestro call in `governance/write-roots.ts`, so natively and
  in Claude mode alike): a board change, or a `task` naming a card, needs a `board_read` of that project this drain
  (`maestro-board-unread`); `gh pr merge` in bash is refused (`maestro-merge`); after `READS` (10) reads a read is refused
  until a foreground `task` settles (`maestro-read-budget`, names `Seats.research()`); Maestro's own worktree change is
  measured with `Snapshot` before each edit or bash, and past `LINES`/`FILES` (20/2) further edits are refused and a bash
  that changes the tree again locks edits and bash (`maestro-write-budget`). Reads reserve slots atomically before I/O;
  failures and cancellation refund only their original budget generation. Foreground dispatch starts a new generation.
  Budgets end on the runner's `session-idle` event, which `SessionRunner.run` sends from a finalizer. Without
  snapshots (no git, `snapshots: false`) nothing is measured. Board reads are per project and per drain; Maestro's own
  board changes reserve and consume a stamp, restoring it only on failure. Overlapping board reads grant no authority
  across that mutation. Tests: `v2-conductor.test.ts` and `v2-conductor-concurrency.test.ts`.
- New `task` field: core fields in `packages/core/src/tool/task.ts` (input schema, `tool/text.ts` description); fields only
  Maestro uses go in `modules/maestro/coordination/src/v2/governance/input.ts` and are handled in `v2/governance.ts`.
- New board tool or field: schema in `packages/schema/src/board.ts`, store in `packages/core/src/board/board.ts`, tool in
  `board/tools.ts`, the `board_*` row in `docs/specs/projects-board/CONTRACT.md` and in the `maestro-orchestra` map.
  Wire changes: `packages/protocol/src/groups/board.ts`, `packages/server/src/handlers/board.ts`, then `bun run generate`
  from `packages/client`; tell the Interface session first.
- Merge queue (CI facts, snapshots, queue, bundles, record, import): `conveyor-maintenance`.
- A fact the host should move a card on: next to `claim` (`v2/governance.ts`) or `follow` (`board/github.ts`), never as a
  prompt instruction.
- New or renamed playbook: the folder under `modules/maestro/coordination/playbooks/` and its entry in
  `src/playbook-content.ts` (`PlaybookContent.names`).
- Orchestra guide (how any part of Orchestra works, for the owner's questions): leaves under
  `playbooks/maestro-orchestra/<group>/<leaf>/SKILL.md`, listed in `PlaybookContent.guide`, which both the embedded
  inventory and Maestro's `<orchestra-guide>` index (`src/v2/guide-index-source.ts`) read. Each leaf's `covers:` names the
  apps, packages and modules it explains, each with a `` ## `<unit>` `` heading. A new app, package or module needs a leaf
  that covers it; a changed limit or default needs its leaf updated. Facts only, seats by id, no repository commands.
- Playbook names are reserved (`skill-sources.ts` adds the playbooks source with `reserved: true`): a project or user
  skill with the same name is dropped with a warning, so a project cannot replace Maestro's playbooks.
- New `maestro_*` tool: `v2/tools/<name>.ts`, registered in `v2/tools.ts`, owner in `v2/seats.ts`, row in the map.
- New arsenal operation: `modules/maestro/arsenal/src/registry.ts`; add it to `tool/upstream-arsenal.ts` only if `archie`
  should run it too.
- Claude mode: `modules/engine-adapters/claude-code/src/v2/host.ts` and `src/host/options.ts`.
- Any user-visible change: `docs/guides/maestro.md` (and `claude-mode.md` if it touches Claude mode), plus these skills.

## Traps

- `v2-guide.test.ts` fails when an app, package or module under `apps`, `packages` or `modules` is in no guide leaf's
  `covers`, when a leaf names a seat by a default display name, or when the guide index outgrows 2000 characters.
- `orchestra-map.test.ts` requires the map to name exactly the tools Maestro is given plus the board tools. Adding a tool
  without its map row, or a row for a tool Maestro does not hold, fails.
- `specialist-name-guard.test.ts` fails on the backend seat's default display name anywhere except `BACKEND_DEFAULT_LABEL`.
  Same rule by hand for every other seat: write the id.
- `rename-guard.test.ts` (core) fails on the upstream product name in any tracked file, docs and research included.
- `seat-skills-build.test.ts` fails when an embedded playbook differs from `PlaybookContent`: a new playbook file needs the
  inventory entry.
- Shipped text (prompt, seat charters, seat skills, playbooks) must not name this repository's commands, branches or
  contributor rules. Maintainer knowledge goes in `.orchestra/skills`, runtime knowledge in a prompt or shipped skill.
- The drafted `maestro-lead` playbooks in `docs/specs/maestro-lead/playbooks` do not ship; copying them in means updating
  the inventory and the map.
- Claude mode: the query keeps the `claude_code` preset (`preset-guard.test.ts`); never set a custom `systemPrompt`.
  `Agent` and `Task` stay refused and in `disallowedTools`. Orchestra tools reach Claude Code as `mcp__orchestra__*`; a
  tool added to `UNSERVED` disappears from Claude mode only.
- The scheduled-task daemon (`scheduled-task.ts`) does not tick on a fixed 15 s timer. After each `tick` it waits in
  `untilDue`: for the earliest enabled task's `next` or the moment a running claim goes stale (`LEASE`), capped at 60 s so
  a suspended machine or a moved clock is noticed; for a slot already due that the tick left alone, 15 s (`TICK`); with no
  task and no running claim, until a task write. Every task write, legacy or capability, goes through the `immediate` that
  `layer` wraps, and that wakes a sleeping daemon. A write from another process does not wake it; the 60 s cap covers
  that only while tasks exist. `scheduled-task.test.ts` ("ScheduledTask wake") covers the three waits.
- `task` with `worktree` and `directory` or `task_id` is an error by design; do not "fix" it by ignoring one.
- `board_read` drops Maestro's own writes from the activity feed; a test that expects them sees nothing.
- `board_move` to Shipped with a PR runs a live GitHub merged check: tests use the board's GitHub fixture, never the network.
- `board_move` refuses `queue` both ways; only `board_queue`, `board_dequeue` and the host move a card in or out.
- A file above 750 lines (`HARD_LIMIT_LOC`, `script/godfile.ts`) fails the epic, not the scoped run. Split before the
  epic (as `queue.ts` became `queue-red`, `queue-settle`, `queue-record` and `queue-shared`); a waiver is only for a
  file that was already over the limit.
- On the Windows runner `core.autocrlf` is on: a fixture repository that compares files after checkout sets
  `git config core.autocrlf false` (`windows-test-portability`).

## Landing

This repository lands through its own merge queue (`conveyor-usage`). A card's PR reaches `dev` in a bundle that the
host merges after the full gate. It does not land by `gh pr merge`.

A hand merge is the fallback for when the queue host is down or the queue is broken. It waits for green runs on the
PR's head SHA (`gh run list --commit <head sha>`), never for the PR's rolled-up status: the rollup can read green while
the last commit's runs are still going (#1142). Land a stack through its top PR.

## Gates

Tests run only through `bun run test:ci` on Actions; typecheck through the `typecheck.yml` dispatch. Then
`bun run check:guards --base origin/dev`.

| Area | Command |
|---|---|
| Roster, seats, map, playbooks | `bun run test:ci maestro test/roster.test.ts test/specialist-name-guard.test.ts test/orchestra-map.test.ts test/seat-framework.test.ts test/v2-seats.test.ts test/v2-skills.test.ts test/seat-skills-build.test.ts test/v2-team.test.ts` |
| Dispatch governance, card claim | `bun run test:ci maestro test/v2-task-governance.test.ts test/governed-task.test.ts test/v2-board-drift.test.ts test/v2-tools.test.ts` |
| `task` tool | `bun run test:ci core test/tool-task.test.ts test/tool-task-cold.test.ts test/tool-task-governance.test.ts test/task-governance.test.ts` |
| Board | `bun run test:ci core test/board.test.ts test/board-tools.test.ts test/board-github.test.ts test/board-budget.test.ts test/board-spend.test.ts` |
| Prompt, upstream name | `bun run test:ci core test/agent.test.ts test/rename-guard.test.ts` |
| Merge queue | `bun run test:ci core test/board-ci.test.ts test/board-snapshot.test.ts test/board-conflicts.test.ts test/board-queue.test.ts test/board-queue-red.test.ts test/board-queue-scoped.test.ts test/board-tree.test.ts` |
| Claude mode | `bun run test:ci engine-claude-code test/v2-host.test.ts test/v2-host-seats.test.ts test/preset-guard.test.ts` |

The full suite runs once per epic (the `epic` label on the epic PR), not per change.
