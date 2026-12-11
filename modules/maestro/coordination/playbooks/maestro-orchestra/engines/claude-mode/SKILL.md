---
name: maestro-orchestra-engines-claude-mode
description: How Plugin Mode reaches external harnesses, the supported Claude Code integration, shared adapter ownership, qualification limits, sign-in, tool authority and billing.
internal: true
when: The owner asks about Plugin Mode, the former Claude mode, external harness support, signing in with Claude, a refused Claude Code or governed maestro tool, or a billing message.
not-when: The question is about API-key providers and models; open models.
covers: [modules/engine-adapters/claude-code, modules/engine-adapters/common, modules/engine-adapters/gemini, modules/engine-adapters/glm]
---

# Plugin Mode

Plugin Mode runs an agent's turns through a registered external harness. Claude Code is the only currently supported
product host and uses the owner's Claude login. The interface, Maestro, seats, board, workflows, permissions and skills
stay under Orchestra's existing authorities. Only the way the model is reached changes. Gemini and GLM remain private
adapter implementations and are unavailable in the product. The existing skill identifier keeps `claude-mode` for compatibility.

## Turning it on

- In Providers, open Plugin Mode and choose Sign in to Claude. The sign-in runs Claude Code's own
  `claude auth login --claudeai`; the app relays the URL and pasted code, and Claude Code stores the login.
- Select Plugin Mode — Claude Code under Maestro execution mode after the registered, qualified host reports installed
  and signed in. The configuration identifier remains `claude-code`; choosing an engine does not sign in.
- The global catalog advertises hosted Anthropic models only for Maestro's selected Claude Code host when that exact model's
  assessment is ready and its provider is enabled. An unavailable configured host keeps its pending prompt pending.
- Successful signed-in observations are cached for 10 minutes; other observations and failed probes for 30 seconds.
  The next read after expiry probes again. A login started through Orchestra invalidates that shared snapshot when its
  process ends. Unknown observation cannot use a remembered signed-in account value to admit a turn.

## Rules of the host

| Rule | Detail |
|---|---|
| One turn, one call | The Session API durably admits input; the runner loads history and persists events. One provider turn is one `ExecutionHost.stream` call. Claude Code compacts its own context. |
| Claude Code keeps its prompt | `query()` always uses the `claude_code` preset and appends an Orchestra note. A custom system prompt is never used. |
| Orchestra tools | Served as the `orchestra` MCP server (`mcp__orchestra__*`); the runner settles their permissions. |
| Claude Code's own tools | Pass a PreToolUse gate running Orchestra's permissions, ToolSafety and the sandbox; it fails closed. |
| Seats stay sessions | `Agent` and `Task` are disallowed; dispatch with `mcp__orchestra__task`. |
| Refused outright | `ListAgents`, `SendMessage`, `RemoteTrigger`, `PushNotification` reach outside the session. |
| Maestro's built-ins | Besides mapped tools, Maestro keeps only task-list tools, plan mode and background-shell output; others are refused. |
| Settings | `settingSources` is `project` only. |

An explicit `claude-code` selection requires a compatible Anthropic model and an available host. An incompatible or
unavailable explicit selection is refused without a native fallback. With no explicit engine, a child can inherit its
lead's available Claude Code host for a compatible model. A known provider mismatch in an inherited selection uses
Orchestra's native loop.

## The governed gate

The host refuses a governed `maestro_*` tool until the session has loaded `maestro-run-governed` through
`mcp__orchestra__skill`. The refusal reads: load that playbook with `mcp__orchestra__skill` before governed Maestro tools.
`maestro_arsenal_*` and `maestro_workflows` are excluded from the gate. The playbook name stays in step across
`packages/core/src/agent/prompt/maestro.txt`, the gate in `v2/host.ts` and the playbook under
`modules/maestro/coordination/playbooks/maestro-run/governed/SKILL.md`; change all three together.

## Billing and errors

- Anthropic decides how a turn is billed. Orchestra never tunes prompts, tools or requests to influence it.
- A billing refusal (text matching third-party app, extra usage, plan limits or billing_error) is shown as "Anthropic
  returned: ..." and never retried. The owner can enable extra usage, use an API key, or pick another provider.
- Cost comes from Claude Code's own total. Each turn starts one Claude Code process; the process environment is the
  owner's, minus `CLAUDE_CODE_ENTRYPOINT`, plus `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`.
- Steers sent mid-turn reach the running engine; the todo panel is filled from Claude Code's task tools.

## `modules/engine-adapters/claude-code`

Adapter that registers the `claude-code` execution host. `src/v2/host.ts` is the turn, the gate and the tool maps;
`src/v2/account.ts` and `login.ts` read sign-in status and run the sign-in; `src/v2/catalog.ts` advertises Anthropic in
Plugin Mode; `src/host/options.ts` builds the appended note (Maestro's note, or a seat's note plus its own prompt);
`src/sdk.ts` holds the billing and signed-out messages.

## `modules/engine-adapters/common`

Shared ACP and NDJSON process/transport helpers, normalized hosted text, bounded CLI observations and browser authorization.
It consumes Core's exported host ports. The existing SessionRunner, permissions, delivery reservation, settlement and
persistence retain their owners; this package does not register another product engine.

## `modules/engine-adapters/gemini`

Private Gemini CLI ACP adapter with managed process and text/delivery integration fixtures. It is not registered or
selectable in the product. Actual official subscription entitlement, executed model identity and native authorization
before tool effects still need qualification. Protocol or login fixtures do not establish those live capabilities.

## `modules/engine-adapters/glm`

Private GLM/ZCode NDJSON adapter and probe, with login lifecycle, requested model intent and durable delivery fixtures.
It is not registered or selectable in the product. Actual account entitlement, executed model identity and native
authorization before tool effects remain unqualified; a requested model or successful login fixture does not prove them.
