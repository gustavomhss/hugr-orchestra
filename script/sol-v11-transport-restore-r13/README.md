# R13 restoration revision 2

This revision preserves the frozen first package (manifest 83927557edbc495c87ee73438b43a2577d15356133d648691a9be7d67662bdf5) and the failed execution on run 46942025167 / job 143679129516 / attempt 1. That execution stopped before baseline acceptance, COLD, serving or a recovery input. Its generic error did not identify the last executed restoration stage. The prior 31-test Linux qualification remains historical evidence, not qualification of this revision.

Source and upload reconciliation found a deterministic missing input: the driver required the existing owner's public age recipient, but the release upload roster omitted it and no preserved archive contained it. The original attempt did not upload that file. This is a demonstrated source/procedure defect; it is not proof that this was the first exception reached in that attempt. The complete original source checkpoint and private materialization remain preserved.

Revision 2 adds that exact existing public input to preparation, validates it before installation, and creates its canonical destination exclusively. It also records durable redacted stages and an exclusive failure report, and the host template retains that small diagnostic directory before cleanup after a restore failure. It does not restart an attempt, change timers, change the source boundary, remove a preservation check, or create native authority.

| Existing public input | Accepted bytes |
| --- | --- |
| Custody recipient | 63 bytes; SHA256 647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b |
| Prepared/uploaded filename | recipient.agepub, mode 0400, in the fresh transport-r13 namespace |
| Canonical destination after complete input verification | operator/recipient.agepub, mode 0400, exclusive creation |

Only the public recipient is read. The private age identity is not an input to this package. The descriptor is included as custodyRecipient in the binding, mapping and restoration readback. The driver verifies the uploaded bytes and the absence of the canonical destination before the first installation write; the installed bytes are rechecked in the filesystem readback and before restore-verified. The preserved COLD c670, native recovery a0bb and handoff 2f34 contracts permit this explicit additional transport descriptor without changing their native identities or authority.

The trace contains fixed stage names, source code locations, error classes/numeric codes, and selected file size/hash/mode descriptors. It does not retain exception text, commands, subprocess output, credential material, ledger payloads or native messages. Every trace record is fsynced; new journal/report paths are exclusive and their parent entries are synced. A collision report contains a SHA256 of the target path and expected/observed descriptors, not the path or content. This is documentary failure evidence, not an encrypted native checkpoint or a completion receipt.

The host workflow's failure artifact is sol-r13-restoration-failure-RUN-ATTEMPT. It contains only operator/transport-r13/failure-evidence-r2/ and is uploaded after a restoration failure before the existing cleanup step. An unsuccessful restoration still cannot reach baseline/COLD/serve, and no automatic retry is added.

## Preserved restoration procedure

This package prepares an observed-host binding, restores exact private filesystem and paired SQLite bytes into a fresh Actions Linux host, and renders its bounded host workflow. It creates no native prompt, plan, validation, review verdict, owner decision, grant, Task or completion. The source checkpoint remains an interrupted review until native recovery records its own result.

## Provenance and fixed source

- Historical runtime-delta evidence remains attributed to run 46811122274 / job 143221740085 / attempt 1.
- The retained V11 plan, context, C6, VALID, review call and intent remain attributed to source run 46870857460 / job 143434617692 / attempt 2.
- The new executionHost must come from an actual distinct Actions run/job observation. The binding preparer accepts no missing or invented host fields.
- Native runtime stays at 541ca9da4779a96a11eb6e0df36ec3c9aaf14127; case HEAD stays at 3c199f8ba92a808da542b387ef869dacf73cf9a2 and its captured current index is SHA256 8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992.

The final source parent head is 7574, a Tool.Progress for the interrupted review. No Standard receipt was present. Earlier Step.End records are preserved historical events and do not establish current terminality. The complete inventory, rather than only the thirteen relevant sessions, authenticates all 75 noncredential tables, 486 sessions and 487 aggregate frontiers.

## Inputs already observed

| Input | SHA256 |
| --- | --- |
| Final artifact ZIP 15631595272 | bdb33580cdf2a63066a7ab230e9633578235cad53a7e06b7ce64a52376c8850f |
| Final checkpoint receipt | 5d96b469f56037d5316dab83102418a57a22c141f1c840806651ceadbf859f60 |
| d327 source decryption readback | fe308aa5d404a8157313ff6960a3c25e578704a347d5f9588701e51fd2be4c1c |
| Native SQLite, 957194240 bytes | d01c8d8dfb77e8af7c88f7893acce0df644a80c0e1ac0263ef2624e07f17a0e5 |
| Authoring SQLite, 651264 bytes | 860a305e2a406fb76ab76c780c8e4eebcbe3b52a185b10845d2a2042833139b2 |
| Complete read-only database inventory | 85bf47eecb22e7f1e20640c2f692f706e48cc47ff9a7dffda4b0407d7b25f2f9 |
| Native boundary facts | f353bf51c402460762a1349b2cc1ac19266b6335ad6f01ae9005c55ca29c25b5 |
| Actual materialization manifest, 564037 bytes | 29b54a56cdc6fc99cc836b31a333a11b494c0e0391aa69707f4baddd849ca6c6 |
| Actual private supplement, 7740720 bytes / 104 members | 09c8dab3ed707f2bdbf018b62e0aa940d0e26c5112229ee319c7f73c17a099a8 |
| Actual materialization readback | f1b2fe522e594eadbe93c7c9c59aaea6daea3e86a7b4eb2b4b042fe938883f31 |

The original encrypted artifact and receipt remain provenance. The private transport uses the paired SQLite images already decrypted and checked by the unchanged d327 operator; it does not require transporting the owner's age identity. The original encrypted checkpoint's internal manifest hash is neither assumed nor invented.

## Authenticated components

restore_helper_r13.py imports the two qualified historical Python primitives from retained, hash-checked buffers. The only in-memory change to the r11 parser removes its original reopen-based loader, replacing it with the already verified vendor module. It does not invoke the old install, state or native-boundary verifier. Both qualified source files remain byte-exact.

The separate COLD dependency is script/sol-v11-credentials-r13 with source-manifest.json SHA256 c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523. Its manifest uses files[].path; this package uses files[].file. Both are checked explicitly. The checkpoint operator remains d32765ac6e1884554709de78fe5308ae236ae257 / source SHA256 9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986.

## Installation boundary

All private archives, complete source database images and restoration destinations are checked before installation. Conflicting targets are refused. Duplicate targets coalesce only when complete bytes, size and mode agree, with both origins retained. Writes use exclusive creation, preserve exact modes despite the private umask, and fsync files and parent directories. Any failed attempt remains available for reconciliation; there is no automatic retry or overwrite.

The old captured index and old active-review pointer are preserved at explicit historical destinations. The actual current 8172 index is installed last under a checked fresh-index precondition. The three retained case files are limited to packages/tui/src/util/error.ts, packages/tui/test/util/error.test.ts and packages/tui/src/util/record.ts. Private Git bundles, packs, refs, symbolic refs, runtime objects and the historical failed diagnostic worktree are restored from authenticated source material.

Old volatile markers and the source credential-rehydration-v10 files stay under operator/history-r13/source-46870857460/operator/. The active credential-rehydration-v10 namespace must be absent for the new COLD initialization. The original transport-map-r11 and native-v11-historical map paths remain unchanged.

New controls live under /home/runner/work/_temp/sol-native-recovery/operator/transport-r13/. The uploaded actions-job-id contains the actually observed new job. After validating that job and restoring its complete source boundary, the driver also exclusively creates operator/actions-job-id for already qualified native consumers; the archived source marker is untouched. The new sshd receives GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_SHA and GITHUB_REF_NAME from the actual Actions shell through SetEnv, after format checks.

state(binding, False) and verify_cohort_files(binding) perform read-only filesystem checks and do not read the native database. They therefore remain usable after the recovery input changes database events, while the case remains at the restoration boundary. They are not post-Task guards: after Task changes the case/index, the separate handoff adapter must preserve all ROOT roster members and validate the three permitted CASE changes (the index and the two authorized write paths) through native Task/H3; record.ts remains immutable by bytes, mode and blob evidence. Full table and prefix equality belongs to the COLD baseline before the recovery input.

## Documentary graph

The binding is written first. map.json includes its raw SHA256 and the observed executable Bun descriptor, but no readback digest. restoration-readback.json then includes both bindingSHA256 and transportMapSHA256. Consumers receive all three raw hashes externally. The observed COLD completion is a later, separate receipt. This ordering has no hash cycle and creates no native verdict.

The restoration report's six preservation assertions are emitted only after the corresponding source-pair, full-table, full-prefix, private-roster, current-index and hosted-review checks. It retains nine raw credential placeholders and reports runtimeProcessPresent false, qualificationComplete false and nativeReviewTerminal false.

## Operator procedure after Linux qualification

1. Render the new host workflow using the actual qualified repository commit containing this package and the unchanged COLD package. Render to a fresh path; publication and launch belong to the sole live operator.

    python3 render_host_workflow_r13.py --operator-source ACTUAL_QUALIFIED_COMMIT --source-manifest-sha256 ACTUAL_MANIFEST_SHA --out /absolute/fresh/sol-native-resume-r13.yml

2. After the new host/job is actually observed, record its exact five-key JSON object: runID, jobID, attempt, workflowSource, branch. Use branch sol-v10-transport. Prepare binding.json from that observed object and the exact retained private evidence:

    python3 prepare_binding_r13.py --source-manifest-sha256 ACTUAL_MANIFEST_SHA --observed-host /private/actual-host.json --observed-host-sha256 ACTUAL_HOST_FILE_SHA --materialization-directory /private/actual-materialization --source-inventory /private/inventory.json --source-boundary-facts /private/native-boundary-facts-r13.json --operator-custody /private/operator-custody.json --checkpoint-receipt /private/checkpoint.receipt.json --checkpoint-source-restoration /private/restore-result.json --custody-recipient /private/existing-checkpoint-recipient.txt --out /private/fresh-binding-directory

3. Over the approved private attachment, install the six prepared files binding.json, native-boundary-facts.json, database-inventory.json, source-checkpoint-receipt.json, source-checkpoint-restoration.json and recipient.agepub into operator/transport-r13, preserving mode 0400 for each. Install the actual job marker there. Upload the exact base.zip, supplement.zip, orchestra.sqlite and authoring.sqlite3 into its incoming directory. Every input is compared against its full-byte oracle before use. The workflow itself supplies execution-source.json and the frozen public source packages.

4. Only after all private uploads are durable, exclusively create operator/transport-r13/upload-ready.json with schema sol-r13-private-upload-ready, the actual bindingSHA256 and automaticNativeAdmission false. The workflow runs the driver once, records the restored interrupted baseline through d327 and uploads the baseline artifact under the established sol-native-resume-RUN-ATTEMPT-baseline name.

5. Start the first r13 custody watcher while the paired images and nine raw placeholders still match the baseline. Preserve interval180, lifetime18000, freshness900 and headroom3. Wait for the first real durable ACK. Only then run the separately qualified COLD inspect/apply and obtain its exclusive completion gate.

6. The workflow checks the actual COLD gate with verify_cold_gate_r13.py and only then starts authenticated runtime541. ORCHESTRA_REVIEW_CI_REQUIRED remains 1 with the same original public key, signed envelope bytes and case path. The native loop remains 3240 iterations of five seconds and starts after serve; the job ceiling remains six hours. This is a distinct new host budget, not renewal of the stopped source host.

7. Submit the single native recovery entry only through the separately qualified recovery operator after its real preflight. This package contains no /prompt admission. The interrupted call and completed/failed hunt history are retained, and native analyze/hunts must run through the supported recovery route. No final review outcome is inferred.

An explicit technical stop is supported only with a newly observed current Step.End/Step.Failed head, authenticated idle API and no pending native input. Its state is interrupted and missionCompletionClaimed is false. Lifetime or other failures preserve the failure and capture final state after stopping the runtime; they do not produce a successful review.

## Qualification

The 42 synthetic tests cover exclusive writes and real file modes, preflight conflict refusal, old namespace remaps, exact paired-image copies, the real historical loader, verified-buffer imports, workflow rendering and Bash/Python syntax, complete native baseline including an unrelated session/table, the independent qualified table-digest oracle, and actual driver documents passed to the frozen COLD launcher. Eleven revision-2 tests additionally exercise real target collision metadata, exception/command/output redaction, file and directory fsync, refusal to reopen a prior diagnostic, rejection of undeclared diagnostic payloads, failure-artifact ordering, qualified source-frame attribution, exact public-recipient installation, missing/changed inputs, destination/mode refusal and replacement-key rejection.

Tests run only in Actions Linux. The cross-package tests require the unchanged sibling script/sol-v11-credentials-r13 at its c670 manifest. No private payload, actual database, private credential or network/native API is used by the tests. The qualification artifact retains source-roster and test logs in a nonhidden evidence directory. A synthetic CI PASS qualifies these operators; it is not a native H3, C6, review, Task, integration or final-return verdict.
