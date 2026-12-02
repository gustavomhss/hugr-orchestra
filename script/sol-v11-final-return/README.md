# V11 final return integrity validator

This package checks a completed, retained return offline. It reads evidence bytes, verifies the original return contract, and connects the actual V11 owner reply, first dispatch, completion, candidate, integration and Atlas observations. It does not contact a native service, submit a prompt, create an authorization or verdict, edit evidence, perform an independent audit, run a packer, or create a ZIP.

The package is source prepared for qualification in GitHub Actions on Linux. The author and independent reviewer performed static inspection only before publication. No local or Mac test execution is asserted. The twenty synthetic tests become qualified only through the actual workflow result, source roster, logs and artifact retained by the sole operator. A synthetic test PASS is software qualification, not a campaign completion.

## Source and unchanged boundaries

The implementation derives from the unqualified draft `final_return_validation_r12/validate_final_return_r12.py` (SHA-256 `62e98a5c9c6953f80e361cec03ae503883639d5949e48660359eb3faa226c3f3`) and the closure-readiness review (`2c89d34681aa26e7920b2df34cc7ae4570538afa4add91251f24d04ea2f6469e`). That draft is provenance, not a prior passing test claim. The V11 adaptation binds current authority and source qualification separately from restoration history, and reads the two actual V11 completion files without adding fields to either one.

`original-contract.json` remains byte-exact at SHA-256 `b49280c75703cbf61596cdbd299712ccd0716f5956491a7a7eb60bf087b4ab0b`. It records the 24 original top-level keys, the 20 stage names and their exact requirements, allowed final statuses, and evidence/failure field lists. The original private index is 40374 bytes with SHA-256 `73dfc7feb0fef49fba0d3b419ae1cdbf66bcba15fa143dfc65bb8b65a77a74af`; it is an offline input, not part of this public package. No 25th `preparation` key is permitted.

The original v6 packer stays external and unchanged. `--packer-source` reads its exact source bytes and requires SHA-256 `ee5710ed864b39ed4c33d42836a612f0643b736dc4b3e8024794a8bb38a21e51`. The validator neither imports nor executes that file. Its retained location is `post-relay-closure-v6/package_observed_return.py` under the recovery root. The original packaging behavior is not reimplemented here.

The native runtime is `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`. The restoration source host, restored runtime, current host, source-qualification workflow, candidate commit, actual merge commit and Atlas producer have distinct roles. The operator supplies the current transport tuple explicitly; historical facts are not relabeled with that tuple.

## Input bytes and evidence ledger

The CLI accepts an existing canonical absolute staging directory and an explicit SHA-256 for its `receipt-index.json`. Every local evidence locator must be a canonical relative path inside that directory. Files must be regular, bounded, unchanged while read, and match the ledger digest. Duplicate JSON keys and nonfinite numbers are rejected. Every durable HTTPS URL also needs retained local bytes with the same digest, so no network lookup is required during validation.

The index keeps the original evidence fields. Additional crosslinks use one ordinary, hashed evidence file with schema `sol-final-return-crosslinks-v11`; they do not add an index key. Values below are evidence IDs unless a different type is stated:

| Object | Required fields |
| --- | --- |
| Crosslinks root | `schema`, `returnAuthor` (actual identity string), `audit` (reserved independent audit evidence ID), `completion`, `completionRecord` |
| `v11` | `ownerPreparation`, `preparationState`, `firstDispatch` |
| `transport` | `mapping`, `bootstrap`, `restorationBinding`, `firstPreparation`, `restorationHelper` |
| `sourceQualifications.execution` and `.postHold` | `manifest`, `roster`, `outcomes`, `run`, `jobs`, `log`, `jobID` (actual integer) |
| `candidate` | `attestation`, `publication` |
| `integration` | `pullRequest`, `mergeResponse`, `landedCommit`, `candidateTree`, `landedTree`, `pullRequestFiles`, `authorityEvidenceRefs`, `checksEvidenceRefs` |
| `atlas` | `events`, `calledEventID`, `successEventID`, `terminalEventID` (the three actual native IDs), `wrapper`, `invocation`, `sessionResponse`, `verifierStdout` |
| `history` | `originalReturn`, `previousReturn`, `v9DiagnosticFailure`, `v9DiagnosticLog`, `transportFailureEvidenceRefs`, `additionalEvidenceRefs` |

The two history fields ending in `EvidenceRefs` and the two integration fields ending in `EvidenceRefs` are arrays. `additionalEvidenceRefs` may be empty; the other arrays require retained evidence. Select the observed prior record deliberately and pass its actual hash through `--previous-return-sha256`. The validator does not infer it from a newest directory or rewrite it. The original and selected prior records, historical diagnostic FAIL, technical transport failures and additional history remain separately inspectable.

For this recovery, the sole operator explicitly selected `final-return-v6/staging/receipt-index.json`, 173638 bytes, SHA-256 `741dcb79a39ca616bc3f6e53d8aa84244ab7d2a6a35736e1a5e33d069ef87f59`, recorded at `2026-12-01T11:07:17.435676+00:00`, with status `PARTIAL`. Its historical 25th `preparation` key is preserved only in that prior record; it is not the current format. This selection does not assert that the record was delivered. Its two unbound requirements are actual strings: downstream receipts were absent at that cutoff, and native majority or plan approval did not establish the proposed SOL overall/five-axis composition. The first may receive a disposition supported by actual later evidence; the second must not be silently promoted by native task completion.

Each stage is `PASS` or has an evidenced and audited `NOT_APPLICABLE` reason. The actually executed owner reply and downstream worker, relay, code review, current Linux CI, integration, Atlas and independent review stages must be `PASS`. The critical stage rows must reference their own bound proof: owner preparation and first dispatch for owner reply; first dispatch for authorization; first dispatch, observation and completion record for worker execution; both completion files for relay; the observation for code review; publication for current candidate CI; real PR and merge response for integration; and native events, wrapper and verifier output for Atlas. The independent reviewer still assesses the evidence for all twenty requirements; a generic `PASS` label cannot establish authenticity.

## Current V11 authority and first dispatch

`ownerPreparation` is the exact `prepared-reply.json` written by the qualified V11 owner operator. `preparationState` is the exact original `preparation-state.json` pinned in its `sourcePins`. Owner preparation preserves that state object; the later H3 observer may legitimately enrich its own in-memory state with the actual validation ID. The validator does not demand byte equality between that enriched state and the original preparation file.

`firstDispatch` is the actual `sol-v11-first-dispatch-observation`, emitted only after the full native dispatch chain is observed. Its `preparationSHA256` identifies the owner preparation, even when a restricted fallback first Task was necessary. It is not the fallback Task preparation hash. The observation binds the real plan, context, VALID, card, authorization, child, token, original Task input, eight raw event descriptors and owner authority. The original prepared delegation must remain explicitly delegated: `physicalUserTyping` is false. A literal submitted owner reply is not relabeled as the user's physical keystroke.

The full prompt is the approved 23842-byte intent with SHA-256 `d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80`; `backend + NUL + prompt + NUL` hashes to `ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26`. Current owner scope is pinned by `fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6`. These public pins do not contain the private prompt, owner preparation or native snapshots.

Plan, context, VALID and plan review are compared by their actual event `id`, `seq`, `type` and `data`. H3 includes aggregate IDs and native seals but does not provide a `rawDataSHA256` field for each event. The validator preserves the source files, compares their common factual fields, and checks retained raw hash descriptors where the first-dispatch observer actually supplies them. It does not invent a `data.id` for decisions or authorizations.

The admitted prompt's `messageID` links the actual owner reply to the decision and grant. Presentation IDs use the native `apr_` ID in presentation data. Decision method remains `owner-execution-sol-native-scope-v1`; authorization method remains `authorization-v1`. The decision's task hash is compared to the real presentation hash, while the grant uses the exact native task-intent hash. Actual owner, decision and grant sequence ordering is retained. The qualified owner observer separately established the first eligible reply rule and native message ordering; this offline check verifies its retained result and links.

The first Task has exactly six fields. The approved prompt, backend, authorization, workflow and two ordered write paths remain exact. The actual native description must be a nonempty string; the frozen intent did not require that wording to equal the arm label. Continuation preserves all six observed values and adds only `task_id` with the real logical Task ID. An execution Session ID cannot replace that logical ID. Child and reservation derive from the current observed grant; the old V10 grant cannot satisfy these links. The current token is `arm-8c5fdaa34bd75d22f966839ebe46f64e`.

## Qualified source attribution

The actual execution and post-hold qualification manifests are supplied with explicit hashes. For each, retain the full manifest, the workflow artifact's `source-roster.json`, `outcomes.json` and raw `guards.log`, plus actual GitHub run and attempt/jobs response snapshots. The `jobs` input is the response object with a `jobs` array, not a fabricated single-job wrapper. Select the real job using `jobID`.

The source roster must reproduce every manifest member's path, byte count and SHA-256 in order. The current observer/formatter source pins are checked directly:

| Source | SHA-256 |
| --- | --- |
| `first_task_v11.py` | `5f999cee14db3d45fd67d68867068a5a1f6e67e5635b0198687e55332c349753` |
| `owner_reply_v11.py` | `27eab9b2db9d37edcd481ad288443baf414f0d4b28044f2cf47ecac67e055c87` |
| `task_continuation_v11.py` | `0c46b6129aef2fb6ead8140f0fc7e51c7c9e56f3866d4e1d552952459d0b3e67` |
| `observe-task-continuation-v11.py` | `23fc0b3b48b2e5d4e201706dd5adb3f6d6ecc49e08daaf2a631fdc07a3e375da` |

The actual successful Linux job, workflow, branch, run, attempt and commit must match the artifact. Execution expects twenty tests under `.github/workflows/sol-v11-execution.yml`; post-hold expects twenty-two under `.github/workflows/sol-v11-post-hold.yml`. A source manifest alone does not constitute a successful workflow. Retain the failed execution revision 1 separately: its nineteen passes and one fixture failure must not become a claimed twenty-pass run. Revision 2 changed fixture transaction isolation and documentation while preserving the four operational source files and the qualified dependency byte-for-byte.

## Completion, C and integration

The qualified V11 observer writes `task-continuation-observation.json` and, only on actual completion, a separate `native-task-continuation-complete.json`. Crosslinks `completion` and `completionRecord` identify those two unchanged files respectively. The completion must equal the pure ordered 24-field projection from the observation, including its exact UTF-8, two-space indentation and final LF encoding. No nested completion is required, and no historical `r11Transport` or `sourcePackageSHA256` is inserted into the V11 observation.

The complete observation requires a stable snapshot and candidate, original reply and ledger prefix preserved, runtime idle, zero pending inputs, no new worker turns or rebinds, and a continuation of the same execution Session. The retry budget is zero. Native code review is `APPROVE`; the current arm and disposition are complete; all five terminal controls pass in their qualified order. Actual matching Task called/success records must return the same child and parent. The record continues to state `not-performed-no-secret-key-read` for cryptographic checklist-ledger verification. This package does not reinterpret that as signature verification.

Restoration proof mapping, bootstrap, binding and first preparation remain historical attribution. Their authority is not substituted for the current owner/grant links. The historic fd29 restoration binding and the explicitly supplied current mapping/helper bytes remain intact; there is no invented timestamp cutoff for historic records.

Candidate C is the actual attestation's `commit`, not its result tree. The attestation and publication must belong to the current hold, challenge, host and VALID, with real successful diagnostic and hosted/official CI results. Publication's envelope digest must match the envelope consumed by native completion. This is a crosslink check of retained publication and native completion; the offline validator does not issue C, recapture a receipt or perform a new signature verification.

LANDED is the real merge response SHA confirmed by the merged PR, not a later `dev` tip. Complete Git tree API snapshots bind C and LANDED. The three blobs must agree, `record.ts` remains the frozen helper, and the frozen test stays byte-pinned. The PR file response may only contain modified `error.ts` and/or its test. The operator retains actual integration authority and checks as evidence; this package cannot grant merge permission.

## Native Atlas envelope

Atlas success is parsed only from `success.data.structured`: the wrapper is `{body: JSON.parse(structured.output), receipt: structured.atlasContext}`. Called and success records must agree on actual Session, assistant message and call IDs. Called carries `atlas_context` with exact input `{action: 'unit', unit: 'packages/tui/src/util/error.ts'}`. Success does not need repeated tool/input fields. There is no fallback to `data.result` or a top-level output.

Body and receipt agree on project, unit, source identity and receipt/content hashes. Both carry complete, fresh, current own-unit coverage. Body and nested native receipt bind the actual LANDED commit and product/helper blobs. The normal terminal event follows the matching call and success.

The retained verifier invocation records actual argv, cwd, return code and stdin/stdout hashes. Its producer stays `4f82d79102801ccbde8db1feabf22cee028f708c`, runtime stays 541ca9da, and consumer revision is actual LANDED. The original Atlas verifier sources remain byte-exact. The existing observation schema is `sol-atlas-verifier-invocation-r12`; retaining that schema does not relabel its native fields as V10 authority. `sessionResponse` is actual GET Session `{data: Info}` and binds the separate Maestro consumer and directory. Verifier PASS has exactly its real seven fields: `status`, `unit`, `sourceIdentity`, `sourceRevision`, `sourceBlob`, `helperBlob`, `receiptHash`. Session and candidate bindings come from events and invocation; they are not added to the verifier output.

## Independent audit and stable finalization

The author cannot obtain an independent PASS by running this validator. A real separate reviewer must examine the retained facts, all twenty stages, scope limits and failures, and record findings and resolutions. The offline guard checks the audit's bindings and the stated reviewer identity; real independence and native authenticity still depend on that actual review and the retained source observations.

`sol-independent-return-audit-v11` contains the original final-review fields (`reviewer_identity`, `independent_of_author`, `context_start`, `result`, `findings`, `resolved_findings`, `evidence_refs`) plus:

- `projectionSHA256`, `executionHost`, `runtimeRevision`, and an empty `unresolved_blocking_findings` list for a final PASS;
- `reviewedEvidenceRefs`, exactly every other retained evidence ID; `reviewedHistoryRefs`, exactly the historical evidence linked above;
- `auditEvidenceRecord`, its final evidence row excluding only `sha256`;
- twenty `stageAssessments` with `stage`, exact final `indexStage`, nonempty `assessment`, and a `notApplicableJustification` when appropriate;
- five `scopeReconciliation` rows for `policy_binding`, `sol`, `team`, `capacity`, and `failures_and_holds`;
- `unboundRequirementDispositions` for any explicitly resolved previous unbound requirements omitted from the current list.

Each scope row identifies `previousReturnEvidence`, the `previousValueSHA256` and `currentValueSHA256` of canonical sorted-key UTF-8 JSON values, an actual `assessment`, and `evidence_refs`. The boolean `promotesUnestablishedClaims` asks the reviewer to identify a new claim relative to the previously unestablished scope. If true, `applicableClaimEvidenceRefs` and `claimEvidenceAssessment` must explain its applicable proof. It is not a native verdict. Legitimate notes and references can change without demanding byte identity of whole domain objects. The original `policy_binding.rule` remains literal, preserving the distinction between executed native policy and unestablished SOL overall/five-axis claims. Both prior and current `unbound_requirements` must be arrays of nonempty strings. Omitted items need exact `requirement`, evidenced `assessment` and `evidence_refs`; they cannot disappear silently.

The audit projection excludes only `final_review`, the audit's own evidence row, the final overall status, and the independent-review stage's finalization fields. Every other stage, evidence hash and scope claim participates. The audit separately binds its excluded evidence metadata and final stage assessment, avoiding a digest cycle without losing review coverage.

Use this order:

1. Assemble all actual non-audit evidence and complete crosslinks. Reserve the audit evidence ID; do not create a fabricated audit to satisfy a preflight.
2. Run `--projection-only` against the exact pre-audit index. It verifies the other downstream facts and emits `auditProjectionSHA256`; it does not claim an audit. If saving this output or canonical projection for the reviewer, keep it outside the evidence ledger being projected.
3. Have the independent reviewer assess that exact projection and actual evidence. Record the genuine audit, then set the independent stage and original `final_review` fields to match it. Add only the audit evidence row and permitted finalization fields. The projection remains unchanged.
4. Run final validation against the final index's exact bytes. Preserve its JSON output outside the staging ledger. That output contains `indexSHA256`; adding it into the same index would create a self-reference and invalidate the already reviewed bytes.
5. After actual audit and integrity PASS, the sole operator uses the unchanged external v6 packer according to its existing runbook. Keep the ZIP outside staging. The validation report may accompany the ZIP separately. Preserve the final index byte-for-byte and inspect real archive members/digest using the established packaging route.

## CLI after actual Linux qualification

This is the offline command shape, with paths and hashes filled from retained actual observations. The placeholders below are not instructions to invent missing facts:

```bash
python3 /absolute/qualified/validate_final_return_v11.py \
  --staging /absolute/observed-return-staging \
  --index-sha256 ACTUAL_INDEX_SHA256 \
  --crosslinks-id ACTUAL_CROSSLINKS_EVIDENCE_ID \
  --run 46870857460 --job 143434617692 --attempt 2 \
  --workflow-source 646d10c2def2a1df74e8d4ca8f839abcd464b8e2 \
  --branch sol-v10-transport \
  --mapping-sha256 ACTUAL_RESTORATION_MAP_SHA256 \
  --restoration-helper-sha256 ACTUAL_RESTORATION_HELPER_SHA256 \
  --previous-return-sha256 741dcb79a39ca616bc3f6e53d8aa84244ab7d2a6a35736e1a5e33d069ef87f59 \
  --execution-package-sha256 ACTUAL_QUALIFIED_EXECUTION_MANIFEST_SHA256 \
  --post-hold-package-sha256 ACTUAL_QUALIFIED_POST_HOLD_MANIFEST_SHA256 \
  --packer-source /absolute/post-relay-closure-v6/package_observed_return.py
```

Add `--projection-only` for step 2 above. Validation emits JSON on stdout and reads the index again before returning, rejecting any index change during the run. It writes no file. A validation rejection exits 2 with an offline `HOLD`; that is an operator integrity result, not a newly created native HOLD or FIX_FIRST.

## Public synthetic test scope

Twenty unittest methods cover a complete synthetic proof chain; the unchanged 24/20 contract; separate completion; old bridge contamination; failed controls/new worker/retry; native wrapper IDs and absent H3 raw hashes; exact continuation fields and logical ID; owner/state and raw event-pin drift; actual qualification commit/outcome/count attribution; C versus tree and LANDED; frozen helper; Atlas structured envelope, call correlation, freshness and exact output fields; acyclic audit projection; explicit disposition of previous requirements; legitimate scope-note changes; local/URL evidence retention; original historical FAIL preservation; and unchanged external packer pinning.

All event bodies, prompt, audit, GitHub responses, logs and candidate/Atlas data in the tests are constructed synthetic examples. The tests patch only private frozen digest oracles to their own synthetic fixture hashes; production pins remain fixed. No real native payload, progress/C6 snapshot, private index, credential, secret key, encrypted checkpoint, or live connection is published. No test executes the packer. The workflow retains the discovered count, actual unittest results, source roster and logs; failures remain failures and must be corrected in an explicitly retained revision.
