---
name: maestro-orchestra-agents-team
description: The native seats, their roles, which are staffed, how Maestro learns the team, how a seat's display name is resolved, and what a dispatch gives a seat.
internal: true
when: The owner asks who is on the team, what a seat does, how independent review evidence works, why a seat cannot be dispatched, how a seat is renamed, or how areas and worktrees route code work.
not-when: The question is about adding a custom agent or a skill; open custom or skills.
covers: [modules/maestro/coordination, modules/specialists/archie, modules/specialists/backend, modules/specialists/team, modules/specialists/jimmy, modules/specialists/lucy, modules/specialists/patty, modules/specialists/rosie, modules/specialists/billy, modules/specialists/frankie]
---

# The team of seats

A seat is a native agent with a fixed role. It is addressed by its stable id; the name the owner sees is a setting.
The catalog is the `seats/` directory of `modules/maestro/coordination/src` (one file per seat, listed in `seats/index.ts`);
`roster.ts` holds the default display names and the execution, review, discovery and direct profiles.

## Seats

| id | Role | State |
|---|---|---|
| `backend` | backend execution; writes code in its areas | staffed |
| `archie` | product, architecture, specification, planning | staffed, the planner |
| `jimmy` | codebase exploration and research | staffed, the research seat |
| `lucy` | cold review and independent repository reports; records governed reviews | staffed, the approver; scoped review skills |
| `patty` | frontend | staffed, scoped writer |
| `billy` | security review | staffed, advisory reader |
| `rosie` | documentation | staffed, scoped writer |
| `frankie` | process audit | staffed, advisory reader |
| `live` | meeting copilot | primary, never dispatched |

`general` (full-brief work, edits and shell, no questions to the owner) and `explore` (read-only search) are built-in
agents, not seats. At most one seat is the research seat, the planner or the approver. Atlas Memory is allowed only for
`backend`, `jimmy`, `archie` and `live`. A seat with an empty `skills` list has no tree yet, and none is written ahead
of the seat.

## How Maestro learns the team

- A generated `<team>` System Context (key `maestro/team`, from `v2/team-source.ts`) goes into Maestro's turns only.
- It lists each non-primary, non-hidden, staffed agent by id with its display name, a routing line and its `Areas:`.
- An unstaffed seat appears as "Not staffed yet, do not dispatch". Dispatching one fails with `Task denied: seat-unstaffed`.
- Routing: investigation and research go to the research seat, plans to the planner, review to the approver, code in a
  teammate's areas to that teammate with a `card` and `writePaths`.
- Project areas come from config `agents.<id>.areas`, a list of strings.

## Display names

Resolution in `v2/seats.ts` `label()`: an environment variable first (`HUGR_BACKEND_NAME` for `backend`,
`HUGR_UPSTREAM_NAME` for `archie`), then config `agents.<id>.name`, then the roster default. A label must be nonempty,
at most 40 characters, with no control characters, not reserved (`build`, `plan`, `general`, `explore`, `maestro`,
`title`, `summary`, `compaction`) and unique against other agents' ids and labels; an invalid one falls back to the
default with a warning. Maestro's own name is fixed. Say a seat by id or role in code, docs and commits.

## What a dispatch gives a seat

- `mcp__orchestra__task` (the `task` tool) starts a child Session: the seat sees only the brief.
- A seat that writes gets `writePaths`; a seat with no write roots runs read-only.
- `worktree: true` runs the child in a new git worktree under `<project>/.worktrees` (needs a git repo); `directory`
  resumes in an existing worktree.
- `backend` and `archie` have write roots, `strictResume` and Atlas Memory; `backend` also has a toolkit and the
  `hugr-composer` MCP and returns a `backend-work-result-v1` result.
- Seat trees are loaded with the skill tool; a seat cannot edit its own tree and cannot load another seat's.
- For a new frontend or documentation task, name its board card and set `writePaths` to the files the change requires. With no roots, the delegated seat stays read-only.
- For a security review or process audit, include the evidence paths in the brief. The seat can read and search project files. Its findings are advisory and do not fulfill a governed review.
- For each of these four seats, use foreground dispatch to collect a structured work card. Treat its contents as worker claims. Resume only the matching child task.

## `modules/maestro/coordination`

Maestro's coordination package (`@orchestra/maestro`). It holds the seat catalog and roster, the generated team list,
the governed run records (approval, authorization, verification plan, work contract), the Arsenal native safety
contribution, and the Maestro playbooks in `playbooks/`.

### Independent reports and evidence

`maestro_request_review` accepts `kind: "engagement"`, a stable `requestID`, profile `audit`, `diligence` or `artifact`,
a `brief`, `timeBoxMinutes` from 1 to 120, and optional committed `revision` and literal repository-relative `paths`.
It captures one commit and exact files, then returns a report without an approval verdict. Changing live files does
not change its source or quotations. Retry with the identical input in the same parent Session.

For a newly completed report, call `maestro_read_review_evidence` with `op: "manifest"` and `reportID`. Read the
returned manifest artifact with `op: "read"`, then read the artifact IDs listed inside it. Each page holds at most
4,096 original bytes as base64; pass `next` unchanged until it is absent. Decode and join bytes before interpreting
text. The receipt binds source, original budget, CODE captures and native settlements, every actual analysis, source
citations and available native proofs. Knowing an ID or URI does not grant access outside the parent/project/Location.

Completed retry verifies all required bytes before exact replay. Legacy reports explicitly lack retained evidence;
missing or corrupt newer evidence fails without a model rerun. Cancelled, expired or failed requests have no public
receipt and keep their stopped result. Original capture and publication share one deadline; later reads have 60 seconds.

Retention limits are 16 MiB per body, 64 MiB across distinct descriptors, 256 descriptors, 128 CODE operations and
1 MiB per receipt. Exceeding a bound fails publication. Truncated native output remains incomplete. These are logical
receipt bounds, not a physical disk quota.

Only the preprepared oxlint 1.91.0 path on Linux x64 currently produces native engagement proofs. Other routed
producers and eligible Deep/LSP readers refuse as `engagement-evidence-scope-unqualified`; other oxlint platforms
report `native-runtime-unqualified`. No runtime is acquired during engagement. Native file reads, Atlas, history,
executable verifier probes, audit variants and fix review are unavailable here; compliance refuses before capture.
Artifact behavioral evaluation remains `owner-permission`. Read checks and `notExamined` before stating coverage.

## `modules/specialists/archie`

Asset module for the `archie` seat: its skill tree `archie-plan`, `archie-work-package` and `archie-workflow`. Compiled
builds embed it with the other seat trees (`seat-skills-module.ts`). Documentation stays outside `skills/`.

## `modules/specialists/backend`

Asset module for the `backend` seat: `backend-implement`, `backend-api`, `backend-data`, `backend-concurrency`,
`backend-refactor`, `backend-check` and `backend-codegen`. The seat also lists the shared `team-stack`.

## `modules/specialists/team`

Shared seat skill trees that several seats use, each root named `team-<topic>`. Today it holds `team-stack`, the
language and framework tree that `backend` lists. `Seats.sharedSource()` resolves its `skills/` directory.

## `modules/specialists/jimmy`

Assets and evidence for the `jimmy` seat. Its shipped skill trees are `jimmy-calibration` and `jimmy-web-research`; the
other files are charter, benchmark and qualification records kept in the repository, not shipped.

## `modules/specialists/lucy`

Shipped skill trees for `lucy`: `lucy-review` holds the review procedure, `lucy-lens` the defect lenses, and
`lucy-audit` the audit techniques and scoped compliance branches. The seat also lists the shared `team-stack`.
These trees are embedded with the other seat assets by `seat-skills-module.ts`; they do not grant additional tools.

## `modules/specialists/patty`

The `patty-interface` skill guides changes to interface states, keyboard access and visual evidence.

## `modules/specialists/rosie`

The `rosie-document` skill ties documentation changes and examples to evidence of established behavior.

## `modules/specialists/billy`

The `billy-controls` skill compares documented safeguards with project evidence without probing live systems.

## `modules/specialists/frankie`

The `frankie-evidence` skill traces decisions to the matching revisions, approvals and receipts.
