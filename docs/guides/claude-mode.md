# Plugin Mode: Claude Code

Plugin Mode runs Orchestra through an external execution harness instead of Orchestra's native model loop. Claude Code is the currently supported harness and runs on your Claude subscription. To you it is Orchestra as in any other mode: the same app,
the same screens and widgets, the same Maestro, seats, board, workflows, permissions and skills. Only the way Orchestra
reaches the model changes.

## Set up Plugin Mode with Claude Code

1. **Check the prerequisites.** Have a Claude subscription. Packaged Orchestra uses its deployed Claude Code
   resources. For the optional terminal route below, install Claude Code separately if you do not already have a
   `claude` command; follow the [official installation instructions](https://code.claude.com/docs/en/setup#install-claude-code).
   See the adapter's [executable lookup](../../modules/engine-adapters/claude-code/src/executable.ts#L34-L124)
   for the deployed-resource and explicit-install rules. Claude mode does not need an API key.
2. **Sign in to Claude.** Open **Providers**, find **Plugin Mode**, and choose **Sign in to Claude**. Claude Code opens
   the browser; the page also offers a fallback link and a field for the sign-in page's code. Alternatively, with the
   Claude Code CLI installed, run this in a terminal on the machine running Orchestra's server:

   ```sh
   claude auth login --claudeai
   ```

   Claude Code owns and stores this login; Orchestra relays the browser URL and pasted code, not the credential.
3. **Choose the engine.** Once **Claude account** shows **Signed in**, select **Plugin Mode — Claude Code** under **Maestro execution mode**.
   **Native Mode — Orchestra** uses Orchestra's own engine. These controls are on the
   [Providers page](../../packages/app-shell/src/orchestra/chapters/claude-mode.tsx#L116-L209), with these
   [English labels](../../packages/app-shell/src/i18n/orchestra-chapters/providers.ts#L25-L67).

For manual configuration, the current JSON key is `agents.maestro.engine`, with value `"claude-code"` (or `"orchestra"`
for the normal engine):

```json
{
  "agents": {
    "maestro": { "engine": "claude-code" }
  }
}
```

The global settings writer uses an existing `orchestra.jsonc`, otherwise an existing `orchestra.json`, otherwise creates
`orchestra.json` in Orchestra's global config directory. See the [config writer](../../packages/core/src/config.ts#L272-L317),
[file selection](../../packages/core/src/config.ts#L372-L380) and [engine schema](../../packages/core/src/config/agent.ts#L14-L21).
The [configuration schema](../../packages/core/src/config.ts#L34-L54) uses plural `agents`. Changing the engine does not sign you in.

### Signed-out status and availability

When the account check reports signed out, **Claude account** shows **Not connected** and the **Claude Code** engine
choice is disabled. Sign in before selecting it. Subscription-backed Anthropic availability is added to the catalog
only when Maestro uses `claude-code`, the provider is enabled and the account is signed in; signing out does not provide
subscription-backed models. See the [availability rules](../../modules/engine-adapters/claude-code/src/v2/catalog.ts#L13-L54).

Account checks have a **30-second cache**. After a terminal login, a subsequent check can still return the cached
signed-out result until that cache expires; expiry alone does not schedule a refresh. A successful signed-in status is
remembered for **10 minutes**. If a later probe fails or times out, the last known signed-in status is kept rather than
treated as a sign-out; without one, the service returns signed out. A sign-in started through Orchestra clears both
caches when its CLI process ends, whatever the outcome. These are status-cache lifetimes, **not session expiry or a
general error timeout**. See the [account service](../../modules/engine-adapters/claude-code/src/v2/account.ts#L13-L84)
and [subscription login command](../../modules/engine-adapters/claude-code/src/v2/login.ts#L8-L32).

If the page instead says **Could not check the Claude sign-in. This is not a sign-out.**, use **Try again**. That message
means the page's status request failed, not that your Claude session expired.

## Why Claude mode exists

Anthropic lets a Claude subscription be used through Claude Code, not by other apps calling the model directly. Claude
mode exists only to follow that rule, and it follows everything Anthropic defines for it:

- **Claude Code runs the model.** Every turn on a Claude model is a Claude Code turn, signed in with your Claude login.
- **Claude Code's own prompt is kept.** Orchestra adds a short note after it and never replaces it.
- **Anthropic's billing applies.** Anthropic decides how each turn is billed. Orchestra never changes its prompts,
  tools or requests to influence that, and never tests it.

Claude mode is not meant to look or work differently. Anything that differs from normal mode, other than what the
rules above require, is a defect.

## What is the same as normal mode

- **The interface.** Every screen, widget and panel is the same. A Claude Code tool call shows with Orchestra's usual
  widget (shell, read, edit, todos, skill, ...).
- **Delegation.** Maestro dispatches a seat with Orchestra's task tool, as in normal mode. Each dispatch is its own
  Session, which you open from the task row and follow live. A seat on a Claude model runs on Claude Code too; a seat
  on another provider's model runs as it would in normal mode.
- **Seats.** Each seat works by its own Orchestra prompt and skills, under its own permissions.
- **Permissions.** Every tool call is checked against Orchestra's permission rules before it runs. If the active
  ToolSafety profile requires approval for an action, Orchestra waits for your reply before Claude Code can run it.
- **Workflows, reviews and the board.** Governed workflows, review requests, Atlas and the board use Orchestra's own
  tools, exactly as in normal mode.
- **Project context.** The project's context and the active workflow's instructions reach the model with your message.
  Orchestra supplies global `AGENTS.md`, project `AGENTS.md` and `.claude/AGENTS.md`, configured instruction files
  and their project-local imports. Claude Code loads `CLAUDE.md` and its rules. An explicit import of a path already
  supplied by Orchestra uses the same copy. Orchestra sends context updates and restores them after compaction.

## What Claude Code requires

These follow from Claude Code running the model. None of them changes what you see.

- Claude Code's built-in tools do the reading, editing and shell work; Orchestra's own tools, such as the board, the
  task tool and the skill tool, are offered to it beside them.
- Built-in reading, editing and shell work still pass Orchestra's authorization gate. Orchestra-specific tools are served
  as `mcp__orchestra__*`, with their permissions settled by Orchestra's runner; selecting Claude Code is not permission
  bypass. See the [host's tool gate](../../modules/engine-adapters/claude-code/src/v2/host.ts#L152-L224).
- For the backend seat, an authorized Bash command can use `$BACKEND_TOOLKIT_BIN/<engine>` to acquire and run a pinned
  toolkit engine. Orchestra prepares the named engine and its dependencies, then supplies the command's toolkit
  environment while retaining its current sandbox restrictions. If preparation returns a blocker, Bash does not run.
  Claude Code still executes the shell command. See [Toolkit](tools.md#toolkit) for readiness and retry behavior.
- When the agent reaches its provider-turn limit, its final turn can only return a response. Built-in tools, questions,
  tool discovery and Orchestra tools are all disabled for that turn, even when their usual permissions allow them.
- Built-in file tools and Glob/Grep search roots use the physical Location for permission checks. An absolute path
  outside it requires `external_directory` approval and permission for the read, edit or search. Relative paths
  that leave the Location and internal aliases that point outside are refused. Internal aliases use the target's
  permissions and safety restrictions. Claude Code still receives the original arguments. These checks do not
  guarantee safety against another process replacing a symlink between approval and the filesystem operation.
- Installed Orchestra hooks run around authorized Claude Code tool calls. After a successful call, a Relay Verify
  check can read the tool response as JSON using `"$RELAY_HOOK_RESULT"`. Orchestra provides up to 16 KiB after checking
  the response for credential-like data. Hook notes appear alongside the original result. Claude Code's own subagent
  tool is not used. Seats run as Orchestra Sessions.

## Known limits

- A process may replace a symlink between permission checking and Claude Code's filesystem operation.

- Your own Claude Code settings in `~/.claude` (user settings, hooks and plugins) do not apply in Claude mode. Only
  the project's Claude Code settings load.
- Lean shortens only the results of Orchestra's own tools, not what Claude Code's built-in tools return.
- Claude Code runs its shell commands itself, so they do not use Orchestra's process runner or its agent terminal.
- Claude Code compacts the conversation itself. Orchestra's open todos come back right after a compaction.
- Claude Code's tool calls show with Orchestra's usual widgets (shell, read, edit, todos, task, ...).
- If Anthropic bills a turn as extra usage or refuses it, the app shows the provider's message. You can enable extra
  usage, use an API key, or pick another provider.

Design and decisions: [Plugin Mode contract](../specs/plugin-mode/contract.md) and `docs/specs/claude-mode/meta-harness.md`.

## Context, attachments and background work

Claude mode forwards updated projected system context and supported attachments, including typed document and image tool results. Unsupported or unresolved media returns an error rather than a successful empty result. Engine compaction archives retain their identity so an owned archive is not replayed as fresh user input.

All tracked background completions are delivered before query handoff. Interrupted work receives a pending notice, and input already handed to the engine stays settled even if notification cleanup fails; the failure remains visible.

The delivery record advances through the Session's stored message sequence. Inputs consumed out of order remain individually acknowledged until that sequence catches up, so a long conversation does not retain an ever-growing list of every delivered ID. System updates are acknowledged only after the prompt hook sends them. Compaction and concurrent archive updates preserve these acknowledgements.

The runner retains decoded histories within a 32 MiB estimated payload budget and a maximum of 64 Sessions. A large history is still loaded when needed; one history larger than that budget is not retained between turns. The mutable final row is refreshed on every load. The estimate controls cache retention, rather than claiming to measure the process's total memory.

## Interrupted executions

After an application crash, a Session resumes automatically only when its stored evidence shows it had not dispatched work, or had already settled a turn and was waiting to continue. An interrupted provider request or tool with no conclusive result places the Session on hold. New prompts remain admitted while the hold is reviewed.

The recovery view shows the attempt and known tool outcomes. Reviewing it can stop the old execution or request one summary with all tools disabled. The review keeps an outcome marked unknown when it cannot be verified, and neither choice repeats the interrupted tools or consumes queued prompts. A later explicit prompt can start new work with the review in the conversation.
