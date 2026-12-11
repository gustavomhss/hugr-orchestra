# S1-121-E-ADMIT — bloco 09/20

Estado de montagem: PREPARED_NOT_DISPATCHED. Conteúdo idêntico destinado à dupla atual.

## AR-BODY-02 — s1.api.client-projection — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.client-projection.md; integral=6787 B, SHA256=96a2d0ab123e80d938522aef2287dcd2b95b7a0fedc415c57eb99b3d489b8ed5; UTF-8 [0,6787), parte 1/1.

BEGIN_LITERAL AR-BODY-02
# L1: Client projections and raw transfer boundary

Key: `s1.api.client-projection`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Bounded static successor draft; independent semantic admission is pending.

## Shared contract, different value models

The Client package constructs `ClientApi` from Protocol with local location middleware tags and error declarations; the current contract adds an Inbox location tag and names Activity and Inbox groups. Product group/endpoint names and omissions live in `src/contract.ts`; generated output is not the authoring authority. The public Promise entrypoint exports generated clients and the handwritten transfer extension; its current barrel additionally exports the model-execution query and state type. The Effect entrypoint uses the generated imported-contract adapter. Schema/Protocol types are allowed at this boundary; Core/Server runtime imports are prohibited by root maintenance authority.

The Promise projection returns encoded wire values. For example, timestamps are epoch numbers. Its `wire.ts` exposes the encoded durable-session event view. The imported Effect projection runs the actual API schema codecs, returning decoded Effect values such as DateTime. The current wire module also derives AtlasWorkspaceImpactEncoded directly from the pre-transport protocol response schema. These projections must not be described as interchangeable merely because their method groups match; the generated type and codec parity remains a test obligation.

The build explicitly omits six names: `pty.connect`, `pty.connectToken`, `actions.transfer.read`, `actions.transfer.upload`, `capability.artifact.content`, and `capability.content.read`. This is policy input, not proof that every omitted name is present in the current reflected API. At the current baseline the Actions transfer protocol group still declares info and read, while the server read handler uses shared binding and typed query context. The unchanged handwritten upload extension targets an upload route not declared by that inspected group. This is a bounded declaration mismatch, not proof that no alternative server route exists; upload support remains unproved.

The README says raw file reads are omitted, but `fs.read` is absent from the actual omission set. Protocol declares it as Uint8Array, and generated `files.read` is emitted with `binary: true`. The current omission set still excludes neither fs.read nor its binary projection; generated source retains a binary read descriptor. The README still says raw file reads are omitted. This documentation/declaration mismatch remains open, and no transport execution or product edit is claimed.

## Promise transport and errors

The inspected runtime composes URL/path/query values, applies client then endpoint then request headers, encodes JSON bodies, and invokes fetch. It distinguishes transport failures, malformed responses, unsupported content types, unexpected statuses, and declared JSON error statuses through `ClientError` plus declared error shapes. A declared error response is parsed and thrown; this code does not independently validate its full declared schema.

JSON success requires a JSON or `+json` media type, nonempty well-formed JSON, and maps read failures into transport errors. No-content cancels any response body and returns undefined. Binary success reads an ArrayBuffer into Uint8Array, but that await is not wrapped by the JSON reader's catch; this packet does not claim that every binary-body failure becomes a `ClientError`. The SSE reader is described in the streaming artifact. The current generated source removes the fixed SSE frame ceiling; the README explicitly disclaims bounded-memory behavior and describes cancellation, iteration cleanup and no automatic reconnection. These are source and documentation claims, not measured memory or transport guarantees.

The imported Effect emitter calls `HttpApiClient.make` with the authoritative API value, preserving transformations rather than serializing guessed codecs. The current emitter omits undefined optional fields across applicable locations and preserves declared empty payload objects. The expanded Promise/Effect inventories agree on 69 added operation identities, including Activity and Inbox and split Atlas/Models modules; this is static endpoint inventory, not runtime parity. Its client-error mapping preserves unrelated errors. Default header snapshots are validated/frozen; unsafe descriptors, invalid header names/values, and CRLF are rejected by the implementation. A default content type is removed for FormData unless explicitly supplied by the request.

## Handwritten streaming transfers

`actions-transfer.ts` shares base URL/fetch/header configuration with the generated client but keeps successful response bodies streaming. The caller owns response-body consumption and cancellation. Requests use manual redirect handling so credentials are not automatically forwarded to a provider-signed redirect. Upload accepts streaming bodies through a duplex support probe and returns an explicit unsupported-streaming reason when the probe fails; this source probe is not a cross-browser compatibility result.

Transfer errors use bounded capture: at most 16 KiB and a five-second read deadline, with truncation and structured reasons retained. They preserve an unknown-outcome state and parse retry information. This specialized error contract is not identical to every generated endpoint's declared error union.

## Evidence and gaps

Historical coverage records retain their original read depth. The current review adds complete file-local delta notes and structural comparisons of the expanded generated clients/types, including new split modules; it does not claim full semantic comparison against all authored schemas. Current test source declares added Session busy-error, stream lifecycle and type-conformance cases. Test and generator execution remains unproved.

The historical `generated/types.ts` was 462,732 bytes and the historical packet reported a 256,000-byte observer limit. The current root file measures 485,537 UTF-8 bytes at blob `bb4c294bd85258ba116ee03a58cc7a704fd3f878`; generated declaration families also have split modules. The current native observer's applicable limit and exact full input binding still require qualification; neither the historical limit nor successful binding is inferred. Preserve exact source bytes and do not split to bypass a limit. No code-generation, type-conformance, Promise/Effect, transfer or browser execution is established by this preparation. Source-supported projection claims do not certify generated-output freshness or client interoperability.

END_LITERAL AR-BODY-02

## AR-BODY-03 — s1.api.codegen — corpo integral sem cortes

LITERAL review121-evaluation/bodies/s1.api.codegen.md; integral=7477 B, SHA256=d843e26a4a0c62ee8dcfb774108bf4e0572602351c1e9c8e05b19b16d445cb7f; UTF-8 [0,7477), parte 1/1.

BEGIN_LITERAL AR-BODY-03
# L1: HTTP client generation authority and failure boundaries

Key: `s1.api.codegen`. Historical source pin: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Current comparison baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Bounded static successor draft; independent semantic admission and runtime qualification remain pending.

## Regeneration authority

Root `AGENTS.md` requires regeneration after public Protocol or Server HttpApi changes and prohibits manual edits under Client `src/generated` and `src/generated-effect`. Client `package.json` defines `generate` as its build script, and `check:generated` as generation followed by a Git diff check of those two directories. The maintenance action is `bun run generate` from `packages/client`; it was not executed during this evidence task.

`packages/client/script/build.ts` compiles one reflected contract from `ClientApi`, product group/endpoint naming functions, and the omission set. It emits a Promise product and an Effect imported-contract product. It supplies selected encoded event type references, a configured set of split groups, and output paths. The current build adds Atlas, Models and Activity to the split groups and declares an Atlas workspace-impact encoded type import for the endpoint. Filesystem services are used by this build-time script, not proof that the generated browser transport imports the Server runtime.

The generic `tooling/httpapi-codegen` package owns compile/emitter/writer behavior. Product naming and endpoint policy remain in Client. The generic README's separation of policy from generation does not mean the compiler lacks an omission parameter; Client deliberately supplies one. The current generator manifest additionally declares an explicit `@orchestra/schema` workspace dependency; declaration does not prove package resolution or reproducible generation.

## Compiler constraints

The compiler reflects the HttpApi definition and skips endpoints named in the explicit omission set before further inspection. For each remaining endpoint it rejects any middleware marked `requiredForClient`; the inspected `compile` options do not expose a way to supply an adapter. It accepts a single success schema (defaulting an absent one to no content), rejects multiple success or payload schemas, and flattens params/query/headers/payload into one public input object. Those inputs must be supported object shapes, and duplicate field names are rejected. It derives no-input, optional-input, or required-input signatures from the actual fields.

Only an exact `{data: A}` success envelope is unwrapped. Responses with location, pagination cursors, or `hasMore` retain their envelopes. Public name collisions are rejected. This is an explicit generator rule, not a general rule that every API response is unwrapped.

The Promise emitter supports JSON payloads, JSON/no-content/binary success, and supported SSE forms; declared transport errors must have supported JSON/tagged shapes. Structural type emission has explicit unsupported cases, including recursive references. The Effect imported mode imports the original API value so codecs and transformations remain authoritative. Current imported Effect generation preserves declared empty query and payload objects; its field-generation helper omits undefined optional fields across applicable sources, rather than query alone. The Promise generator now supplies an empty object for a declared fieldless payload. These are static generator rules, not HTTP encoding receipts. A portable emitter cannot silently reconstruct unsupported transformations and is allowed to fail. Current Promise SSE template and README remove the former fixed buffer ceiling and describe incremental decoding; the README explicitly disclaims a memory bound and describes reader cancellation and lock release. This does not establish bounded memory, stream lifecycle correctness or successful client execution.

## Output ownership and layout

The writer validates flat safe filenames, rejects path traversal/reserved/absolute forms and case-folded name collisions, parses the previous ownership manifest, removes stale files only from that owned list, rejects output symlinks, formats with Prettier, and writes a sorted generation manifest. These safeguards establish intended file ownership. The observed procedure is not an atomic transaction: this packet makes no atomicity or crash-recovery claim for generation.

`layout.ts` splits selected oversized generated type modules at complete declaration boundaries with its configured line targets (400-line threshold, 350-line target in the inspected helper). This is not a global source byte-size ceiling. At the historical pin, generated main `types.ts` was 462,732 bytes, exceeding the historical observer's stated 256,000-byte input limit. At the current comparison baseline the generated root is 485,537 bytes (the exact root-blob comparison and the prior Client projection candidate record this population and size). Atlas, Models and Activity are now split families; static comparison found 497 identical and 22 changed historical declarations, 131 added declarations, and no removed historical declarations in the compared root/new-split population. This is not proof of full generated-schema parity or of the current observer's applicable limit.

The preserved generated manifests list the exact producer-owned output names at their respective pins. The current Promise manifest adds Activity, Atlas and Models modules/types, including split parts; the Effect manifest adds `activity.ts`, `atlas.ts` and `models.ts`. Prior manifest entries are retained. Membership is not proof of freshness, runtime coverage or deterministic regeneration. Generated outputs are classified as a family with these manifests and the build script as authority. Representative clients and error/request modules were read; the other generated modules are inventory entries, not separately inferred semantic facts. The generator's test fixtures and generated fixture outputs are also grouped separately from production outputs.

## Evidence and gaps

Historical full generator reads: `src/index.ts`, `src/layout.ts`, `src/imported-effect.ts`, `src/effect-headers.ts`, `src/error-symbol.ts`, README and manifest. Current comparison reuses the exact unchanged error-symbol and layout sources, and the complete static deltas (including expanded generated-template and named type declaration comparisons); the original citations and review scope remain historical. Product authority: Client build, contract, manifest, and root instruction. Exact compile, emitter, writer, layout, and generation-command excerpts are provided to the judges in `review-evidence.md`.

No new build, generation, formatting run, test, or Git diff freshness check was executed for this successor. The changed generator, manifests and types require exact-baseline regeneration/freshness, authored-schema and typed-consumer conformance, optional/empty field encoding and SSE lifecycle evidence before stronger behavioral claims. Observer applicability requires its own current proof. The captured generated output is evidence of the pin's bytes, not a locally reproduced result. Browser transitive imports, codegen compatibility across Effect upgrades, filesystem failure behavior, and all unsupported-schema branches need their own real checks when that work is authorized. No fabricated build dependency or runtime version is supplied here.

END_LITERAL AR-BODY-03
