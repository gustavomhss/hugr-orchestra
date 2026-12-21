# Universal Plugin Mode — contract v1

Current delivery decision: the [2026-12-12 production record](production-delivery.md) explicitly supersedes the earlier private-batch release ordering for the source-bound GLM and version-bound Gemini integrations. It does not change this contract's Core authority, native tool restrictions, delivery/uncertainty semantics or distinction between readiness and service acceptance. Historical real-service qualification receipts retain their original scope.

Status: WP01 semantic contract frozen; implementation and runtime extraction gated by WP02 conformance. [Execution plan](execution-plan.md) · [WP01 review](review-wp01.md) · [Tracked consumer inventory](inventory-wp01.md). Frozen pre-refactor baseline: `718c8c971e25d254f6f04ebe783048750b8ff6ba`.

## 1. Axioms and ownership

- Native Mode: Orchestra owns the inference loop through model APIs. Plugin Mode: an external provider's official harness owns inference, its native prompt, native conversation context, authentication, billing and supported native tool loop. The user stays inside Orchestra; no provider IDE, GUI automation, or replacement harness.
- One Orchestra Session, one durable admission/recovery authority, one orchestration system. Keep [the existing ExecutionHost port](../../../packages/core/src/session/runner/execution-host.ts) as the only external execution boundary. No second runner, transcript store, scheduler, permission system, state machine, or credential broker.
- The common implementation mediates reusable hosted-execution behavior through existing runner ports. Adapters own only vendor-specific protocol mapping, official account operations, native model/capability resolution, native context channels and native conversation identities.
- Relay, Maestro, seats, skills, Atlas, Continuity, MCP Dock, permissions, event projection and Omni retain their existing owners. The common layer consumes these authorities through their current ports; it does not clone or reimplement them.
- Universality is a behavioral contract, not one executable, one native plugin manifest, or mandatory ACP. Different harnesses may require different documented transports.
- Missing evidence is not evidence of capability. Never claim parity, suppress a provider refusal, transfer credentials, alter billing classification, or silently use an API instead of the selected subscription harness.

## 2. Package boundary and minimal public port

The existing `ExecutionHost.Interface` stays the runner-facing port. Preserve `stream(turn)`, `describeModel(input)`, `id`, `stateKey` and `Turn`'s existing meanings. New fields should be additive until a tested compatibility migration. Names below define the v1 semantic interface; exact TypeScript placement must follow existing module/Effect conventions.

| Surface | Meaning |
| --- | --- |
| `id` | Stable engine identity, not a provider ID, model ID, human-readable label or executable path. |
| `stateKey` | Stable, unique namespace in existing Session metadata. |
| `providerIDs` | Nonempty immutable set of declared provider identities. For current single-provider hosts the existing `providerID` is the compatibility source; do not keep two independently configurable truths. |
| `capabilities` | Typed immutable capability declaration with known evidence status; never an authorization grant. |
| `describeModel` | Exact eligibility decision for a reference and catalog metadata in the current Location. Must not infer an account is signed in from executable presence. |
| `stream(turn)` | One ordered hosted provider turn, with interruptible lifetime and normalized existing `LLMEvent` output. |

Use a single product-common library under `modules/engine-adapters/common` if the extraction justifies a workspace package. Keep reusable pure modules small; do not create empty placeholder layers. It depends only on exported Core/schema/LLM and actual transport dependencies. Core must never import a concrete adapter or product-common implementation. Product composition supplies implementations. No second mandatory adapter interface that merely forwards the same methods; shared helpers accept the existing port types. ACP types remain in the shared ACP transport, Claude SDK types in Claude, vendor identity and config in its adapter. Preserve explicit package exports and module ownership.

## 3. Identity, composition and selection

### 3.1 Identity

- `orchestra` is the existing reserved native engine sentinel; omitted engine means inheritance/ordinary native default, not an external host. Keep `claude-code` and the `claudeCode` state key byte-for-byte.
- Replace the current hard-coded engine enums and validators with one reused, bounded, validated ID schema as a compatibility change; accept the old literals. Cover Agent/Config/legacy upgrade, global config patch/read, protocol config DTOs, plugin wire, generated clients and app wire/consumer filtering rather than changing only the agent schemas. Proposed syntax for new IDs: lowercase ASCII alphanumeric segments separated by single hyphens, 1–64 characters. No whitespace, path separators, URLs or executable arguments. A valid ID is not proof of registration. Do not derive an executable or endpoint from it.
- Decode existing saved IDs even if a host is currently unavailable. Resolve registration separately at execution and configuration boundaries. Preserve trusted project/config authority; an untrusted project cannot select a host or grant new capabilities.
- Host identity and state namespaces are distinct. Reject duplicate registered IDs, duplicate metadata namespaces, reserved native ID collisions, empty provider identities, or conflicting legacy aliases at composition. Metadata namespaces must be safe for the existing state-update path, and must not alias another Session metadata field.

### 3.2 Single composition

- One `ExecutionHost.Registry` per existing Location service graph. The product composition root assembles the host implementations into a single registry once; no independent last-wins registry replacements by Claude, Gemini or GLM.
- A common, composition-owned account and catalog view derives from the same registered descriptors and official account services. It is not a second independently mutable host registry. Global vendor account services remain global and Location model/scope decisions stay Location-owned; no new global coordinator or Location-service cycle.
- Compose the existing availability/default hooks once. The primary provider listing reflects the effective primary agent/Location selection; a secondary hosted seat must not advertise its subscription as a connected native API. Provider and host identities remain distinct when several hosts serve one provider.
- A default model may be selected only through the existing eligible catalog and the host's authoritative `describeModel`; if a vendor chooses its own default, do not invent an exact model ID or select an unadvertised variant. Actual request admission revalidates; readiness is not a promise of provider acceptance.

### 3.3 Routing truth table

Selection, contextual model availability, task delegation and actual execution must use the same rule. Distinguish deliberate cross-provider Native Mode from an accidental fallback after a failed hosted selection.

| Effective selection | Result |
| --- | --- |
| Explicit `orchestra` | Native; resolve with native provider rules only. |
| Explicit registered host, exact supported model | That host, subject to current availability and policy. |
| Explicit registered host, incompatible model/variant | Unavailable/unsupported; never native fallback. |
| Explicit unknown, uninstalled, signed-out or unqualified host | Named unavailable host; no native request, no prompt promotion for an inadmissible turn. |
| No explicit engine, compatible model and inherited available host | Same inherited host. |
| No explicit engine, known provider mismatch in an inherited chain | Deliberate native branch; descendants inherit that native boundary, not a more distant host. |
| No explicit engine, inherited missing/unknown host | Preserve unavailable intent rather than guessing compatibility. A deliberate explicit selection can change it. |
| No explicit or inherited external engine | Existing native behavior. |
| Invalid traversed Session ancestry or unavailable required policy data | Explicit context/admission error; never guess a parent or provider. |

Preserve the existing ancestor/model policy restrictions and explicit overrides. Resolve effective model identity using the same canonical model resolution for draft, existing Session and child. Recheck after permission waits and immediately before actual execution. Do not admit a wrong-provider explicit child or silently expand its ancestor's model policy. A failed availability check does not discard an admitted prompt.

## 4. Capabilities and account status

Each adapter declares **documented support** and the product independently records **qualified support**. Enable only their intersection at the actual supported executable/SDK version and applicable configuration. A runtime capability negotiation can narrow the qualified set, never expand it by itself. An unsupported optional capability has an explicit reason; it is not emulated with unapproved behavior.

| Capability family | v1 treatment |
| --- | --- |
| Streamed response and termination | Required for any selectable host. Exact end/failure/cancel semantics. |
| Cancellation, owned lifecycle and explicit native session identity | Required. Resume must be qualified before resuming a durable hosted Session. |
| Context ownership and delivery | Required; declare supported official extension channel and ownership of native environment/instructions. |
| Orchestra tool serving | Required for a full Orchestra plugin experience; tool calls settle through existing runner ports. |
| Native tool enforcement | Required for each enabled native tool. Scope, terminal-turn restriction and applicable permission obligations must be enforceable before effects. |
| Post-tool hooks, questions, live steering, native compaction, background notifications | Optional, declared independently; use existing ports only when supported. Never fabricate these events. |
| Model and reasoning selection | Advertised exact identities and supported options only; validate current choice. |
| Attachments and results | Explicit supported MIME/content kinds; refuse unresolved or unsupported data without successful empty results. |
| Usage, cost and context size | Report only documented native observations with their units and scope. Do not treat cumulative usage as per-turn usage or estimate subscription billing. |

Static capabilities do not decide what a seat can do. The allowed tool set is the intersection of qualified provider support, current runtime support, existing Session/seat/Relay policy and the current turn's materialization. Final turns have no tools.

Account and installation are orthogonal to model support and product qualification. Represent known installed/uninstalled/unknown, signed-in/signed-out/unknown or not-applicable, qualified/unqualified, and contextual ready/unavailable separately. Unknown is not signed-out. Official vendor login and status are adapter operations; the common service may expose safe status, supported login action and non-secret metadata only. Preserve the existing Claude account routes and behavior as compatibility aliases while generic routes/UI are introduced. Do not manufacture login flows for another vendor, expose secrets, inspect credential stores or treat external CLI login success as proof of subscription entitlement.

## 5. Turn lifecycle and durable delivery

The runner already owns durable admission, promotion, history, attempts and recovery. The following is the required semantic order, not a new persisted workflow.

| Boundary | Owner | Evidence / failure rule |
| --- | --- | --- |
| Admit/resolve | Runner | Existing durable inbox, contextual model/host eligibility and policy; no host call when unavailable. |
| Open | Shared lifecycle + adapter | Owned transport scope, exact native conversation identity, account/model/capability handshake. Refuse a mismatched or unknown resume rather than starting another conversation. |
| Handoff | Adapter through common delivery helper | Distinguish not sent, handed to transport, acknowledged by documented native evidence, completed. A write to stdin is not an acknowledgement. |
| Stream | Adapter + existing runner publisher | One logical hosted provider turn. Emit ordered, stable existing events; do not independently publish or execute the runner's own tool events. |
| Settle | Runner and adapter evidence | Known terminal result or explicit failure/interruption. Provider refusal retains native meaning. Ambiguous side effects remain unresolved under existing recovery. |
| Release | Owning scope | Cancel/stop the owned transport and join required cleanup. Report cleanup uncertainty, do not claim a process exited solely because a protocol operation returned. |

Use the existing `Turn.state` and durable sequence history, with isolated host state keys. Extract Claude delivery's sequence cursor, out-of-order acknowledgment set and bounded retirement only if its meaning stays unchanged. Preserve legacy `delivered` decoding, cursor version, unknown fields and Claude native session IDs. Version new metadata only when required; malformed state is unavailable rather than guessed or reset. No replacement transcript store.

Distinguish input admission, native handoff and completion; exactly-once *execution* cannot be inferred from exactly-once admission. Never retry uncertain provider attempts or side effects. Use existing recovery holds and explicit owner resolution. Live steers are acknowledged only when the native channel accepts them under its contract; unconsumed steers follow the existing next-turn rule. Background notifications use `Turn.notify` only where documented and identity-stable. Context Epoch and native compaction remain separate: restore Orchestra-owned working memory through `Turn.memory`, record native summaries as archives, never as fresh user input.

## 6. Tool bridge and normalized events

The bridge consumes `Turn.tools`, `Turn.execute`, `Turn.authorize`, `Turn.question`, `Turn.todos`, and existing results. It is not a second tool executor.

- Orchestra/MCP tools execute through `Turn.execute`, preserving the runner's durable admission, scope, permission and settlement. The adapter maps native protocol envelopes and result content; it must not independently emit a duplicate execution or synthesize success for an unknown call.
- Vendor-native tools that remain enabled need demonstrably effective pre-execution permission enforcement using the existing authorization port. Apply any required restrictions, input replacements and after-hook obligations. If a required enforcement capability is absent, disable the affected native tool or leave the host unqualified. An ACP permission notification or a post-execution event alone does not prove all native tools are governed.
- Share bounded, session-owned governed-playbook gating, tool availability filtering and once-only decision/settlement logic. Preserve existing skill success criteria and terminal-turn behavior. Maintain vendor-specific native mappings inside the adapter, including Claude tool names and SDK hook events.
- Call correlation uses stable native IDs where available. If a protocol cannot correlate a call unambiguously, preserve uncertainty or refuse that capability; do not infer a different session's call or treat a generated local ID as a provider acknowledgment. Preserve tested Claude compatibility behavior until a stronger mapping is qualified.
- Seat delegation is Orchestra's real durable child Session, never a replacement vendor agent. No automatic new vendor-side subagents, external session access or parallel orchestration.
- Existing `LLMEvent` and Session event schemas are the public normalized event contract. One valid step start and step finish per successful hosted turn; tool calls are provider-executed observations with corresponding results or errors, unless the runner itself records the Orchestra execution. Explicit provider errors and interrupted partial streams stay partial. Report missing usage as missing; preserve raw vendor error semantics. No second event bus.

## 7. Metering and historical attribution

Persist execution attribution and usage scope with the actual turn or existing settlement record. Keep the canonical model provider/model/variant separate from host engine identity and distinguish reported provider charges, subscription execution and unavailable/estimated amounts. Read evidence from the recorded turn, not from current account or agent configuration. A numeric zero does not prove an API charge or unlimited usage. Do not classify billing solely by a hard-coded engine name; never price subscription tokens using native API catalog prices.

The existing board spend/execution readers and session metrics UI must consume the same canonical attribution and usage semantics. Keep the historic `claudeCode` metadata and older `claude-code` attribution readable via compatibility projections, not by rewriting old turns. Do not create a second telemetry store. Preserve historical `claude-code-agent` upstream provenance decoding, but new hosted seats use the existing Orchestra task dispatch; do not manufacture legacy native-subagent evidence for Gemini/GLM. The existing TUI editor integration is unrelated and out of scope.

## 8. Transport and lifecycle policy

- Share ACP connection, framing, config-option resolution, explicit resume and cancellation where a harness implements ACP. Do not force Claude's SDK through ACP or assume every CLI supports ACP.
- Share the scoped subprocess byte-stream bridge through existing AppProcess/Omni. The concrete adapter supplies trusted resolved executable, fixed documented arguments and caller-owned environment. Never build command arguments from project prompts. Keep stdout protocol separate from stderr, preserve backpressure, bounds and cleanup; never store arbitrary provider diagnostics in shared public status.
- The existing Claude SDK's deployed executable, preset, environment semantics and process lifecycle are compatibility obligations. Do not change them just to unify implementation. New process seams require actual Linux lifecycle evidence with the existing Omni positive control.
- Opening/cancel/failure/cleanup are independently tested. A successful handshake or simulated peer cannot qualify a real vendor tool boundary or subscription route.

## 9. Compatibility, UI and acceptance

- Keep old Claude config, session metadata, packaged resources, account endpoints, existing labels/internal translation keys where compatibility requires, and Native Mode behavior. Cover both CLI/server and embedded SDK composition roots. Use common model/context metrics and engine identity projections in the app, including agent profiles and native model pickers. The UI can derive selectable registered host options and contextual availability from safe descriptors, without a new provider-specific page per harness.
- Schemas and public routes follow the existing schema → protocol → generated client/server dependency direction. Extend and regenerate through canonical tooling; never hand-edit generated output or change a protected path without required approval. The generic config ID is data; product composition controls the installed adapter set.
- Current Claude tests and existing Gemini fixtures become regression evidence, not a substitute for vendor-neutral conformance. WP02 establishes negative controls and checks for one runner, isolation, correlation, failure, context, account/model selection and unsupported capabilities before extraction.
- A fourth scripted adapter must work by adding adapter registration/fixture code only, without modifying Core/common policy, schemas, model routing or vendor-neutral UI. Editing the single product composition list is expected. This is an extensibility proof, not a claim of support for an arbitrary real vendor.
- Migrate Claude first and qualify it against the full existing suite and Native Mode before moving the ACP transport. Gemini and GLM remain unselectable until independently qualified with the official supported subscription path and safety behavior. A blocked capability or vendor is reported, not worked around.

The existing [Claude meta-harness specification](../claude-mode/meta-harness.md) remains authoritative for its native SDK-specific invariants. See [execution plan](execution-plan.md) for WP gates, and [WP01 review](review-wp01.md) for resolved design findings and remaining evidence.
 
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

