# Plugin Mode — external execution harness contract

Status: approved direction; initial migration retains the existing Claude Code host. Gemini and GLM are not supported until their adapters pass qualification.

## Product vocabulary

- Native Mode: Orchestra owns the native LLM loop and uses model APIs directly.
- Plugin Mode: Orchestra remains the user's application and session/orchestration authority. A supported vendor harness owns inference, its native prompt and context management, authentication, billing and its own tool loop. The harness runs as a managed process or via its documented programmatic runtime, never through a vendor IDE.
- An execution engine is a concrete host ID, not a mode. Keep existing `orchestra`, `claude-code` and the durable `claudeCode` metadata identity unchanged. Do not rewrite existing session data or configuration merely to rename the UI. Additional host IDs must be explicit and independently qualified.

## Canonical seam

Use `ExecutionHost.Interface` and `ExecutionHost.Turn` in [the V2 runner](../../../packages/core/src/session/runner/execution-host.ts). Do not create a parallel session runner, transcript store, authorization stack, or per-vendor orchestration system.

Each adapter owns the vendor-specific process lifecycle, protocol/event translation, native tool mapping, documented hook/MCP transport, account status, exact model/variant eligibility, and resume identity. The runner owns durable input admission, event persistence, Orchestra tool execution, scoped authorization, steers, memory and Session ownership.

An adapter must preserve the following:

1. One host stream per provider turn; maintain event ordering, stable tool IDs, one settlement per call and cancellation cleanup. Never replay uncertain side effects or retry an ambiguous provider turn.
2. Native harness prompt and credential handling remain with the vendor. Append context only through documented extension interfaces. No credential copying, billing manipulation or silent API fallback.
3. Orchestra tools execute through `Turn.execute`; native tools require `Turn.authorize` before execution and settle installed hooks via `Authorization.after`. Refuse calls on an unavailable or failed decision and apply required input replacements. If an adapter cannot enforce a required permission or sandbox boundary, it must not offer that capability.
4. Orchestra seats remain real child Sessions, not vendor subagents. Terminal turns expose no tools. Governed Maestro tools require the governed playbook before execution; never open the gate based on a failed skill load.
5. Project-scoped permissions, tool scope, Relay contracts, Context Epoch delivery, Atlas and the durable session transcript retain their existing semantics. Unknown or unavailable capabilities are explicit. Preserve native model/API execution and existing Claude behavior.
6. Vendor-specific state is isolated by a stable host state key. Use explicit conversation identity for resume, never the latest unrelated session.

## Routing

A host declares its provider identity in `ExecutionHost.Interface.providerID`. The runner, contextual model eligibility and child task model selection use that same descriptor. An explicit engine stays explicit; an inherited engine only applies along a chain of compatible model providers. A different provider uses the native route, and a missing registered host is not silently replaced at execution. Existing Claude embeddings that predate the descriptor retain the Anthropic identity. New product adapters must declare theirs explicitly.

The selection of subscription-backed candidates does not assert that a vendor accepts a specific request: the execution host's `describeModel` and actual authentication remain authoritative. No Gemini or GLM engine is registered by this change.

## Sequence and acceptance gates

| Phase | Scope | Exit gate |
| --- | --- | --- |
| 1 | Rename user-facing Claude mode to Plugin Mode, keep Claude Code as the supported host, document common contract and share provider-independent policy | Existing Claude host and UI regression tests, no config or session migration |
| 2 | Generalize hosted model/child routing and host composition only where a second host requires it | Mixed native/hosted parent-child routing, exact eligibility, missing host refusal, no silent fallback |
| 3 | Gemini host via official standalone CLI, subject to vendor-supported subscription and policy qualification | Streaming/replay, login and account status, MCP, tool gate, cancellation, scope and billing refusal; real subscription smoke test |
| 4 | GLM host via an officially supported harness | Same conformance gates, independently verified |

The existing Claude design is preserved in [the Claude meta-harness specification](../claude-mode/meta-harness.md).

## Gemini candidate (not enabled)

Prefer the official standalone CLI's ACP endpoint (`agy acp`) over plain print-mode streaming for session control, typed permission requests and explicit resume. This is a subprocess protocol, not an IDE integration. The `engine-gemini` module owns transport qualification with the existing ACP SDK, including exact model/thought-level selection from vendor-advertised options, rejection of configuration drift, and cancellation without automatic replay. Its client refuses all permission requests, advertises no filesystem or terminal capabilities and is not registered in the product. The scoped process bridge uses `AppProcess` with Omni required, fixed ACP arguments, separate stdout/stderr handling, and a bounded setup wait. Subprocess qualification uses a local fixture, never a real authenticated account.

Vendor documentation states that command-hook execution failures may be ignored. A hook alone is therefore not an enforcement boundary. Before production use, demonstrate fail-closed tool admission independently of hook health and verify that project/global permissions cannot open a path around Orchestra. Do not expose an enabled engine merely because the protocol supports permission prompts.

Additional official references: https://antigravity.google/docs/cli/acp/ ; https://antigravity.google/docs/ide/extensions/acp/ ; https://antigravity.google/docs/build-plugins/ .


Google's consumer Gemini CLI sign-in access was discontinued on 2026-06-18. Google's current standalone Antigravity CLI (`agy`) is a terminal runtime, not an IDE dependency. Its official headless protocol documents cached login, NDJSON events and explicit conversation resume. Its documented streaming stdin accepts user text but not control requests; the separate SDK documents API/enterprise/offline authentication, not consumer subscription access. Do not claim full parity until the CLI's hook/permission integration and account mode are qualified.

Sources (checked 2026-12-09):
- https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals
- https://antigravity.google/docs/cli/headless/
- https://antigravity.google/docs/cli/features/
- https://antigravity.google/docs/cli/mcp/
- https://antigravity.google/docs/sdk/authentication/

Start with recorded protocol fixtures and Linux CI, then qualify real authenticated use without accessing credentials. Do not install or launch a provider IDE. Do not expose Gemini/GLM as available before qualification.
