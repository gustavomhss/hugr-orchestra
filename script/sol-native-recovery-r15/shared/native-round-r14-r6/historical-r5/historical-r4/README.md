# R14 revision 4: bind the project in the historical evidence payload

This separately qualified revision preserves revision 3 manifest 3d65a01b5e5c132a458f49f3f09df4ba5e89dc9649a7ff067ba0f5ac025be145 and all 72 prior test methods byte-for-byte. The actual R3 Linux source qualification passed; a subsequent live inspection refused before namespace staging or a native POST because the historical evidence payload omitted projectID. The qualified runtime-delta adapter correctly rejected the missing native project binding. No authority, native verdict, credential update or Task is inferred from that refusal.

The only production change from R3 is adding `'projectID': c.PROJECT` to the payload created by `round_guard_r14.historical_evidence`. The historical adapter, historical source host, current execution host, native Session, runtime, CASE, source checks, credential renewal policy, event/permission guards and all admission code are unchanged. This does not relabel historical evidence.

Three regression methods call the real historical_evidence function and frame its real stdin. They execute the complete actual payload identity branch extracted from runtime_delta_readback after the exact qualified adapt_delta transform. A synthetic shell around that branch avoids filesystem and native operations. The positive case covers historical state and current C6 state; the negative cases remove or change projectID and must retain the original refusal. The 75-method Linux qualification includes all 72 previous tests unchanged.

## Installation and operation

Public source: `script/sol-native-c2-round-r14-r4`.
Workflow: `.github/workflows/sol-native-c2-round-r14-r4.yml`.
Install the fully qualified source in the new canonical directory:
`/home/runner/work/_temp/sol-native-recovery/operator/native-c2-round-source-r14-r4`.

Pass this directory with `--source-dir` and this revision's actual source manifest hash. The entrypoint remains `native_c2_round_r14.py` and is byte-identical to R3. Bootstrap verifies the entire manifest and the running entrypoint against its bytes; it does not force the previous physical source directory. The C6 wrapper uses the bound `sourceDirectory`, so it also resolves this new package.

Operational evidence stays in the original, still-unused `/home/runner/work/_temp/sol-native-recovery/operator/native-c2-round-r14` namespace. Preserve the R3 installed source and actual inspection refusal separately. Generate a new R4 preparation and exact operation packet from the same retained inputs and actual qualified renewal bundle; do not rewrite a R3 preparation to claim new provenance. Inspect again before any first admission. All single-attempt, live credential minimum 3600-second validity, custody, original native prefix and C6/VALID/review requirements remain in force.

The resulting authority must cite this revision's actual source qualification, preparation, phase attempts and native observations. Its verdict and IDs are always actual native data. This source package claims none in advance.

## Preserved revision 3 documentation

The following section is retained verbatim as historical documentation for revision 3. Paths and manifest identities in it refer to that revision and are not this revision's installation metadata.

# Native C2 planning authority R14R3 — full thirteen-session renewal evidence

This is a new source revision, preserving the original R14 and the actually qualified but unused R14R2 package. R14R2 source4d5f23de9c83d5df75b1dd56de211f457d7ad2d41b4328b766b61a51558badf7 passed69 actual Linux tests at commitb10a8de0b9db35a97828a612197a0553ec7c8301, run46983132882/job143829449333/attempt1. It was not installed and submitted no native R14 input.

The first refresh producer76313c1d55c58cc23c90c970b11c203d93e48e60bd6d7c59ce52ee88c4fa8afd passed its source qualification but its actual inspection refused before creating its output namespace, marker or calling the credential API. Its observed_binding implementation incorrectly expected three restored sessions. The actual R13 binding contains13 sessions; the parent and nine review Sessions legitimately appended events while all historical prefixes and the three old dispatch boundaries remain preserved.

This revision consumes the separately frozen corrected producer4afbabd5ab2a3e06bf7329a5f775a1ef41768a63066151b8b1c88d421e63d1d7, source schema sol-native-credential-refresh-source-r14-r2, nine members and26 synthetic tests. Actual source qualification and actual applied renewal remain separate requirements. The private actual full-boundary readback is not part of either public source package.

## Current identities

| Item | R14R3 identity |
| --- | --- |
| Public source / workflow | script/sol-native-c2-round-r14-r3 / .github/workflows/sol-native-c2-round-r14-r3.yml |
| Source schema / entry | sol-native-c2-round-source-r14 / native_c2_round_r14.py |
| Qualification artifact | sol-native-c2-round-r14-r3-qualification |
| Expected tests | 72: original53, prior16 consumer methods, new3 full-boundary methods |
| Source installation | ROOT/operator/native-c2-round-source-r14, still absent before the first actual installation |
| Operational namespace | ROOT/operator/native-c2-round-r14, still unused before this revision |
| Refresh source / workflow | script/sol-native-credential-refresh-r14-r2 / .github/workflows/sol-native-credential-refresh-r14-r2.yml |
| Applied refresh receipt | ROOT/operator/credential-refresh-r14/refresh-readback.json |
| Retained full boundary | ROOT/operator/credential-refresh-r14/observed-boundary-readback.json |
| Immutable original binding | 592d492c81befabb10343553276b067f7112c5ddb0974d130cefa1f8bf0fce6e |
| Actual boundary raw bytes | 17953 bytes, SHA7ce481db98db3b29f4225ec302f98a109d4ec3f4e37095b728a135e4c0b6780e |

ROOT is /home/runner/work/_temp/sol-native-recovery. The run command and canonical Handoff/COLD directories are unchanged; only this qualified source pin and the additional private raw evidence change. No new permissions, worker scope, native input, credential update, runtime restart or CASE write is performed by authoring or qualifying the consumer.

## Exact data-only preparation change

Use this revision's prepare-credential-renewal command with the previous required source, actual qualification, applied refresh receipt and original COLD receipt arguments, plus:

- --observed-boundary: the exact acquired full-boundary readback.json.
- --observed-boundary-sha256: 7ce481db98db3b29f4225ec302f98a109d4ec3f4e37095b728a135e4c0b6780e.

The bundle now has exactly six fields: files, evidence, jobID, receipt, originalColdReceipt and observedBoundary. The new field uses the same exact raw {sha256, bytes, dataB64} encoding. Python preserves all raw bytes and integer metadata; do not reconstruct these actual files through JavaScript JSON serialization.

The consumer verifies the frozen producerR2 manifest, every source member and its actual successful Linux qualification. It loads the unchanged pure refresh receipt validator and the new exact qualified full_boundary_r14.py. check_receipt validates the raw17953-byte proof against its source-pinned7ce identity, original binding592, complete13-session roster and receipt.observedBoundary. Both receipt database snapshots must have exactly those13 current session heads. The prepared plan additionally links the boundary's originalBindingSHA256 to its actual transport binding and names the raw proof in its existing additive fifteenth constraint.

The thirteen-session proof is historical evidence of the renewal boundary. It requires original parent7574/current7596, three unchanged historical dispatch heads20/38/125, and nine ended review Sessions with intact original prefixes. Later legitimate R14 parent events are governed by the existing current native guard and marker chain; the consumer does not demand that the current parent remain7596 after a new phase has been admitted. No historical binding is rewritten.

At live admission, the existing consumer still requires the actual original COLD receipt/gate, actual remote applied refresh receipt, exact current nine sealed credential rows and3600 seconds remaining validity. The new boundary asset does not replace any of those checks. The old NativeR2 request, terminal FIX_FIRST, epoch8172→28fd, old COLD and both earlier source qualifications remain separately identifiable.

## Tests and preservation

All69 prior test method bodies remain unchanged; only their shared renewal fixture setup now supplies the corrected producer's13-session fixture and explicit boundary asset. Three new tests verify the unpatched production7ce pin refuses synthetic raw proof, that receipt projection or any missing session head is rejected, and that the preceding69-test source manifest remains an independent frozen artifact. The synthetic full-boundary pin is overridden only inside the test fixture's isolated helper factory; production has no override argument or alternate pin path.

The phase engine, C6 wrapper, original53 test file, original phase fixture, Handoff loader, qualification checker and unchanged guards remain exact members from the preceding package. The new bundle checker is pure; the composition test still prohibits file, database, process and network operations while validating the supplied evidence. Actual72-test qualification is a future operation and is never claimed by the source package itself.

## Historical R14R2 instructions

The remainder preserves the preceding R14R2 README as historical design and argument reference. Its producer76313, -r2 consumer paths,69-test count and five-field bundle describe that preserved unused source. Use the R14R3 identities, corrected producer4afbab and six-field bundle above for the new operation.

---

# Native C2 planning authority R14R2: qualified credential renewal consumer

This is a separate source revision of the fresh R14 planning/review adapter. The original R14 package remains frozen at source manifest 0f6adb404160ee7711023a01d08213da19e61ae97890a8ec87328dfd5983c06c. Its actual Linux qualification was 53 tests at commit e5d3adbe90d9209040f6a7c3274c2ff125271d54, run46979426980/job143816000839. This revision retains all 53 test methods and the phase engine, C6 wrapper, historical loaders and synthetic phase fixture byte for byte. It adds 16 compound-proof tests, for 69 total.

## Narrow change and immutable boundaries

The same-ID refresh is a distinct qualified operation. This consumer does not refresh, decrypt, send a provider turn, restart the runtime, change permissions or submit any input by itself. Its new dependency is the frozen refresh source manifest 76313c1d55c58cc23c90c970b11c203d93e48e60bd6d7c59ce52ee88c4fa8afd: eight source members and 16 synthetic source tests. Live use requires the actual successful Linux qualification evidence and an actual canonical refresh receipt; the source manifest alone never establishes either.

The original COLD receipt and gate remain immutable historical evidence. A new refresh receipt must prove that its before projection equals the original COLD after projection, that only value/time_updated of the same credential ID changed, that all nine rows remain sealed, that the other eight rows and noncredential tables are unchanged, and that the same process, session history and parent7596 survived the operation. The pure validator additionally verifies the native update count, separate verification process, model probe and actual renewed expiry. The source composition includes the exact original credential helper, original native program, derived native program, HandoffR3 and COLD manifests.

Every current R14 guard then compares the independently retained actual COLD receipt/gate, the current remote refresh receipt bytes, and the current nine sealed database rows with that qualified proof. Admission requires at least3600 seconds remaining according to actual current time. Read-only observation can report a completed native phase after that admission threshold; it cannot submit a new phase. The original credential branch remains strict for preparations without a renewal bundle, so a rotation cannot silently fall back to the old proof.

No product intent, frozen N, B/N result, diagnostic, write path, runtime, thirteen permission rules, arm label/token, retryBudget3 metadata or published retry_budget0 changes. The terminal original FIX_FIRST remains in full. C4 remains OPEN/P2. All fresh catalog/plan/CURRENT/C6/VALID/review identifiers must come from actual new native events. No owner consent or execution authority is created by the new transport evidence.

## New source and installation identity

| Item | R14R2 value |
| --- | --- |
| Public source | script/sol-native-c2-round-r14-r2 |
| Workflow | .github/workflows/sol-native-c2-round-r14-r2.yml |
| Artifact | sol-native-c2-round-r14-r2-qualification |
| Source schema / entry | sol-native-c2-round-source-r14 / native_c2_round_r14.py |
| Test count | 69: original53 plus new16 |
| Suggested fresh source installation | ROOT/operator/native-c2-round-source-r14-r2 |
| Native phase namespace | ROOT/operator/native-c2-round-r14, still unused before this revision |
| Actual refresh receipt | ROOT/operator/credential-refresh-r14/refresh-readback.json |
| Original historical package | historical-round-r14-source-manifest.json, exact 0f6adb... bytes |

ROOT denotes /home/runner/work/_temp/sol-native-recovery. Handoff and COLD keep the existing canonical installation directories ROOT/operator/handoff-source-r13 and ROOT/operator/credentials-source-r13. Refresh must be applied while the original plan remains current and the parent is idle7596, before the first new R14 native plan admission. This revision does not authorize reapplying refresh after a new native plan exists.

## Data-only bundle preparation

The new command prepare-credential-renewal reads exact source and acquired qualification files, retains raw JSON as base64 assets, and verifies the compound evidence. It does not run any live credential or native operation. The output is a new exclusive directory containing prepare-credential-renewal.json and its reported actual SHA256. Use Python's raw-byte handling here; do not parse and reserialize actual receipts with a JavaScript number representation.

Supply these arguments after the usual --source-dir, --source-manifest-sha256 and --handoff-source-dir:

| Argument | Required acquired input |
| --- | --- |
| --refresh-source-dir | Directory containing the exact refresh source-manifest.json and all eight frozen members |
| --refresh-qualification-dir | Actual acquisition root containing run.json, jobs.json and artifact/ |
| --refresh-job-id | Actual successful refresh qualification job ID |
| --refresh-receipt and --refresh-receipt-sha256 | Exact acquired canonical refresh-readback.json plus independently measured digest |
| --original-cold-receipt and --original-cold-receipt-sha256 | Exact original canonical COLD rehydration receipt plus independently measured digest |
| --out | Absent absolute output directory |

The qualification acquisition must contain artifact/source-roster.json, artifact/run-metadata.json, artifact/test-results.json and artifact/tests.log. The command checks their complete source roster, Linux job, workflow, source commit, run and attempt, expected/executed16 tests and real successful raw unittest log. Root acquires those actual files; this source does not provide or synthesize their values.

The original COLD receipt input is the original rehydration receipt, not cold-bootstrap-complete-r13.json and not a newly written projection. The immutable COLD gate independently links it again during every live guard. Unknown future qualification IDs, receipt hashes or directories are not supplied by this README.

The bundle has exactly five top-level fields:

- files: source-manifest.json plus every frozen refresh source member.
- evidence: run, jobs, roster, runMetadata, results, log.
- jobID: actual integer qualification job ID.
- receipt: actual canonical refresh readback.
- originalColdReceipt: actual canonical original COLD receipt.

Every raw file is represented as {sha256, bytes, dataB64}; bytes are exact integers and base64 preserves the raw contents. The full source files stay inside the prepared plan's private evidence chain; public qualification contains synthetic data only.

## New prepare-plan arguments

Run the R14R2 prepare-plan command with the existing original V11 inputs, original FIX_FIRST, actual C2R2 source and successful C2 qualification, current transport context, and these two additional arguments together:

- --credential-renewal-bundle: the exact emitted prepare-credential-renewal.json.
- --credential-renewal-bundle-sha256: its actual measured and reported SHA256.

The new prepared plan retains the bundle in sources.credentialRenewal and its validated metadata in credentialRenewalEvidence. The extra transport statement is appended only to the existing additive fifteenth constraint. All original fourteen constraints remain exact. The request bytes are regenerated from the complete new input, so their hashes bind the renewal evidence and still require a fresh catalog, new plan and actual CURRENT context.

Validation builds a fresh card containing the original full FIX_FIRST and the new transport provenance, while preserving the complete old work card as history. The distinct renewal evidence propagates into the new state and exported authority receipt. The owner/grant/Task adapters must still be separately qualified against that fresh authority; old qualified Handoff/Final sources are not relabeled.

## Qualification and failure boundaries

The workflow parses every Python source, verifies every frozen member, counts exactly69 test definitions across the two test modules and retains seven actual artifact files: source-manifest.json, source-roster.json, source-roster.log, run-metadata.json, test-results.json, test-outcomes.json and tests.log.

The new tests exercise the real qualified refresh validator and unchanged qualification checker against explicitly synthetic fixtures. They reject substituted source, incomplete rosters, wrong workflow, non-Linux jobs, mismatched commits, failed results/logs, changed remote raw receipt, changed current credential rows, changed old COLD proof/gate, wrong host, noncanonical JSON and insufficient current validity. A complete synthetic plan→C6→VALID→review→authority chain verifies that the renewal proof remains separate and creates no owner consent or Task. The original53 test file, fixture, phase engine and C6 wrapper are pinned byte for byte to the original manifest.

An absent or inconsistent renewal proof after rotation blocks admission. An attempted or uncertain native phase remains nonretryable under the unchanged phase engine. No new source test result, actual refresh receipt, current credential state or native verdict is claimed by authoring this package.

## Retained original R14 architecture

The following original README is preserved as historical architecture and command reference. Its original package paths, test count and original-only credential policy describe the frozen 0f6adb revision. For this revision, use the R14R2 identities and explicit renewal arguments above.

---

# Fresh native C2 planning and review authority, R14

This source package creates a separately identified plan/review round for the existing SOL campaign. It preserves the original product scope, exact V11 worker intent, frozen N, historical B/N, diagnostic, permission policy and unused arm. It does not create execution approval, a grant, an arm, a Task, a candidate verdict, C, integration or Atlas closure.

## Why this round exists

The actual original review is FIX_FIRST at event evt_maestro_review_dc299561b7dbdac33d816fced7f03ed81cdfba766aaa8ffcbedb892e1c1e3637, sequence7587, raw SHA25660ff5e60bec97d12e2100299eaad9e92fdfadb04ef078508d058a4d49b02a823. Its original parent stopped at7596 with no presentation, grant or Task. Its full receipt is required byte for byte by preparation and read back from the actual native database by every operational guard.

C2 identified an insufficient oracle for the existing prohibition on a broad catch: a throwing message getter can be swallowed even when the frozen N and existing diagnostic pass. The separate operator C2 source package tests exact sentinel propagation and zero coercion for top-level and nested nonenumerable message getters. It does not alter a product test or the original diagnostic. Actual source qualification is required before preparation; actual held-candidate C2 PASS remains a future requirement before any C publication.

C4 remains OPEN/P2 and is delivered in full to the independent reviewer. Its preexisting runtime invoke-to-Held classification is outside the two product writes. This package does not call it fixed or waived. C22 remains deferred and the prior C5P2 cleanup remains open. The independent native reviewer owns finding disposition.

The fifteenth plan constraint is attributed to maestro as an operator control, not presented as a newly typed owner statement. The original fourteen constraints and every other field of the exact original plan are preserved. Only methodVersion and the appended constraint change.

## Immutable identity and owner scope

| Binding | Required value |
| --- | --- |
| Session | ses_ddcdd167effe1eV28PIu3oGtEJ |
| Project | 6d2de99a197af9c167f4291bc31321b4dd341c0c |
| Case HEAD | 3c199f8ba92a808da542b387ef869dacf73cf9a2 |
| Case tree | e31ac27d009ee9112a62ebce499f7f0b12225614 |
| Runtime | 541ca9da4779a96a11eb6e0df36ec3c9aaf14127 |
| Full worker intent | 23842 bytes; d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80 |
| Task intent | ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26 |
| Task intent derivation | SHA256 of UTF8 backend, one NUL, exact prompt bytes, one NUL |
| Frozen N | fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d |
| Original diagnostic | e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a |
| Owner scope | fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6 |
| Existing arm token | arm-8c5fdaa34bd75d22f966839ebe46f64e |
| Existing label | SOL native TUI C7 correction v11 541ca9da |
| Retry metadata | retryBudget3; published Sprint retry_budget0 unchanged |
| Native request types | plan, validation, review only |

The ordered product writes remain packages/tui/src/util/error.ts then packages/tui/test/util/error.test.ts. There are thirteen existing permission rules and no permission mutation API in this package.

A new native plan changes workflow.planRevisionID but does not alter the native Task intent digest. The existing label/token may therefore remain unchanged only while the qualified guard proves that arm still absent/unused. No new permission is inferred or requested.

The worker intent contains historical V11 proposal names and host references. Its bytes remain exact. The new card explicitly distinguishes those historical names from this round's real new plan, CURRENT context, C6, VALID and review. Future matching presentation and normal delegated first owner reply are separate native steps. This operator preparation does not claim fresh owner consent.

## Dependencies retained byte for byte

| Dependency | Manifest or source SHA256 |
| --- | --- |
| HandoffR3 source package | 5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be |
| COLD bootstrap source package | c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523 |
| Original NativeR2 admission | 0cbd66843db8835dc0216b0e8d2a3e6755aaf82be680f365c7ad2e0f42c6f889 |
| Readonly ObserverR3 | d1892b9f9310d32bb2bb816335a98f97d6c32fa0972792975b14272db66a6d8c |
| Index epoch helper | 7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454 |
| C2 supplemental source | ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b |
| Historical Handoff loader entry | 71dbf96f1794bbfd294b8faa24c30b9baf00250e5dc5976dbae32fee3814d9af |
| Historical Actions qualification checker | 549f74a8e4ff2b83cce4ae7d144c4967594b96442a1176319fc6717161e0ae3c |

The installed HandoffR3 source directory is verified against its complete manifest and is used only as immutable source. Its old main, phase guard, old fixed-host CLI, old admission CLI, old native state override, presentation, owner reply, arm and Task operations are never invoked.

Reused primitives are the qualified runtime/process/host/custody check, preserved filesystem roster with the one proven stat epoch, unchanged native prefix and permission checks, original V11 source-state verification, unused-arm check, readonly historical evidence composition, and pure/readonly C6 validators and documentary delivery.

The original native admission marker, request c838fd7a8dae4dde526249b8fa9940ba5519649f6256f9a09329f8104992ac3a, failed original observer, original restoration/index8172 binding and actual readonly epoch8172→28fd remain separate history. The epoch helper checks the original admission marker and exact retained index proof; this package never stages a second epoch or writes a canonical index.

## Native ordering

1. Prepare exact data locally from the seven pinned original raw inputs, actual current transport context, frozen C2 source and actual acquired C2 Linux qualification. Both the historical Actions checker and the C2 package's pure descriptor validator must agree on the real source/run/job/attempt.
2. Inspect the actual idle parent at7596. Read the original FIX_FIRST and complete preserved prefix. Check current CASE/runtime/source/permissions/arm/credential/custody.
3. Admit one plan request only after a matching inspection. Create an exclusive durable attempt marker before the only POST. The actual native tools must return fresh catalog success, full plan and grounded CURRENT in that order. Observe; never submit a retry.
4. Run C6 separately on the same actual Actions Linux host with its real new plan/catalog window. The original driver, verifier, catalog checker, artifact checker and case manifest are unchanged. Only the wrapper's namespace/name and boundary7596 are adapted.
5. Stage the real C6 raw output, actual finished-attempt metadata, four original source files and complete readable derivatives using the unchanged qualified delivery modules. Their file names contain the actual raw C6 hash; old deliveries are never overwritten.
6. Prepare a new work card with explicit current native bindings, fresh actual C6, qualified C2 source/control, full old FIX_FIRST and the verbatim entire V11 card as history. Inspect then admit exactly one native validation request. Retain the actual VALID and its exact returned validationHash/policyHash.
7. Inspect then admit exactly one independent Standard plan review request. Retain its real verdict or technical failure. An additional FIX_FIRST stays HOLD.
8. Export the source-bound authority evidence. A separately qualified future Handoff/Tail/Final adapter must consume it. The old HandoffR3 and FinalR5 require the old state/card/VALID and cannot be fed new IDs.

Every native phase has its own preparation, request, input, inspection linkage, exclusive attempt and immutable response. A timeout or uncertain response leaves the attempt in place; later operations are observation only. The parent operator must reconcile actual native history. This package provides no retry/delete/reset option.

## New namespaces and deliberate nonchanges

Operational evidence lives under /home/runner/work/_temp/sol-native-recovery/operator/native-c2-round-r14, with plan, c6, validation and review subdirectories. A separately installed qualified source directory should be /home/runner/work/_temp/sol-native-recovery/operator/native-c2-round-source-r14.

The new active-review.json is inside the new review subdirectory. The old operator/active-review.json remains untouched. All original native-inputs-v11 files and original plan/review/owner/admission artifacts are reread and preserved.

New C2 documentary copies use the existing permitted flat tool-output directory and exclusive readonly0400 files. No permission rule changes. They contain the exact qualified source, raw acquired qualification evidence and complete historical FIX_FIRST. The candidate probe itself is not executed by this package.

## Credentials and custody

Fresh native admission requires the qualified minimum3600 seconds of remaining validity and current durable checkpoint custody with maximum age900 seconds. The current sealed credential projection must exactly equal the actual COLD receipt's after.credentials. No token plaintext is exposed.

COLD.completed_evidence proves immutable historical bootstrap; it is not treated as a current validity check. R14 separately verifies expiry and the current sealed rows for admission. Readonly observation does not impose a new3600-second lifetime requirement.

An authorized later rotation must have its own qualified source, actual receipt, sealed projection and expiry binding. This revision refuses an unbound rotation; it does not accept a caller-supplied expiry or rewrite the historical COLD gate. If renewal is needed, install a separately qualified consumer extension before using the new proof. No freshness requirement may be weakened.

## CLI and evidence paths

The entrypoint is native_c2_round_r14.py. All invocations require the explicit source-manifest SHA256, source directory and immutable HandoffR3 source directory. Commands that load COLD also require its exact source directory. Run accepts only an exact SHA256-bound stdin packet on Linux with canonical installed dependency paths.

Data commands:
- prepare-plan: original native directory, original full plan, owner scope, FIX_FIRST, C2 source directory, acquired C2 qualification directory, exact C2 qualification descriptor, real jobID, four-file transport context and exclusive output directory.
- bind-plan: exact prepared and observed raw paths with SHA256.
- prepare-validation: exact plan preparation, actual terminal plan observation and actual C6 result, each with raw SHA256.
- prepare-review: exact validation preparation and actual terminal validation observation, each with SHA256.
- packet: mode inspect/admit/observe/c6; the exact preparation, and for admit the actual inspection or for c6 the actual terminal plan observation.
- export-authority: exact review preparation and terminal observation.

For C2 acquisition, the directory must retain run.json, jobs.json and artifact/source-roster.json, artifact/run-metadata.json, artifact/test-results.json and artifact/tests.log. The separate sol-c2-source-qualification-r14 descriptor includes the raw acquired artifact and is verified by its own frozen pure validator. Qualification does not execute B/N or qualify a future candidate.

Data commands never open SSH or submit a native input. The explicit run mode is the only operational entrypoint. The root operator handles ratified transport and preserves stdout/stderr/readback. The old host468708 CLI is not used.

## Authority export contract

sol-native-c2-round-authority-r14 includes exact current state bytes/hash, complete source and transport pins, fresh plan/context/catalog plus actual VALID tool bindings, new active review pointer, actual independent review result, terminal sequence, full transitive raw preparation/observation assets, raw input hashes, unchanged worker/task-intent/frozen-N identities, and preserved historical FIX_FIRST/original-admission attribution.

readyForPresentation is true only for the actual matching new Standard APPROVE. ownerConsentCreated, executionAuthorityCreated and taskCreated remain false. This export is evidence for a later qualified adapter, not a native consent, grant, presentation, Task or final completion receipt.

## Source qualification

The workflow runs53 synthetic Python tests on Actions Ubuntu24.04. It checks actual member hashes, exact immutable dependency source, native ordering and full input equality, preserved14constraints, real C6 validation schemas, fresh VALID/result bindings, independent review/card linkage, old and new FIX_FIRST distinction, readonly behavior, exclusive marker-before-one-POST, uncertain-response retention, repeated guard before POST, credential3600s enforcement and the five-only wrapper transformation.

Tests use clearly synthetic IDs and bytes, with explicit fixture-only replacements of fixed raw pins. No native Session, SSH, private credential, actual POST, product test, B/N rerun or candidate is executed by qualification. Actual qualification status, run/job/attempt and artifact IDs must come from the completed Linux workflow; this source file does not claim them.

The first C2 package 3ecd860446de2d6d5d924573e751855bc5c18e961be9dec82aa0d95a5188486b is preserved as failed source qualification history: its actual Linux run returned9 PASS and3 oracle-launch errors at the readonly-copy filesystem control. The separately pinned C2R2 package ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b adds explicit readonly mounts and actual kernel mount/errno checks while preserving the semantic oracle. This R14 package requires the actual acquired successful qualification of that exact R2 source; preparing its source does not claim CI success.
