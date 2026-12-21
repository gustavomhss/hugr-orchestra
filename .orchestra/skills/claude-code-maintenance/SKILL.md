---
name: claude-code-maintenance
description: Who owns the Claude Code host (the V2 meta-harness), which Orchestra tools it serves, the governed-work gate, the invariants that must not regress, and how to change and test it
---

# Claude Code host maintenance and ownership

Background: `modules/engine-adapters/claude-code/README.md`, `docs/specs/claude-mode/meta-harness.md`.

## Ownership

| Piece | Owner file | Rule |
|---|---|---|
| Host: stream, tool serving, gate, MCP server | `modules/engine-adapters/claude-code/src/v2/host.ts` | Every Claude Code call passes `decide()`; PreToolUse and `canUseTool` share it |
| Preset append and seat text | `modules/engine-adapters/claude-code/src/host/options.ts` (`append`, `environment`) | Appends only; never a custom system prompt or a main-thread agent |
| Governed playbook name | `modules/maestro/coordination/playbooks/maestro-run/governed/SKILL.md` (skill `maestro-run-governed`) | Must match the name the gate checks and the rule in `packages/core/src/agent/prompt/maestro.txt` |
| Skill permission for seats | `packages/core/src/tool/skill.ts`, tested in `modules/maestro/coordination/test/v2-seats.test.ts` | Permission is asserted at execution, so serving `skill` adds no bypass |

## Tool serving

- `UNSERVED` in `src/host/options.ts` lists the Orchestra tools Claude Code has as built-ins or that belong to Orchestra's own loop. A name there is never served over MCP. Adding a tool to `UNSERVED` removes it from Claude mode; check it is not an Orchestra tool the seat needs first, and give it a `BUILT_IN` or `ABSENT` entry and a row in the `maestro-orchestra` playbook's "On Claude Code" table when Orchestra's texts name it (`orchestra-map.test.ts` checks the playbook).
- `skill` is served as `mcp__orchestra__skill`. Claude Code's built-in `Skill` tool does not know Orchestra's playbooks, so the append says so.
- Subagent tools (`Agent`, `Task`) are refused whenever Orchestra's `task` is served.

## Governed-work gate

- In `decide()`, a `maestro_*` tool is refused until its session has loaded `maestro-run-governed` through `mcp__orchestra__skill`. Excluded: `maestro_arsenal_*` and `maestro_workflows`.
- The loaded flag (`governed`, a set of session ids) is set only when the skill call returns without an error, in the MCP handler after execution.
- The set is created inside `make`, so it belongs to one host, never to the process. It must outlive a turn: every turn is a new Claude Code process on the same Orchestra session, and the gate means "this session has loaded the playbook", not "this turn". A compaction does not reopen the gate.
- The host gets no signal when a session ends, so the set is bounded (`GOVERNED_SESSIONS`, oldest dropped first). A session dropped that way just loads the playbook again: the gate fails closed. Keep this process-owned flag out of durable `turn.state`. State updates are serialized within a turn so independent archive/frame callbacks merge against the latest persisted metadata.
- The check runs before the call-id registration. A refused call never reaches the MCP handler, so registering it first would leave its id queued for the next call of that name.
- The flag lives in host memory. A restart resets it, and the model reloads the playbook.

## Pairing MCP requests with tool_use ids

- The MCP request carries no tool_use id. The hook (or `canUseTool`) learns the id into `unclaimed` (oldest first), and the request takes it back through `claim`: the oldest id with the same tool and a hash of the canonical (key-sorted) arguments (`pairKey`), else, when the hook input and the request arguments disagree (a default filled in, a number normalized), the oldest id for the same tool, and only then a synthetic `orchestra_<uuid>` id. Never let a hash miss go straight to the synthetic id: every call would lose its real id.
- A call the hook allowed can still never reach MCP (denied by another hook or a settings rule, aborted). Its id is dropped when its `tool_result` frame arrives (`release`), so two calls with identical arguments cannot swap ids either. Parallel identical calls where one is denied before the other's request remain a theoretical gap; a denial is deterministic for identical arguments, so it does not occur in practice.
- The test in `v2-host-gate.test.ts` covers different arguments (the hash), identical ones (the release, driven with `pump`) and a request whose arguments differ from the hook's (the name fallback). The same file pins the host-scoped governed set and the uncached abort. `v2-host.test.ts` is over the godfile cap: add new host tests to the gate file or a new one, not there.

## Permission decisions

- `turn.terminal` disables every tool before permission, including ToolSearch and AskUserQuestion. The SDK receives
  `tools: []`, no Orchestra MCP server, and both PreToolUse and canUseTool refuse calls. The runner independently
  refuses built-in authorization and Orchestra execution; a permissive settings rule cannot reopen the final turn.

- `decisions` caches one settled decision per `toolUseID`, so the hook and `canUseTool` do not ask the owner twice. A refusal that came from an abort (`signal.aborted` when the check was cut short) is not cached: the entry is removed and the next ask, including a caller already waiting on it with a live signal, decides afresh. Other defects still cache `UNCHECKED` and fail closed.
- Renaming the playbook means changing the gate, `maestro.txt` and the playbook's name together. No test links the three: the gate test in `v2-host.test.ts` pins the literal name, and nothing checks `maestro.txt`, so update all three by hand.

## Account status probe

- `ClaudeCodeAccountV2.read` starts a Claude Code process (a `query()` with no prompt, then `accountInfo()`), and the catalog reads it on every provider listing while Maestro runs on `claude-code`. An uncached read shows up as a short-lived `claude` child every few minutes.
- A successful signed-in observation is cached for 10 minutes (`SIGNED_IN_TTL`); other observations and failed probes are cached for 30 seconds (`RETRY_TTL`). When a login process started through the service exits, regardless of outcome, it invalidates the single shared account/observation snapshot; the next read probes again.
- A read that throws or times out is no answer: preserve the legacy account route's last known signed-in metadata, but expose `UNKNOWN_ACCOUNT` through the shared observation. Modern `ClaudeCodeHost.describeModel` requires installed plus signed-in from that observation; unknown cannot authorize a new turn from cached metadata. Only legacy embedding ports without an observation retain the earlier boolean admission contract.
- Do not add a new caller that reads the status in a loop. The cache test in `v2-account.test.ts` pins both lifetimes with `TestClock`.

## Invariants that must not regress

- Only the `claude_code` preset is used. `query()` never carries a custom `systemPrompt`.
- Every tool call passes the gate first, and a failure to decide refuses the call (fail closed).
- `ENV_FLAGS` and the `CLAUDE_CODE_ENTRYPOINT` removal stay in `environment()`. Credentials are never added or removed.
- `settingSources` is `["project"]` (`ClaudeHostOptions.SETTING_SOURCES`): only the project's Claude Code settings load; the owner's `~/.claude` user settings, hooks and plugins do not. `permissionMode` is `default`.
- The Maestro note's runtime section is built from the gate's own lists (`SUBAGENT_TOOLS`, `HOST_REACH`, `BUILT_IN`, `ABSENT`, `UNSERVED` in `src/host/options.ts`). Change a list there, never a copy in `host.ts`.
- Orchestra supplies project `AGENTS.md` and `.claude/AGENTS.md` and global `AGENTS.md` through Context Epoch.
  Native discovery uses `claude-md`. Admit project-local imports before deriving native exclusions from the
  snapshot, since an exclusion also skips that file's imports. Keep updates and compaction recall on Context Epoch.
- Installed hooks settle through `Authorization.after` once per authorized `tool_use_id`. Successful `PostToolUse`
  calls pass `tool_response` as data to Relay Verify; `PostToolUseFailure` preserves before notes. Keep the original
  result available when a hook fails. MCP calls still settle through the runner.
- Mid-session System Context changes reach Claude Code: undelivered `system` history messages join the `UserPromptSubmit` hook text after the baseline. Record their ids only when the hook sent them, never when the prompt was merely handed. The compaction recall carries the baseline plus every update.
- `delivery.ts` uses a Set for membership and a durable aggregate-sequence cursor with out-of-order ID exceptions. The cursor advances only across acknowledged replayable messages; unsent system updates fence it. Compaction may remove the old anchor ID without resetting the cursor. Production passes `historyEntries`; legacy embeddings without sequences retain the old delivered-ID representation. A corrupt cursor fails closed. Acknowledgements must merge the value supplied to `state.update`, not an earlier captured state.
- Hosted performance scripts cover 1k/10k/50k histories and 1/8/40 sessions. `script/benchmark-delivery.ts` emits migration time, p50/p95, RSS and persisted-state bytes; core's `script/benchmark-session-history.ts` measures real SQLite projections and cache decode/cost counters. Do not invent speedups from complexity alone.
- Maestro may call only Claude Code tools mapped in `PERMISSIONS` plus the bookkeeping set `MAESTRO_BOOKKEEPING` (todos, task list, plan mode, shell output); any other built-in is refused in `decide()` before `turn.authorize`. Maestro's conductor limits (`modules/maestro/coordination/src/v2/conductor.ts`) run inside `turn.authorize`, which wraps authorization only, so in Claude mode a call counts once it is authorized and the write budget is measured on the worktree, not on the tool's input.
- Maestro's routing comes from the `<team>` System Context block (`modules/maestro/coordination/src/v2/team-source.ts`), which reaches Claude Code through the same path. The Maestro note in `host/options.ts` points at that list; use stable seat ids and roles in tool-specific guidance, never configurable display names.

## Tests

- Host behaviour: `modules/engine-adapters/claude-code/test/v2-host.test.ts`. It drives the SDK seam with scripted frames, never the binary. The governed-gate test lives there.
- Seats and host parity: `v2-host-seats.test.ts`, `preset-guard.test.ts`, `v2-account.test.ts`.
- Run on GitHub Actions only: `bun run test:ci engine-claude-code <files>` from the repository root. Dispatch the `typecheck` workflow scoped to `@orchestra/engine-claude-code` for type checking.
- A `test:ci` run can print "missing successful Run tests step" after the job succeeds. Read the pass and fail counts in the run log before deciding.

