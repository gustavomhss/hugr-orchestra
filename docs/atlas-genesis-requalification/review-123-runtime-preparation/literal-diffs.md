# Runtime 123 — literal registered source diffs

Mechanical unified diffs of complete immutable public H/C byte captures. This file makes no new semantic judgment, result claim or change to the existing bodies, patches, scope, holds or historical opinions. Source filenames and pins below are copied from the registered ledger metadata; all accepted captured bytes match those Git blob identities.

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38`; C: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.

## R123-D001 — .orchestra/skills/claude-code-maintenance/SKILL.md

H: 5788 bytes; SHA256 `dfdceecf6ba2395d80332762ae9b1bbc09b83b6d9ee69ac1d0c7a68b99d5cb9c`; Git blob `7f3c5b9525fbe1b7bd7a34f60e6f143a8f5505d7`.
C: 10596 bytes; SHA256 `a7aebb3f10dd02e874a56b7aa2801a554472544d45d4fbcb1fcf644f213771ff`; Git blob `766270410e127094393010cd1c68c92f092b46b6`.
Full source files: `captures/blobs/7f3c5b9525fbe1b7bd7a34f60e6f143a8f5505d7.txt`, `captures/blobs/766270410e127094393010cd1c68c92f092b46b6.txt`.
Diff: `diffs/R123-D001.diff`; 10350 bytes; SHA256 `707bee7f547377ba7ab5ea8a58c4b2af19fff93802590e2f03e3726d404af5b4`.

````diff
--- H/.orchestra/skills/claude-code-maintenance/SKILL.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/.orchestra/skills/claude-code-maintenance/SKILL.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -18,16 +18,32 @@
 
 ## Tool serving
 
-- `UNSERVED` in `host.ts` lists the Orchestra tools Claude Code has as built-ins or that belong to Orchestra's own loop. A name there is never served over MCP. Adding a tool to `UNSERVED` removes it from Claude mode; check it is not an Orchestra tool the seat needs first.
+- `UNSERVED` in `src/host/options.ts` lists the Orchestra tools Claude Code has as built-ins or that belong to Orchestra's own loop. A name there is never served over MCP. Adding a tool to `UNSERVED` removes it from Claude mode; check it is not an Orchestra tool the seat needs first, and give it a `BUILT_IN` or `ABSENT` entry and a row in the `maestro-orchestra` playbook's "On Claude Code" table when Orchestra's texts name it (`orchestra-map.test.ts` checks the playbook).
 - `skill` is served as `mcp__orchestra__skill`. Claude Code's built-in `Skill` tool does not know Orchestra's playbooks, so the append says so.
 - Subagent tools (`Agent`, `Task`) are refused whenever Orchestra's `task` is served.
 
 ## Governed-work gate
 
 - In `decide()`, a `maestro_*` tool is refused until its session has loaded `maestro-run-governed` through `mcp__orchestra__skill`. Excluded: `maestro_arsenal_*` and `maestro_workflows`.
-- The loaded flag (`governedLoaded`, keyed by session id) is set only when the skill call returns without an error, in the MCP handler after execution.
-- The check runs before the `callIDs` registration. A refused call never reaches the MCP handler, so registering it first would shift the queue of tool-use IDs for the next call of that name.
-- The flag lives in process memory. A restart resets it, and the model reloads the playbook.
+- The loaded flag (`governed`, a set of session ids) is set only when the skill call returns without an error, in the MCP handler after execution.
+- The set is created inside `make`, so it belongs to one host, never to the process. It must outlive a turn: every turn is a new Claude Code process on the same Orchestra session, and the gate means "this session has loaded the playbook", not "this turn". A compaction does not reopen the gate.
+- The host gets no signal when a session ends, so the set is bounded (`GOVERNED_SESSIONS`, oldest dropped first). A session dropped that way just loads the playbook again: the gate fails closed. Keep this process-owned flag out of durable `turn.state`. State updates are serialized within a turn so independent archive/frame callbacks merge against the latest persisted metadata.
+- The check runs before the call-id registration. A refused call never reaches the MCP handler, so registering it first would leave its id queued for the next call of that name.
+- The flag lives in host memory. A restart resets it, and the model reloads the playbook.
+
+## Pairing MCP requests with tool_use ids
+
+- The MCP request carries no tool_use id. The hook (or `canUseTool`) learns the id into `unclaimed` (oldest first), and the request takes it back through `claim`: the oldest id with the same tool and a hash of the canonical (key-sorted) arguments (`pairKey`), else, when the hook input and the request arguments disagree (a default filled in, a number normalized), the oldest id for the same tool, and only then a synthetic `orchestra_<uuid>` id. Never let a hash miss go straight to the synthetic id: every call would lose its real id.
+- A call the hook allowed can still never reach MCP (denied by another hook or a settings rule, aborted). Its id is dropped when its `tool_result` frame arrives (`release`), so two calls with identical arguments cannot swap ids either. Parallel identical calls where one is denied before the other's request remain a theoretical gap; a denial is deterministic for identical arguments, so it does not occur in practice.
+- The test in `v2-host-gate.test.ts` covers different arguments (the hash), identical ones (the release, driven with `pump`) and a request whose arguments differ from the hook's (the name fallback). The same file pins the host-scoped governed set and the uncached abort. `v2-host.test.ts` is over the godfile cap: add new host tests to the gate file or a new one, not there.
+
+## Permission decisions
+
+- `turn.terminal` disables every tool before permission, including ToolSearch and AskUserQuestion. The SDK receives
+  `tools: []`, no Orchestra MCP server, and both PreToolUse and canUseTool refuse calls. The runner independently
+  refuses built-in authorization and Orchestra execution; a permissive settings rule cannot reopen the final turn.
+
+- `decisions` caches one settled decision per `toolUseID`, so the hook and `canUseTool` do not ask the owner twice. A refusal that came from an abort (`signal.aborted` when the check was cut short) is not cached: the entry is removed and the next ask, including a caller already waiting on it with a live signal, decides afresh. Other defects still cache `UNCHECKED` and fail closed.
 - Renaming the playbook means changing the gate, `maestro.txt` and the playbook's name together. No test links the three: the gate test in `v2-host.test.ts` pins the literal name, and nothing checks `maestro.txt`, so update all three by hand.
 
 ## Account status probe
@@ -42,14 +58,23 @@
 - Only the `claude_code` preset is used. `query()` never carries a custom `systemPrompt`.
 - Every tool call passes the gate first, and a failure to decide refuses the call (fail closed).
 - `ENV_FLAGS` and the `CLAUDE_CODE_ENTRYPOINT` removal stay in `environment()`. Credentials are never added or removed.
-- The owner's own Claude Code settings stay in charge: `settingSources` is `["project"]`, and `permissionMode` is `default`.
-- Mid-session System Context changes reach Claude Code: `system` history messages not yet in `delivered` join the `UserPromptSubmit` hook text after the baseline. Record their ids only when the hook sent them, never when the prompt was merely handed. The compaction recall carries the baseline plus every update.
+- `settingSources` is `["project"]` (`ClaudeHostOptions.SETTING_SOURCES`): only the project's Claude Code settings load; the owner's `~/.claude` user settings, hooks and plugins do not. `permissionMode` is `default`.
+- The Maestro note's runtime section is built from the gate's own lists (`SUBAGENT_TOOLS`, `HOST_REACH`, `BUILT_IN`, `ABSENT`, `UNSERVED` in `src/host/options.ts`). Change a list there, never a copy in `host.ts`.
+- Orchestra supplies project `AGENTS.md` and `.claude/AGENTS.md` and global `AGENTS.md` through Context Epoch.
+  Native discovery uses `claude-md`. Admit project-local imports before deriving native exclusions from the
+  snapshot, since an exclusion also skips that file's imports. Keep updates and compaction recall on Context Epoch.
+- Installed hooks settle through `Authorization.after` once per authorized `tool_use_id`. Successful `PostToolUse`
+  calls pass `tool_response` as data to Relay Verify; `PostToolUseFailure` preserves before notes. Keep the original
+  result available when a hook fails. MCP calls still settle through the runner.
+- Mid-session System Context changes reach Claude Code: undelivered `system` history messages join the `UserPromptSubmit` hook text after the baseline. Record their ids only when the hook sent them, never when the prompt was merely handed. The compaction recall carries the baseline plus every update.
+- `delivery.ts` uses a Set for membership and a durable aggregate-sequence cursor with out-of-order ID exceptions. The cursor advances only across acknowledged replayable messages; unsent system updates fence it. Compaction may remove the old anchor ID without resetting the cursor. Production passes `historyEntries`; legacy embeddings without sequences retain the old delivered-ID representation. A corrupt cursor fails closed. Acknowledgements must merge the value supplied to `state.update`, not an earlier captured state.
+- Hosted performance scripts cover 1k/10k/50k histories and 1/8/40 sessions. `script/benchmark-delivery.ts` emits migration time, p50/p95, RSS and persisted-state bytes; core's `script/benchmark-session-history.ts` measures real SQLite projections and cache decode/cost counters. Do not invent speedups from complexity alone.
 - Maestro may call only Claude Code tools mapped in `PERMISSIONS` plus the bookkeeping set `MAESTRO_BOOKKEEPING` (todos, task list, plan mode, shell output); any other built-in is refused in `decide()` before `turn.authorize`. Maestro's conductor limits (`modules/maestro/coordination/src/v2/conductor.ts`) run inside `turn.authorize`, which wraps authorization only, so in Claude mode a call counts once it is authorized and the write budget is measured on the worktree, not on the tool's input.
-- Maestro's routing comes from the `<team>` System Context block (`modules/maestro/coordination/src/v2/team-source.ts`), which reaches Claude Code through the same path. The Maestro note in `host/options.ts` points at that list; never name seats or display names in the note.
+- Maestro's routing comes from the `<team>` System Context block (`modules/maestro/coordination/src/v2/team-source.ts`), which reaches Claude Code through the same path. The Maestro note in `host/options.ts` points at that list; use stable seat ids and roles in tool-specific guidance, never configurable display names.
 
 ## Tests
 
 - Host behaviour: `modules/engine-adapters/claude-code/test/v2-host.test.ts`. It drives the SDK seam with scripted frames, never the binary. The governed-gate test lives there.
 - Seats and host parity: `v2-host-seats.test.ts`, `preset-guard.test.ts`, `v2-account.test.ts`.
-- Run on GitHub Actions only: `bun run test:ci engine-claude-code <files>` from the repository root. Typecheck with `bun typecheck` in `modules/engine-adapters/claude-code`. Never run tests or typecheck on the Mac.
+- Run on GitHub Actions only: `bun run test:ci engine-claude-code <files>` from the repository root. Dispatch the `typecheck` workflow scoped to `@orchestra/engine-claude-code` for type checking.
 - A `test:ci` run can print "missing successful Run tests step" after the job succeeds. Read the pass and fail counts in the run log before deciding.
````

## R123-D002 — .orchestra/skills/claude-mode-maintenance/SKILL.md

H: 5880 bytes; SHA256 `51cd45d3b4e3bff7e1ac50dd5bd9354efb1e8be616f84837fbbf512cfec19c20`; Git blob `398b0505f2cb06d475eb4fcbf4f90f7b571d8270`.
C: 6327 bytes; SHA256 `f0e3c611b2d5ba188bd6d137117d186c1d7d2288aacaa5afccd06f0502069388`; Git blob `a1b41b4ae1fafdf18c45ef3920419c970027500f`.
Full source files: `captures/blobs/398b0505f2cb06d475eb4fcbf4f90f7b571d8270.txt`, `captures/blobs/a1b41b4ae1fafdf18c45ef3920419c970027500f.txt`.
Diff: `diffs/R123-D002.diff`; 938 bytes; SHA256 `0c879b781d59a38d13cdac088b28d05ce9cd696c4ea66a63cdcbea4ea1a9ea09`.

````diff
--- H/.orchestra/skills/claude-mode-maintenance/SKILL.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/.orchestra/skills/claude-mode-maintenance/SKILL.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -6,6 +6,8 @@
 # Claude mode maintenance and ownership
 
 Design and decisions: `docs/specs/claude-mode/meta-harness.md`. User guide: `docs/guides/claude-mode.md`.
+
+App-side ownership is mapped in [settings-chapters-maintenance](../settings-chapters-maintenance/SKILL.md): the enable action in `packages/app-shell/src/orchestra/claude-mode-entry.ts`, account calls in `packages/app-shell/src/orchestra/chapters/claude-mode-account.ts`, the chapter's account state and refresh in `packages/app-shell/src/orchestra/chapters/claude-mode.tsx`, and the hook in `packages/app-shell/src/orchestra/use-claude-mode.ts`.
 
 Maestro itself (prompt, roster, dispatch, board, playbooks): `maestro-ownership`, `maestro-usage`, `maestro-maintenance`.
 
````

## R123-D003 — .orchestra/skills/effect/SKILL.md

H: 3120 bytes; SHA256 `33bbdf439159c0de331c8543f4f3bb42d4102038348ee330424c1f5e61f6543c`; Git blob `16271c12b0043464ad4f4dea7da7ac61f0d29722`.
C: 3631 bytes; SHA256 `c5c24eedf33279c118df2983d46686525ef8ebca1e8ad777a62000f28055cc32`; Git blob `064b95085baf4abe1c8358b1127b47dc59bec3dc`.
Full source files: `captures/blobs/16271c12b0043464ad4f4dea7da7ac61f0d29722.txt`, `captures/blobs/064b95085baf4abe1c8358b1127b47dc59bec3dc.txt`.
Diff: `diffs/R123-D003.diff`; 2821 bytes; SHA256 `b85a03be2ba481f7dfebbd2a133b94a9870f4221489bad88f71b234eaa988c55`.

````diff
--- H/.orchestra/skills/effect/SKILL.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/.orchestra/skills/effect/SKILL.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,6 +1,6 @@
 ---
 name: effect
-description: Work with Effect v4 / effect-smol TypeScript code in this repo
+description: Use when writing, reviewing or testing Effect v4 / effect-smol TypeScript in this repo, such as services, layers, Schema, `Effect.gen`/`Effect.fn`, HttpApi handlers, `testEffect` and `it.live` tests. Points at the effect-smol source and the repo's house style instead of memory
 ---
 
 # Effect
@@ -11,7 +11,7 @@
 
 Use the current Effect v4 / effect-smol source, not memory or older Effect v2/v3 examples.
 
-1. If `.orchestra/references/effect-smol` is missing, clone `https://github.com/Effect-TS/effect-smol` there. Do this in the project, not in the skill folder.
+1. If `.orchestra/references/effect-smol` is missing (the folder is ignored, so a fresh checkout lacks it), clone `https://github.com/Effect-TS/effect-smol` there. Do this in the project, not in the skill folder. Offline, read nearby repo code and say the reference was unavailable.
 2. Search `.orchestra/references/effect-smol` for exact APIs, examples, tests, and naming patterns before answering or implementing Effect-specific code.
 3. Also inspect existing repo code for local house style before introducing new patterns.
 4. Prefer answers and implementations backed by specific source files or nearby repo examples.
@@ -34,6 +34,6 @@
 - Use `testEffect(...)` from `packages/core/test/lib/effect.ts` for tests that exercise Effect services, layers, runtime context, scoped resources, or platform integrations.
 - Use `it.live(...)` for filesystem, git repositories, HTTP servers, sockets, child processes, locks, real time, and other live platform behavior.
 - When a test cannot run on this platform or host, use `it.effect.skipIf(condition)` or `it.live.skipIf(condition)` so the runner counts it as skipped. Never return early from the body: that reports a pass that checked nothing. Polls carry a deadline, and tests write under a temp home (`ORCHESTRA_TEST_HOME`), never the real one.
-- Run tests from package directories such as `packages/core`; never run package tests from the repo root.
+- Tests run on GitHub Actions, not on this machine: `bun run test:ci <package> <files>` from the repository root, for example `bun run test:ci core test/foo.test.ts`. A local `bun test` stops at `script/test-guard.ts`. Typecheck with `bun typecheck` from the package directory.
 - Prefer explicit test layers over ad hoc managed runtimes. Keep dependency provisioning visible in the test file.
 - Use scoped fixtures and finalizers for resources that must be cleaned up, including temporary directories, flags, databases, fibers, servers, and global state.
````

## R123-D004 — .orchestra/skills/permissions-usage/SKILL.md

H: 3290 bytes; SHA256 `ccb94b5497a29cf944b9c3eacfee9927fee8a22ab17a4e779ad44e9fed092caf`; Git blob `c6b2bffe3c496da0fe2f8c4c161366403710016d`.
C: 3447 bytes; SHA256 `cd169af339b74abb6eaa85c5186180eca1d9c945899cb14c52d4e7eea723ec73`; Git blob `894579ba0ea8166380bdfa11b1e97237c827091e`.
Full source files: `captures/blobs/c6b2bffe3c496da0fe2f8c4c161366403710016d.txt`, `captures/blobs/894579ba0ea8166380bdfa11b1e97237c827091e.txt`.
Diff: `diffs/R123-D004.diff`; 2297 bytes; SHA256 `b9df7f990949d6555ae1e0a11243144e928ffbd243b45a70cbd8d17668fbe465`.

````diff
--- H/.orchestra/skills/permissions-usage/SKILL.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/.orchestra/skills/permissions-usage/SKILL.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,6 +1,6 @@
 ---
 name: permissions-usage
-description: How a permission request is shown and answered in a session, what "Always allow in this project" covers, and how saved permissions are listed and removed in Settings
+description: Use when changing or explaining the permission dock, "Always allow in this project", session auto-accept, or the Saved permissions list in Settings. How a permission request is shown and answered, what Always covers, and how saved permissions are listed and removed. Stop, questions and interruption are in `session-requests-usage`
 ---
 
 # Permissions usage
@@ -10,7 +10,7 @@
 ## What the person sees
 
 - The dock names the asking seat ("Asked by"), the tool and its description, and the exact resources under "Requested".
-- Stop sits in the dock's footer, left of the answers. It calls `session.interrupt` for the session, the same call the composer's Stop row uses. The composer Stop row only shows for a question, since a permission dock already carries one.
+- Stop sits in the dock's footer, left of the answers; what it does to the turn and to other open requests is `session-requests-usage`. The composer Stop row only shows for a question, since a permission dock already carries one.
 - "Always allow in this project" appears only when the request has something to save (`always` is not empty). Its scope line comes from `alwaysScope` in `packages/app-shell/src/pages/session/composer/session-permission-scope.ts`: `*` means every request of the tool, anything else means only those exact resources.
 - Relay hook asks never offer "always", because each one takes a live reply.
 - The composer's permissions button (`data-action="prompt-permissions"`, "Ask" / "Auto-accept") toggles session auto-accept through `usePermission().toggleAutoAccept(sessionID, directory)`, the same state as the `permissions.autoaccept` command (`Mod+Shift+A`) and the Settings, General switch. Turning it on answers pending requests "once". It is client state and saves no rule. In Claude mode it works because the host routes tool permissions through Orchestra's V2 permissions.
````

## R123-D005 — docs/guides/claude-mode.md

H: 2845 bytes; SHA256 `2983000d717fabb224f0bdb11d507289d2afe396abeee967758753e7d00050d3`; Git blob `77e0c8baca27404196d3c1536003321d8ea036df`.
C: 11622 bytes; SHA256 `18a191c652c3c5be38341c29e0f28fbf347225b42d2403fe78983cd196421273`; Git blob `8ba8850e459071fed715bb61f80d36230cb2a241`.
Full source files: `captures/blobs/77e0c8baca27404196d3c1536003321d8ea036df.txt`, `captures/blobs/8ba8850e459071fed715bb61f80d36230cb2a241.txt`.
Diff: `diffs/R123-D005.diff`; 11054 bytes; SHA256 `f15e10ce7148b003ac9ec1d9b98d62aab703365fc4716bdb70a0ca036386a04c`.

````diff
--- H/docs/guides/claude-mode.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/claude-mode.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -3,6 +3,61 @@
 Claude mode runs Orchestra on your Claude subscription. To you it is Orchestra as in any other mode: the same app,
 the same screens and widgets, the same Maestro, seats, board, workflows, permissions and skills. Only the way Orchestra
 reaches the model changes.
+
+## Set up Claude mode
+
+1. **Check the prerequisites.** Have a Claude subscription. Packaged Orchestra uses its deployed Claude Code
+   resources. For the optional terminal route below, install Claude Code separately if you do not already have a
+   `claude` command; follow the [official installation instructions](https://code.claude.com/docs/en/setup#install-claude-code).
+   See the adapter's [executable lookup](../../modules/engine-adapters/claude-code/src/executable.ts#L34-L124)
+   for the deployed-resource and explicit-install rules. Claude mode does not need an API key.
+2. **Sign in to Claude.** Open **Providers**, find **Claude mode**, and choose **Sign in to Claude**. Claude Code opens
+   the browser; the page also offers a fallback link and a field for the sign-in page's code. Alternatively, with the
+   Claude Code CLI installed, run this in a terminal on the machine running Orchestra's server:
+
+   ```sh
+   claude auth login --claudeai
+   ```
+
+   Claude Code owns and stores this login; Orchestra relays the browser URL and pasted code, not the credential.
+3. **Choose the engine.** Once **Claude account** shows **Signed in**, select **Claude Code** under **Maestro engine**.
+   The other choice, **Orchestra**, uses Orchestra's normal engine. These controls are on the
+   [Providers page](../../packages/app-shell/src/orchestra/chapters/claude-mode.tsx#L116-L209), with these
+   [English labels](../../packages/app-shell/src/i18n/orchestra-chapters/providers.ts#L25-L67).
+
+For manual configuration, the current JSON key is `agents.maestro.engine`, with value `"claude-code"` (or `"orchestra"`
+for the normal engine):
+
+```json
+{
+  "agents": {
+    "maestro": { "engine": "claude-code" }
+  }
+}
+```
+
+The global settings writer uses an existing `orchestra.jsonc`, otherwise an existing `orchestra.json`, otherwise creates
+`orchestra.json` in Orchestra's global config directory. See the [config writer](../../packages/core/src/config.ts#L272-L317),
+[file selection](../../packages/core/src/config.ts#L372-L380) and [engine schema](../../packages/core/src/config/agent.ts#L14-L21).
+The [configuration schema](../../packages/core/src/config.ts#L34-L54) uses plural `agents`. Changing the engine does not sign you in.
+
+### Signed-out status and availability
+
+When the account check reports signed out, **Claude account** shows **Not connected** and the **Claude Code** engine
+choice is disabled. Sign in before selecting it. Subscription-backed Anthropic availability is added to the catalog
+only when Maestro uses `claude-code`, the provider is enabled and the account is signed in; signing out does not provide
+subscription-backed models. See the [availability rules](../../modules/engine-adapters/claude-code/src/v2/catalog.ts#L13-L54).
+
+Account checks have a **30-second cache**. After a terminal login, a subsequent check can still return the cached
+signed-out result until that cache expires; expiry alone does not schedule a refresh. A successful signed-in status is
+remembered for **10 minutes**. If a later probe fails or times out, the last known signed-in status is kept rather than
+treated as a sign-out; without one, the service returns signed out. A sign-in started through Orchestra clears both
+caches when its CLI process ends, whatever the outcome. These are status-cache lifetimes, **not session expiry or a
+general error timeout**. See the [account service](../../modules/engine-adapters/claude-code/src/v2/account.ts#L13-L84)
+and [subscription login command](../../modules/engine-adapters/claude-code/src/v2/login.ts#L8-L32).
+
+If the page instead says **Could not check the Claude sign-in. This is not a sign-out.**, use **Try again**. That message
+means the page's status request failed, not that your Claude session expired.
 
 ## Why Claude mode exists
 
@@ -25,11 +80,14 @@
   Session, which you open from the task row and follow live. A seat on a Claude model runs on Claude Code too; a seat
   on another provider's model runs as it would in normal mode.
 - **Seats.** Each seat works by its own Orchestra prompt and skills, under its own permissions.
-- **Permissions.** Every tool call is checked against Orchestra's permission rules before it runs.
+- **Permissions.** Every tool call is checked against Orchestra's permission rules before it runs. If the active
+  ToolSafety profile requires approval for an action, Orchestra waits for your reply before Claude Code can run it.
 - **Workflows, reviews and the board.** Governed workflows, review requests, Atlas and the board use Orchestra's own
   tools, exactly as in normal mode.
 - **Project context.** The project's context and the active workflow's instructions reach the model with your message.
-  They are sent again only when they change, and after the conversation is compacted.
+  Orchestra supplies global `AGENTS.md`, project `AGENTS.md` and `.claude/AGENTS.md`, configured instruction files
+  and their project-local imports. Claude Code loads `CLAUDE.md` and its rules. An explicit import of a path already
+  supplied by Orchestra uses the same copy. Orchestra sends context updates and restores them after compaction.
 
 ## What Claude Code requires
 
@@ -37,12 +95,52 @@
 
 - Claude Code's built-in tools do the reading, editing and shell work; Orchestra's own tools, such as the board, the
   task tool and the skill tool, are offered to it beside them.
-- Claude Code's own subagent tool is not used. Seats are always Orchestra Sessions.
+- Built-in reading, editing and shell work still pass Orchestra's authorization gate. Orchestra-specific tools are served
+  as `mcp__orchestra__*`, with their permissions settled by Orchestra's runner; selecting Claude Code is not permission
+  bypass. See the [host's tool gate](../../modules/engine-adapters/claude-code/src/v2/host.ts#L152-L224).
+- For the backend seat, an authorized Bash command can use `$BACKEND_TOOLKIT_BIN/<engine>` to acquire and run a pinned
+  toolkit engine. Orchestra prepares the named engine and its dependencies, then supplies the command's toolkit
+  environment while retaining its current sandbox restrictions. If preparation returns a blocker, Bash does not run.
+  Claude Code still executes the shell command. See [Toolkit](tools.md#toolkit) for readiness and retry behavior.
+- When the agent reaches its provider-turn limit, its final turn can only return a response. Built-in tools, questions,
+  tool discovery and Orchestra tools are all disabled for that turn, even when their usual permissions allow them.
+- Built-in file tools and Glob/Grep search roots use the physical Location for permission checks. An absolute path
+  outside it requires `external_directory` approval and permission for the read, edit or search. Relative paths
+  that leave the Location and internal aliases that point outside are refused. Internal aliases use the target's
+  permissions and safety restrictions. Claude Code still receives the original arguments. These checks do not
+  guarantee safety against another process replacing a symlink between approval and the filesystem operation.
+- Installed Orchestra hooks run around authorized Claude Code tool calls. After a successful call, a Relay Verify
+  check can read the tool response as JSON using `"$RELAY_HOOK_RESULT"`. Orchestra provides up to 16 KiB after checking
+  the response for credential-like data. Hook notes appear alongside the original result. Claude Code's own subagent
+  tool is not used. Seats run as Orchestra Sessions.
 
 ## Known limits
 
+- A process may replace a symlink between permission checking and Claude Code's filesystem operation.
+
+- Your own Claude Code settings in `~/.claude` (user settings, hooks and plugins) do not apply in Claude mode. Only
+  the project's Claude Code settings load.
+- Lean shortens only the results of Orchestra's own tools, not what Claude Code's built-in tools return.
+- Claude Code runs its shell commands itself, so they do not use Orchestra's process runner or its agent terminal.
+- Claude Code compacts the conversation itself. Orchestra's open todos come back right after a compaction.
 - Claude Code's tool calls show with Orchestra's usual widgets (shell, read, edit, todos, task, ...).
 - If Anthropic bills a turn as extra usage or refuses it, the app shows the provider's message. You can enable extra
   usage, use an API key, or pick another provider.
 
 Design and decisions: `docs/specs/claude-mode/meta-harness.md`.
+
+## Context, attachments and background work
+
+Claude mode forwards updated projected system context and supported attachments, including typed document and image tool results. Unsupported or unresolved media returns an error rather than a successful empty result. Engine compaction archives retain their identity so an owned archive is not replayed as fresh user input.
+
+All tracked background completions are delivered before query handoff. Interrupted work receives a pending notice, and input already handed to the engine stays settled even if notification cleanup fails; the failure remains visible.
+
+The delivery record advances through the Session's stored message sequence. Inputs consumed out of order remain individually acknowledged until that sequence catches up, so a long conversation does not retain an ever-growing list of every delivered ID. System updates are acknowledged only after the prompt hook sends them. Compaction and concurrent archive updates preserve these acknowledgements.
+
+The runner retains decoded histories within a 32 MiB estimated payload budget and a maximum of 64 Sessions. A large history is still loaded when needed; one history larger than that budget is not retained between turns. The mutable final row is refreshed on every load. The estimate controls cache retention, rather than claiming to measure the process's total memory.
+
+## Interrupted executions
+
+After an application crash, a Session resumes automatically only when its stored evidence shows it had not dispatched work, or had already settled a turn and was waiting to continue. An interrupted provider request or tool with no conclusive result places the Session on hold. New prompts remain admitted while the hold is reviewed.
+
+The recovery view shows the attempt and known tool outcomes. Reviewing it can stop the old execution or request one summary with all tools disabled. The review keeps an outcome marked unknown when it cannot be verified, and neither choice repeats the interrupted tools or consumes queued prompts. A later explicit prompt can start new work with the review in the conversation.
````

## R123-D006 — docs/guides/config-errors.md

H: 942 bytes; SHA256 `8051b0ad4d4d638d808a04d00b82193fe455cc6cb409e4fff1bcc8c59e4e4d60`; Git blob `bf6413cf2175b7804616709506aec44b5e1f5c31`.
C: 1165 bytes; SHA256 `913dc95d37032d1bc96994404dac1a1d727191f0abea86153f6411bbecba05b8`; Git blob `f8208acfdfba01b8fce1ec35af119b3c45a8e5d3`.
Full source files: `captures/blobs/bf6413cf2175b7804616709506aec44b5e1f5c31.txt`, `captures/blobs/f8208acfdfba01b8fce1ec35af119b3c45a8e5d3.txt`.
Diff: `diffs/R123-D006.diff`; 532 bytes; SHA256 `af90f590f107fb546734d1ae2003c3acd0c4f11985819e8ed3c6d528d3b9ef0c`.

````diff
--- H/docs/guides/config-errors.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/config-errors.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -18,3 +18,5 @@
 3. Start again. If you want to run without the file for now, rename or move it.
 
 An unknown extra key is not an error; it is ignored.
+
+When Orchestra next reads global settings, it detects external edits even if your editor preserves the file size and modification time. If both global files exist, `orchestra.jsonc` takes precedence over `orchestra.json`.
````

## R123-D007 — docs/guides/credentials.md

H: 4001 bytes; SHA256 `a0c4d1888c597f5f4ab95a36c64f4d4f897f1a6fbdcb232263c382763d2e2c2d`; Git blob `9e6c450c0a51ac92c9adc5852db920b575f2150a`.
C: 5650 bytes; SHA256 `29649bbb6a78a0fe951be41487f6b351d990ef858f59258d32065c89b2df7f3d`; Git blob `0ee11a1e4eb7d3b9de285bf54e2531b9357c4a50`.
Full source files: `captures/blobs/9e6c450c0a51ac92c9adc5852db920b575f2150a.txt`, `captures/blobs/0ee11a1e4eb7d3b9de285bf54e2531b9357c4a50.txt`.
Diff: `diffs/R123-D007.diff`; 2765 bytes; SHA256 `1db4fea0a68252e3bd91a3750122449c5c6f718de46c6698a688efd1e3510e89`.

````diff
--- H/docs/guides/credentials.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/credentials.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -19,6 +19,23 @@
 The desktop app's own live key is protected separately by Electron's safeStorage and is not covered here; see
 [Live meetings](live-meetings.md).
 
+## Daemon service password
+
+`orchestra service password` reads or initializes the local daemon password. Concurrent initializers publish
+one complete, owner-readable credential; later initializers read that winner. An unreadable or empty file is
+reported as an error instead of being replaced. `orchestra service password <value>` is the explicit rotation
+operation: it stops the authenticated daemon, confirms that its process exited, writes a private temporary file
+and replaces the password whole. A failed health check or an unconfirmed stop retains both the password and
+the registration and reports an error. Existing clients need the new password after rotation.
+
+Listeners that use this saved password retain a private process lease from startup through shutdown. Rotation
+and credential acquisition use the same lock between processes, so a new listener waits for a rotation in
+progress and then reads its result. This operating-system lock remains held if its owner pauses; process
+exit releases it without deleting the lock file. A startup can cancel its wait and reports
+`password-lock-unavailable` if it cannot acquire the lock within 30 seconds. Unregistered listeners, including a server launched for a specific port,
+must be stopped before rotation; `password-listener-active` reports that they are still using the credential.
+Listeners with their own per-launch `ORCHESTRA_SERVER_PASSWORD` do not use the saved credential or its lease.
+
 ## Upgrading from a version that stored plaintext
 
 Earlier versions stored these secrets in plaintext. On the first start after upgrading, Orchestra reads every plaintext
@@ -33,6 +50,9 @@
 not answer it within 10 seconds, Orchestra falls back to the key file for that run. Your stored credentials are skipped,
 not lost. `mcp-auth.json` is left in place: MCP servers show as logged out and new MCP logins fail rather than
 overwrite it. Restart Orchestra and allow the prompt to get everything back.
+
+An unsigned macOS build cannot remember that permission. If `credential.key` is already in the data directory, that
+build uses the file and does not ask. A signed build still uses the Keychain.
 
 If `mcp-auth.json` is damaged (it cannot be parsed, or its contents have the wrong shape), Orchestra moves it aside to `mcp-auth.json.corrupt-<timestamp>`,
 logs where it went, and starts with no MCP logins. The original file is kept for inspection; MCP servers need a new
````

## R123-D008 — docs/guides/database-backups.md

H: 1645 bytes; SHA256 `a1e33b9ab1fd151fb706b7d3d8f6d9e830b065491f91d568981249e992d1f629`; Git blob `a661c599a3519440fd8d990bf1d48d21d3885467`.
C: 2808 bytes; SHA256 `bd9877bd4f1ab97c58a83ed8a9713895ba7d53d89a4720468a94225cb5905297`; Git blob `b1d2bcab6c09dad8fda9126db6eb721a0493fd85`.
Full source files: `captures/blobs/a661c599a3519440fd8d990bf1d48d21d3885467.txt`, `captures/blobs/b1d2bcab6c09dad8fda9126db6eb721a0493fd85.txt`.
Diff: `diffs/R123-D008.diff`; 3511 bytes; SHA256 `797b72024f28709a189e8abfae11d386b7ddca9eab75c8ba3e7495a5b292e36b`.

````diff
--- H/docs/guides/database-backups.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/database-backups.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -13,22 +13,27 @@
 When a new version opens a database that still has pending migrations, it first writes a consistent copy next to the database with SQLite `VACUUM INTO`:
 
 ```
-<database>.backup-<last-applied-migration>-<unix-ms>
+<database>.backup-<attempt-uuid>
 ```
 
-`legacy` replaces the migration id when the database predates the migration journal.
+The entire migration batch and journal conversion run in one transaction. A failed batch rolls back, and each retry captures the latest live data again.
 
-- The three newest backups are kept and older ones are deleted.
+- Backups already present when this safety protocol first runs are retained. The protocol also keeps three recent attempts and the current recovery point; references to the same file count once. Failed attempts cannot prune the original backups.
+- A sidecar `<database>.migration-backups.json` and private `<database>.migration-work` directory track publication and cleanup across process crashes. Keep them with the database; do not edit them or place files in the private directory.
+- On ordinary opens, Orchestra checks backup filenames, file types and sizes. It verifies their contents before a migration or interrupted backup recovery.
+- Publication refuses to overwrite an existing file. A damaged sidecar, unexpected private file or failed cleanup stops migration so existing data and recovery points remain available.
 - If the backup cannot be written (full disk, read-only folder), the migration does not run and nothing is changed. Free space and start the app again.
 - An in-memory database is never backed up.
 
 ## A database from a newer version
 
-If the database has migrations this build does not know, Orchestra refuses to open it with "This database was created by a newer Orchestra version… Update the app before opening it." This protects data written by a newer release from being read with the wrong schema. Update the app; do not downgrade over a newer database.
+If the database has migrations this build does not know, Orchestra refuses to open it with "This database was created by a newer Orchestra version… Update the app before opening it." Both the current and older Drizzle journals are checked completely before any migration or backup starts. This protects data written by a newer release from being read with the wrong schema. Update the app; do not downgrade over a newer database.
 
 ## Restore a backup
 
 1. Quit Orchestra (desktop app and any `orchestra` CLI or server).
-2. Move the current database aside together with its `-wal` and `-shm` files, if present.
-3. Copy the chosen `<database>.backup-…` file to the database path.
-4. Start the version of Orchestra that matches the backup, or a newer one. A newer one migrates it again and takes a fresh backup first.
+2. Run `orchestra db verify-backup "orchestra.db.backup-<attempt-uuid>"` with the chosen backup's filename. If verification fails, leave the database in place and choose a verified copy.
+3. Move the current database aside together with its `-wal` and `-shm` files, if present.
+4. Copy the verified backup file to the database path.
+5. Keep the backup itself and its safety sidecar/private directory intact.
+6. Start the version of Orchestra that matches the backup, or a newer one. A newer one migrates it again and takes a fresh backup first.
````

## R123-D009 — docs/guides/hooks.md

H: 3642 bytes; SHA256 `ab5441649fc1ac2d4d173b2c71f7552e65d250ca40e4aa62f8a33fddd8d9e69d`; Git blob `175b3030591420b8321395c414f935d96ca9689e`.
C: 6203 bytes; SHA256 `68b48d0e66ac387a82da47908b22b3c85fdc0f1e389ab4683a714c0beaf1de1d`; Git blob `2ba545007b9985fe8fa6631c2e1238ce4ee075c3`.
Full source files: `captures/blobs/175b3030591420b8321395c414f935d96ca9689e.txt`, `captures/blobs/2ba545007b9985fe8fa6631c2e1238ce4ee075c3.txt`.
Diff: `diffs/R123-D009.diff`; 6705 bytes; SHA256 `3f355f9aa9a78dd9cd94cc513b8cf14f5616cfe55ce6b5e799423fa660885161`.

````diff
--- H/docs/guides/hooks.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/hooks.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -9,7 +9,7 @@
 - **Hooks**: your library, with one row per hook.
 - **Activity**: one row per action a hook took in this project, with filters by hook and result. Shell command and prompt text is not stored, so those rows say so.
 
-A hook applies to every agent session in the project and its other checkouts. In a folder that is not a git repository, installed hooks apply to every such folder, and the page warns you.
+A hook is installed for the project and its other checkouts. Its conditions decide which events it affects. Creating or installing a hook requires a git repository with its own project identity; folders outside one share the global project and cannot create new hooks.
 
 ## Draft, publish, install
 
@@ -25,36 +25,46 @@
 
 ## Your first hook
 
+You can ask Maestro to draft a rule in chat, for example: “Draft a hook that reminds the agent to check the generator source before editing `src/generated/**`.” Maestro sends the proposal to `archie`, which saves a new inactive draft and returns its ID. Open it in **Hooks**, review the trigger, conditions and message, and use **Test** with both matching and non-matching examples. Publish and install it when the rule behaves as intended.
+
+Drafting uses the same native graph compiler as the editor. It does not execute a check command, change an existing hook, publish or install anything. A saved draft confirms that its graph is valid; it does not confirm that its check passed or that the project is protected. If drafting fails, Maestro reports the reason instead of a saved ID.
+
+To create a hook directly in the editor:
+
 1. Open **Hooks** and choose **New hook**.
 2. Pick **Protect generated files**. It refuses edits, overwrites and shell commands under `src/generated/**` and tells the agent how to regenerate.
-3. Under **If**, change the path to a folder you want to protect. Under **Then**, open **Block** and edit the message the agent will read.
-4. Choose **Test**. The dialog runs sample calls so you can see what the hook would answer.
-5. Choose **Publish and install**.
+3. In **Canvas**, open the path condition and change it to a folder you want to protect. Update the command condition as well so its shell pattern protects the same folder. Open **Block** and edit the message the agent will read.
+4. Choose **Test**. Enter a sample call to see the simulated result, the path through the conditions and the configured messages of the actions reached. Editing the sample or graph clears that result. This test does not run commands, request approval or record live activity.
+5. Choose **Publish**, then turn on **Installed in this project**.
 6. Ask an agent to edit a file in that folder. The attempt is refused, and **Activity** shows a row for it.
 
 ## Reading a hook
 
-The editor shows a hook as one rule in **List**, top to bottom:
+The editor first opens in **Canvas**, showing the real event, conditions, actions and connections. Double-click a node, or select it and press **Enter**, to edit it. The **List** view reads a compatible hook as one rule, top to bottom:
 
 - **When**: the event the hook watches, such as Before edit file or Before shell command. Block and Ask need a Before event.
 - **If**: the conditions. With none, the hook answers every time. Lines in one case must all match (**And**). **Or another case** adds a second case that is tried when the first does not match.
 - **Then**: the actions, in order. Block and Require repair end the rule, so they always come last.
 
-**Canvas** draws the same rule as nodes and wires. A hook drawn on the canvas with other branches does not read as one rule; the list then says so and sends you to the canvas.
+Both views edit the same graph. A hook with other branches does not read as one rule; the list then says so and sends you to the canvas. Hooks remember their view independently from Workflows. **Editor** and **Activity** remain separate: publishing creates a version. Handling real events requires an enabled installation and a published document. Removing publication retains the installation but stops it from responding to events.
+
+Conditions in List show the same names as their canvas nodes. Cases are separated visually, with And inside a case and Or between cases. The canvas uses solid colored glyphs, neutral curves and midpoint arrows to keep the real branching structure readable.
+
+The canvas opens at a readable scale. For a large graph, it starts at the event; choose **Fit** to see the whole hook. Loading activity or installation details keeps your chosen zoom and position.
 
 ## Templates
 
-| Template | What it does |
-| --- | --- |
-| Protect generated files | Blocks edits and shell commands under a generated path |
-| Ask before risky commands | Pauses push and recursive-delete commands until a human approves |
-| Check at session stop | Runs a check when an agent stops and records whether it passed. It cannot send the agent back |
-| Remind on every edit | Adds a short note to the result of each edit |
+| Template                  | What it does                                                                                  |
+| ------------------------- | --------------------------------------------------------------------------------------------- |
+| Protect generated files   | Blocks edits and shell commands under a generated path                                        |
+| Ask before risky commands | Pauses push and recursive-delete commands until a human approves                              |
+| Check at session stop     | Runs a check when an agent stops and records whether it passed. It cannot send the agent back |
+| Remind on every edit      | Adds a short note to the result of each edit                                                  |
 
 **Check at session stop** starts with `bun typecheck` as its check. Change it to your project's own command. A stop hook only records. To keep an agent from finishing while checks fail, use a workflow.
 
 ## Limits
 
-- Scope is the whole project. You cannot limit a hook to one agent or one path.
-- Hooks cannot be imported yet. The workflow import refuses a hook file. Create hooks from the Hooks page.
+- Install scope is the whole project. Conditions can limit matching events to a path, tool, command or event; they do not install a separate rule for one agent.
+- Hooks cannot be imported yet. The workflow import refuses a hook file. Create hooks from the Hooks page or request a draft through Maestro.
 - If the hooks file is damaged, the page offers **Back up and reset**.
````

## R123-D010 — docs/guides/limits.md

H: 1311 bytes; SHA256 `7998213c6a71b1820b8c129adf1d2d3a29533481840651ac3dcf60ac81a2768b`; Git blob `1d3249ed885223d71292a90c8b50f3893302f95d`.
C: 1540 bytes; SHA256 `e5a0c57ed9a15f964f7e2be1126c82c61a466c6e8f8836b528c9701411c03c3e`; Git blob `b1b1704a666eb8021f5bdbcd52bd8de859ca2941`.
Full source files: `captures/blobs/1d3249ed885223d71292a90c8b50f3893302f95d.txt`, `captures/blobs/b1b1704a666eb8021f5bdbcd52bd8de859ca2941.txt`.
Diff: `diffs/R123-D010.diff`; 604 bytes; SHA256 `439ffa1223bed6d8e66e0ce0cea502e0846ab7e374f1f6de22279931df4eaf4f`.

````diff
--- H/docs/guides/limits.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/limits.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -16,3 +16,4 @@
 | Atlas | Activity shows code rows; agent events are not served to it yet. |
 | Meetings | Overlay hiding from screen sharing checked with Google Meet in Chrome only. |
 | MCP Dock | The Linux desktop needs Docker. |
+| Server requests | The server refuses a request body over 16 MiB with 413. Prompt, command and board attachment requests, which carry files, allow 64 MiB. The file viewer reads files up to 25 MiB; a larger file is not served. |
````

## R123-D011 — docs/guides/mcp-and-cli-failures.md

H: 2327 bytes; SHA256 `3885d0e228aac5aed2edce494117848e0264bfd97e3ab2fdbe5195ae86c942d3`; Git blob `c918be0376df020b50a94ba12f2e47e2504737bf`.
C: 5893 bytes; SHA256 `18a47986c0ae790955ca6c34a5ebd37ad9b4a69f6ec1e058a9e9ce503d532591`; Git blob `7a04cd73d768e34dae7737fbf1540c6ffdc81bdb`.
Full source files: `captures/blobs/c918be0376df020b50a94ba12f2e47e2504737bf.txt`, `captures/blobs/7a04cd73d768e34dae7737fbf1540c6ffdc81bdb.txt`.
Diff: `diffs/R123-D011.diff`; 5751 bytes; SHA256 `3a170e030fb625b7cc307e1c84befca31ba039cc1d60de568caec7a1f4a10fe6`.

````diff
--- H/docs/guides/mcp-and-cli-failures.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/mcp-and-cli-failures.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -6,11 +6,35 @@
 - **A local server that exits or crashes** is `failed` with `Connection closed` (or the connect error), followed by `Last stderr lines:` and the last 20 lines it wrote. Use them to find why it stopped.
 - **`orchestra mcp logout <server>`** removes the stored OAuth credentials, disconnects the server and sets its status to `needs_auth`. Run `orchestra mcp auth <server>` to sign in again. Servers without OAuth are not changed.
 
+## MCP slash-command preflight
+
+Model execution preflight can inspect slash-command metadata once its MCP server is connected. Before the server connects, `/api/model/execution` returns HTTP 400 for its commands. If a listing fails and preflight cannot confirm the command, the endpoint returns HTTP 503. Cancelling the check cancels the pending MCP prompt-list request.
+
+## OAuth authority changes
+
+Each remote server's stored login is bound to its resource URL and the authorization server discovered during sign-in. Older logins without that binding, or a changed authorization server, show `needs_auth`. Authenticate that server again; other servers keep their logins.
+
+Starting a new sign-in disconnects the server and clears its previous credentials. Cancelling or failing that attempt leaves it needing authentication. An earlier browser callback cannot overwrite a newer sign-in.
+
+A configured `oauth.client_id` is also bound to its authorization server. To change that ID or server, run `orchestra mcp logout <server>` and then authenticate again. Editing project config or merely starting another sign-in does not approve the change. The configured client secret stays in config and is not copied into the stored login file.
+
+## MCP tool identity failures
+
+A server can stay connected while some tools cannot be registered. Its accepted tools and resources remain available; refused tools are omitted from the catalog. Orchestra reports a bounded `MCP tool registration refused` warning with the server and refused count.
+
+MCP identities use a private random key stored as a sealed `mcp-tool-identity.key` in Orchestra's data directory. This key is independent of OAuth tokens and is encrypted using the existing credential key. An empty, corrupt, linked or unreadable identity file is refused and left untouched. Restore the matching identity file and credential key rather than replacing a damaged record with guessed contents.
+
+If the identity file is lost, a fresh key produces new tool identifiers and existing exact approvals no longer match. Back up and restore it with the matching credential keychain entry or credential key file. On systems using the credential-file fallback, that existing fallback remains the protection boundary. Windows inherits the data directory's existing ACL; POSIX mode bits are not a new Windows ACL guarantee.
+
+## Overlapping MCP tool names
+
+Different MCP server/tool pairs use separate opaque identifiers even when their display labels or sanitized names coincide. Execution and approvals use the captured authority and effective identifier; a legacy alias cannot choose another server's tool. Configuration changes that change authority require a newly authorized identity rather than transferring an old approval.
+
 ## OAuth callback port
 
 The browser sign-in for a remote server returns to `http://127.0.0.1:19876/mcp/oauth/callback`. If another program holds the port, starting the sign-in fails at once with `OAuth callback port <port> is already in use`. Close the program, or set `oauth.callback_port` (or `oauth.redirect_uri`) in the server's MCP config.
 
-The ChatGPT browser sign-in uses port 1455 and fails with a clear message when it is taken. Closing the connect dialog, or going back from it, cancels the sign-in and releases the port.
+The ChatGPT browser sign-in uses port 1455 and fails with a clear message when it is taken. An unrelated or malformed callback does not consume the pending login. Listener cleanup remains bounded even if another local request is incomplete. Closing the connect dialog, or going back from it, cancels the sign-in and releases the port.
 
 ## CLI
 
@@ -19,4 +43,9 @@
 - `orchestra api` prints the response body, then exits non-zero when the status is not 2xx.
 - `orchestra run --continue` with no earlier session in the directory prints `No earlier session to continue in <dir>; started a new session.` to stderr, then runs the prompt in a new session. Pass `--session <id>` to require an existing one.
 - A headless `orchestra run` that needs a permission cannot ask anyone. It prints `auto-rejecting. Pass --auto to allow it.` to stderr, rejects the request, and exits non-zero even when the agent finishes. Pass `--auto` to allow it. With `--format json` the warning is not printed; only the exit code reports it.
+- If the CLI temporarily cannot read a subagent's Session ancestry, it retries that read while the turn remains active. A failed read does not permanently hide the subagent's permission requests or classify them as belonging to another Session.
 - `orchestra mcp add`, `mcp auth`, `mcp logout` and `agent create` print a one-line error and exit non-zero instead of a stack dump.
+
+## Removing an archive installation
+
+`orchestra uninstall` recognizes the versioned prefix created by the archive installer and removes only its owned launcher, current link and selected payload. Other installed versions remain. Dry-run and data/config retention flags still apply. A standalone executable or an unproven npm layout is refused with instructions rather than targeting another installation.
````

## R123-D012 — docs/guides/mcp-project-trust.md

H: 3852 bytes; SHA256 `712b0e470369f8a261b91d2ae96991fee0dfdcfca221fd66f2ff79aa2a58a9e1`; Git blob `da47586309cc0c24ca4b7427b358c3706b648a46`.
C: 4770 bytes; SHA256 `2833f42458c17b597a5259bc49100d5e8db78ce59b353b5a82c1a5511d743fdd`; Git blob `8e305e7ea20608575bf0f8db32124882cafc14cd`.
Full source files: `captures/blobs/da47586309cc0c24ca4b7427b358c3706b648a46.txt`, `captures/blobs/8e305e7ea20608575bf0f8db32124882cafc14cd.txt`.
Diff: `diffs/R123-D012.diff`; 2149 bytes; SHA256 `384eecfca5fa84dcbb7bcb44aa99b47bce13c3e6d6730716f344c269551b9d68`.

````diff
--- H/docs/guides/mcp-project-trust.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/mcp-project-trust.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,4 @@
-# Project trust: MCP servers, plugins, formatters and LSP
+# Project trust: configuration and executable integrations
 
 A project can declare code to run in its own config (`orchestra.json`, `orchestra.jsonc`, or the same files under `.orchestra/`). A cloned repository could use that to run anything on your machine. So none of the following run until you approve the project:
 
@@ -9,7 +9,9 @@
 
 When the project is not approved, the project's formatter and LSP settings are ignored as a whole (the built-in defaults and your own config still apply), and a warning in the log says so.
 
-Remote MCP servers (a URL), and anything declared in your own global config, are not affected.
+Project provider overrides and agent model, engine, request, permissions and selection settings also require trust. Agent selection includes the default agent, visibility, mode and disabling an agent; this applies to JSON and discovered agent Markdown files. Revoking trust removes those overrides when configuration reloads.
+
+Remote MCP servers (a URL), and anything declared in your own global config, are not affected by these executable-integration restrictions.
 
 Trust only folders you wrote or reviewed. Do not approve a project just to make a banner go away.
 
@@ -58,3 +60,9 @@
 ```
 
 Only the global config counts. A `trusted_projects` entry in a project's own config is ignored, so a repository cannot approve itself.
+
+## Saved MCP settings
+
+Adding or updating a server preserves its OAuth choice, including explicit `false`, client details, scopes, callback settings and startup/request timeouts when the project is opened again. Legacy numeric timeouts still mean a request timeout in milliseconds. Saving both timeouts writes an object with `startup` and `request` fields.
+
+Switching between local and remote transport removes fields exclusive to the previous transport. Fields you did not edit, including environment references and comments, remain in place.
````

## R123-D013 — docs/guides/models.md

H: 3319 bytes; SHA256 `5821a5ac3a5cc3090224989a2b94e32d80b55f4dbc6f3b296272b63e32c8d399`; Git blob `1acc49061d975b65c05cb2c194cd612b802914d8`.
C: 12566 bytes; SHA256 `afd3b01540c2b2ebd008add2020a7c017e64e3d50a25efbc68ffa31b904f0f57`; Git blob `be32535597ffcf789cb9de3e113aab43eded330f`.
Full source files: `captures/blobs/1acc49061d975b65c05cb2c194cd612b802914d8.txt`, `captures/blobs/be32535597ffcf789cb9de3e113aab43eded330f.txt`.
Diff: `diffs/R123-D013.diff`; 9962 bytes; SHA256 `65fbaf565f19715666929dea6c59de35a5ab2ca570235600bc63becddd7293e1`.

````diff
--- H/docs/guides/models.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/models.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,6 +1,14 @@
 # Models and engines
 
 Which model providers Orchestra can use and how they are routed, plus Claude mode, which runs Orchestra on Claude Code with your Claude subscription. Read this when choosing or connecting a model.
+
+## Concurrent requests
+
+Orchestra admits up to eight native provider requests at once for the same endpoint and credential. Additional requests
+wait in order, with a bounded queue; cancelling a Session releases its waiting or active request slot. Other credentials
+can continue independently. Claude Code has a separate eight-turn allowance for its signed-in engine account.
+If a provider asks Orchestra to wait before retrying, Orchestra respects that full delay. A full waiting queue is reported
+as an admission error, without sending another request to the provider.
 
 ## Providers
 
@@ -14,6 +22,99 @@
 | Bedrock Converse | Not yet (implemented in the model layer) |
 | Gemini | Not yet (implemented in the model layer) |
 | OpenAI Chat | Not yet (implemented in the model layer) |
+
+## Project provider configuration
+
+Provider settings from your global config, including custom providers, keep their full behavior. A project must be [trusted](mcp-project-trust.md) before its configuration can change provider destinations, credential environment variables, request headers or bodies, variants, execution limits, capabilities, enabled models or the default model.
+
+Before approval, project provider declarations may change only provider/model names, model families and costs. A project cannot approve itself through its own `trusted_projects` setting. Review its provider configuration before trusting it; approved settings are applied when the catalog is loaded again.
+
+## Native model variants
+
+The app and TUI check whether a model can run in the current Session before sending a prompt or known command. The check includes the selected agent, workspace and exact variant. Provider connection and agent settings changes refresh the check. A model can appear in the catalog while being unavailable in that context. Loading or a failed check keeps the draft unsent.
+
+In the Desktop Chat, Shell mode runs a command in the Session directory and records its output. You can run a Shell command before connecting a model provider.
+
+After the TUI reconnects or a Session moves to another checkout, send a draft once the TUI refreshes that Session’s metadata. If you try to send during the refresh, your draft stays in the composer.
+
+An explicit choice stays selected when it becomes unavailable or disappears from the catalog. Choose another available model or retry the check. Leaving the variant unset inherits the configured variant; choosing the default explicitly does not inherit a prior override. Automatic model selection waits for a successful execution check.
+
+In the TUI, “Model default” clears the variant override. A variant named `default` is a separate choice and keeps that exact name, including when it later disappears from the catalog.
+
+Older TUI preferences used the same stored `default` value for both choices. When the execution check returns model metadata for the selected checkout, Orchestra records a separate intent. It records the literal variant if that model has a variant named `default` and “Model default” otherwise. The recorded intent survives later catalog changes and reloads. Other explicit variant names, including an empty string, keep their exact values.
+
+Queued prompts are checked when they are admitted. In the app, an existing Session prompt whose admission acknowledgement was lost can reconcile the same retained request from its live composer, even if a later model check fails. Editing its text or raw selection creates a fresh action. This does not extend retry identity across a composer remount or reload. The TUI currently uses English interface messages.
+
+For Orchestra's native engine, put sampling and token options in `generation`. The model's base options remain in `api.settings.generation`; a selected variant overrides only the fields it supplies. Zero is a valid override, and a variant's `stop` array replaces the base array. In this example, replace `MODEL_ID` with your connected model's ID:
+
+```json
+{
+  "providers": {
+    "openai": {
+      "models": {
+        "MODEL_ID": {
+          "api": {
+            "type": "aisdk",
+            "package": "@ai-sdk/openai",
+            "settings": { "generation": { "temperature": 0.7, "maxTokens": 1024 } }
+          },
+          "variants": [{ "id": "precise", "generation": { "temperature": 0 } }]
+        }
+      }
+    }
+  }
+}
+```
+
+The canonical generation fields are `maxTokens`, `temperature`, `topP`, `topK`, `frequencyPenalty`, `presencePenalty`, `seed` and `stop`. Each protocol supports its own subset. Use `providerOptions` for protocol-specific settings, such as Anthropic thinking:
+
+```json
+{
+  "providers": {
+    "anthropic": {
+      "models": {
+        "MODEL_ID": {
+          "variants": [{
+            "id": "thinking",
+            "generation": { "maxTokens": 16000 },
+            "providerOptions": {
+              "anthropic": { "thinking": { "type": "enabled", "budgetTokens": 12000 } }
+            }
+          }]
+        }
+      }
+    }
+  }
+}
+```
+
+Move an old variant's `body.temperature` to `generation.temperature`, and its Anthropic `body.thinking` to `providerOptions.anthropic.thinking`. The old body spellings are rejected during native model resolution, before a provider request. Misspelled generation fields are rejected too. Headers and permitted body extensions retain their overlays; protocol-owned fields such as `messages`, `tools` and `model` cannot be overridden through `body`.
+
+Later trusted configuration layers merge generation fields and nested provider options into a variant with the same ID. If `request.variant` names a default variant, that variant must exist. Claude mode retains its host effort selection; this canonical variant lowering applies to the native engine.
+
+Availability is assessed for the selected executor. A connected provider can expose an API that the native engine does not support. A ready assessment checks executor support, current availability, model policies and structural variant options; protocol-specific combinations are checked when preparing the actual request. For example, enabled Anthropic thinking still requires a token budget.
+
+Claude mode checks its cached account status and accepts enabled Anthropic catalog models with supported effort levels. Canonical generation/provider options run through the native engine; Claude mode refuses those options instead of silently ignoring them. Its account status is advisory and cannot guarantee that a later provider call will be accepted.
+
+Clients can request a contextual assessment with `models.execution({ location, context, model })`, backed by `POST /api/model/execution`. Use a context with `type: "session"` and `sessionID` for a prospective selection in an existing Session, or `type: "draft"` before creating one. Both accept an optional `agentID`; a draft can also name a `parentID`. The response retains its Location and contains model entries plus an optional assessment of the exact requested Ref. An unknown candidate remains in `selection` with `model-missing`; it does not become an invented catalog entry. Omitting `model` omits `selection` and does not resolve the execution host's SDK default.
+
+This request does not create a Session, admit a prompt, change its selected agent/model, or start provider/tool work. Invalid Session, parent, agent or Location context returns a declared 404; an invalid Session chain returns 400 and unavailable policy storage returns 503. An assessment can become stale and does not replace validation when executing. Existing model list/default methods keep their global catalog behavior; a secondary host's eligibility does not enable its models globally.
+
+Returned rows include display metadata and exact variant IDs. Orchestra keeps provider endpoints, request headers and bodies, and provider settings private. The command assessment uses the configured slash command's effective model and agent without rendering its template or running it.
+
+When an assessment is canceled, the server waits for the lookup's cleanup before ending request processing.
+
+## Prompt estimate
+
+For automatic compaction, the heuristic prompt estimate reuses bounded JSON-encoded lengths of identical long text values. The current request structure is serialized afresh for each estimate; whole requests or conversation histories are not cached.
+
+This reuses text-encoding work, not model tokens or provider prompt-cache entries. No token, billing or response-time saving is implied.
+
+## HTTP provider response inactivity
+
+For native HTTP provider calls, including title and compaction requests, reading a response body fails with a non-retryable transport timeout after ten minutes while waiting for the next nonempty response-body chunk. This is a conservative per-pull inactivity limit, not a total response or turn deadline or an absolute wall-clock limit between chunks when the consumer is busy. Raw response bytes reset the wait before parsing, including SSE comments and heartbeats; empty chunks do not. A response that continues making progress can therefore run longer than ten minutes.
+
+This limit begins when the response body is consumed after headers; it is not a connection or header deadline and does not apply to WebSocket or hosted engine iterators such as Claude mode. Developers using a custom `httpJson` transport can set `idleTimeout` on its input or via `.with(...)` to another Effect duration, or `false` to disable it and retain owner-controlled cancellation.
 
 ## Claude mode
 
````

## R123-D014 — docs/guides/permissions.md

H: 2203 bytes; SHA256 `3617f418e1f8e8c32f7c9c5eacdcfebc8f255a406ec2b227a86342a7b5a569e1`; Git blob `4ece5d1d331da22ad5d67441e01f6ccef6717eb8`.
C: 4282 bytes; SHA256 `d6587bc644e5761987d67b7ac696b0aa4fd7f978c9912ffc40145dcfcfd9fdf9`; Git blob `3d312d98375308b16712ed2b0885e450451e7798`.
Full source files: `captures/blobs/4ece5d1d331da22ad5d67441e01f6ccef6717eb8.txt`, `captures/blobs/3d312d98375308b16712ed2b0885e450451e7798.txt`.
Diff: `diffs/R123-D014.diff`; 3796 bytes; SHA256 `24b5e46d39a44d211d9b2bb2ad68bab429d2c521e61ff355c0642e6f987166eb`.

````diff
--- H/docs/guides/permissions.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/permissions.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -14,9 +14,10 @@
 
 - **Deny** refuses this request and every other request still waiting in the same session. The agent may try another route.
 - **Allow once** lets this one request run. The next one asks again.
-- **Always allow in this project** lets matching requests run without asking again in this project. The dock says what it covers:
+- **Always allow in this project** lets matching requests run without asking again in this project. The dock says which of these it will save:
   - "every Read request" means every request of that tool in this project.
-  - "only this Bash request" means only that exact command or path. Similar requests still ask.
+  - "only this Bash request" means that exact command or path. A star in the command stays a star in the command. Similar requests still ask.
+  - "requests matching this pattern" means a pattern such as a directory. Other paths still ask.
 - **Stop** ends the whole run, not just this request. Every open permission and question of the session is rejected. See [Permission and question requests](session-requests.md).
 
 Permissions are saved per project. Allowing something always in one project does not allow it in another.
@@ -29,6 +30,22 @@
 
 Settings, Permissions, lists every "Allow always" rule saved for the current project under **Saved permissions**. Each row shows the tool and the saved command, path or pattern.
 
+If saved permissions could not load, click **Retry** to load the list again.
+
 Click **Remove** to delete a rule. The next matching request asks again. Removing a rule does not stop a run that is already in progress.
 
 The per-tool settings above the list are different. They set the defaults for every agent and repository, and a project's config or an agent's own rules can override them.
+
+## Session rules and pending approvals
+
+Orchestra applies the agent's rules followed by the Session's rules, keeping the last matching rule. A saved project approval cannot override a deny in those effective rules. If the selected agent is unavailable, execution stays denied.
+
+Allow once and Always allow recheck the effective rules before releasing a pending request. A new deny rejects that request and saves no approval; removing its Session also declines it. An explicit request for your intent still needs a live answer even when ordinary rules allow the action. These checks do not cancel an action that was already authorized and started.
+
+## MCP tool permissions
+
+MCP tools use reserved identifiers beginning with `mcp_`. The identifier binds the tool to its server configuration and origin. Changing the server endpoint, configured credentials or defining configuration file requires a new approval. Refreshing OAuth tokens or reconnecting the same server does not change its identifier. Native tool permissions remain separate.
+
+Exact permissions saved under older MCP names are not migrated or treated as aliases. The next request for the new MCP action asks again unless an existing wildcard rule permits it. Patterns retain their literal matching behavior: `*` covers every action, and `mcp_*` now covers the reserved MCP namespace. An older per-server pattern such as `example_*` does not automatically target the new identifiers. Review broad configured rules if you intended them for only one server.
+
+Identifiers remain stable while Orchestra retains its private MCP identity key and the configuration authority stays the same. Losing that identity file creates new identifiers and requires new approvals; restoring it also requires the matching credential encryption key. See [MCP and CLI failures](mcp-and-cli-failures.md).
````

## R123-D015 — docs/guides/tools.md

H: 5887 bytes; SHA256 `33c754989ff8a9a492274a8dd511661d657ce3b7019f63227983c8d4d9621b15`; Git blob `a0999eb640a65a12991e92c5cea72fd81624abd1`.
C: 21653 bytes; SHA256 `d3f07900d356bec595ca924cb520a43635f7ae9644a4df627f75cb35b73ab51b`; Git blob `da76296044c8a10ae88481a90be9133ce20f44e0`.
Full source files: `captures/blobs/a0999eb640a65a12991e92c5cea72fd81624abd1.txt`, `captures/blobs/da76296044c8a10ae88481a90be9133ce20f44e0.txt`.
Diff: `diffs/R123-D015.diff`; 20062 bytes; SHA256 `7ddda89bf06d0629a6386d394d1718cc74a28304b1245b52b33aa670f10bd895`.

````diff
--- H/docs/guides/tools.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/guides/tools.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -6,12 +6,12 @@
 
 | Tool | What it does |
 | --- | --- |
-| `read` | Files (whole up to 50 KB, then pages of 2,000 lines) and images up to 20 MB. [Details](#read) |
+| `read` | Text, structural selections, scoped comparisons, bounded document formats, recoverable pages, directories and images. [Details](#read) |
 | `write`, `edit` | Write and change files; return the language server's diagnostics for the changed file |
 | `apply_patch` | Multi-file patches with tolerant hunk matching; validates every file before writing any |
 | `bash` | Commands with a timeout (2 minutes default, 10 at most) and a 1 MB output cap; background jobs through `process_get`, `process_wait`, `process_cancel` |
 | `glob`, `grep` | File and content search |
-| `webfetch`, `websearch` | Fetch pages (5 MB, converted to Markdown) and search the web |
+| `webfetch`, `websearch` | Fetch pages (5 MB, converted to Markdown) and search the web. `webfetch` follows up to 5 redirects and asks permission again when one leaves the origin. It refuses a redirect from a public site to a local or private address, and any redirect to a link-local address such as a cloud metadata endpoint, and the error names the blocked target |
 | `task` | Delegates to a child session: durable, resumable, can run in the background, up to eight levels deep |
 | `todowrite`, `question`, `skill` | Task lists, structured questions to you, skill loading |
 | `team_message` | Channel between Maestro and the meeting copilot |
@@ -19,21 +19,98 @@
 
 Every tool result goes through safety inspection and the size bound before the model sees it.
 
+Fallback file-name search refreshes its cached file and directory list on a search after two seconds, waits for the refresh, and may report an indexing failure.
+
+When you refuse a tool call, the agent is told why. If you wrote feedback in the permission dock, the agent gets your words; if a deny rule blocked the call, it gets the rule (action and resource), so it can choose another route instead of retrying blindly.
+
+`bash` keeps both ends of long output. Past 1 MB the start and the end are kept and the middle is marked as omitted, so the error at the bottom of a long build is still visible. A command that times out returns what it printed before the limit, with the timeout notice. `write` refuses to overwrite a tracked file that changed after the agent's last successful read; the agent has to read it again first. Source tracking is bounded to 4 MiB. A new file, or one the agent never read, is written as before.
+
+### Redirect checks are not a network sandbox
+
+The redirect guard checks the addresses a target name resolves to before the next request. On top of that, each redirect hop dials through a guarded client that re-resolves the target name when the socket connects and dials only an address allowed for that hop's origin — a public origin never dials loopback, private or link-local — and link-local is refused from anywhere on redirect hops. The initial fetch is always the `direct` policy, including for a public URL: it dials the first resolved address and does not apply the public-origin refusal. A local URL on that first hop is a permission decision, so link-local is not refused for a direct fetch — the same as the direct read of a local file. These checks are not a replacement for network isolation.
+
 ## `read`
 
-Built so a small file costs as little as possible and a large one can be walked without guessing.
+Read a file or list one directory with `read({ path, offset?, limit?, select? })`. One typed selector uses `select` without `offset`; ordinary reads require no extra argument. When a result supplies a prepared reference, copy `read({ ref })` exactly. A reference is used alone: it already fixes its source, revision, representation, position and maximum requested budget. Current permissions and output limits are checked again.
 
-| Input | Behavior |
-| --- | --- |
-| File up to 50 KB | Returned whole, without line numbers (no tokens spent on a number column) |
-| Larger file | Paged with a 1-based `offset` and `limit`, at most 2,000 lines or 50 KB per call; each result says if it was cut (`truncated`) and where the next page starts (`next`) |
-| Line over 2,000 characters | Cut with `... (line truncated to 2000 chars)` |
-| Directory | One level, directories first, same paging |
-| Image (JPEG, PNG, GIF, WebP, up to 20 MB) | Detected by its first bytes, not its extension, and sent as an attachment; resized with Lanczos3 if over 2000 pixels on a side or 5 MB encoded |
-| Binary, PDF, invalid UTF-8 | Refused with "Cannot read binary file" or "File is not valid UTF-8" |
-| Path outside the working directory | Asks for external-directory permission first; relative paths resolve from the working directory |
+| Situation | Result |
+|---|---|
+| Small UTF-8 file | Native text, without a fixed action menu or an extra required argument. |
+| Paged text | One-based source-line offset/limit; ordinary text pages normalize line separators. Follow the supplied continuation. |
+| Long source line | Labeled JSONL records `{line, part, text}` preserve the selected source, including Unicode, BOM and original line endings. Concatenate the decoded text fields. |
+| Output exceeds the final budget | The usual managed output path remains available, and a prepared replay recovers the exact retained rendering. Replay emits one JSON object with a text field per response; decode and concatenate those fields in order. |
+| Directory | One level, directories first, with a trailing separator. Offset/limit count entries. Names containing control characters are quoted as one entry. |
+| Supported image | JPEG, PNG, GIF and WebP up to 20 MiB return as attachments. PDF/XLSX use their document adapters; other unsupported binary formats and malformed UTF-8 are refused. |
 
-*Example:* facing a 4 MB test log, a seat runs `grep` for the failure, then one `read` with `offset` at the line grep reported, and gets a page that starts at the error.
+### Structural selections
+
+| Request | Result |
+|---|---|
+| `read({path:"packages/core/src/tool/read.ts", select:{symbol:"retainedFragment"}})` | A literal definition when the available symbol set identifies it unambiguously. A qualified name can distinguish nested symbols. |
+| `read({path:"README.md", select:{heading:"Configuration"}})` | The exact document-level heading section, including subsections, ending before the next heading of equal or shallower depth. Match literal inline text, including markup and case. |
+| `read({path:"package.json", select:{pointer:"/scripts/test"}})` | The literal JSON value, without reserialization. RFC 6901 escaping uses `~0` for `~` and `~1` for `/`; the empty pointer selects the root. Null, missing values and invalid array indexes have different outcomes. |
+| `read({path:"README.md", select:{outline:true}, limit:10})` | A bounded navigation page with ready references. Markdown outlines list document-level headings, JSON outlines list immediate root entries, and code outlines list discovered symbols. |
+
+Known targets need no preliminary outline call. Duplicate headings, symbols or JSON members return candidates with exact span references; no first match is chosen silently. Each candidate and continuation verifies the original source revision and reauthorizes the source. A candidate from an outline preserves the original requested limit; generated navigation lines never claim to be literal source bytes.
+
+Structural capture is bounded to 4 MiB of UTF-8, hashed from the same bytes used for selection. Markdown supports ATX/Setext headings and excludes headings inside code, HTML, quotes and list items. JSON Pointer requires strict JSON. Markdown/JSON parsing has explicit depth, token and candidate limits; unsupported or oversized input offers a line-read fallback.
+
+Symbols reuse already-running LSP clients that advertise text synchronization, synchronized to the captured text and checked for UTF-16 source coordinates, with a three-second request budget. Failed synchronization makes that document ineligible for snapshot reuse for the life of the client. Hierarchical document symbols provide definition ranges; legacy flat locations are treated as partial and sent through the parser fallback. They do not start a server. If no usable result is available, the existing Tree-sitter grammars load lazily for TypeScript/TSX/JavaScript, Python, Go and Rust, within their 2 MiB parser cap. Partial indexes can supply a labeled outline; they cannot prove a unique direct selection. The [read evaluation](../specs/read/model-evaluation.md) records parser timing and actual-model task qualification separately from deterministic correctness.
+
+Selected content preserves original bytes, including Unicode and CR/LF/CRLF. Limit counts logical source lines; a byte limit can split within a long line, and its supplied continuation remains inside the selected span. A two-line output budget uses a labeled JSON text fragment: decode and concatenate. A structural receipt's `scope` is the full selected UTF-16 span; `delivered.complete` concerns only the current rendered page and can be true while `more:true`. The recorded delivered byte ranges identify exactly which source content survived final bounding.
+
+### Explicit comparisons
+
+A comparable read supplies `Baseline file: readbase_…`, `Baseline acquired selection: readbase_…`, or an explicitly positional line-window baseline. Copy the actual ID into `read({path:"settings.md",select:{since:"readbase_…"}})`. The original path and retained scope must match; a whole-source hash alone does not create a whole-file comparison baseline.
+
+The result is a labeled UTF-16 replacement patch with `start`, `end`, `text` and `removed`. Apply it to the exact retained baseline scope. An unchanged scope has no patches. A structural scope is selected again; a deleted selection is reported as missing, while ambiguity still requires disambiguation. Positional windows compare the same numbered positions after edits, without claiming to follow a logical region. An empty acquired file is a valid empty baseline.
+
+A source continuation rejects a changed source; an explicit comparison intentionally acquires the current source and compares it with retained earlier content. Missing, expired or oversized baselines require a fresh read. If optional retention is unavailable, the ordinary read still returns its content without a comparison ID. A compact ID is also omitted when adding it would truncate an otherwise complete small UTF-8 result.
+
+Automatic omission or delta substitution is disabled. A baseline in a session store, another agent's result, or a receipt does not prove that the needed content survived selection or compaction into the next model request.
+
+### Formats and explicit ranges
+
+`offset` always counts text lines or directory entries. `limit` caps rendered text lines or entries; it never counts PDF pages, spreadsheet cells or tokens. Format ranges live in the selector, and a prepared continuation preserves the selected units and source revision.
+
+| Source | Example | Representation and bounds |
+|---|---|---|
+| CSV/TSV | `read({path:"data.csv",select:{rows:{from:1,to:100}}})` | One-based data rows exclude the header. Quoted delimiters and multiline fields are preserved as literal strings in normalized records; the header is separate. Up to 100 data rows per adapter page. |
+| XLSX preview | `read({path:"report.xlsx"})` | A labeled first-sheet preview of at most 20 rows × 5 columns. Formula text and cached values remain distinct; cached values may be stale. |
+| XLSX cells | `read({path:"report.xlsx",select:{cells:{sheet:"Revenue",range:"A1:C10"}}})` | Explicit bounded A1 rectangle. A sheet outline provides discovery and ready range references. No formula recalculation or macro execution. |
+| PDF | `read({path:"report.pdf",select:{pages:{from:7,to:8}}})` | Labeled extracted page text with page anchors. At most four selected pages per adapter acquisition; remaining pages have a continuation. No implicit OCR. |
+| Log tail | `read({path:"app.log",select:{log:{tail:100}}})` | Literal tail with original line boundaries. Continuation rejects rotation, truncation or edits. Time filtering is not inferred from unparsed timestamps. |
+| Immutable Git | `read({path:".",select:{git:{revision:"HEAD",path:"src/main.ts"}}})` | The path is a repository root. Resolve a commit/tag/ref once, then pin its commit and blob/tree identity. Read content without checkout, fetch or mutation; committed child paths have their own read authorization. |
+
+Use `select:{outline:true}` on CSV/TSV, XLSX or PDF for bounded discovery. A normal XLSX/PDF read starts with useful content. A normal CSV/log read keeps ordinary text semantics unless its format selector is supplied. Known cells and pages are directly reachable without enumerating prior ranges.
+
+Each format source is bounded to 4 MiB. XLSX supports at most 20 sheets and 10,000 bounded cells; selected columns stop at IV and rows at 10,000. PDF extraction supports at most 100 pages. Log tails are bounded to 2,000 lines. CSV cells, columns and strings have explicit acquisition limits. Unsupported or oversized input fails with a limitation rather than claiming the source is empty.
+
+A PDF page with no extractable text is labeled scanned-or-blank; it is not evidence of an empty document. Normalized CSV/XLSX, PDF extraction and generated navigation do not claim literal source-byte delivery. The receipt keeps page/cell/row anchors and separately records visible UTF-16 ranges in the normalized rendering.
+
+Git accepts full commit IDs, `HEAD`, named refs and tags that resolve to a commit, with an optional safe committed path. The reader verifies the commit and the trees along the selected path before verifying the selected object. Symlink blobs return link text, and committed child permissions use the committed path. Registered linked worktrees also require access to their shared Git directory. Alternate object databases, submodule traversal and other separately located Git metadata directories are unsupported. Repository tree discovery and related-source navigation remain bounded and explicit.
+
+### Continuation and coverage
+
+A source continuation and a retained replay have different guarantees. A continuation verifies the expected digest against the same acquisition used to render the next page; if the source or its kind changed, it refuses and supplies a fresh path-read action. A replay reads the previously retained representation and can therefore recover it after the source changes. It always reauthorizes the original source, including external-directory permission; an opaque reference grants no access.
+
+References are local to a Location and initially owned by their Session. Explicit IDs mentioned in an actually admitted Task prompt or settled Task reply can be handed between a direct parent and child in the same project and workspace. Each handoff accepts at most 32 IDs and each reference at most 32 recipients. The receiving agent must still pass its own current source permissions before content loads. A handoff does not grant all project sessions access, extend the original expiry, or prove that bytes reached the recipient's model context. Unavailable references do not invalidate the delegation; the recipient can restart with a path read. References expire after 15 minutes and may be evicted under bounded retention: at most 256 references, 32 MiB of retained bytes and 8 MiB of operation metadata per Location. A retained artifact is limited to 16 MiB to allow escaped renderings of bounded source content. Failed and unreferenced artifacts remain charged until cleanup proves their removal; cleanup runs on later reference admission or explicitly, with the existing output-store cleanup as a fallback. Expired, evicted, malformed or changed references fail explicitly.
+
+Files up to 4 MiB are acquired and hashed from the same bytes. This identifies the acquired sequence; it is not an atomic filesystem snapshot. Larger files remain streaming and untracked, and their path continuations explicitly say that they read current bytes. They do not receive a versioned source-continuation reference. A directory reference verifies the complete visible listing.
+
+The structured read receipt separates source identity, revision, requested scope, acquired coverage, representation and final delivered coverage. Delivered ranges are derived after generic bounding and the context-pressure nudge, so a retained head and tail never imply that the middle was shown. A cut JSONL record does not certify delivery of its complete source fragment. Normalized text lines, literal UTF-8 and JSONL source fragments are distinct representations. Receipt completeness concerns the selected rendering; it does not certify whole-source coverage or presence in a later model request.
+
+Successful native file reads confirm the whole-file overwrite guard only after canonical settlement succeeds. Failure, late retention failure or interruption preserves the prior guard. Replaying old retained content does not replace a newer overwrite guard. Localized edit and patch conflict rules remain unchanged.
+
+An individual source line over 4 MiB is refused. Recoverable pagination requires at least two lines and 512 bytes; a smaller complete ordinary file may still fit. Prepared replay respects both its original maximum and the current budget, including reductions, and can advance through a long line without another recursive artifact.
+
+### Inspecting a read
+
+Expand the read result's inspection section to see its source and revision, requested scope, acquired and delivered ranges, rendering coordinates, extraction labels, baseline/comparison details, and continuation or replay calls. The inspection is available in both grouped context rows and standalone tool cards, including failed reads. Closed inspection rows do not construct the detailed receipt view.
+
+Loading, failure, unavailable data, expiry and revision conflict have separate states. Disjoint delivered spans remain disjoint; generated format text has rendering coverage rather than invented source-byte coverage. Copying a supplied continuation prepares a call for use; it does not run it or grant permission. The card describes a settled tool result and never claims the model understood or remembers it.
+
+Implementation, scoped CI, model evaluation and the remaining operational limits are recorded in the [read specification](../specs/read/README.md).
 
 ## Maestro's tools
 
@@ -56,6 +133,10 @@
 
 Specialists use real engines, not reimplementations. Pinned, checksummed versions are fetched once per machine (`orchestra toolkit status`, `orchestra toolkit prefetch`); the Agents screen shows each version.
 
+The backend seat can also acquire an engine on first use. After a shell command is authorized, Orchestra prepares any known engine it names through `$BACKEND_TOOLKIT_BIN/<engine>` and its owned dependencies. This works in normal mode and Claude mode. The command receives the toolkit environment and keeps its existing sandbox restrictions. Preparation does not grant the shell network or write access.
+
+Commands that do not name a toolkit launcher do not download engines or add the toolkit to `PATH`. If an engine is still installing, fails to install or is unsupported on the host, the command returns the toolkit's blocker without running. Check **Agents → Backend → Capabilities → Toolkit** or `orchestra toolkit status`, then retry when the engine is ready. A cold acquisition can continue after the command returns a fetching blocker.
+
 | For | Engines |
 | --- | --- |
 | Backend | ast-grep, buf, gitleaks, sqlc, sqlx, squawk, openapi-generator, orval, kiota, kubeconform and others; Go, Java, Node, Python and Rust runtimes |
````

## R123-D016 — docs/specs/database/integrity-followups.md

H: 8638 bytes; SHA256 `de59e7ad05a9a323631de4ddfb8cd49125c2f4bbd0362aeb886f21d85389358b`; Git blob `23e4f2a883b42894f8cd2cfa929377acc246df16`.
C: 8886 bytes; SHA256 `deb340de0baab51f573768b245e1cb68b5bc068cd9d268c5d7ed29e101700978`; Git blob `0462ce88fd838b62371701c35503ea12031d9320`.
Full source files: `captures/blobs/23e4f2a883b42894f8cd2cfa929377acc246df16.txt`, `captures/blobs/0462ce88fd838b62371701c35503ea12031d9320.txt`.
Diff: `diffs/R123-D016.diff`; 653 bytes; SHA256 `73e3133920527270f3f0cae63339ce354bed886ae9015fe292a5b10b33a37dc6`.

````diff
--- H/docs/specs/database/integrity-followups.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/specs/database/integrity-followups.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,6 @@
 # Database integrity follow-ups
+
+> Path note: references to the removed `packages/orchestra` monolith retain their historical source context. For current implementation, use the [source path map](../../architecture/source-paths.md); old line numbers do not identify current code.
 
 Status: deferred. Source: round-2 audit, section G (2026-10-17). Indexes from G6 landed in migration
 `20261018031800_session_list_indexes`; G4, G7 and G8 need no action.
````

## R123-D017 — docs/specs/storage/effect-sqlite-package.md

H: 7729 bytes; SHA256 `9be39cae858e02d9c489a21b81df511aa8e13a32138a83ef0be3aab71911b00f`; Git blob `782350ef3e0889351d99ec7ed740ee696aaa6476`.
C: 7977 bytes; SHA256 `f364bdc4fb5c895899a0ced20055cb2e7e851f3a065ef9056cfdbb6d7c7fa227`; Git blob `5125a1f768699ee225c8ee5f5ae38d13cb4d4ae6`.
Full source files: `captures/blobs/782350ef3e0889351d99ec7ed740ee696aaa6476.txt`, `captures/blobs/5125a1f768699ee225c8ee5f5ae38d13cb4d4ae6.txt`.
Diff: `diffs/R123-D017.diff`; 494 bytes; SHA256 `b5e6dacbb6f55820f0c1a4263c48120bcc6acf4c852abb77d438b81a67aed9a5`.

````diff
--- H/docs/specs/storage/effect-sqlite-package.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/specs/storage/effect-sqlite-package.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,6 @@
 # Effect Drizzle SQLite Package
+
+> Path note: references to the removed `packages/orchestra` monolith retain their historical source context. For current implementation, use the [source path map](../../architecture/source-paths.md); old line numbers do not identify current code.
 
 ## Goal
 
````

## R123-D018 — docs/specs/storage/remove-orchestra-db.md

H: 11897 bytes; SHA256 `984679f16782781d728a4564a1df4863472aae7c2cef777b9416f8ed64f7e9a9`; Git blob `85fdbfcf3d21d1d708be632dc4471fe145deadb5`.
C: 12145 bytes; SHA256 `0b72cc06e196161fa8ed87c3ce4bdfd1c505338fc7a998fd1432ad511737e010`; Git blob `aea91c7725a3b813c90713692d1d722cab06b4a1`.
Full source files: `captures/blobs/85fdbfcf3d21d1d708be632dc4471fe145deadb5.txt`, `captures/blobs/aea91c7725a3b813c90713692d1d722cab06b4a1.txt`.
Diff: `diffs/R123-D018.diff`; 506 bytes; SHA256 `4d4c8febe33db83c0e94f92bc36afcad19cb985eb36e385e97ca6b53f95aab18`.

````diff
--- H/docs/specs/storage/remove-orchestra-db.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/docs/specs/storage/remove-orchestra-db.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,6 @@
 # Remove `packages/orchestra/src/storage/db.ts`
+
+> Path note: references to the removed `packages/orchestra` monolith retain their historical source context. For current implementation, use the [source path map](../../architecture/source-paths.md); old line numbers do not identify current code.
 
 ## Goal
 
````

## R123-D019 — packages/codemode/README.md

H: 4091 bytes; SHA256 `b6f72abfb259c905bb00c68c587d17b78a3fbbf531bceb45cf7c961e90aaabe0`; Git blob `d4b5f125c9364b18e6f63ee811422ac750bc9cbf`.
C: 5225 bytes; SHA256 `5d25016804192c86bd99c86a9480a52f8f143567c2373bb5a67090c4d68910d1`; Git blob `cd942137cf06212e22e82626b390cdd866aaecd8`.
Full source files: `captures/blobs/d4b5f125c9364b18e6f63ee811422ac750bc9cbf.txt`, `captures/blobs/cd942137cf06212e22e82626b390cdd866aaecd8.txt`.
Diff: `diffs/R123-D019.diff`; 2320 bytes; SHA256 `72b85851366bc549138e954e1a1b5dfdd0d6e8073b3b95ec21c12bcef5c6fece`.

````diff
--- H/packages/codemode/README.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/README.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -4,11 +4,11 @@
 
 ## Who uses it
 
-No package in the workspace imports it today (a grep for `@orchestra/codemode` outside this folder finds nothing). It is a self-contained library.
+Core supplies an optional isolated native regular-expression executor through `@orchestra/core/codemode-native-regex`. Hosts select it explicitly; adding the dependency does not automatically enable it for a production caller.
 
 ## Entry points
 
-`src/index.ts` exports `CodeMode`, `Tool`, `OpenAPI`, `ToolError` and `toolError`.
+`src/index.ts` exports `CodeMode`, `Tool`, `OpenAPI`, `NativeRegex`, `ToolError` and `toolError`.
 
 ```ts
 import { CodeMode, Tool } from "@orchestra/codemode"
@@ -36,6 +36,18 @@
 
 Three optional limits, none set by default (the host decides): `timeoutMs`, `maxToolCalls`, `maxOutputBytes`. Output over `maxOutputBytes` is truncated and marked, never failed.
 
+With `timeoutMs` set, regular expressions require an explicitly supplied isolated native executor. Without one,
+regex operations return an `ExecutionFailure` diagnostic saying the executor is unavailable. Untimed programs retain
+the existing native path. `NativeRegex` exports the provider reference and strict data protocol; CodeMode does not
+depend on Core or Server.
+
+An Orchestra host can provide `CodeModeNativeRegex.layer` from `@orchestra/core/codemode-native-regex`, backed by its
+actual `AppProcess` service. Keep that Layer alive around `execute`; constructing it in a parent process does not
+configure a child process. Each finite execution serializes its native operations, owns and joins each helper, and
+rechecks its absolute deadline before delivering a result or admitting another tool. Replacement callbacks run in
+the caller's Effect services and Scope. A timeout does not claim general preemption of synchronous parsing, copying
+or serialization in the parent, and it does not introduce a default output or memory cap.
+
 The supported language is documented in the runtime `instructions()`; [`codemode.md`](./codemode.md) holds the design notes. It excludes `eval`, modules, classes, generators, timers, `new Promise` and `.then` chaining.
 
 ## Authority
````

## R123-D020 — packages/codemode/codemode.md

H: 13244 bytes; SHA256 `db217237afe0277d1153c60534baaba5b099a8a3d0ddd5436161694e2e1a4340`; Git blob `081623ed8e51efecd16883bb9270179b0ed2a28c`.
C: 13497 bytes; SHA256 `f4a3ca6a5c7b720242e64bba3eaae2664c576e2bc772ccd51c9f3f57cb1481fa`; Git blob `e2f478a70919bf094fcc41442ad77414edcf82c1`.
Full source files: `captures/blobs/081623ed8e51efecd16883bb9270179b0ed2a28c.txt`, `captures/blobs/e2f478a70919bf094fcc41442ad77414edcf82c1.txt`.
Diff: `diffs/R123-D020.diff`; 671 bytes; SHA256 `8898324d50129457302a2d3e7ab05c4b0e58d70b6814d36b16e38c6cce6a15e1`.

````diff
--- H/packages/codemode/codemode.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/codemode.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,6 @@
 # CodeMode Design and Status
+
+> Path note: references to the removed `packages/orchestra` monolith retain their historical source context. For current implementation, use the [source path map](../../docs/architecture/source-paths.md); old line numbers do not identify current code.
 
 This is the living design and status document for `@orchestra/codemode` and its existing V2 Orchestra adapter.
 It records current behavior, intentional boundaries, durable rationale, and material remaining work.
````

## R123-D021 — packages/codemode/package.json

H: 625 bytes; SHA256 `489b59dfe1a57da39a4314a45a7ca806a94b7b7ba98985e7f4c6de99abce8d2f`; Git blob `1e1facca4d10cd39a12772af5c454236774c9c52`.
C: 686 bytes; SHA256 `7d1b00d175303fad8ce43c2b04fd5f85c98c54c3ac38c8c2a9de387db0250796`; Git blob `7604e321d35bcb4ea337398b1e8e8568b0348c6e`.
Full source files: `captures/blobs/1e1facca4d10cd39a12772af5c454236774c9c52.txt`, `captures/blobs/7604e321d35bcb4ea337398b1e8e8568b0348c6e.txt`.
Diff: `diffs/R123-D021.diff`; 403 bytes; SHA256 `349e3971817446985c241d4919cf1445c53b5a8419a4a7a76b52c377479edc5b`.

````diff
--- H/packages/codemode/package.json	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/package.json	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -7,7 +7,8 @@
   "type": "module",
   "license": "MIT",
   "exports": {
-    ".": "./src/index.ts"
+    ".": "./src/index.ts",
+    "./native-regex-driver": "./src/native-regex-driver.ts"
   },
   "scripts": {
     "typecheck": "tsgo --noEmit",
````

## R123-D022 — packages/codemode/src/index.ts

H: 177 bytes; SHA256 `f43389879a95b48396bd46ee10b8d42cdd410216458e05e43ec1f522e8d4cbda`; Git blob `92019825004b5455fe4ccdd8f168cb2051d70a57`.
C: 226 bytes; SHA256 `513ff1b0345c598dd8ea0da2cca6768fc72823dff50728820426ed1334296467`; Git blob `408c5e4a4ad0d463cc9a78ae363bc230f438b067`.
Full source files: `captures/blobs/92019825004b5455fe4ccdd8f168cb2051d70a57.txt`, `captures/blobs/408c5e4a4ad0d463cc9a78ae363bc230f438b067.txt`.
Diff: `diffs/R123-D022.diff`; 403 bytes; SHA256 `352926f5804685100dfcd57784f94ddbd65909da3ff02a363ec816d970d76e50`.

````diff
--- H/packages/codemode/src/index.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/src/index.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,5 @@
 export * as CodeMode from "./codemode.js"
 export * as Tool from "./tool.js"
 export * as OpenAPI from "./openapi/index.js"
+export * as NativeRegex from "./native-regex.js"
 export { ToolError, toolError } from "./tool-error.js"
````

## R123-D023 — packages/codemode/src/interpreter/runtime.ts

H: 141124 bytes; SHA256 `7ee1e5c5b9c096b7d6b77e5ee7d3f9604d48e4964a33e40345a48746d08eb053`; Git blob `093f577765100e95597919986f606010fd82066e`.
C: 141670 bytes; SHA256 `9fd5e48e1ba993a64b2fa3b273e5f7f42b00188cd2080714216dd45c2a88eb60`; Git blob `371e84f01f7ff3410b77318fd4261ff71052e355`.
Full source files: `captures/blobs/093f577765100e95597919986f606010fd82066e.txt`, `captures/blobs/371e84f01f7ff3410b77318fd4261ff71052e355.txt`.
Diff: `diffs/R123-D023.diff`; 27628 bytes; SHA256 `d37bc0e81f6c1dc1e399e51e371e28e4130a14b0f8846e53597c0c7f35890dc5`.

````diff
--- H/packages/codemode/src/interpreter/runtime.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/src/interpreter/runtime.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,8 @@
 import { parse } from "acorn"
+import { parseWithoutNativeRegExp } from "../native-regexp-parser.js"
+import { makeDriver, type Driver } from "../native-regex-driver.js"
+import type { Reply, Request } from "../native-regex.js"
+import { fromWireCapture, fromWireMatch, replacementArgs } from "../native-regex-values.js"
 import { Cause, Effect, Exit, Fiber, Semaphore } from "effect"
 import { DiagnosticCategory, ModuleKind, ScriptTarget, flattenDiagnosticMessageText, transpileModule } from "typescript"
 import {
@@ -71,13 +75,12 @@
 import {
   escapeRegexHint,
   invokeRegExpMethod,
-  matchToValue,
   regexpMethods,
   regexpProperties,
   regexFailureReason,
-  toHostRegex,
 } from "../stdlib/regexp.js"
 import { invokeStringStatic, stringMethods, stringStatics } from "../stdlib/string.js"
+import { invokeStringMethod } from "../stdlib/string-method.js"
 import {
   urlMethods,
   urlProperties,
@@ -112,7 +115,7 @@
   SandboxURLSearchParams,
 } from "../values.js"
 
-const parseProgram = (code: string): ProgramNode => {
+const parseProgram = (code: string, finite = false): ProgramNode => {
   const transpiled = transpileModule(`async function __codemode__() {\n${code}\n}`, {
     reportDiagnostics: true,
     compilerOptions: {
@@ -133,7 +136,7 @@
   const bodyStart = transpiled.outputText.indexOf("{") + 1
   const bodyEnd = transpiled.outputText.lastIndexOf("}")
   const executableCode = transpiled.outputText.slice(bodyStart, bodyEnd)
-  const parsed = parse(executableCode, {
+  const parsed = (finite ? parseWithoutNativeRegExp : parse)(executableCode, {
     ecmaVersion: "latest",
     sourceType: "script",
     allowReturnOutsideFunction: true,
@@ -332,182 +335,6 @@
   )
 }
 
-const invokeStringMethod = (value: string, name: string, args: Array<unknown>, node: AstNode): unknown => {
-  const str = (index: number): string => {
-    const arg = args[index]
-    if (typeof arg !== "string")
-      throw new InterpreterRuntimeError(`String.${name} expects argument ${index + 1} to be a string.`, node)
-    return arg
-  }
-  const num = (index: number): number => {
-    const arg = args[index]
-    if (typeof arg !== "number")
-      throw new InterpreterRuntimeError(`String.${name} expects argument ${index + 1} to be a number.`, node)
-    return arg
-  }
-  const optNum = (index: number): number | undefined => (args[index] === undefined ? undefined : num(index))
-  const optStr = (index: number): string | undefined => (args[index] === undefined ? undefined : str(index))
-
-  let result: unknown
-  switch (name) {
-    case "toLowerCase":
-      result = value.toLowerCase()
-      break
-    case "toUpperCase":
-      result = value.toUpperCase()
-      break
-    case "trim":
-      result = value.trim()
-      break
-    // trimLeft/trimRight are the legacy aliases of trimStart/trimEnd, kept because models write them.
-    case "trimStart":
-    case "trimLeft":
-      result = value.trimStart()
-      break
-    case "trimEnd":
-    case "trimRight":
-      result = value.trimEnd()
-      break
-    // Locale/options arguments are ignored: comparison runs with the host default locale, and
-    // the common use is a sort comparator where any consistent order works.
-    case "localeCompare":
-      result = value.localeCompare(str(0))
-      break
-    case "normalize": {
-      const form = optStr(0)
-      try {
-        result = value.normalize(form)
-      } catch {
-        throw new InterpreterRuntimeError(
-          `String.normalize expects the form "NFC", "NFD", "NFKC", or "NFKD" (got ${JSON.stringify(form)}).`,
-          node,
-        ).as("RangeError")
-      }
-      break
-    }
-    case "split": {
-      if (args.length === 0) {
-        result = [value]
-        break
-      }
-      if (args[0] instanceof SandboxRegExp) {
-        result = value.split((args[0] as SandboxRegExp).regex, optNum(1))
-        break
-      }
-      const requestedLimit = optNum(1)
-      result = value.split(str(0), requestedLimit === undefined ? undefined : requestedLimit >>> 0)
-      break
-    }
-    case "slice":
-      result = value.slice(optNum(0), optNum(1))
-      break
-    case "includes":
-      result = value.includes(str(0), optNum(1))
-      break
-    case "startsWith":
-      result = value.startsWith(str(0), optNum(1))
-      break
-    case "endsWith":
-      result = value.endsWith(str(0), optNum(1))
-      break
-    case "indexOf":
-      result = value.indexOf(str(0), optNum(1))
-      break
-    case "lastIndexOf":
-      result = value.lastIndexOf(str(0), optNum(1))
-      break
-    case "replace":
-    case "replaceAll": {
-      if (args[0] instanceof SandboxRegExp) {
-        const pattern = (args[0] as SandboxRegExp).regex
-        const replacement = str(1)
-        if (name === "replaceAll" && !pattern.global) {
-          throw new InterpreterRuntimeError(
-            `String.replaceAll requires a regular expression with the global (g) flag: write /${pattern.source}/${pattern.flags}g, or use String.replace to replace only the first match.`,
-            node,
-          )
-        }
-        result = name === "replace" ? value.replace(pattern, replacement) : value.replaceAll(pattern, replacement)
-        break
-      }
-      if (name === "replace") {
-        result = value.replace(str(0), str(1))
-        break
-      }
-      result = value.replaceAll(str(0), str(1))
-      break
-    }
-    case "match": {
-      const pattern = toHostRegex(args[0], name, node)
-      const matched = value.match(pattern)
-      if (matched === null) return null
-      // A global match is a plain array of matched strings; a non-global match carries
-      // index/groups own properties, so bypass the copying data checkpoint to keep them.
-      if (pattern.global) return boundedData(matched, "String.match result")
-      return matchToValue(matched)
-    }
-    case "matchAll": {
-      const pattern = toHostRegex(args[0], name, node, "g")
-      if (!pattern.global) {
-        throw new InterpreterRuntimeError(
-          `String.matchAll requires a regular expression with the global (g) flag: write /${pattern.source}/${pattern.flags}g, or use String.match for a single match.`,
-          node,
-        )
-      }
-      // Materialized as an array (not an iterator); each entry is a match array with
-      // index/groups own properties. Match count is bounded by the subject length.
-      return Array.from(value.matchAll(pattern), matchToValue)
-    }
-    case "search": {
-      result = value.search(toHostRegex(args[0], name, node))
-      break
-    }
-    case "repeat": {
-      const count = num(0)
-      if (!Number.isFinite(count) || count < 0)
-        throw new InterpreterRuntimeError("String.repeat expects a finite non-negative count.", node)
-      result = value.repeat(count)
-      break
-    }
-    case "padStart":
-      result = value.padStart(num(0), optStr(1))
-      break
-    case "padEnd":
-      result = value.padEnd(num(0), optStr(1))
-      break
-    case "charAt":
-      result = value.charAt(optNum(0) ?? 0)
-      break
-    case "at":
-      result = value.at(optNum(0) ?? 0)
-      break
-    case "substring":
-      result = value.substring(optNum(0) ?? 0, optNum(1))
-      break
-    case "substr":
-      result = value.substr(optNum(0) ?? 0, optNum(1))
-      break
-    // JS charCodeAt returns NaN out of range; NaN flows as an ordinary in-sandbox value
-    // (normalized to null only at the data boundary - see copyOut), so return it as-is.
-    case "charCodeAt":
-      result = value.charCodeAt(optNum(0) ?? 0)
-      break
-    case "codePointAt":
-      result = value.codePointAt(optNum(0) ?? 0)
-      break
-    case "toString":
-      result = value
-      break
-    case "concat": {
-      result = value.concat(...args.map((_, index) => str(index)))
-      break
-    }
-    default:
-      throw new InterpreterRuntimeError(`String method '${name}' is not available in CodeMode.`, node)
-  }
-  return boundedData(result, `String.${name} result`)
-}
-
 const invokeArrayStatic = (name: string, args: Array<unknown>, node: AstNode): unknown => {
   switch (name) {
     case "isArray":
@@ -599,6 +426,20 @@
   return out
 }
 
+function nativeResult(reply: Extract<Reply, { ok: true }>, label: string, node: AstNode): unknown {
+  const result = reply.result
+  switch (result.kind) {
+    case "boolean":
+    case "number":
+    case "string":
+    case "strings": return boundedData(result.value, label)
+    case "match": return result.value === null ? null : fromWireMatch(result.value)
+    case "matches": return result.value.map(fromWireMatch)
+    case "split": return boundedData(result.value.map(fromWireCapture), label)
+    default: throw new InterpreterRuntimeError("Native regular expression operation returned an incompatible result.", node)
+  }
+}
+
 class Interpreter<R> {
   private scopes: Array<Map<string, Binding>>
   private readonly invokeTool: (path: ReadonlyArray<string>, args: Array<unknown>) => Effect.Effect<unknown, unknown, R>
@@ -606,6 +447,7 @@
   // ToolRuntime.make like invokeTool: the interpreter never holds the tree itself.
   private readonly toolKeys: (path: ReadonlyArray<string>) => ReadonlyArray<string>
   private readonly logs: Array<string>
+  private readonly native: Driver | undefined
   private lastValue: unknown
   // Caps how many eagerly forked tool calls run at once (the parallel-call concurrency cap).
   private readonly callPermits: Semaphore.Semaphore
@@ -618,12 +460,14 @@
     invokeTool: (path: ReadonlyArray<string>, args: Array<unknown>) => Effect.Effect<unknown, unknown, R>,
     toolKeys: (path: ReadonlyArray<string>) => ReadonlyArray<string>,
     logs: Array<string> = [],
+    native?: Driver,
   ) {
     const globalScope = new Map<string, Binding>()
     this.scopes = [globalScope]
     this.invokeTool = invokeTool
     this.toolKeys = toolKeys
     this.logs = logs
+    this.native = native
     this.lastValue = undefined
     this.callPermits = Semaphore.makeUnsafe(TOOL_CALL_CONCURRENCY)
     globalScope.set("tools", { mutable: false, value: new ToolReference([]) })
@@ -1410,9 +1254,7 @@
         // sandbox regex from those (the host `value` instance is never exposed).
         const regex = node.regex
         if (isRecord(regex) && typeof regex.pattern === "string") {
-          return Effect.sync(() =>
-            this.constructRegExp([regex.pattern, typeof regex.flags === "string" ? regex.flags : ""], node),
-          )
+          return this.constructRegExp([regex.pattern, typeof regex.flags === "string" ? regex.flags : ""], node)
         }
         return Effect.sync(() => boundedData(node.value, "Literal"))
       }
@@ -1492,7 +1334,7 @@
           case "Date":
             return self.constructDate(args)
           case "RegExp":
-            return self.constructRegExp(args, node)
+            return yield* self.constructRegExp(args, node)
           case "Map":
             return self.constructMap(args[0], node)
           case "Set":
@@ -1521,32 +1363,78 @@
     return new SandboxDate(new Date(...(parts as [number, number])).getTime())
   }
 
-  private constructRegExp(args: Array<unknown>, node: AstNode): SandboxRegExp {
-    const first = args[0]
-    const pattern =
-      first instanceof SandboxRegExp ? first.regex.source : first === undefined ? "" : coerceToString(first)
-    const flagsArg = args[1]
-    if (flagsArg !== undefined && typeof flagsArg !== "string") {
-      throw new InterpreterRuntimeError(
-        `RegExp flags must be a string of flag characters (e.g. "g", "gi"), not ${flagsArg === null ? "null" : typeof flagsArg}.`,
-        node,
-      )
-    }
-    const flags = flagsArg ?? (first instanceof SandboxRegExp ? first.regex.flags : "")
-    try {
-      return new SandboxRegExp(pattern, flags)
-    } catch (error) {
-      // Say which part was rejected and how to fix it, instead of passing the engine
-      // message through bare. A flags failure names the flags; a pattern failure gets the
-      // escaping hint (the usual cause is an unescaped metacharacter in a built-up string).
-      const reason = regexFailureReason(error)
-      throw new InterpreterRuntimeError(
-        /flag/i.test(reason)
-          ? `new RegExp(...) received invalid flags ${JSON.stringify(flags)} (${reason}). Valid flags are d, g, i, m, s, u, v, and y.`
-          : `new RegExp(...) received ${JSON.stringify(pattern)}, which is not a valid regular expression pattern (${reason}). ${escapeRegexHint}`,
-        node,
-      ).as("SyntaxError")
-    }
+  private constructRegExp(args: Array<unknown>, node: AstNode, method?: string): Effect.Effect<SandboxRegExp, unknown> {
+    return Effect.suspend(() => {
+      const first = args[0]
+      const pattern = first instanceof SandboxRegExp ? first.source : first === undefined ? "" : coerceToString(first)
+      const flagsArg = args[1]
+      if (flagsArg !== undefined && typeof flagsArg !== "string") {
+        throw new InterpreterRuntimeError(
+          `RegExp flags must be a string of flag characters (e.g. "g", "gi"), not ${flagsArg === null ? "null" : typeof flagsArg}.`,
+          node,
+        )
+      }
+      const flags = flagsArg ?? (first instanceof SandboxRegExp ? first.flags : "")
+      const invalid = (error: unknown) => {
+        const reason = regexFailureReason(error)
+        return new InterpreterRuntimeError(
+          method !== undefined
+            ? `String.${method} received the string ${JSON.stringify(pattern)}, which is not a valid regular expression pattern (${reason}). ${escapeRegexHint}`
+            : /flag/i.test(reason)
+              ? `new RegExp(...) received invalid flags ${JSON.stringify(flags)} (${reason}). Valid flags are d, g, i, m, s, u, v, and y.`
+              : `new RegExp(...) received ${JSON.stringify(pattern)}, which is not a valid regular expression pattern (${reason}). ${escapeRegexHint}`,
+          node,
+        ).as("SyntaxError")
+      }
+      if (!this.native) return Effect.try({ try: () => new SandboxRegExp(pattern, flags), catch: invalid })
+      return this.native.run(() => ({ version: 1, operation: "construct", pattern, flags }), node).pipe(Effect.map((reply) => {
+        if (!reply.ok) throw invalid(reply.message)
+        return SandboxRegExp.fromState(reply.regex)
+      }))
+    })
+  }
+
+  private runNative(factory: () => Request, node: AstNode, pattern: SandboxRegExp): Effect.Effect<Extract<Reply, { ok: true }>, unknown> {
+    if (!this.native) return Effect.fail(new InterpreterRuntimeError("Native regular expression executor is unavailable for timed execution.", node))
+    return this.native.run(factory, node, (reply) => {
+      if (reply.regex !== undefined) pattern.updateState(reply.regex)
+    }).pipe(Effect.map((reply) => {
+      if (!reply.ok) throw new InterpreterRuntimeError(reply.message, node).as(reply.name)
+      return reply
+    }))
+  }
+
+  private invokeFiniteString(value: string, name: string, args: Array<unknown>, node: AstNode): Effect.Effect<unknown, unknown> {
+    const self = this
+    return Effect.gen(function* () {
+      const input = args[0]
+      if (!(input instanceof SandboxRegExp) && typeof input !== "string") {
+        throw new InterpreterRuntimeError(
+          `String.${name} expects a regular expression (a /pattern/flags literal or new RegExp(...)) or a string pattern, not ${input === null ? "null" : typeof input}.`, node,
+        )
+      }
+      const pattern = input instanceof SandboxRegExp ? input : yield* self.constructRegExp([input, name === "matchAll" ? "g" : ""], node, name)
+      if ((name === "matchAll" || name === "replaceAll") && !pattern.flags.includes("g")) {
+        throw new InterpreterRuntimeError(name === "matchAll"
+          ? `String.matchAll requires a regular expression with the global (g) flag: write /${pattern.source}/${pattern.flags}g, or use String.match for a single match.`
+          : `String.replaceAll requires a regular expression with the global (g) flag: write /${pattern.source}/${pattern.flags}g, or use String.replace to replace only the first match.`, node)
+      }
+      const reply = yield* self.runNative((): Request => {
+        const regex = pattern.state()
+        if (name === "split") {
+          if (args[1] !== undefined && typeof args[1] !== "number")
+            throw new InterpreterRuntimeError("String.split expects argument 2 to be a number.", node)
+          return { version: 1, operation: "split", regex, subject: value, ...(args[1] === undefined ? {} : { limit: args[1] >>> 0 }) }
+        }
+        if (name === "replace" || name === "replaceAll") {
+          if (typeof args[1] !== "string") throw new InterpreterRuntimeError(`String.${name} expects argument 2 to be a string.`, node)
+          return { version: 1, operation: name, regex, subject: value, replacement: args[1] }
+        }
+        if (name === "match" || name === "matchAll" || name === "search") return { version: 1, operation: name, regex, subject: value }
+        throw new InterpreterRuntimeError(`String.${name} is not a native regular expression operation.`, node)
+      }, node, pattern)
+      return nativeResult(reply, `String.${name} result`, node)
+    })
   }
 
   private constructMap(init: unknown, node: AstNode): SandboxMap {
@@ -2266,6 +2154,9 @@
       ) {
         return this.invokeStringReplacer(ref.receiver, ref.name, args, node)
       }
+      if (this.native && (["match", "matchAll", "search"].includes(ref.name) ||
+        (args[0] instanceof SandboxRegExp && ["split", "replace", "replaceAll"].includes(ref.name))))
+        return this.invokeFiniteString(ref.receiver, ref.name, args, node)
       return Effect.succeed(invokeStringMethod(ref.receiver, ref.name, args, node))
     }
     if (typeof ref.receiver === "number") {
@@ -2278,7 +2169,13 @@
       return Effect.succeed(invokeDateMethod(ref.receiver, ref.name, node))
     }
     if (ref.receiver instanceof SandboxRegExp) {
-      return Effect.succeed(invokeRegExpMethod(ref.receiver, ref.name, args, node))
+      const pattern = ref.receiver
+      if (this.native && (ref.name === "test" || ref.name === "exec")) {
+        const operation = ref.name
+        return this.runNative(() => ({ version: 1, operation, regex: pattern.state(), subject: coerceToString(args[0]) }), node, pattern)
+          .pipe(Effect.map((reply) => nativeResult(reply, `RegExp.${operation} result`, node)))
+      }
+      return Effect.succeed(invokeRegExpMethod(pattern, ref.name, args, node))
     }
     if (ref.receiver instanceof SandboxMap) {
       return this.invokeMapMethod(ref.receiver, ref.name, args, node)
@@ -2323,24 +2220,30 @@
     }
 
     const pattern = args[0]
-    if (pattern instanceof SandboxRegExp) {
-      if (name === "replaceAll" && !pattern.regex.global) {
-        throw new InterpreterRuntimeError(
-          `String.replaceAll requires a regular expression with the global (g) flag: write /${pattern.regex.source}/${pattern.regex.flags}g, or use String.replace to replace only the first match.`,
-          node,
-        )
-      }
-      if (name === "replace") value.replace(pattern.regex, collect)
-      else value.replaceAll(pattern.regex, collect)
-    } else {
-      if (typeof pattern !== "string") {
-        throw new InterpreterRuntimeError(`String.${name} expects argument 1 to be a string.`, node)
-      }
-      if (name === "replace") value.replace(pattern, collect)
-      else value.replaceAll(pattern, collect)
-    }
+    if (pattern instanceof SandboxRegExp && name === "replaceAll" && !pattern.flags.includes("g")) {
+      throw new InterpreterRuntimeError(
+        `String.replaceAll requires a regular expression with the global (g) flag: write /${pattern.source}/${pattern.flags}g, or use String.replace to replace only the first match.`, node,
+      )
+    }
+    const collected = this.native && pattern instanceof SandboxRegExp
+      ? this.runNative(() => ({ version: 1, operation: name === "replace" ? "collectReplace" : "collectReplaceAll", regex: pattern.state(), subject: value }), node, pattern)
+        .pipe(Effect.map((reply) => {
+          if (reply.result.kind !== "replacements") throw new InterpreterRuntimeError(`String.${name} produced an invalid replacement match.`, node)
+          for (const match of reply.result.value) matches.push({ match: match.match, offset: match.offset, args: replacementArgs(match, value) })
+        }))
+      : Effect.sync(() => {
+        if (pattern instanceof SandboxRegExp) {
+          if (name === "replace") value.replace(pattern.native(), collect)
+          else value.replaceAll(pattern.native(), collect)
+          return
+        }
+        if (typeof pattern !== "string") throw new InterpreterRuntimeError(`String.${name} expects argument 1 to be a string.`, node)
+        if (name === "replace") value.replace(pattern, collect)
+        else value.replaceAll(pattern, collect)
+      })
 
     return Effect.gen(function* () {
+      yield* collected
       const output: Array<string> = []
       let end = 0
       for (const match of matches) {
@@ -3033,7 +2936,7 @@
       }
       if (objectValue instanceof SandboxRegExp) {
         if (typeof key === "string" && regexpProperties.has(key)) {
-          return new ComputedValue((objectValue.regex as unknown as Record<string, unknown>)[key])
+          return new ComputedValue(objectValue.read(key))
         }
         if (typeof key === "string" && regexpMethods.has(key)) return new IntrinsicReference(objectValue, key)
         return new ComputedValue(undefined)
@@ -3341,70 +3244,86 @@
   options: ExecuteOptions<Tools>,
   limits: ResolvedExecutionLimits,
   searchIndex: ToolRuntime.DiscoveryPlan["searchIndex"],
-): Effect.Effect<Result, never, Services<Tools>> => {
-  const hooks = {
-    ...(options.onToolCallStart === undefined ? {} : { onToolCallStart: options.onToolCallStart }),
-    ...(options.onToolCallEnd === undefined ? {} : { onToolCallEnd: options.onToolCallEnd }),
-  }
-  const tools = ToolRuntime.make(
-    (options.tools ?? {}) as HostTools<Services<Tools>>,
-    limits.maxToolCalls,
-    searchIndex,
-    hooks,
-  )
-  const logs: Array<string> = []
-  const logged = () => (logs.length > 0 ? { logs: [...logs] } : {})
-
-  if (options.code.trim().length === 0) {
-    return Effect.succeed({
-      ok: false,
-      error: { kind: "ParseError", message: "Code cannot be empty." },
-      toolCalls: tools.calls,
+): Effect.Effect<Result, never, Services<Tools>> =>
+  Effect.suspend((): Effect.Effect<Result, never, Services<Tools>> => {
+    const deadline = limits.timeoutMs === undefined ? undefined : performance.now() + limits.timeoutMs
+    const guard = Effect.suspend(() =>
+      deadline !== undefined && performance.now() >= deadline ? Effect.never : Effect.void,
+    )
+    const native = deadline === undefined ? undefined : makeDriver(deadline, guard)
+    const hooks = {
+      ...(options.onToolCallStart === undefined ? {} : { onToolCallStart: options.onToolCallStart }),
+      ...(options.onToolCallEnd === undefined ? {} : { onToolCallEnd: options.onToolCallEnd }),
+    }
+    const tools = ToolRuntime.make(
+      (options.tools ?? {}) as HostTools<Services<Tools>>,
+      limits.maxToolCalls,
+      searchIndex,
+      hooks,
+      native === undefined ? guard : native.idle.pipe(Effect.andThen(guard)),
+    )
+    const logs: Array<string> = []
+    const logged = () => (logs.length > 0 ? { logs: [...logs] } : {})
+
+    const operation = Effect.gen(function* () {
+      if (options.code.trim().length === 0) {
+        return {
+          ok: false,
+          error: { kind: "ParseError", message: "Code cannot be empty." },
+          toolCalls: [...tools.calls],
+        } satisfies Result
+      }
+      const program = parseProgram(options.code, native !== undefined)
+      const interpreter = new Interpreter<Services<Tools>>(tools.invoke, tools.keys, logs, native)
+      const value = yield* interpreter.run(program)
+      const result = copyOut(copyIn(value, "Execution result"), true) as DataValue
+      const success = {
+        ok: true,
+        value: result,
+        ...logged(),
+        toolCalls: [...tools.calls],
+      } satisfies Result
+      return limits.maxOutputBytes === undefined ? success : boundOutput(success, limits.maxOutputBytes)
+    }).pipe((program) => {
+      const timeoutMs = limits.timeoutMs
+      if (deadline === undefined) return program
+      return Effect.gen(function* () {
+        // Start the race's timer before parsing or a synchronous first host activity can run.
+        yield* Effect.yieldNow
+        const outcome = yield* Effect.exit(program)
+        if (Exit.isFailure(outcome) && Cause.hasInterruptsOnly(outcome.cause)) return yield* outcome
+        yield* guard
+        return yield* outcome
+      }).pipe(
+        Effect.timeoutOrElse({
+          duration: Math.max(0, deadline - performance.now()),
+          orElse: () =>
+            Effect.succeed({
+              ok: false,
+              error: { kind: "TimeoutExceeded", message: `Execution timed out after ${timeoutMs}ms.` },
+              ...logged(),
+              toolCalls: [...tools.calls],
+            } satisfies Result),
+        }),
+      )
     })
-  }
-
-  const operation = Effect.gen(function* () {
-    const program = parseProgram(options.code)
-    const interpreter = new Interpreter<Services<Tools>>(tools.invoke, tools.keys, logs)
-    const value = yield* interpreter.run(program)
-    const result = copyOut(copyIn(value, "Execution result"), true) as DataValue
-    return {
-      ok: true,
-      value: result,
-      ...logged(),
-      toolCalls: tools.calls,
-    } satisfies Result
-  }).pipe((program) => {
-    const timeoutMs = limits.timeoutMs
-    if (timeoutMs === undefined) return program
-    return program.pipe(
-      Effect.timeoutOrElse({
-        duration: timeoutMs,
-        orElse: () =>
-          Effect.succeed({
-            ok: false,
-            error: { kind: "TimeoutExceeded", message: `Execution timed out after ${timeoutMs}ms.` },
-            ...logged(),
-            toolCalls: tools.calls,
-          } satisfies Result),
-      }),
+
+    return operation.pipe(
+      Effect.catchCause((cause) =>
+        Cause.hasInterruptsOnly(cause)
+          ? Effect.interrupt
+          : Effect.succeed({
+              ok: false,
+              error: normalizeError(Cause.squash(cause)),
+              ...logged(),
+              toolCalls: [...tools.calls],
+            } satisfies Result),
+      ),
+      Effect.map((result) =>
+        result.ok || limits.maxOutputBytes === undefined ? result : boundOutput(result, limits.maxOutputBytes),
+      ),
     )
   })
-
-  return operation.pipe(
-    Effect.catchCause((cause) =>
-      Cause.hasInterruptsOnly(cause)
-        ? Effect.interrupt
-        : Effect.succeed({
-            ok: false,
-            error: normalizeError(Cause.squash(cause)),
-            ...logged(),
-            toolCalls: tools.calls,
-          } satisfies Result),
-    ),
-    Effect.map((result) => (limits.maxOutputBytes === undefined ? result : boundOutput(result, limits.maxOutputBytes))),
-  )
-}
 
 const utf8ByteLength = (value: string): number => new TextEncoder().encode(value).byteLength
 
````

## R123-D024 — packages/codemode/src/stdlib/regexp.ts

H: 2680 bytes; SHA256 `831df9cbf7b6ad3814a99cfaefbc520ba611b9883b6276077aa769383c94fde4`; Git blob `eac123bc16c981317f508815b63922a213c16076`.
C: 2689 bytes; SHA256 `0e043cb53864e4b983cf5cf26b27248b0ed7dd1ef0d11020f19fbc90ef4b08ce`; Git blob `65a65a78ba17a2bbca77e1eefae7c927d6426542`.
Full source files: `captures/blobs/eac123bc16c981317f508815b63922a213c16076.txt`, `captures/blobs/65a65a78ba17a2bbca77e1eefae7c927d6426542.txt`.
Diff: `diffs/R123-D024.diff`; 1085 bytes; SHA256 `86de3b92acdaf684386804a254c1a6a6bb900e2bfdd5a0f68563aaf795809bd0`.

````diff
--- H/packages/codemode/src/stdlib/regexp.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/src/stdlib/regexp.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -19,7 +19,7 @@
   'To match special characters like ( ) [ ] { } + * ? . literally, escape them with a backslash (e.g. "\\\\(") or test for them with String.includes instead.'
 
 export const toHostRegex = (arg: unknown, method: string, node: AstNode, extraFlags = ""): RegExp => {
-  if (arg instanceof SandboxRegExp) return arg.regex
+  if (arg instanceof SandboxRegExp) return arg.native()
   if (typeof arg === "string") {
     try {
       return new RegExp(arg, extraFlags)
@@ -57,9 +57,9 @@
 ): unknown => {
   switch (name) {
     case "test":
-      return value.regex.test(coerceToString(args[0]))
+      return value.native().test(coerceToString(args[0]))
     case "exec": {
-      const matched = value.regex.exec(coerceToString(args[0]))
+      const matched = value.native().exec(coerceToString(args[0]))
       return matched === null ? null : matchToValue(matched)
     }
     case "toString":
````

## R123-D025 — packages/codemode/src/stdlib/value.ts

H: 3383 bytes; SHA256 `ab7399b36f12f51f437c81af56e4809ad4cf12cb1bf85563d882c4c248a0fccc`; Git blob `ab40dc07ddb5f41a8ad944e06c0ce34234e8b453`.
C: 3371 bytes; SHA256 `d6a82452550f53d6e7c2cf05a5bbc84602c27ff86086d3b8a42f3d07ce6c7abb`; Git blob `512f279c82785384a26450016528d5ff3b5b50e5`.
Full source files: `captures/blobs/ab40dc07ddb5f41a8ad944e06c0ce34234e8b453.txt`, `captures/blobs/512f279c82785384a26450016528d5ff3b5b50e5.txt`.
Diff: `diffs/R123-D025.diff`; 712 bytes; SHA256 `3d039f21b88baa0933b9141347ce63dd100a31587ce72d74393ce3df93500bef`.

````diff
--- H/packages/codemode/src/stdlib/value.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/src/stdlib/value.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -32,7 +32,7 @@
   if (value === undefined) return "undefined"
   if (value instanceof SandboxDate)
     return Number.isFinite(value.time) ? new Date(value.time).toISOString() : "Invalid Date"
-  if (value instanceof SandboxRegExp) return `/${value.regex.source}/${value.regex.flags}`
+  if (value instanceof SandboxRegExp) return `/${value.source}/${value.flags}`
   if (value instanceof SandboxMap) return "[object Map]"
   if (value instanceof SandboxSet) return "[object Set]"
   if (value instanceof SandboxURL) return value.url.href
````

## R123-D026 — packages/codemode/src/tool-runtime.ts

H: 33711 bytes; SHA256 `4b10bd31a9c10104a0248e8f614cb7274c964eb8efddcce749382361bcd65d20`; Git blob `f4ccc61d4c49a4f7572906559e5a4e2a11acdec9`.
C: 33836 bytes; SHA256 `26be47d638c1f7f064f0b24b90eb56fad2bc0c648ec2c02a8da1826410351b14`; Git blob `5c721d39586c8baf2ff8aab56b22dba0024540ea`.
Full source files: `captures/blobs/f4ccc61d4c49a4f7572906559e5a4e2a11acdec9.txt`, `captures/blobs/5c721d39586c8baf2ff8aab56b22dba0024540ea.txt`.
Diff: `diffs/R123-D026.diff`; 1682 bytes; SHA256 `ba3024a9cb5ff3e2480b466af97ca1271593fa49b98a1d5711c2546be7501910`.

````diff
--- H/packages/codemode/src/tool-runtime.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/src/tool-runtime.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -225,7 +225,7 @@
     // Host instances cannot normally reach an intra-sandbox checkpoint (tool results cross
     // the boundary first), but wrap them defensively rather than degrading to JSON forms.
     if (value instanceof Date) return new SandboxDate(value.getTime())
-    if (value instanceof RegExp) return new SandboxRegExp(value.source, value.flags)
+    if (value instanceof RegExp) return SandboxRegExp.fromState({ source: value.source, flags: value.flags, lastIndex: 0 })
     if (value instanceof Map) {
       const wrapped = new SandboxMap()
       for (const [key, item] of value.entries()) {
@@ -711,6 +711,7 @@
   maxToolCalls: number | undefined,
   searchIndex: ReadonlyArray<SearchEntry>,
   hooks?: ToolCallHooks<R>,
+  guard: Effect.Effect<void> = Effect.void,
 ): ToolRuntime<R> => {
   const calls: Array<ToolCall> = []
   const callableTools = {
@@ -758,6 +759,7 @@
     keys: (path) => namespaceKeys(callableTools, path),
     invoke: (path, args) =>
       Effect.gen(function* () {
+        yield* guard
         const name = path.join(".")
         const externalArgs = args.map((arg) => copyOut(copyIn(arg, `Arguments for tool '${name}'`)))
         const call = { name }
@@ -779,6 +781,7 @@
         }
         const input = isDefinition(tool) ? describedInput : externalArgs
         const index = yield* recordAndObserve(input)
+        yield* guard
         const currentCall = { index, name, input }
         if (isDefinition(tool)) {
           return yield* observeEnd(
````

## R123-D027 — packages/codemode/src/values.ts

H: 1250 bytes; SHA256 `61069ee6cec59ded1c14f1214d243e91fd59cd27ab78d3851ca2112aade745a9`; Git blob `4ca305d815ebf5cce00f396e79e657a88fcb26a0`.
C: 3442 bytes; SHA256 `54b2f14cb4b22a3b5f0338094706b635657c25f777701e7f1683494749dae8c2`; Git blob `f3c309caf50152bfb6cd81c69474b41ad8954c3d`.
Full source files: `captures/blobs/4ca305d815ebf5cce00f396e79e657a88fcb26a0.txt`, `captures/blobs/f3c309caf50152bfb6cd81c69474b41ad8954c3d.txt`.
Diff: `diffs/R123-D027.diff`; 2823 bytes; SHA256 `0c200d6021e5e9c270ad42a90c061013fd9c75cb9eedc9e8e85b19360fcd1bbf`.

````diff
--- H/packages/codemode/src/values.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/codemode/src/values.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,5 @@
 import type { Effect, Fiber } from "effect"
+import type { State } from "./native-regex.js"
 
 export class SandboxPromise {
   interrupted = false
@@ -13,9 +14,60 @@
 }
 
 export class SandboxRegExp {
-  readonly regex: RegExp
-  constructor(pattern: string, flags: string) {
-    this.regex = new RegExp(pattern, flags)
+  declare readonly regex: RegExp
+  #metadata: State
+  #native: RegExp | undefined
+
+  constructor(pattern: string, flags: string, metadata?: State) {
+    Object.defineProperty(this, "regex", { enumerable: true, get: () => {
+      if (!this.#native) throw new Error("Metadata-only regular expressions require explicit native execution")
+      return this.#native
+    } })
+    if (metadata) {
+      this.#metadata = { ...metadata }
+      return
+    }
+    this.#native = new RegExp(pattern, flags)
+    this.#metadata = { source: this.#native.source, flags: this.#native.flags, lastIndex: 0 }
+  }
+
+  // Metadata seam: finite execution will construct only from a validated isolated reply.
+  static fromState(state: State): SandboxRegExp {
+    return new SandboxRegExp(state.source, state.flags, state)
+  }
+
+  get source() { return this.#metadata.source }
+  get flags() { return this.#metadata.flags }
+  get lastIndex() { return this.#native ? this.#native.lastIndex : this.#metadata.lastIndex }
+
+  /** Explicit untimed native path. Finite evaluation must never call this method. */
+  native(): RegExp {
+    if (this.#native) return this.#native
+    const native = new RegExp(this.source, this.flags)
+    native.lastIndex = this.#metadata.lastIndex
+    this.#native = native
+    return native
+  }
+
+  state(): State { return { source: this.source, flags: this.flags, lastIndex: this.lastIndex } }
+  updateState(state: State): void {
+    if (state.source !== this.source || state.flags !== this.flags)
+      throw new Error("Regular expression state cannot change source or flags")
+    this.#metadata = { ...state }
+    if (this.#native) this.#native.lastIndex = state.lastIndex
+  }
+
+  read(name: string): string | number | boolean | undefined {
+    if (name === "source") return this.source
+    if (name === "flags") return this.flags
+    if (name === "lastIndex") return this.lastIndex
+    if (name === "global") return this.flags.includes("g")
+    if (name === "ignoreCase") return this.flags.includes("i")
+    if (name === "multiline") return this.flags.includes("m")
+    if (name === "sticky") return this.flags.includes("y")
+    if (name === "unicode") return this.flags.includes("u")
+    if (name === "dotAll") return this.flags.includes("s")
+    return undefined
   }
 }
 
````

## R123-D028 — packages/llm/README.md

H: 4258 bytes; SHA256 `148618e2abd7655c2baf25fa2157d6ea6792be1dbc27222eb97549e5e57cdc16`; Git blob `e2802692a2f1f079a4157ae8eee301a68e29e5e1`.
C: 7595 bytes; SHA256 `aedd15cbc494ed0f94f1aa141a6658412e4e938687cf5d502901993421551c39`; Git blob `a3ccf1f4a07fac6d567bcd35e131e590987b984a`.
Full source files: `captures/blobs/e2802692a2f1f079a4157ae8eee301a68e29e5e1.txt`, `captures/blobs/a3ccf1f4a07fac6d567bcd35e131e590987b984a.txt`.
Diff: `diffs/R123-D028.diff`; 3780 bytes; SHA256 `1963fb2d25886111e76ecb750d43d90bac9899779d98cf5309c7e2ddcbd971d3`.

````diff
--- H/packages/llm/README.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/README.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -25,6 +25,39 @@
 ```
 
 Use `LLMClient.stream(request)` for incremental `LLMEvent`s; the event shape is the same across all protocols. Provide `WebSocketExecutor.layer` as well for WebSocket routes. `example/tutorial.ts` is a longer walkthrough.
+
+A fully consumed stream must end with a normalized `finish` or `provider-error` event. A truncated provider response fails instead of appearing complete; cancellation and partial downstream consumption retain their cancellation semantics. Protocols that emit their terminal event when the response ends remain supported.
+
+WebSocket receive buffering is bounded to 128 messages. When a stalled consumer lets the queue overflow, the stream reports a transport failure and closes the socket with code 1011; frames are never silently dropped.
+
+HTTP and WebSocket streams share `RequestAdmission` within an LLM client: eight active requests per provider, endpoint
+origin and credential, with queues of up to 128 per identity and 1,024 total. The native runner supplies a host-owned
+`RequestAdmission.Caller` for each Session: queued callers take turns, each caller retains FIFO order, and one caller
+can queue at most sixteen requests by default. This identity does not split the credential quota and is never sent
+to the provider. Requests without a caller retain ordinary FIFO order. Slots last through response consumption
+and release on failure or cancellation. Queue overflow is an explicit admission error, before transport execution.
+Authentication fingerprints stay private; diagnostics contain only aggregate counts. AWS request signatures and Session
+affinity headers do not create separate quotas. Embedders can supply `RequestAdmission.Service` with `make(limits)` to share
+one queue across client layers or choose measured deployment limits. Custom transports should use the runtime admission
+service around their full stream, as the built-in transports do.
+
+Retryable HTTP status failures respect the provider's complete `Retry-After` delay. Exponential backoff limits apply only
+when the provider supplies no delay; consumed streams and uncertain side effects are never retried by this layer.
+
+Request diagnostics also emit Effect-native metrics into the current `Metric.MetricRegistry`:
+
+| Metric | Meaning and fixed attributes |
+| --- | --- |
+| `orchestra.llm.request.wait.duration` | Histogram in milliseconds (`time_unit=milliseconds`). `kind` is `capacity` for a queued admission, `rate_limit` for an HTTP rate-limit retry, or `provider_retry` for another retryable HTTP failure. `outcome` is `completed`, `cancelled`, or `failed`. |
+| `orchestra.llm.provider.errors` | Counter for each HTTP error response (`source=http_status`), including each failed retry attempt, and each normalized provider-error event (`source=stream`). |
+
+Wait durations record elapsed time when waiting ends, including partial waits on cancellation. They exclude identity
+hashing, immediately admitted requests, response consumption, and a retry that was never scheduled. Queue rejection,
+local validation, transport failure without a provider response, and caller cancellation do not count as provider errors.
+HTTP failures propagated through the stream are counted only at the HTTP boundary. Metrics never label provider,
+model, endpoint, request, credential, or Session identity; ambient metric attributes are cleared for these emissions.
+Consumers can read `Metric.snapshot` or attach their Effect metric exporter to the same registry. Emitting metrics does
+not change retry eligibility, retry limits, credential quotas, or caller fairness.
 
 ## Entry points
 
````

## R123-D029 — packages/llm/example/call-sites.md

H: 21707 bytes; SHA256 `a50169cb3c92bf667e98dabb0c30cd3728dac8f8191dc1f1368c930c035e67b8`; Git blob `a63a13f98679dfee882640876b700397e09f8c4f`.
C: 21963 bytes; SHA256 `53e6ecfe0d96980b5ac87cd2b797181d558c557c875cc3956059d752c06abeb4`; Git blob `6bb3dee055db97bbc6136abbdd5f8ec04cb94d43`.
Full source files: `captures/blobs/a63a13f98679dfee882640876b700397e09f8c4f.txt`, `captures/blobs/6bb3dee055db97bbc6136abbdd5f8ec04cb94d43.txt`.
Diff: `diffs/R123-D029.diff`; 627 bytes; SHA256 `1e7442fc1f1c5a9ee6dc33c522bc045cf330c6bf9ea147efd3a356bdada56eeb`.

````diff
--- H/packages/llm/example/call-sites.md	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/example/call-sites.md	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,4 +1,6 @@
 # LLM Call Site Sketches
+
+> Path note: references to the removed `packages/orchestra` monolith retain their historical source context. For current implementation, use the [source path map](../../../docs/architecture/source-paths.md); old line numbers do not identify current code.
 
 Scratchpad for examples first, abstractions second. Current direction: routes
 execute, provider facades organize configured route sets, and models carry route
````

## R123-D030 — packages/llm/src/protocols/bedrock-converse.ts

H: 24231 bytes; SHA256 `cecbf39d8ec9a0d0837a9eb8e1f9a9966d16fc2c3d284c9e82806f8f0a5989df`; Git blob `c447a1a39d346a39dd29eab59e2f3413ab9f8850`.
C: 25234 bytes; SHA256 `b554137a466e4c6f0f446063055527a69dd99ec93c00c6881e25b3300125b1fa`; Git blob `bb9ab93d46420c45d3c4967913ebbf40b5ec43aa`.
Full source files: `captures/blobs/c447a1a39d346a39dd29eab59e2f3413ab9f8850.txt`, `captures/blobs/bb9ab93d46420c45d3c4967913ebbf40b5ec43aa.txt`.
Diff: `diffs/R123-D030.diff`; 4363 bytes; SHA256 `97323f18a67c7bc5bd7715a4aef4d8ac4cb947dcec65985b85e9e4a17a9cc005`.

````diff
--- H/packages/llm/src/protocols/bedrock-converse.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/protocols/bedrock-converse.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -199,9 +199,13 @@
   ),
   internalServerException: Schema.optional(Schema.Struct({ message: Schema.String })),
   modelStreamErrorException: Schema.optional(Schema.Struct({ message: Schema.String })),
+  modelTimeoutException: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
   validationException: Schema.optional(Schema.Struct({ message: Schema.String })),
   throttlingException: Schema.optional(Schema.Struct({ message: Schema.String })),
   serviceUnavailableException: Schema.optional(Schema.Struct({ message: Schema.String })),
+  accessDeniedException: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
+  resourceNotFoundException: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
+  unrecognizedException: Schema.optional(Schema.Struct({ name: Schema.String, message: Schema.String })),
 })
 type BedrockEvent = Schema.Schema.Type<typeof BedrockEvent>
 
@@ -460,7 +464,7 @@
   // Bedrock splits the finish into `messageStop` (carries `stopReason`) and
   // `metadata` (carries usage). Hold the terminal event in state so `onHalt`
   // can emit exactly one finish after both chunks have had a chance to arrive.
-  readonly pendingFinish: { readonly reason: FinishReason; readonly usage?: Usage } | undefined
+  readonly pendingFinish: { readonly reason?: FinishReason; readonly usage?: Usage } | undefined
   readonly hasToolCalls: boolean
   readonly lifecycle: Lifecycle.State
   readonly reasoningSignatures: Readonly<Record<number, string>>
@@ -583,16 +587,34 @@
 
     if (event.metadata) {
       const usage = mapUsage(event.metadata.usage)
-      return [{ ...state, pendingFinish: { reason: state.pendingFinish?.reason ?? "stop", usage } }, []] as const
-    }
-
-    if (event.internalServerException || event.modelStreamErrorException || event.serviceUnavailableException) {
+      // Usage alone is not a stop. messageStop is the only frame that names the reason.
+      return [{
+        ...state,
+        pendingFinish: { reason: state.pendingFinish?.reason, usage: usage ?? state.pendingFinish?.usage },
+      }, []] as const
+    }
+
+    if (
+      event.internalServerException ||
+      event.modelStreamErrorException ||
+      event.serviceUnavailableException ||
+      event.modelTimeoutException
+    ) {
       const message =
         event.internalServerException?.message ??
         event.modelStreamErrorException?.message ??
         event.serviceUnavailableException?.message ??
+        event.modelTimeoutException?.message ??
         "Bedrock Converse stream error"
       return [state, [LLMEvent.providerError({ message, retryable: true })]] as const
+    }
+    if (event.accessDeniedException || event.resourceNotFoundException || event.unrecognizedException) {
+      const message =
+        event.accessDeniedException?.message ??
+        event.resourceNotFoundException?.message ??
+        event.unrecognizedException?.message ??
+        "Bedrock Converse stream error"
+      return [state, [LLMEvent.providerError({ message, retryable: false })]] as const
     }
 
     if (event.validationException || event.throttlingException) {
@@ -615,18 +637,16 @@
 
 const framing = BedrockEventStream.framing(ADAPTER)
 
-const onHalt = (state: ParserState): ReadonlyArray<LLMEvent> =>
-  state.pendingFinish
-    ? (() => {
-        const events: LLMEvent[] = []
-        Lifecycle.finish(state.lifecycle, events, {
-          reason:
-            state.pendingFinish.reason === "stop" && state.hasToolCalls ? "tool-calls" : state.pendingFinish.reason,
-          usage: state.pendingFinish.usage,
-        })
-        return events
-      })()
-    : []
+const onHalt = (state: ParserState): ReadonlyArray<LLMEvent> => {
+  const reason = state.pendingFinish?.reason
+  if (!reason) return []
+  const events: LLMEvent[] = []
+  Lifecycle.finish(state.lifecycle, events, {
+    reason: reason === "stop" && state.hasToolCalls ? "tool-calls" : reason,
+    usage: state.pendingFinish?.usage,
+  })
+  return events
+}
 
 // =============================================================================
 // Protocol And Bedrock Route
````

## R123-D031 — packages/llm/src/protocols/bedrock-event-stream.ts

H: 3805 bytes; SHA256 `a5f10a507f7ffd7c0c0382ef7a772aaf2b5037791d31bcef1d775d3f28be45a8`; Git blob `d07d7de475993df317e4018b235b094ac9ec25d4`.
C: 4530 bytes; SHA256 `9f05212eba94c78d1c9bbca88e44e5d09221989acaa31eafefc4b629875f90c3`; Git blob `6fc770a4abda031e9abf76125b181b61c17e3171`.
Full source files: `captures/blobs/d07d7de475993df317e4018b235b094ac9ec25d4.txt`, `captures/blobs/6fc770a4abda031e9abf76125b181b61c17e3171.txt`.
Diff: `diffs/R123-D031.diff`; 1170 bytes; SHA256 `2fa2953a7f0192058584d76595947edef4a5d14aa90f970ef026af60984ca87e`.

````diff
--- H/packages/llm/src/protocols/bedrock-event-stream.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/protocols/bedrock-event-stream.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -68,6 +68,27 @@
         "Failed to parse Bedrock Converse event-stream payload",
       )) as Record<string, unknown>
       delete parsed.p
+      const known = new Set([
+        "contentBlockDelta",
+        "contentBlockStart",
+        "contentBlockStop",
+        "messageStart",
+        "messageStop",
+        "metadata",
+        "internalServerException",
+        "modelStreamErrorException",
+        "modelTimeoutException",
+        "validationException",
+        "throttlingException",
+        "serviceUnavailableException",
+        "accessDeniedException",
+        "resourceNotFoundException",
+      ])
+      if (!known.has(eventType) && eventType.endsWith("Exception")) {
+        const message = typeof parsed.message === "string" ? parsed.message : eventType
+        out.push({ unrecognizedException: { name: eventType, message } })
+        continue
+      }
       out.push({ [eventType]: parsed })
     }
     return [cursor, out] as const
````

## R123-D032 — packages/llm/src/protocols/gemini.ts

H: 18414 bytes; SHA256 `4e68b8c697969cdfdcd8324fd395e8af30fb0f09797fad1453d97c3efee5b610`; Git blob `c4bb9476a49dd6f53d98f323063cb67794b45f16`.
C: 18873 bytes; SHA256 `c8cbb8f3bc02dd5ba0ce5baaff2ff22b31d0edd9fea9e3ba55f28ee1006fd410`; Git blob `115d88729b7c2cd39715e751f540a9009c66e023`.
Full source files: `captures/blobs/c4bb9476a49dd6f53d98f323063cb67794b45f16.txt`, `captures/blobs/115d88729b7c2cd39715e751f540a9009c66e023.txt`.
Diff: `diffs/R123-D032.diff`; 1707 bytes; SHA256 `459911f125e09250bceb28f71029dc55b8f5c614a6b0ee14742fffec716b79b2`.

````diff
--- H/packages/llm/src/protocols/gemini.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/protocols/gemini.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -129,14 +129,20 @@
   finishReason: Schema.optional(Schema.String),
 })
 
+const GeminiPromptFeedback = Schema.Struct({
+  blockReason: Schema.optional(Schema.String),
+})
+
 const GeminiEvent = Schema.Struct({
   candidates: optionalArray(GeminiCandidate),
   usageMetadata: Schema.optional(GeminiUsage),
+  promptFeedback: Schema.optional(GeminiPromptFeedback),
 })
 type GeminiEvent = Schema.Schema.Type<typeof GeminiEvent>
 
 interface ParserState {
   readonly finishReason?: string
+  readonly blocked?: boolean
   readonly hasToolCalls: boolean
   readonly nextToolCallId: number
   readonly usage?: Usage
@@ -388,8 +394,9 @@
               googleMetadata({ thoughtSignature: state.reasoningSignature }),
             )
           : state.lifecycle
+        const mapped = mapFinishReason(state.finishReason, state.hasToolCalls)
         Lifecycle.finish(lifecycle, events, {
-          reason: mapFinishReason(state.finishReason, state.hasToolCalls),
+          reason: state.blocked && mapped === "unknown" ? "content-filter" : mapped,
           usage: state.usage,
         })
         return events
@@ -400,6 +407,12 @@
   const nextState = {
     ...state,
     usage: event.usageMetadata ? (mapUsage(event.usageMetadata) ?? state.usage) : state.usage,
+  }
+  if (event.promptFeedback?.blockReason) {
+    return Effect.succeed([
+      { ...nextState, finishReason: event.promptFeedback.blockReason, blocked: true },
+      [],
+    ] as const)
   }
   const candidate = event.candidates?.[0]
   if (!candidate?.content)
````

## R123-D033 — packages/llm/src/protocols/openai-responses.ts

H: 39876 bytes; SHA256 `3f097c0228e1d579c602569292b443459dc802bc8b9f10387e66c0c67beda46e`; Git blob `7281d1ba2fe664db26a0ff5fbf2cb0eb99aca503`.
C: 40034 bytes; SHA256 `c3bc0d11159648459e44c4d98a5aa4e3f24f690a2b73242a999e63f6f2fcb031`; Git blob `e694599a9bc043c0be8b96f9daa8d18f9126a9b9`.
Full source files: `captures/blobs/7281d1ba2fe664db26a0ff5fbf2cb0eb99aca503.txt`, `captures/blobs/e694599a9bc043c0be8b96f9daa8d18f9126a9b9.txt`.
Diff: `diffs/R123-D033.diff`; 966 bytes; SHA256 `88a567d4495d20af97888d93eb3b58a7eca21726b8dbfc5a331335f2a54b1927`.

````diff
--- H/packages/llm/src/protocols/openai-responses.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/protocols/openai-responses.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -573,8 +573,12 @@
 // Round-trip the full item as the structured result so consumers can extract
 // outputs / sources / status without re-decoding.
 const hostedToolResult = (item: OpenAIResponsesStreamItem) => {
-  const isError = typeof item.error !== "undefined" && item.error !== null
-  return isError ? { type: "error" as const, value: item.error } : { type: "json" as const, value: item }
+  const status = "status" in item ? item.status : undefined
+  const failed = status === "failed" || status === "incomplete"
+  const isError = failed || (typeof item.error !== "undefined" && item.error !== null)
+  return isError
+    ? { type: "error" as const, value: item.error ?? { status } }
+    : { type: "json" as const, value: item }
 }
 
 const hostedToolEvents = (
````

## R123-D034 — packages/llm/src/route/client.ts

H: 16862 bytes; SHA256 `d5dea2096bdab9ef55e1d9593d5eb5e05adf0c7c873b5cfc8671b73b322e37c1`; Git blob `5f064512f9ff1b449137778440eb0fd6b86c8131`.
C: 17944 bytes; SHA256 `9677dec6a2c4936b9fea10e81ddb64821049bff34c21f65bc54c603a695a297e`; Git blob `e6eb2b6f4ee00d1989b56683f862b19532d6f60d`.
Full source files: `captures/blobs/5f064512f9ff1b449137778440eb0fd6b86c8131.txt`, `captures/blobs/e6eb2b6f4ee00d1989b56683f862b19532d6f60d.txt`.
Diff: `diffs/R123-D034.diff`; 3396 bytes; SHA256 `8f667101a2de009695e69a0a4027abe395d71d854500c03511eef821f2008911`.

````diff
--- H/packages/llm/src/route/client.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/route/client.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -3,6 +3,8 @@
 import { Auth, type Auth as AuthDef } from "./auth"
 import { Endpoint, type EndpointPatch } from "./endpoint"
 import { RequestExecutor } from "./executor"
+import { RequestAdmission } from "./admission"
+import { RequestMetrics } from "./metrics"
 import type { Framing } from "./framing"
 import { HttpTransport } from "./transport"
 import type { Transport, TransportRuntime } from "./transport"
@@ -10,10 +12,11 @@
 import type { Protocol } from "./protocol"
 import { applyCachePolicy } from "../cache-policy"
 import * as ProviderShared from "../protocols/shared"
-import type { LLMError, LLMEvent, PreparedRequestOf, ProtocolID, ProviderOptions } from "../schema"
+import type { LLMError, PreparedRequestOf, ProtocolID, ProviderOptions } from "../schema"
 import {
   GenerationOptions,
   HttpOptions,
+  LLMEvent,
   LLMRequest,
   LLMResponse,
   Model,
@@ -284,14 +287,35 @@
             Stream.mapEffect(decodeEvent(route)),
             protocol.stream.terminal ? Stream.takeUntil(protocol.stream.terminal) : (stream) => stream,
           )
-        return events.pipe(
-          Stream.mapAccumEffect(
-            () => protocol.stream.initial(request),
-            protocol.stream.step,
-            protocol.stream.onHalt ? { onHalt: protocol.stream.onHalt } : undefined,
-          ),
-          Stream.catchCause((cause) => Stream.fail(streamError(route, `Failed to read ${route} stream`, cause))),
-        )
+        return Stream.suspend(() => {
+          const terminal = { seen: false }
+          return events.pipe(
+            Stream.mapAccumEffect(
+              () => protocol.stream.initial(request),
+              protocol.stream.step,
+              protocol.stream.onHalt ? { onHalt: protocol.stream.onHalt } : undefined,
+            ),
+            Stream.tap((event) =>
+              Effect.sync(() => {
+                if (LLMEvent.is.finish(event) || LLMEvent.is.providerError(event)) terminal.seen = true
+              }).pipe(Effect.andThen(LLMEvent.is.providerError(event) ? RequestMetrics.providerError("stream") : Effect.void)),
+            ),
+            Stream.concat(
+              Stream.suspend(() =>
+                terminal.seen
+                  ? Stream.empty
+                  : Stream.fail(
+                      ProviderShared.eventError(route, "Provider stream ended without a terminal finish event"),
+                    ),
+              ),
+            ),
+            Stream.catchCause((cause) =>
+              Cause.hasInterruptsOnly(cause)
+                ? Stream.failCause(cause)
+                : Stream.fail(streamError(route, `Failed to read ${route} stream`, cause)),
+            ),
+          )
+        })
       },
     } satisfies Route<Body, Prepared>
     return route
@@ -420,6 +444,7 @@
     const stream = streamRequestWith({
       http: yield* RequestExecutor.Service,
       webSocket: Option.getOrUndefined(yield* Effect.serviceOption(WebSocketExecutor.Service)),
+      admission: Option.getOrUndefined(yield* Effect.serviceOption(RequestAdmission.Service)) ?? RequestAdmission.make(),
     })
     return Service.of({ prepare: prepareWith as Interface["prepare"], stream, generate: generateWith(stream) })
   }),
````

## R123-D035 — packages/llm/src/route/executor.ts

H: 13933 bytes; SHA256 `5d79a756e023054cfdd9995f4ff117cc0d2ee876ff7afb5eb9b27da6badc953c`; Git blob `aaf189c0493309d998b1c8647f308aff57a6644e`.
C: 14442 bytes; SHA256 `e4cd00034e256fb3edc6e3d5baf61e226987091ac57c21724e928861b131aa30`; Git blob `c176eb69ea9050fea61e05e1eeda467874402939`.
Full source files: `captures/blobs/aaf189c0493309d998b1c8647f308aff57a6644e.txt`, `captures/blobs/c176eb69ea9050fea61e05e1eeda467874402939.txt`.
Diff: `diffs/R123-D035.diff`; 3805 bytes; SHA256 `73be31fc4a5be0517b6ab31da094086ba6d89de9831ab7dc069a79276d3615f0`.

````diff
--- H/packages/llm/src/route/executor.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/route/executor.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -23,6 +23,7 @@
   UnknownProviderReason,
 } from "../schema"
 import { isContextOverflow } from "../provider-error"
+import { RequestMetrics } from "./metrics"
 
 export interface Interface {
   readonly execute: (
@@ -230,9 +231,7 @@
   readonly http: HttpContext
 }) => {
   const body = input.http.body ?? ""
-  if (/content[-_\s]?policy|content_filter|safety/i.test(body)) {
-    return new ContentPolicyReason({ message: input.message, http: input.http })
-  }
+  const contentPolicy = /content[-_\s]?policy|content_filter|safety/i.test(body)
   if (input.status === 401) {
     return new AuthenticationReason({ message: input.message, kind: "invalid", http: input.http })
   }
@@ -250,6 +249,14 @@
       http: input.http,
     })
   }
+  if (input.status >= 500 || retryableStatus(input.status)) {
+    return new ProviderInternalReason({
+      message: input.message,
+      status: input.status,
+      retryAfterMs: input.retryAfterMs,
+      http: input.http,
+    })
+  }
   if (
     input.status === 400 ||
     input.status === 404 ||
@@ -257,20 +264,17 @@
     input.status === 413 ||
     input.status === 422
   ) {
-    return new InvalidRequestReason({
-      message: input.message,
-      classification: isContextOverflow(body) ? "context-overflow" : undefined,
-      http: input.http,
-    })
-  }
-  if (input.status >= 500 || retryableStatus(input.status)) {
-    return new ProviderInternalReason({
-      message: input.message,
-      status: input.status,
-      retryAfterMs: input.retryAfterMs,
-      http: input.http,
-    })
-  }
+    if (isContextOverflow(body)) {
+      return new InvalidRequestReason({
+        message: input.message,
+        classification: "context-overflow",
+        http: input.http,
+      })
+    }
+    if (contentPolicy) return new ContentPolicyReason({ message: input.message, http: input.http })
+    return new InvalidRequestReason({ message: input.message, http: input.http })
+  }
+  if (contentPolicy) return new ContentPolicyReason({ message: input.message, http: input.http })
   return new UnknownProviderReason({ message: input.message, status: input.status, http: input.http })
 }
 
@@ -279,6 +283,7 @@
   (response: HttpClientResponse.HttpClientResponse) =>
     Effect.gen(function* () {
       if (response.status < 400) return response
+      yield* RequestMetrics.providerError("http_status")
       const body = yield* response.text.pipe(Effect.catch(() => Effect.void))
       const headers = normalizedHeaders(response.headers)
       const retryAfter = retryAfterMs(headers)
@@ -343,7 +348,8 @@
 }
 
 const retryDelay = (error: LLMError, attempt: number) => {
-  if (error.retryAfterMs !== undefined) return Effect.succeed(Math.min(error.retryAfterMs, MAX_DELAY_MS))
+  // The provider's not-before is authoritative; MAX_DELAY_MS bounds only our own exponential backoff.
+  if (error.retryAfterMs !== undefined) return Effect.succeed(error.retryAfterMs)
   return Random.nextBetween(
     Math.min(BASE_DELAY_MS * 2 ** attempt * 0.8, MAX_DELAY_MS),
     Math.min(BASE_DELAY_MS * 2 ** attempt * 1.2, MAX_DELAY_MS),
@@ -358,7 +364,9 @@
   Effect.catchTag(effect, "LLM.Error", (error): Effect.Effect<A, LLMError, R> => {
     if (!error.retryable || retries <= 0) return Effect.fail(error)
     return retryDelay(error, attempt).pipe(
-      Effect.flatMap((delay) => Effect.sleep(delay)),
+      Effect.flatMap((delay) => RequestMetrics.wait(
+        error.reason._tag === "RateLimit" ? "rate_limit" : "provider_retry", Effect.sleep(delay),
+      )),
       Effect.flatMap(() => retryStatusFailures(effect, retries - 1, attempt + 1)),
     )
   })
````

## R123-D036 — packages/llm/src/route/index.ts

H: 1029 bytes; SHA256 `ffe5b726c5188cda1655ab4bad7b1dc185d2df791681173bd438d0adc1f95b46`; Git blob `48f4b7bc33929c464d37e87425bfe0ffb18a9b71`.
C: 1076 bytes; SHA256 `9dfaaeabdcb8bfe10076b098ba2143bfb38909f8ee1087b237e1db8452635753`; Git blob `d269f87ff7507080301ce2cad2887eb976a99fd6`.
Full source files: `captures/blobs/48f4b7bc33929c464d37e87425bfe0ffb18a9b71.txt`, `captures/blobs/d269f87ff7507080301ce2cad2887eb976a99fd6.txt`.
Diff: `diffs/R123-D036.diff`; 419 bytes; SHA256 `31919eaca53cf7e61b62a5bad851700d7976feeb3062271d6d0a96ad7ae8bcac`.

````diff
--- H/packages/llm/src/route/index.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/route/index.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -10,6 +10,7 @@
   Service as LLMClientService,
 } from "./client"
 export * from "./executor"
+export { RequestAdmission } from "./admission"
 export { Auth } from "./auth"
 export { AuthOptions } from "./auth-options"
 export { Endpoint } from "./endpoint"
````

## R123-D037 — packages/llm/src/route/transport/http.ts

H: 4991 bytes; SHA256 `7f956da303ff5d0532498901845ee0e64a26fa78dd25697b229d3855c9483dd7`; Git blob `acc52c6ea173c28f92247b0fd31d58ea688df7e5`.
C: 6159 bytes; SHA256 `f48ca6c81e7c2b3c9e5fb35454959990ad06f03d04959aeb1d74745f6e7965b3`; Git blob `154a521917f914f9dd2ecbde83cb1d7fc8483e94`.
Full source files: `captures/blobs/acc52c6ea173c28f92247b0fd31d58ea688df7e5.txt`, `captures/blobs/154a521917f914f9dd2ecbde83cb1d7fc8483e94.txt`.
Diff: `diffs/R123-D037.diff`; 3632 bytes; SHA256 `3ba66dc2b1353809d957e98cbdc7e1d672d868db902592bf7e84463bc7a8b15f`.

````diff
--- H/packages/llm/src/route/transport/http.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/route/transport/http.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,11 +1,12 @@
-import { Effect, Stream } from "effect"
+import { Cause, Duration, Effect, Stream } from "effect"
 import { Headers, HttpClientRequest } from "effect/unstable/http"
 import { Auth } from "../auth"
+import { RequestAdmission } from "../admission"
 import { render as renderEndpoint } from "../endpoint"
 import { Framing, type Framing as FramingDef } from "../framing"
 import type { Transport, TransportPrepareInput } from "./index"
 import * as ProviderShared from "../../protocols/shared"
-import { mergeJsonRecords, type LLMRequest } from "../../schema"
+import { LLMError, mergeJsonRecords, TransportReason, type LLMRequest } from "../../schema"
 
 export type JsonRequestInput<Body> = TransportPrepareInput<Body>
 
@@ -67,7 +68,7 @@
   "top_p",
 ])
 
-const forbiddenBodyOverlayKeys = (body: Record<string, unknown>) =>
+export const forbiddenBodyOverlayKeys = (body: Record<string, unknown>) =>
   Object.keys(body).filter((key) => PROTOCOL_BODY_OVERLAY_DENYLIST.has(key))
 
 const bodyWithOverlay = <Body>(body: Body, request: LLMRequest, encodeBody: (body: Body) => string) =>
@@ -107,6 +108,7 @@
 
 export interface HttpJsonInput<_Body, Frame> {
   readonly framing: FramingDef<Frame>
+  readonly idleTimeout?: Duration.Input | false
 }
 
 export type HttpJsonPatch<Body, Frame> = Partial<HttpJsonInput<Body, Frame>>
@@ -128,25 +130,44 @@
       })),
     ),
   frames: (prepared, request, runtime) =>
-    Stream.unwrap(
+    RequestAdmission.gate(Stream.unwrap(
       runtime.http
         .execute(prepared.request)
         .pipe(
           Effect.map((response) =>
             prepared.framing.frame(
               response.stream.pipe(
+                Stream.filter((chunk) => chunk.length > 0),
+                (stream) =>
+                  input.idleTimeout === false
+                    ? stream
+                    : stream.pipe(
+                        Stream.timeoutOrElse({
+                          duration: input.idleTimeout ?? "10 minutes",
+                          orElse: () => Stream.fail(new Cause.TimeoutError()),
+                        }),
+                      ),
                 Stream.mapError((error) =>
-                  ProviderShared.eventError(
-                    `${request.model.provider}/${request.model.route.id}`,
-                    `Failed to read ${request.model.provider}/${request.model.route.id} stream`,
-                    ProviderShared.errorText(error),
-                  ),
+                  Cause.isTimeoutError(error)
+                    ? new LLMError({
+                        module: "HttpJsonTransport",
+                        method: "stream",
+                        reason: new TransportReason({
+                          message: "Provider response body was idle for too long",
+                          kind: "Timeout",
+                        }),
+                      })
+                    : ProviderShared.eventError(
+                        `${request.model.provider}/${request.model.route.id}`,
+                        `Failed to read ${request.model.provider}/${request.model.route.id} stream`,
+                        ProviderShared.errorText(error),
+                      ),
                 ),
               ),
             ),
           ),
         ),
-    ),
+    ), runtime.admission, { provider: request.model.provider, url: prepared.request.url, headers: prepared.request.headers }),
 })
 
 export const sseJson = {
````

## R123-D038 — packages/llm/src/route/transport/index.ts

H: 1176 bytes; SHA256 `037451e37c0cf36a5be4b030370c9a3e749c98cf9f5b3e43f34ffc491c4e75b4`; Git blob `fde9d6c4154aaff56c7f908d153f03a0a5a7617a`.
C: 1279 bytes; SHA256 `e0ea5267d509d81173406bc32f00c08a4fc9d01db114cc132f1b01e6315e30f4`; Git blob `e405b20aa93d5bf201cc530eaf2eb0cab98d62ff`.
Full source files: `captures/blobs/fde9d6c4154aaff56c7f908d153f03a0a5a7617a.txt`, `captures/blobs/e405b20aa93d5bf201cc530eaf2eb0cab98d62ff.txt`.
Diff: `diffs/R123-D038.diff`; 700 bytes; SHA256 `2d37ace9a6b53d1a5fdafbcc575fe2b7d023adfa971c3a20036550bbc145d8ab`.

````diff
--- H/packages/llm/src/route/transport/index.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/route/transport/index.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -4,10 +4,12 @@
 import type { Interface as RequestExecutorInterface } from "../executor"
 import type { Interface as WebSocketExecutorInterface } from "./websocket"
 import type { LLMError, LLMRequest } from "../../schema"
+import type { RequestAdmission } from "../admission"
 
 export interface TransportRuntime {
   readonly http: RequestExecutorInterface
   readonly webSocket?: WebSocketExecutorInterface
+  readonly admission?: RequestAdmission.Interface
 }
 
 export interface Transport<Body, Prepared, Frame> {
````

## R123-D039 — packages/llm/src/route/transport/websocket.ts

H: 9131 bytes; SHA256 `faf505cee9cb136244b6dd36db4209770243028f0fbd48bb2463e4b694a3a6e9`; Git blob `edb8aafa28922cbe1dda18c28367e0b3487297b7`.
C: 10355 bytes; SHA256 `7a5333f74722e92aea315ac186b23010317d0a54938729ffe6633e0a71b5b7cc`; Git blob `ec02e834388353ac5ca6f9eb4452438686d64bc6`.
Full source files: `captures/blobs/edb8aafa28922cbe1dda18c28367e0b3487297b7.txt`, `captures/blobs/ec02e834388353ac5ca6f9eb4452438686d64bc6.txt`.
Diff: `diffs/R123-D039.diff`; 5745 bytes; SHA256 `492315409b56706ba449ff9c1624683acb7685d7246f12ff8b90b720b083b4cd`.

````diff
--- H/packages/llm/src/route/transport/websocket.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/route/transport/websocket.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -3,6 +3,7 @@
 import { LLMError, TransportReason } from "../../schema"
 import * as HttpTransport from "./http"
 import type { Transport } from "./index"
+import { RequestAdmission } from "../admission"
 
 export interface WebSocketRequest {
   readonly url: string
@@ -143,38 +144,75 @@
     yield* waitOpen(ws, input)
     const messages = yield* Queue.bounded<string | Uint8Array, LLMError | Cause.Done<void>>(128)
 
-    const onMessage = (event: MessageEvent) => {
-      if (typeof event.data === "string") return Queue.offerUnsafe(messages, event.data)
-      const binary = binaryMessage(event.data)
-      if (binary) return Queue.offerUnsafe(messages, binary)
-      Queue.failCauseUnsafe(
-        messages,
-        Cause.fail(
-          transportError("message", "Unsupported WebSocket message payload", { url: input.url, kind: "message" }),
-        ),
-      )
-    }
-    const onError = (event: Event) => {
-      Queue.failCauseUnsafe(
-        messages,
-        Cause.fail(
-          transportError("message", `WebSocket error: ${eventMessage(event)}`, { url: input.url, kind: "message" }),
-        ),
-      )
-    }
-    const onClose = (event: CloseEvent) => {
-      if (event.code === 1000 || event.code === 1005) return Queue.endUnsafe(messages)
-      Queue.failCauseUnsafe(
-        messages,
-        Cause.fail(
-          transportError("message", `WebSocket closed with code ${event.code}`, { url: input.url, kind: "close" }),
-        ),
-      )
-    }
-    const cleanup = Effect.sync(() => {
+    const state = { terminal: false, closing: false }
+    const removeHandlers = () => {
       ws.removeEventListener("message", onMessage)
       ws.removeEventListener("error", onError)
       ws.removeEventListener("close", onClose)
+    }
+    const closeSocket = (code: number) => {
+      if (
+        state.closing ||
+        ws.readyState === globalThis.WebSocket.CLOSED ||
+        ws.readyState === globalThis.WebSocket.CLOSING
+      )
+        return
+      state.closing = true
+      try {
+        ws.close(code)
+      } catch (error) {
+        // A failure already recorded by overflow keeps ownership of the terminal cause.
+        Queue.failCauseUnsafe(
+          messages,
+          Cause.fail(
+            transportError("close", error instanceof Error ? error.message : "Failed to close WebSocket", {
+              url: input.url,
+              kind: "close",
+            }),
+          ),
+        )
+      }
+    }
+    const fail = (error: LLMError) => {
+      if (state.terminal) return
+      state.terminal = true
+      Queue.failCauseUnsafe(messages, Cause.fail(error))
+      removeHandlers()
+      closeSocket(1011)
+    }
+    const onMessage = (event: MessageEvent) => {
+      if (state.terminal) return
+      const message = typeof event.data === "string" ? event.data : binaryMessage(event.data)
+      if (message === undefined)
+        return fail(
+          transportError("message", "Unsupported WebSocket message payload", { url: input.url, kind: "message" }),
+        )
+      if (!Queue.offerUnsafe(messages, message))
+        fail(
+          transportError("message", "WebSocket receive queue overflow (capacity 128)", {
+            url: input.url,
+            kind: "overflow",
+          }),
+        )
+    }
+    const onError = (event: Event) =>
+      fail(transportError("message", `WebSocket error: ${eventMessage(event)}`, { url: input.url, kind: "message" }))
+    const onClose = (event: CloseEvent) => {
+      if (state.terminal) return
+      state.terminal = true
+      if (event.code === 1000 || event.code === 1005) Queue.endUnsafe(messages)
+      if (event.code !== 1000 && event.code !== 1005)
+        Queue.failCauseUnsafe(
+          messages,
+          Cause.fail(
+            transportError("message", `WebSocket closed with code ${event.code}`, { url: input.url, kind: "close" }),
+          ),
+        )
+      removeHandlers()
+    }
+    const cleanup = Effect.sync(() => {
+      state.terminal = true
+      removeHandlers()
     }).pipe(Effect.andThen(Queue.shutdown(messages)))
 
     ws.addEventListener("message", onMessage)
@@ -192,14 +230,7 @@
             }),
         }),
       messages: Stream.fromQueue(messages),
-      close: cleanup.pipe(
-        Effect.andThen(
-          Effect.sync(() => {
-            if (ws.readyState === globalThis.WebSocket.CLOSED || ws.readyState === globalThis.WebSocket.CLOSING) return
-            ws.close(1000)
-          }),
-        ),
-      ),
+      close: cleanup.pipe(Effect.andThen(Effect.sync(() => closeSocket(1000)))),
     }
   })
 
@@ -237,7 +268,7 @@
         message: input.encodeMessage(yield* input.toMessage(parts.jsonBody)),
       }
     }),
-  frames: (prepared, _request, runtime) => {
+  frames: (prepared, request, runtime) => {
     const webSocket = runtime.webSocket
     if (!webSocket) {
       return Stream.fail(
@@ -248,7 +279,7 @@
       )
     }
     const decoder = new TextDecoder()
-    return Stream.unwrap(
+    return RequestAdmission.gate(Stream.unwrap(
       Effect.gen(function* () {
         const connection = yield* Effect.acquireRelease(
           webSocket.open({ url: prepared.url, headers: prepared.headers }),
@@ -257,7 +288,7 @@
         yield* connection.sendText(prepared.message)
         return connection.messages.pipe(Stream.map((message) => messageText(message, decoder)))
       }),
-    )
+    ), runtime.admission, { provider: request.model.provider, url: prepared.url, headers: prepared.headers })
   },
 })
 
````

## R123-D040 — packages/llm/src/schema/options.ts

H: 11116 bytes; SHA256 `e0d71751715d707c735e927be0e1f30488fbd98ed3630675acc16fd531b1b867`; Git blob `fd4f8891921ca458ff6ffe9602e15f1732e6547a`.
C: 10240 bytes; SHA256 `2114b20acbc1e1202b294b78c46819dfe4c096beeda4ea40214e6a1099d20ac5`; Git blob `5f22f56dd7fd58d0b78d578f9b743b430178444d`.
Full source files: `captures/blobs/fd4f8891921ca458ff6ffe9602e15f1732e6547a.txt`, `captures/blobs/5f22f56dd7fd58d0b78d578f9b743b430178444d.txt`.
Diff: `diffs/R123-D040.diff`; 2071 bytes; SHA256 `c6e06f4e88ddc5fcaf341d4a63350fcfaae7b6e823db5f2d507244d78aece866`.

````diff
--- H/packages/llm/src/schema/options.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/src/schema/options.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,7 +1,10 @@
 import { Schema } from "effect"
+import { GenerationOptions, ProviderOptions } from "@orchestra/schema/llm"
 import { JsonSchema, ModelID, ProviderID } from "./ids"
 import type { AnyRoute } from "../route/client"
 import { isRecord } from "../utils/record"
+
+export { GenerationOptions, ProviderOptions }
 
 export const mergeJsonRecords = (
   ...items: ReadonlyArray<Record<string, unknown> | undefined>
@@ -33,9 +36,6 @@
   return Object.keys(result).length === 0 ? undefined : result
 }
 
-export const ProviderOptions = Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Unknown))
-export type ProviderOptions = Schema.Schema.Type<typeof ProviderOptions>
-
 export const mergeProviderOptions = (
   ...items: ReadonlyArray<ProviderOptions | undefined>
 ): ProviderOptions | undefined => {
@@ -69,24 +69,6 @@
   const query = mergeStringRecords(...items.map((item) => item?.query))
   if (!body && !headers && !query) return undefined
   return new HttpOptions({ body, headers, query })
-}
-
-export class GenerationOptions extends Schema.Class<GenerationOptions>("LLM.GenerationOptions")({
-  maxTokens: Schema.optional(Schema.Number),
-  temperature: Schema.optional(Schema.Number),
-  topP: Schema.optional(Schema.Number),
-  topK: Schema.optional(Schema.Number),
-  frequencyPenalty: Schema.optional(Schema.Number),
-  presencePenalty: Schema.optional(Schema.Number),
-  seed: Schema.optional(Schema.Number),
-  stop: Schema.optional(Schema.Array(Schema.String)),
-}) {}
-
-export namespace GenerationOptions {
-  export type Input = GenerationOptions | ConstructorParameters<typeof GenerationOptions>[0]
-
-  /** Normalize generation option input into the canonical `GenerationOptions` class. */
-  export const make = (input: Input = {}) => (input instanceof GenerationOptions ? input : new GenerationOptions(input))
 }
 
 export type GenerationOptionsFields = {
````

## R123-D041 — packages/llm/test/executor.test.ts

H: 16322 bytes; SHA256 `bdfd2c5d775f7c4663ae4b146a759842f13b1f245e4619160e5128fd759b2e09`; Git blob `811f7a9ffe7b606a4f42fb34175d7f35325f8525`.
C: 16475 bytes; SHA256 `e849007c9681973aa85c463408d757cdd814d701342e17c5ed4e56f9913df9a6`; Git blob `2083b2f1c3bdc9224e8ef053916c91ad1a8c28ef`.
Full source files: `captures/blobs/811f7a9ffe7b606a4f42fb34175d7f35325f8525.txt`, `captures/blobs/2083b2f1c3bdc9224e8ef053916c91ad1a8c28ef.txt`.
Diff: `diffs/R123-D041.diff`; 1241 bytes; SHA256 `5099b4d3608e452bc11a8563414fd0b069089194d255af17efb3a30cad2fc6a2`.

````diff
--- H/packages/llm/test/executor.test.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/test/executor.test.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -355,7 +355,7 @@
     ),
   )
 
-  it.effect("honors Retry-After delta seconds before retrying", () =>
+  it.effect("honors Retry-After beyond the exponential backoff cap without an early request", () =>
     Effect.gen(function* () {
       const attempts = yield* Ref.make(0)
       return yield* Effect.gen(function* () {
@@ -365,7 +365,11 @@
         yield* Effect.yieldNow
         expect(yield* Ref.get(attempts)).toBe(1)
 
-        yield* TestClock.adjust(1_999)
+        yield* TestClock.adjust(10_000)
+        yield* Effect.yieldNow
+        expect(yield* Ref.get(attempts)).toBe(1)
+
+        yield* TestClock.adjust(49_999)
         yield* Effect.yieldNow
         expect(yield* Ref.get(attempts)).toBe(1)
 
@@ -377,7 +381,7 @@
       }).pipe(
         Effect.provide(
           countedResponsesLayer(attempts, [
-            new Response("busy", { status: 503, headers: { "retry-after": "2" } }),
+            new Response("busy", { status: 503, headers: { "retry-after": "60" } }),
             new Response("ok", { status: 200 }),
           ]),
         ),
````

## R123-D042 — packages/llm/test/provider/openai-chat.test.ts

H: 24328 bytes; SHA256 `95df860b550dd2b499a9d8f07ce5f5e2510805eb68f26a17deed534821ded29b`; Git blob `2cc0429d2c9355b654ff2bd12571c89fd4c1cb0f`.
C: 24617 bytes; SHA256 `1026b2810e9433f1dfdca30a837a7d56e9f1aca79e8ef1f8d35be85151cc3194`; Git blob `00df58d4b72c9edf19d41257511b25f84ebb51b8`.
Full source files: `captures/blobs/2cc0429d2c9355b654ff2bd12571c89fd4c1cb0f.txt`, `captures/blobs/00df58d4b72c9edf19d41257511b25f84ebb51b8.txt`.
Diff: `diffs/R123-D042.diff`; 1643 bytes; SHA256 `b0d542a4e812a523070a8401feec6c8940f94ab7550cd3b1ce6c5e4ef7e1659b`.

````diff
--- H/packages/llm/test/provider/openai-chat.test.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/llm/test/provider/openai-chat.test.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -600,10 +600,18 @@
       const input = LLM.updateRequest(request, {
         tools: [{ name: "lookup", description: "Lookup data", inputSchema: { type: "object" } }],
       })
-      const events = Array.from(
-        yield* LLMClient.stream(input).pipe(Stream.runCollect, Effect.provide(fixedResponse(body))),
-      )
-      const error = yield* LLMClient.generate(input).pipe(Effect.provide(fixedResponse(body)), Effect.flip)
+      const events: LLMEvent[] = []
+      const streamError = yield* LLMClient.stream(input).pipe(
+        Stream.tap((event) =>
+          Effect.sync(() => {
+            events.push(event)
+          }),
+        ),
+        Stream.runDrain,
+        Effect.provide(fixedResponse(body)),
+        Effect.flip,
+      )
+      const generateError = yield* LLMClient.generate(input).pipe(Effect.provide(fixedResponse(body)), Effect.flip)
 
       expect(events).toEqual([
         { type: "step-start", index: 0 },
@@ -612,7 +620,8 @@
         { type: "tool-input-delta", id: "call_1", name: "lookup", text: ':"weather"}' },
       ])
       expect(events.filter(LLMEvent.is.toolCall)).toEqual([])
-      expect(error.message).toContain("Provider stream ended without a terminal finish event")
+      expect(streamError.message).toContain("Provider stream ended without a terminal finish event")
+      expect(generateError.message).toContain("Provider stream ended without a terminal finish event")
     }),
   )
 
````

## R123-D043 — packages/plugin/src/tool.ts

H: 2257 bytes; SHA256 `62423741f0e96fece2e8292e724774717c16f6cdc9ffbfcf1dd3a37d261a2c3c`; Git blob `cdf9a933f496db2a00907a4f388220715aec0097`.
C: 2317 bytes; SHA256 `f1148465719c688e837b5387eeaf108f73969a31b764fd1ab33dd4164d2183e6`; Git blob `00591ce91d9cc4cce8c73f1f2e049b620f4f46b7`.
Full source files: `captures/blobs/cdf9a933f496db2a00907a4f388220715aec0097.txt`, `captures/blobs/00591ce91d9cc4cce8c73f1f2e049b620f4f46b7.txt`.
Diff: `diffs/R123-D043.diff`; 363 bytes; SHA256 `cb0026cfd0489224c698846b8287b649af54ab5be2d176683513c2c5e3a5d2d7`.

````diff
--- H/packages/plugin/src/tool.ts	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/plugin/src/tool.ts	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -1,3 +1,5 @@
+export { sdkPackageMetadata } from "./package-metadata.js"
+
 import { z } from "zod"
 
 /** Host-owned invocation identity. Labels, model arguments and plugin metadata cannot grant authority. */
````

## R123-D044 — packages/plugin/tsconfig.json

H: 332 bytes; SHA256 `8e782b495d3075a68f2b9593d3a4dbb5d1f8e1c421cacda648b69cc30382db29`; Git blob `553713f7d4a0282a527c91819be964fbfb722ebe`.
C: 363 bytes; SHA256 `8fdbc4fe61b02d5ec05529fcb96e6bd0d049d06fddd254238e06e75feb747fa8`; Git blob `7b0bbec68322e0a8f964877e8f237e1908a879f0`.
Full source files: `captures/blobs/553713f7d4a0282a527c91819be964fbfb722ebe.txt`, `captures/blobs/7b0bbec68322e0a8f964877e8f237e1908a879f0.txt`.
Diff: `diffs/R123-D044.diff`; 363 bytes; SHA256 `303a3f8e32e96e7ea20440a462478c4e76e7c0f50ea98eb42d3b3918bdf462bc`.

````diff
--- H/packages/plugin/tsconfig.json	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/packages/plugin/tsconfig.json	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -7,6 +7,7 @@
     "module": "esnext",
     "declaration": true,
     "moduleResolution": "bundler",
+    "resolveJsonModule": true,
     "lib": ["es2024", "dom", "dom.iterable"]
   },
   "include": ["src"]
````

## R123-D045 — schema/config.json

H: 30801 bytes; SHA256 `8fda412b89aa5630cfd7b2e2116a0789ab7b793423edfbf8dcec3927c6016747`; Git blob `ba9b5d2121a9a3bda733cba0459094b69757ede6`.
C: 34873 bytes; SHA256 `7e2f7739b5cf42b714c4a31a525d579091e97e0ca631d98f8d26cabb4d1edff5`; Git blob `894f505f88ca3e60aa9fab9d5921f1e581a8042e`.
Full source files: `captures/blobs/ba9b5d2121a9a3bda733cba0459094b69757ede6.txt`, `captures/blobs/894f505f88ca3e60aa9fab9d5921f1e581a8042e.txt`.
Diff: `diffs/R123-D045.diff`; 4708 bytes; SHA256 `f2c5f7b89dffd640565f5d73d14e7415893829b48b83edfe3ff1b0fceff9a896`.

````diff
--- H/schema/config.json	1cde2ff7a71bcf7aecb5d030917b577165135d38
+++ C/schema/config.json	96f273df8a5896e6aef0343b60d5a424ba5e2f66
@@ -808,6 +808,193 @@
         "input",
         "output"
       ],
+      "additionalProperties": false
+    },
+    "LLM.GenerationOptions": {
+      "type": "object",
+      "properties": {
+        "maxTokens": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "temperature": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "topP": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "topK": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "frequencyPenalty": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "presencePenalty": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "seed": {
+          "anyOf": [
+            {
+              "type": "number"
+            },
+            {
+              "type": "string",
+              "enum": [
+                "NaN"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "Infinity"
+              ]
+            },
+            {
+              "type": "string",
+              "enum": [
+                "-Infinity"
+              ]
+            }
+          ]
+        },
+        "stop": {
+          "type": "array",
+          "items": {
+            "type": "string"
+          }
+        }
+      },
       "additionalProperties": false
     },
     "ConfigV2.Model.Cost.Cache": {
@@ -994,6 +1181,15 @@
               },
               "body": {
                 "type": "object"
+              },
+              "generation": {
+                "$ref": "#/$defs/LLM.GenerationOptions"
+              },
+              "providerOptions": {
+                "type": "object",
+                "additionalProperties": {
+                  "type": "object"
+                }
               }
             },
             "required": [
````

