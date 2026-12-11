# S1-121-E-ADMIT — bloco 11/20

Estado de montagem: PREPARED_NOT_DISPATCHED. Conteúdo idêntico destinado à dupla atual.

## AR-BODY-07 — s1.api.session-contract — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.session-contract.md; integral=7039 B, SHA256=ed01b806b845da757893e112a57cd0e8604c3daba81e58f86922ecf4c313d745; UTF-8 [0,7039), parte 1/1.

BEGIN_LITERAL AR-BODY-07
# L1: session HTTP admission, pages, and handler delegation

Key: `s1.api.session-contract`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Bounded static successor draft; independent semantic admission and runtime qualification remain pending. The sources are Protocol declarations and Server adapters. Core work is attributed to contract or direct delegation, not an independently executed Core lifecycle. The historical operation table retains its original bounded scope; current deltas do not certify every endpoint or branch.

## Declared request and response boundary

| Operation | Observed contract |
| --- | --- |
| `POST /api/session` | Optional ID, agent, model, and location; returns `{data: Session.Info}`. The handler supplies current working directory when the request omits location. |
| `GET /api/session` | Filterable session page with `{data, cursor: {previous, next}}`; handler defaults limit to 50. Cursor state preserves filters and an anchor while the current request supplies its page limit. |
| `GET /api/session/active` | Reports process-local foreground drains, as session IDs mapped to `{type: "running"}`. It is not declared as a fleet-wide scheduler view. |
| `POST /api/session/:sessionID/prompt` | Takes optional message ID, `PromptInput.Prompt`, optional delivery, and optional resume; returns `{data: SessionInput.Admitted}`. |
| `GET /api/session/:sessionID/history` | Exclusive nonnegative `after` sequence and limit 1–100, default 50; returns durable events with `hasMore`. |
| `GET /api/session/:sessionID/event` | Durable session SSE after an optional exclusive sequence. Its replayable content differs from global live events. |
| `POST /api/session/:sessionID/interrupt` | No-content response; delegates interruption. The HTTP session-location check can return 404 before Core's idle-session behavior is reached. |
| `GET /api/session/:sessionID/message` | Separate message pagination with limit 1–200, default 50, default descending order, opaque cursors, and previous/next links. Cursor plus explicit order is rejected. |
| `GET /api/session/:sessionID/message/:messageID` | `{data: Message}`; missing or cross-session message returns `MessageNotFoundError`. |

The prompt handler forwards the request fields to `session.prompt`. It maps `PromptConflictError` and `PromptBlocked` to the declared 409 conflict shape. The protocol describes admission separately from execution, including optional resume. This source supports the historical API admission result and adapter mapping, not transactional persistence, crash recovery, scheduling or exactly-once Core execution. Current Session protocol adds interrupted-execution recovery read/reconciliation and conflict outcomes; Server wires recovery status/reconciliation and maps recovery/busy conflicts. This is not a successful recovery receipt.

Command admission resolves and renders a slash command, applies any resolved agent/model choices, combines attachments, and calls the prompt path. Missing command resolution maps to an invalid request; MCP-backed command failures map to `UnknownError`. The inspected mapping branch contains no logging call. Explicit agent/model switching, rename, archive, and remove use their declared no-content responses. The Protocol annotation still describes archive as a visibility toggle without stopping execution. That annotation is not a current Core behavior guarantee: the inspected current Core archive branch wraps archival in `stopped(..., {discardPending: true})`, delegated to `SessionLifecycle.stopped`, while restoration takes a separate branch. This is a source-level coordination seam; complete lifecycle and caller behavior remain unqualified. Recursive history removal and interruption on delete are declared responsibilities delegated to Core.

## Error and location behavior

`SessionLocationMiddleware` decodes the session ID, loads the stored directory/workspace from the session table, fails with `SessionNotFoundError` when absent, and provides the location service map from that stored identity. It does not use a caller's arbitrary location selection to redirect an existing session. The general location middleware remains appropriate for non-session-scoped operations.

The context adapter maps message-decode failures to a logged generic `UnknownError` with a reference. Compact maps a busy session to conflict and a run failure to an unknown error. Subagent-policy handling maps storage/invalid-chain/model-denial categories to service-unavailable responses. These are specific mappings in the inspected handler, not a blanket statement that every Core error becomes the same HTTP status.

Session history is a finite page with an exclusive sequence cursor. The source does not establish a stable snapshot across later page requests. Historically the live session route passes its stream through `Stream.orDie`; a failure after establishment is not thereby converted to a normal JSON HTTP error. The complete reused current handler note records a session-existence check before opening the event stream; post-establishment recovery and continuity remain unproved. The streaming body documents this separately.

## Broader session surface and gaps

The source also declares fork/move, shell, skill/synthetic input, tool-less generation, todo, wait, diff/revert, background work, and process operations. The full session group and handler were read, and the literal route index preserves their names. This L1 body intentionally does not turn every delegated service into an end-to-end behavioral guarantee. Message assembly, database transactions, model admission policy, move ownership, background execution and recovery need their domain owners' evidence. Current move-with-changes documentation retains source files and index, and Server passes workspace identity during moves. Current Store adds scoped-session metadata reads, one-time narrowing, serialized charge/deviation recording and identity/provider metadata for unsettled tools hidden by compaction. Malformed scope decoding fails rather than silently treating it as unscoped. File-local declarations do not establish caller enforcement, cross-process atomicity or provider outcomes. The reused Session host comparison is targeted: archive/active-run coordination changed and the old inline context implementation was replaced by `...reads.api` delegation. The current public Interface still declares `context`, and its HTTP route remains present; this is not removal of that contract. Full current lifecycle and caller applicability remain open.

Historical primary evidence: `packages/protocol/src/groups/session.ts`, `groups/message.ts`, Server `handlers/session.ts`, `handlers/message.ts`, `middleware/session-location.ts`, and Schema session/input/message definitions. `review-evidence.md` contains the decisive exact excerpts. No server was started and no session, provider, database, or HTTP exercise was executed.

END_LITERAL AR-BODY-07

## AR-BODY-08 — s1.api.stream-contract — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.stream-contract.md; integral=4980 B, SHA256=c5c7b44625ce128439ea855a086df57c821f7e9374d91268cb26fbd0b314d03c; UTF-8 [0,4980), parte 1/1.

BEGIN_LITERAL AR-BODY-08
# L1: global live SSE and durable session streams

Key: `s1.api.stream-contract`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Bounded static successor draft; independent semantic admission and runtime qualification remain pending.

## Two event contracts

| Boundary | Source-supported behavior | Limit |
| --- | --- | --- |
| Global `GET /api/event` | Public server event schema; live subscription, connected readiness frame, heartbeat comments | No replay cursor or reconnect guarantee is established. |
| Session `GET /api/session/:sessionID/event` | Durable session event schema after an exclusive sequence | Live-only deltas are absent from the durable inventory. Core implements the actual replay/live bridge. |
| Session history | Finite durable page plus `hasMore` | It is not the global live feed and does not promise a cross-page snapshot. |

`packages/server/src/handlers/event.ts` creates a per-handler WeakMap frame cache keyed by event payload object. The WeakMap caches the serialized JSON string for each payload object; each call returns a new `Sse.Event` frame object, and `Sse.encode` occurs later. Frames use event `message` and no SSE event ID. The function is an observed implementation mechanism; no performance measurement was taken.

`eventStream` obtains `EventV2.allBounded(events, 4096)` before producing `server.connected`, so a consumer observing readiness has already acquired its live subscription. The stream concatenates the connected frame and live events, merges 15-second heartbeat comments, and halts the merge when the primary side ends. The response sets `text/event-stream`, `no-cache, no-transform`, `X-Accel-Buffering: no`, and `X-Content-Type-Options: nosniff`. Capacity 4,096 is an item-count bound, not a byte bound or a proof of lossless delivery. Current Server encoding skips events not representable by the public schema and records a warning per event type instead of ending the subscription. This is not measured continuity or memory behavior.

Historically the session handler delegates `session.events(sessionID, after)` and uses `Stream.orDie`. Session Protocol and handler references are not direct sources of this eight-reference body; current Session changes are separately routed in the Session HTTP candidate. A pre-stream missing session can be returned through middleware as 404; a stream defect after response establishment is not converted into a later JSON response. The schema manifests explicitly distinguish all session events from durable session events. Current Session definitions add optional usage cost provenance and Compaction.Failed to relevant inventories; the aggregate durable manifest adds ReviewPrecisionEvent definitions. Registration does not prove emission, projection, migration or replay. Clients resuming durable work must use aggregate sequence semantics, not assume that global message frames supply resumable SSE IDs.

## Client consumption boundary

The generated Promise client returns a lazy async iterable: opening/reading the stream happens during iteration. It checks the SSE content type and response body, decodes chunks, joins multi-line data, normalizes CRLF, parses JSON data, and cancels/releases the reader in `finally`. At the historical pin the buffer had a character-length guard. The current generated Promise client removes that fixed ceiling and retains reader cleanup with clarified comments. The historical guard must not be described as current; no bounded-memory or successful stream-lifecycle result is inferred. No automatic reconnect/resume loop is implemented by this inspected transport.

The Effect projection uses the imported HttpApi contract and exposes Effect streams with decoded schema values. Its generated mapping converts recognized HTTP, schema, and SSE retry transport failures into `ClientError`, while preserving unrelated typed errors. The Promise reader validates JSON syntax but does not run the complete schema decoder over each successful event.

## Evidence and gaps

Historical primary files: Schema `event.ts`, `session-event.ts`, `event-manifest.ts`; Protocol `groups/event.ts`, `groups/session.ts`; Server `handlers/event.ts`, `handlers/session.ts`; Client generated Promise stream runtime and generated Effect methods. The generator's imported Effect adapter is also captured.

The historical server event-stream test was read: it uses a stand-in event bus with the actual stream helper to exercise readiness, a burst, and encoding reuse. Current test declarations add unknown-public-event continuation and a scoped test-clock heartbeat fixture. Neither comparison is a passing execution receipt. Client stream tests likewise provide intended assertions, not observed results. Queue-overflow behavior and replay continuity inside Core, network disconnects, proxies, and deployed clients remain outside this artifact's demonstrated behavior.

END_LITERAL AR-BODY-08

## AR-BODY-09 — s1.api.surface-disposition — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.surface-disposition.md; integral=11282 B, SHA256=76f690e740435f97754fabc330113fe0b435d971cb77e7db473d57b3ea628c07; UTF-8 [0,11282), parte 1/1.

BEGIN_LITERAL AR-BODY-09
# L1: assigned API population and evidence depth

Key: `s1.api.surface-disposition`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. This successor retains the historical assignment and provenance and reconciles its exact reference population; it does not establish semantic acceptance of every current implementation.

## Population ownership

At the historical pin, `population.json` supplies 472 assigned Git blobs: four architecture briefs; 76 Client entries; 65 Protocol entries; 124 Schema entries; 13 SDK Next entries; 157 Server entries; and 33 HTTP API codegen entries. `coverage.json` gives every assigned path exactly one primary family, kind, depth, justification, source-read status, need, and artifact key. Secondary artifact references retain useful overlaps without duplicating ownership.

The frozen original capture contains 291 exact sources: 289 assigned paths and two explicit boundary authorities, root `AGENTS.md` and `packages/core/src/host.ts`. All 252 handwritten production TypeScript modules under assigned `src/` trees are captured. The frozen original reading register distinguishes 97 full source reads, two generated-client representative reads, 190 literal surface-indexed sources, and two captured generated sources without semantic reading. These totals include the two boundary authorities. Capturing bytes or extracting imports does not imply full implementation review.

`surface-index.json` preserves literal import/export/endpoint/handler lines and source identity for 253 production modules: the 252 assigned modules plus Core's host boundary. It is a navigation and inspection aid. The associated family mapping identifies domain surfaces such as Actions, Atlas, Board, capability management, Relay, RAG Studio, scheduling, MCP, integration, meeting, permissions/questions, project, skills, and VCS. That original index claimed only declared names/import seams outside the decisive session/transport/composition reads. B-v3 adds the required domain-level triage now: all exact G30/G39/G52/G57 members (94 Schema, 44 Protocol, 51 Server and SDK tool.ts) received full literal source reads. `revisions/b-l1-v3/review-domain-disposition.md` groups them into 24 coherent domains, maps every member to its local L1 purpose and decisive evidence, and identifies external claims that remain blocked. `semantic-disposition.json` preserves the historical records and appends reader, pin, blob, SHA-256 and complete read spans. This describes the historical B-v3 source-production state; the original acceptance basis and exact historical review references remain intact. Neither the index nor its read count independently grants broader semantic acceptance at the current baseline.

## Current reference reconciliation

The frozen body has 293 ordered direct source references (the earlier capture plus the two added Core references). At the current comparison baseline, 213 retain exact Git blob identity, 65 have complete file-local static delta notes and 15 use identity-bound prior-lane notes. Of those 15, 13 have complete notes and two remain targeted (Core Session lifecycle and Server PTY). The latter are explicit unresolved evidence holds. 198 of the 293 reference occurrences share a routed source identity with one or more of the eight already prepared S1 API candidates; the ledger points to those occurrence positions rather than repeating semantic review. The counts describe the original body reference population, not a census of current product files or new independent votes. The historical 183 inventory-only assigned paths and 190 historical domain-triaged paths remain scoped to their original inventory and reads.

Current changed-source dispositions are grouped into bounded claim families:

- Client and generator: the third location role and Activity/Inbox groups, split Atlas/Models/Activity products, expanded ownership manifests, 69 additional generated operation identities, 131 added named type declarations in the compared root/new-split population, optional/empty-field generation changes, and changed Promise stream ceiling/cleanup are static inventory and source observations. Deterministic regeneration and authored-schema/type conformance are separate.
- Composition and domain declarations: Protocol, Schema and Server export/group/handler wiring expands. Atlas adds workspace/Genesis read and exact-fact review contracts; Board adds proposal/execution-report and receipt shapes; Agent/Model adds native identity and prospective assessment/generation options; Skills separates metadata catalog from content reads; RAG embedding is explicitly opt-in by named model, with expanded schema and host persistence call sites. These observations do not establish service availability, receipt verification, live provider operation or consumer behavior.
- Session, event and SDK boundaries: recovery/move and scope metadata declarations, usage provenance, compaction failure and durable review-precision registration, extracted Maestro review definitions, live event skipping and SDK explicit store/host selection are bounded static claims. Historical Session host and PTY observations must not be treated as full current comparisons; storage custody, emission/projection/replay, stream lifecycle and scoped recovery require delegated implementation and execution evidence.
- Remaining changes: wire-visible V2 maintenance guidance, Lean version stamp, owner-reply helper, configuration reload outcome propagation, defensive handler changes and public import relocations retain only the specific declared or compared scope. Exact source identity for other original members preserves applicable original observations, not complete domain behavior. Changed tests remain declarations only. New or extracted source modules outside the original direct reference population are not implicitly read or accepted.

The exact reference ledger carries each original commit/blob identity, current blob, note locator, family and remaining qualification scope. It does not replace the original source manifest, historical body or approval store.

## Rational grouping

| Family | Treatment |
| --- | --- |
| Decisive Schema, Protocol, Server, Client, SDK and generator sources | Full reads feed the bounded factual bodies, with exact evidence excerpts. |
| Historical 190 surface-indexed handwritten modules | Original disposition preserved; B-v3 full literal reads support bounded purpose/contract/ownership triage by domain. External enforcement and runtime claims remain explicitly conditional; no semantic acceptance by count. |
| Generated Client output | Build script, generic generator, and both output ownership manifests identify regeneration authority; selected output is representative, remaining entries are inventory-only. |
| Tests and exercise harnesses | Ten test files read as intended assertions; the remainder grouped by package and test/fixture/harness role. None executed. |
| Generator test fixture output | Test material, not the public Client generation product; grouped with generator verification support. |
| Package manifests, README, guides, architecture briefs | Manifests and guides inspected; historical briefs remain intent evidence. Unread config/support files are explicitly inventory-only. |

## Provenance and verification boundary

The historical producer's remote source reads used the GitHub connector at the immutable source revision. The current reconciliation reuses the frozen routing ledger and verified effective-note identities; it does not claim to have recreated the historical capture or re-read every current source byte. Base64 contents were decoded unchanged into `sources/<repo path>`. Every manifest entry records commit, observed Git blob SHA, SHA-256, byte length, and capture path. B-v3 reuses those unchanged captures and copies two explicitly authorized Core source files unchanged from the pinned producer A captures to establish the actual Session/message ownership check. It reads literal bytes and independently verifies their identities; it accepts no A synthesis or unjudged Core artifact as a predecessor. The Git blob identity was recomputed from the preserved bytes, then source/body/coverage transport checks were performed locally. These checks validate artifact mechanics, not the product.

No local product test, package install, code generation, network server, provider call, remote mutation, or runtime importer was run. No reserved answer/oracle was read. No L2 predecessor is invented. Original review references are preserved without extending their scope; this successor is not admitted until independent semantic review and subsequent exact binding. No new judge or runtime receipt is asserted.

## Gaps that remain visible

1. The 183 assigned paths without captured source content are classified from their complete pinned inventory metadata, not semantic reading. Grouped test/generated/support claims are deliberately limited.
2. The historical 190 surface-only entries now have a separate full-read, bounded L1 domain disposition. The historical local purpose/contract/ownership reading need was addressed for that review scope; F02 remains for broader domain claims and the specific conditional implementation/runtime needs in `revisions/b-l1-v3/conditional-needs.json`. The historical packet did not defer its mandatory local reading to L2; the current targeted holds, new/extracted sources and delegated current claims remain explicitly open.
3. Historical generated `types.ts` was 462,732 bytes against a stated 256,000-byte historical observer limit. Current root `types.ts` is 485,537 UTF-8 bytes at blob `bb4c294bd85258ba116ee03a58cc7a704fd3f878`, as recorded in the prior identity-bound Client projection and codegen candidates. Current observer applicability and exact full-input binding remain unproved. Preserve the required input; do not imply that split output solves this limit.
4. Generated freshness, runtime import boundaries, HTTP interoperability, lifecycle behavior, and observed test outcomes remain unverified in execution.
5. The historical Client README and binary `fs.read` mismatch remains in the current bounded Client comparison. The handwritten Actions upload declaration mismatch is retained as unresolved rather than proof that no alternative route exists. Public V2 names remain wire-visible and current maintenance guidance requires deliberate migration. These are scoped source findings and obligations, not silently repaired conclusions.

The compact review projection states only the bounded domain claims necessary for B3; the extensive native helper notes remain preserved as support and are not all promoted to batch claims. The existing F03–F08 obligations, generated/test/fixture boundaries and source discrepancies remain visible.

The original body retains its historical bounded population/provenance and domain-disposition scope. This successor is prepared for independent review; 293/293 occurrence dispositions are accounted for, including the two targeted holds. No new semantic PASS, CI run, current full inventory, complete end-to-end architecture, runtime binding, publication or activation is claimed.

END_LITERAL AR-BODY-09
