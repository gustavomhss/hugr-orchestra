# Models and engines

Which model providers Orchestra can use and how they are routed, plus Plugin Mode, which runs Orchestra through a supported external harness. The registered hosts are Claude Code, Gemini and GLM. Read this when choosing or connecting a model.

## Concurrent requests

Orchestra admits up to eight native provider requests at once for the same endpoint and credential. Additional requests
wait in order, with a bounded queue; cancelling a Session releases its waiting or active request slot. Other credentials
can continue independently. Claude Code has a separate eight-turn allowance for its signed-in engine account.
If a provider asks Orchestra to wait before retrying, Orchestra respects that full delay. A full waiting queue is reported
as an admission error, without sending another request to the provider.

## Providers

- About 30 built-in provider plugins. Model catalog from models.dev, with an offline snapshot built in. Reasoning level per model.

| Wire protocol | Routed by the session core |
| --- | --- |
| Anthropic Messages | Yes |
| OpenAI Responses | Yes |
| OpenAI-compatible chat | Yes |
| Bedrock Converse | Not yet (implemented in the model layer) |
| Gemini | Yes (Google AI Studio via `@ai-sdk/google`; Vertex is not routed natively) |
| OpenAI Chat | Not yet (implemented in the model layer) |

## Project provider configuration

Provider settings from your global config, including custom providers, keep their full behavior. A project must be [trusted](mcp-project-trust.md) before its configuration can change provider destinations, credential environment variables, request headers or bodies, variants, execution limits, capabilities, enabled models or the default model.

Before approval, project provider declarations may change only provider/model names, model families and costs. A project cannot approve itself through its own `trusted_projects` setting. Review its provider configuration before trusting it; approved settings are applied when the catalog is loaded again.

## Native model variants

The app and TUI check whether a model can run in the current Session before sending a prompt or known command. The check includes the selected agent, workspace and exact variant. Provider connection and agent settings changes refresh the check. A model can appear in the catalog while being unavailable in that context. Loading or a failed check keeps the draft unsent.

In the Desktop Chat, Shell mode runs a command in the Session directory and records its output. You can run a Shell command before connecting a model provider.

After the TUI reconnects or a Session moves to another checkout, send a draft once the TUI refreshes that Session’s metadata. If you try to send during the refresh, your draft stays in the composer.

An explicit choice stays selected when it becomes unavailable or disappears from the catalog. Choose another available model or retry the check. Leaving the variant unset inherits the configured variant; choosing the default explicitly does not inherit a prior override. Automatic model selection waits for a successful execution check.

In the TUI, “Model default” clears the variant override. A variant named `default` is a separate choice and keeps that exact name, including when it later disappears from the catalog.

Older TUI preferences used the same stored `default` value for both choices. When the execution check returns model metadata for the selected checkout, Orchestra records a separate intent. It records the literal variant if that model has a variant named `default` and “Model default” otherwise. The recorded intent survives later catalog changes and reloads. Other explicit variant names, including an empty string, keep their exact values.

Queued prompts are checked when they are admitted. In the app, an existing Session prompt whose admission acknowledgement was lost can reconcile the same retained request from its live composer, even if a later model check fails. Editing its text or raw selection creates a fresh action. This does not extend retry identity across a composer remount or reload. The TUI currently uses English interface messages.

For Orchestra's native engine, put sampling and token options in `generation`. The model's base options remain in `api.settings.generation`; a selected variant overrides only the fields it supplies. Zero is a valid override, and a variant's `stop` array replaces the base array. In this example, replace `MODEL_ID` with your connected model's ID:

```json
{
  "providers": {
    "openai": {
      "models": {
        "MODEL_ID": {
          "api": {
            "type": "aisdk",
            "package": "@ai-sdk/openai",
            "settings": { "generation": { "temperature": 0.7, "maxTokens": 1024 } }
          },
          "variants": [{ "id": "precise", "generation": { "temperature": 0 } }]
        }
      }
    }
  }
}
```

The canonical generation fields are `maxTokens`, `temperature`, `topP`, `topK`, `frequencyPenalty`, `presencePenalty`, `seed` and `stop`. Each protocol supports its own subset. Use `providerOptions` for protocol-specific settings, such as Anthropic thinking:

```json
{
  "providers": {
    "anthropic": {
      "models": {
        "MODEL_ID": {
          "variants": [{
            "id": "thinking",
            "generation": { "maxTokens": 16000 },
            "providerOptions": {
              "anthropic": { "thinking": { "type": "enabled", "budgetTokens": 12000 } }
            }
          }]
        }
      }
    }
  }
}
```

Move an old variant's `body.temperature` to `generation.temperature`, and its Anthropic `body.thinking` to `providerOptions.anthropic.thinking`. The old body spellings are rejected during native model resolution, before a provider request. Misspelled generation fields are rejected too. Headers and permitted body extensions retain their overlays; protocol-owned fields such as `messages`, `tools` and `model` cannot be overridden through `body`.

Later trusted configuration layers merge generation fields and nested provider options into a variant with the same ID. If `request.variant` names a default variant, that variant must exist. Plugin Mode with Claude Code retains its host effort selection; this canonical variant lowering applies to the native engine.

Availability is assessed for the selected executor. A connected provider can expose an API that the native engine does not support. A ready assessment checks executor support, current availability, model policies and structural variant options; protocol-specific combinations are checked when preparing the actual request. For example, enabled Anthropic thinking still requires a token budget.

For model-execution assessments, the Claude Code host uses the same account observation as the Settings engine picker and requires a known installation and sign-in. That observation keeps the account service's existing cache lifetimes; checking a model does not necessarily start another account probe. If a probe fails, an older signed-in value from the compatibility account endpoint cannot make the host ready. Claude accepts enabled Anthropic catalog models with supported effort levels and refuses unsupported canonical generation/provider options instead of silently ignoring them. A ready assessment cannot guarantee that the provider will accept a later turn. Legacy embedded account services without the observation port retain their existing boolean account contract.

Clients can request a contextual assessment with `models.execution({ location, context, model })`, backed by `POST /api/model/execution`. Use a context with `type: "session"` and `sessionID` for a prospective selection in an existing Session, or `type: "draft"` before creating one. Both accept an optional `agentID`; a draft can also name a `parentID`. The response retains its Location and contains model entries plus an optional assessment of the exact requested Ref. An unknown candidate remains in `selection` with `model-missing`; it does not become an invented catalog entry. Omitting `model` omits `selection` and does not resolve the execution host's SDK default.

This request does not create a Session, admit a prompt, change its selected agent/model, or start provider/tool work. Invalid Session, parent, agent or Location context returns a declared 404; an invalid Session chain returns 400 and unavailable policy storage returns 503. An assessment can become stale and does not replace validation when executing. Existing model list/default methods keep their global catalog behavior; a secondary host's eligibility does not enable its models globally.

Returned rows include display metadata and exact variant IDs. Orchestra keeps provider endpoints, request headers and bodies, and provider settings private. The command assessment uses the configured slash command's effective model and agent without rendering its template or running it.

When an assessment is canceled, the server waits for the lookup's cleanup before ending request processing.

## Prompt estimate

For automatic compaction, the heuristic prompt estimate reuses bounded JSON-encoded lengths of identical long text values. The current request structure is serialized afresh for each estimate; whole requests or conversation histories are not cached.

This reuses text-encoding work, not model tokens or provider prompt-cache entries. No token, billing or response-time saving is implied.

## HTTP provider response inactivity

For native HTTP provider calls, including title and compaction requests, reading a response body fails with a non-retryable transport timeout after ten minutes while waiting for the next nonempty response-body chunk. This is a conservative per-pull inactivity limit, not a total response or turn deadline or an absolute wall-clock limit between chunks when the consumer is busy. Raw response bytes reset the wait before parsing, including SSE comments and heartbeats; empty chunks do not. A response that continues making progress can therefore run longer than ten minutes.

This limit begins when the response body is consumed after headers; it is not a connection or header deadline and does not apply to WebSocket or hosted engine iterators such as Plugin Mode with Claude Code. Developers using a custom `httpJson` transport can set `idleTimeout` on its input or via `.with(...)` to another Effect duration, or `false` to disable it and retain owner-controlled cancellation.

## Plugin Mode

Native Mode uses Orchestra's own model loop. Plugin Mode runs an agent's turns inside a supported external harness without using the provider's IDE. The registered hosts are [Claude Code](claude-mode.md), [Gemini through the standalone Antigravity CLI](gemini-plugin-mode.md) and [GLM through the standalone ZCode CLI](plugin-mode.md).

The Gemini and GLM guides cover Linux source/server builds containing the integrated hosts, native account setup and supported model selection. See the [delivery record](../specs/plugin-mode/production-delivery.md) for their validation evidence and real-service limits.

### Claude Code

Choose Claude Code in Settings › Providers › Plugin Mode. Claude Code signs in with your own account (`claude auth login --claudeai`); Orchestra stores no Claude credential.

<img src="../images/readme/settings-providers-claude-mode.png" alt="Settings, Providers, Plugin Mode with Claude Code: the switch that runs agents through Claude Code and the sign-in status of the local Claude Code.">

Orchestra keeps its rules by treating Claude Code as an execution host for one provider turn, not as a second orchestrator.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/readme/claude-mode-dark.png">
  <img src="../images/readme/claude-mode-light.png" alt="Plugin Mode with Claude Code: Orchestra's session runner calls the execution host once per provider turn; the host starts Claude Code's query with the claude_code system prompt preset plus an appendix; Claude Code's own tools pass a PreToolUse gate of permission, ToolSafety and sandbox that fails closed, while Orchestra's tools served as mcp__orchestra__ settle through the runner; Agent, Task, SendMessage, ListAgents, RemoteTrigger and PushNotification are refused.">
</picture>

| Rule | How |
| --- | --- |
| One turn, one call | The runner still admits your prompt, loads history and persists every event. One provider turn is one call into the host; Claude Code's internal tool calls are stored as events. Claude Code owns compaction inside its session. |
| Claude Code stays Claude Code | `query()` always keeps Claude Code's own system prompt; Orchestra adds only an appendix. Project context goes with each prompt and is resent only when its hash changes. |
| Orchestra's tools, Orchestra's gate | Seats, board, memory, skills and other Orchestra tools are served as an MCP server (`mcp__orchestra__*`). Claude Code's own tools pass a PreToolUse gate running Orchestra's permission rules, ToolSafety and the sandbox, failing closed. `mcp__orchestra__*` calls pass the hook only for the governed-loading check; the runner settles their permissions. |
| Seats stay real sessions | Agent and Task are refused, so a seat is dispatched with `mcp__orchestra__task` and becomes an Orchestra session. SendMessage, ListAgents, RemoteTrigger and PushNotification are refused too. A child seat runs on Claude Code only with a Claude model; otherwise on Orchestra's own loop. |
| Billing passed through | A billing refusal is shown word for word and never retried. Cost comes from Claude Code's own total. Each turn starts one Claude Code process. |

See the [Plugin Mode: Claude Code guide](claude-mode.md) and the [host contract](../specs/plugin-mode/contract.md).


## ChatGPT plan usage

Choose OpenAI → Continue with ChatGPT. Approve plan usage for HuGR Orchestra in your browser.
A connection created before plan usage support needs this consent once. API keys retain separate billing.
The model list comes from the selected account. A model may be absent from that plan even if the API offers it.

For a remote host, forward local port 1455 to 127.0.0.1:1455 on that host before choosing the forwarding option.
Keep the browser connection on loopback. Each host has its own registration identifier.

The [plan endpoint](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
requires streaming without storage. Choose default sampling and omit explicit output token caps.
Requests requiring an enforced per-generation cap cannot run through this route.
