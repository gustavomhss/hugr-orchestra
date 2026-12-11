# S1-121-E-ADMIT — bloco 10/20

Estado de montagem: PREPARED_NOT_DISPATCHED. Conteúdo idêntico destinado à dupla atual.

## AR-BODY-04 — s1.api.schema-contracts — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.schema-contracts.md; integral=10075 B, SHA256=1206109b07417146217dedcdf90904f2df18efbad8b6a5dd48e5663d04fe9858; UTF-8 [0,10075), parte 1/1.

BEGIN_LITERAL AR-BODY-04
# L1: shared DTO and event schema contracts

Key: `s1.api.schema-contracts`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Observations concern the inspected definitions and their encoded/decoded shapes. This is a bounded static successor draft, not current semantic admission, runtime binding or compatibility certification.

## Primitive and location contracts

`packages/schema/src/schema.ts` defines branded `AbsolutePath` and `RelativePath` strings. Branding alone does not validate an absolute path, enforce a root, or authorize file access. `DateTimeUtcFromMillis` decodes finite epoch-millisecond numbers to Effect UTC DateTime values and encodes them back to milliseconds. The `optional` helper uses optional keys and filters undefined on encoding; callers must distinguish a missing property from a supplied value according to the actual schema.

`SessionID` accepts strings starting with `ses`; its constructor emits `ses_` plus a descending identifier. This is looser than a claim that every accepted session ID must have the exact `ses_` prefix. Message and event IDs have their own `msg_` and `evt_` prefix checks. Schema constraints, rather than naming intuition, are the authority.

`Location.Ref` contains directory and an optional workspace ID. `Location.Info` contains location/project context. `Location.response(A)` wraps data together with location. This matters to generation: `{location, data}` is retained as an envelope, while the generator can unwrap an exact single-field `{data: A}` response.

## Session and message records

`Session.Info` carries session identity and parentage, project/location, agent/model and subagent policy, cost/token information, created/updated/archived times, title, subpath, and revert state. Its annotation is `SessionV2.Info` at both compared pins. The current Schema maintenance guidance treats shipped V2 identifiers as wire-visible: deliberate contract migration, generated-client updates and stored-data migration are required for changes. This is maintenance intent, not proof that a migration ran. `Prompt` and `PromptInput.Prompt` are separate contracts: the canonical prompt includes richer file metadata, while the prompt admission input has its own attachment shape. They must not be collapsed by name alone.

`SessionInput.Admitted` contains the admitted sequence, message and session IDs, canonical prompt, optional prompt context, delivery, creation time, and optional promoted sequence. The delivery union is `steer | queue`. The DTO represents admission; it is not a guarantee that a model turn completed.

`SessionMessage.Message` is a tagged union covering agent/model switches, user, synthetic, system, shell, assistant, and compaction messages. Assistant content includes text, reasoning, and tool parts. Tool states include pending, running, completed, and error, with optional provider-execution facts. These declarations describe representable records; they do not prove that a provider or tool was invoked in this session. The current message schema adds optional `costSource` and `usageKnown`; cost source distinguishes provider, catalog and unavailable, not invoiced-charge attestation. Absent historical fields must not be interpreted as measured zero.

## Event identity and persistence distinctions

`Event.define` constructs an envelope with `id`, `type`, `data`, optional metadata, optional location, and optional durable aggregate ID, sequence, and version. `Event.inventory` freezes its definition inventory. The separate `Event.latest` selects the latest durable version for each type and rejects ambiguous duplicate latest definitions; `Event.durable` rejects duplicate durable `type.version` keys.

The Session event module separates durable facts from live deltas. Text, reasoning, tool-input, and compaction deltas belong to the complete session event definitions but not to `DurableDefinitions`. Their corresponding completed records carry final values. Step ended/failed definitions use durable version 2; many other session facts remain version 1. `Step.Ended.usageKnown` is optional to preserve historical absence as unknown, rather than interpreting absence as zero usage. The current session event schema adds optional usage `costSource` and a typed `Compaction.Failed` event carrying message identity, reason and error, listed in the relevant complete and durable definition collections. Event registration does not establish actual emission, projection, recovery or replay.

`event-manifest.ts` has distinct server-public, complete public, and durable inventories. The durable manifest also includes domains beyond Session, including Maestro, Relay Hook, and Research. Current durable registration additionally includes `ReviewPrecisionEvent` definitions. The Maestro module delegates the formerly inline Review namespace to `maestro-review` and imports/re-exports it; `Review.Received` and `Review.ReceivedV2` remain listed, but the extracted definitions and their compatibility are not established merely by that retained listing. “Public event” therefore does not mean “persisted event,” and the global live event contract must not be substituted for a session replay contract. No event counts are asserted from test expectations as measured runtime facts.

## Current bounded domain deltas

- Agent and model: Agent adds an optional native identity flag, with factory default false and documented runtime-owned identity/mode intent. LLM adds canonical `GenerationOptions` with optional token, sampling, penalty, seed and stop fields and a normalizer; `ProviderOptions` is a provider-keyed record of unknown values. Model variants add optional generation and provider options, with excess-property rejection declared for generation parsing. These shapes do not establish identity enforcement, effective option merging, provider capabilities or model execution.
- Atlas: review input adds an optional, bounded nonempty `expectedHash`; the screen schema declares Genesis knowledge/not-configured results, digest- and scope-bound document identity, authority, inputs, evidence, gaps, body and review/receipt fields. Optional `readManifest`, `readOperation` and `catalog` accommodate older wire/capture shapes. Exact receipt verification, reader-generation binding, UI behavior and publication/activation remain unproved.
- Board: queue contracts add scoped/workflow check receipts with plan/scope/workflow identities, required work, job/attempt and optional artifact identity. Historical missing/null receipts are not coverage evidence. Board re-exports board-execution and adds seat actor, move-request event, owner-pinned review tier, accepted-unavailable metadata and optional attempt/session note associations. Receipt shape or accepted-unavailable status is not successful execution or review; producer, verifier, persistence and projection remain separate.
- Lean and Skills: Lean's schema stamp moves to 0.6.0, preserving 0.4.0, 0.4.1 and 0.5.0 among accepted historical identifiers. The short digest agrees with the separately verified vendor successor; this does not prove current engine behavior or equivalence. `SkillV2.Metadata` separates catalog metadata (name, description, slash, internal, location, mtime) from the full body; service/wire and exact-name lookup remain unqualified.
- RAG Studio and shared exports: the reused S4 static delta identifies numeric type, metric, sense, expanded pipeline fields, boolean embedding, saved-question text and `no_key` in redo-numbers output. The current Schema barrel adds ActivityMonitor, ModelExecution and SessionRecovery exports; the named exported modules and their consumers require separate definition/behavior evidence. The permission schema adds a declared owner-reply decision helper; no assertion is made that every caller enforces it.

These are deltas within the original reference population, not a new exhaustive current-module inventory or domain-service qualification.

## Evidence and limits

Historical full reads: `schema.ts`, `session-id.ts`, `session.ts`, `prompt.ts`, `prompt-input.ts`, `session-input.ts`, `session-delivery.ts`, `session-message.ts`, `event.ts`, `session-event.ts`, `session-status-event.ts`, `event-manifest.ts`, `durable-event-manifest.ts`, `location.ts`, and `model.ts`. Exact representative excerpts appear in `review-evidence.md`. The frozen `coverage.json` recorded the remaining 94 Schema production modules as captured and literally indexed. B-v3 preserves that historical record and adds full literal reads with bounded domain purpose, contract and ownership triage in `revisions/b-l1-v3/review-domain-disposition.md`. That supplement distinguishes DTO declarations, executable helpers and attributed service intent; it does not establish unobserved service execution or a semantic PASS.

The compatibility, contract-hygiene, and event-manifest tests were read as source only. The first two retain exact source identity; the current event-manifest test changes expected server/public/durable counts and adds assertions for compaction failure and durable-only review precision registration. These are fixture assertions, not executed test outcomes. Within the 114 original ordered references, 96 have exact current Git blob identity, 16 have complete file-local delta notes and two reuse complete prior-lane notes. Exact identity preserves only the applicable source observation; it does not automatically renew semantic acceptance or establish present domain behavior. This successor does not assert that every current schema meets every guide rule, that all historical rows decode, that extracted/new definitions are fully covered by the historical inventory, or that schema generation/tests passed. Current compatibility, projection, encoding, migration and consumer proof require exact applicable evidence and independent semantic admission. Legacy persistence migration and domain-service behavior require the relevant Core sources and later accepted work.

END_LITERAL AR-BODY-04

## AR-BODY-05 — s1.api.sdk-composition — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.sdk-composition.md; integral=4958 B, SHA256=ce4fcf4e264d4ad1b0ebd5b77c2db51121d6838bdd60f5e70eb0891217a5b38a; UTF-8 [0,4958), parte 1/1.

BEGIN_LITERAL AR-BODY-05
# L1: embedded SDK composition and operator transport

Key: `s1.api.sdk-composition`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Bounded static successor draft; independent semantic admission and runtime qualification remain pending.

## Composition observed in source

SDK Next exposes a single public package entrypoint. `src/orchestra.ts` uses its caller's Effect scope and creates a shared layer memo map, supplies application tools, saved permission and account services, and composes Server routes with Core services. It creates an operator for the local principal with an instance placement scope and wildcard action allowance, then constructs the SDK transport around that authority. At the historical pin this call supplied no additional host contributions. Current creation accepts an explicit database and host contributions, copies and freezes contribution metadata, validates the merge, reserves database ownership and binds the selected database service into the memoized host graphs. The selected contributions pass to embedded route composition. These are static constructor observations, not a running store or distributed ownership receipt.

The embedded path calls `HttpRouter.toWebHandler` over `createEmbeddedRoutes`, acquires/releases the web handler, and invokes its disposer on release. It replaces `FetchHttpClient.Fetch` with the local transport's fetch implementation and uses `http://orchestra.local` as the client base URL. It returns the resulting client methods plus the tool registration interface. Current creation registers a child scope finalizer with the parent and closes the child on constructor failure. The entrypoint exports StoreInUseError and UnsupportedStoreError. The README scopes physical-store custody to one process and SDK module instance, describes separate private memory stores and teardown before reopening, and excludes cross-process, Worker and duplicate-bundle coordination. Delegated storage custody and exact lifecycle execution remain to be qualified.

This path does not create a TCP listener. It still executes real Core/Server services through a local HTTP request/response boundary, so “embedded” does not mean providers, tools, databases, or files cannot perform I/O. Server's embedded route construction deliberately disables Basic-password authentication. Capability operator authorization remains active.

## Authority refresh and explicit credentials

`src/operator-transport.ts` issues an SDK-origin credential, freezes the default Authorization header, and forwards requests to the local handler. It changes only a request whose Authorization value still exactly matches the initially issued default bearer. Explicit alternate credentials remain the caller's choice.

A one-permit semaphore serializes refresh. The transport authenticates the current credential; only a pure `CapabilityFailure` of `authentication_required` triggers renewal. Other failures propagate. After renewal it updates the matching request header before invoking the local handler. This is a narrow refresh path, not a promise to recover every revoked, forbidden, malformed, or failed request automatically.

The principal is based on operating-system account identity through the server helper, with a local fallback. Basic usernames do not imply independent local authorization accounts. Host merge retains its original identity-bound source scope. Current Server route composition exposes host and extension controls and changes global recovery/metrics and cached OpenAPI composition. This supports reuse of Server composition rather than an independently reimplemented session service; delegated resources and lifecycle behavior remain unproved.

## Evidence and intended checks

Historical full reads: SDK `src/index.ts`, `src/orchestra.ts`, `src/operator-transport.ts`, README, package manifest, embedded test, and import-boundary test; plus Server `routes.ts`, `principal.ts`, `auth.ts`, relevant authorization modules, and Core `host.ts`. Exact excerpts are in `review-evidence.md`.

The embedded tests contain intended checks for admit-only prompts, waking execution, durable event sequences, missing-session errors, and host instance isolation. Those historical tests were inspected, not executed. Current embedded test source uses explicit per-test stores, checks file existence and exercises separate file stores in a live-notification isolation case. These are fixture declarations, not passing custody, cleanup, reopen or isolation receipts. This packet does not assert test passage, real model execution, durable recovery, or host isolation under every concurrency pattern. The separate operator transport tests in the assigned population were inventoried but not read. L1 source support ends at the composition and branching shown above; lifecycle claims need accepted Core and runtime evidence.

END_LITERAL AR-BODY-05

## AR-BODY-06 — s1.api.server-edge — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.server-edge.md; integral=7476 B, SHA256=d9b503632d23fb20ffb41a087f90349fffa8eedf6fe6c620d0cb0345c93aa1c9; UTF-8 [0,7476), parte 1/1.

BEGIN_LITERAL AR-BODY-06
# L1: server errors, authorization, and location selection

Key: `s1.api.server-edge`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Bounded static successor draft; independent semantic admission and runtime qualification remain pending.

## Error declarations and composition

`packages/protocol/src/errors.ts` declares tagged errors with HTTP annotations: invalid request/cursor 400; unauthorized 401; forbidden 403; conflict 409; service unavailable 503; unknown error 500; and domain-specific not-found errors at 404, including provider, session, message, permission, question, PTY, and MCP server. Optional details such as invalid-request kind/field, conflict resource, service name, and unknown-error reference remain part of their individual schemas. Current Protocol adds a typed ModelExecutionContextNotFoundError with declared HTTP 404 and structured context reason/message; fs.list now declares InvalidRequestError. These are declarations, not observed HTTP responses.

Protocol's `makeDefaultApi` assembles groups and accepts middleware keys supplied by its caller. Server installs real location services. General authorization and schema-error middleware are applied at API composition; the source comments and placement explicitly put authentication before caller-selected location. Capability groups add capability authorization before location work. The API does not apply identical location selection to every group: global/project/config/trust/board and session-scoped routes have deliberately different composition. The current API factory adds an Inbox location middleware role and composes Activity and Inbox groups; the two existing location roles remain distinct. Server metadata adds activity-private-channel and node-server exports and a script dependency; route composition changes host/extension controls and global recovery/metrics wiring. No deployed route or policy is inferred.

The schema-error adapter defines `REASON_LIMIT = 1024`. For an oversized reason it retains `reason.slice(0, REASON_LIMIT)` and appends `... (N more chars)`, where N is `reason.length - REASON_LIMIT`; the limit therefore applies to the prefix as measured by JavaScript string length/slice. It logs and returns that prefix plus the omitted-character count in an `InvalidRequestError` with kind, so the complete summary may exceed 1,024 characters. A defect outside the typed error mapping is not proven to receive this treatment.

## Authentication paths

`ServerAuth` reads an optional server password and a username defaulting to `orchestra`. General authorization passes through when no nonempty password is configured. With a password, it validates Basic credentials. Current source uses a digest-based constant-time comparison primitive and evaluates both configured credential fields; this defensive implementation observation is not a measured security guarantee. Query credentials are considered only for the explicitly recognized global event, session event, and PTY connect paths. Ordinary API calls use headers.

Two recognized ticket URL forms bypass the general Basic gate so their handlers can validate the ticket: PTY connect tickets and capability content tickets. The URL shape is not itself authorization. PTY ticket issuance requires the special ticket-request header, an allowed origin, and an existing PTY. Connection consumes a ticket bound to the PTY and location context, or fails; the raw upgrade handler owns that path. Capability content verifies its ticket, enters the minted request authority, and reauthorizes through artifact management so revocation still matters. An invalid ticket receives an unauthorized empty response; unavailable artifacts map separately. Current artifact handler composition accepts an optional injected worktree provider; delegated service custody and behavior remain unproved.

Capability authorization has its own authority model. When Basic authentication is required it validates the configured operator credentials. Otherwise it requires a 43-character bearer token. Caller-supplied identity fields do not grant authority. The middleware validates the idempotency header shape, enters a request context with an authority and request ID, maps authentication-required/revoked failures to 401 and other capability refusals to 403, and preserves unrelated causes. This body describes adapter behavior, not a security audit of the full capability store or token implementation.

The server principal uses operating-system account identity with a local fallback; a Basic username does not create independent per-person accounts. SDK embedding explicitly supplies no Basic password, but still uses capability authority as described in the SDK body.

## Location and service boundary

General location selection reads `location[directory]`, otherwise uses current working directory, and reads workspace from the query or `x-orchestra-workspace`. Missing directories map to invalid request with `location_not_found`; typed failed boots map to `location_unavailable`; defects remain defects. Existing cached services can still be supplied. Current Location adds a missing-directory preflight for uncached locations and preserves cached-removal behavior; this is explicitly not an atomic lease. Session middleware instead loads the directory/workspace stored for the session and fails 404 when the session is absent.

Model and provider handlers obtain availability from the host catalog. The inspected model handler combines available catalog models with additional enabled models while avoiding duplicate IDs, and selects the preferred/default model or null. Provider account/sign-in endpoints are typed operations; their presence does not imply that a credential was obtained or an external request succeeded here. Current Model protocol declares a contextual prospective assessment for Session or draft; the handler delegates to ModelExecution.describe and maps declared context, invalid-request and availability outcomes. It does not start execution. Current filesystem handlers map declared size/list errors and add defensive response headers. Actual response mapping and consumer behavior need controlled tests.

## Evidence and explicit limits

Historical full reads cover Protocol `api.ts`, `errors.ts`, the three middleware tag modules, relevant PTY/capability declarations, Server `auth.ts`, `principal.ts`, `location.ts`, `routes.ts`, the four middleware implementations, and PTY/capability/model/provider handlers. Exact excerpts are in `review-evidence.md` and the source manifest binds the entire bytes.

No authentication request, origin check, provider operation, file read, socket upgrade, or runtime test was performed. At the historical pin the PTY handler used an unbounded outgoing queue and retained a shutdown-tracking TODO. The reused current comparison is targeted: the handler delegates socket/output lifecycle to an outbox connector and changes request-admission composition. Do not describe the old queue as the current implementation; delegated lifecycle and resource bounds remain open. The original reading register recorded the other domain handlers as indexed only. B-v3 separately supplies full literal reads and a bounded domain purpose/contract/ownership disposition in `revisions/b-l1-v3/review-domain-disposition.md`; those source observations remain subject to independent judgment.

END_LITERAL AR-BODY-06
