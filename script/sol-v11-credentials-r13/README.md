# R13 cold credential bootstrap and first-host custody

This package prepares two operations for a **different, actually observed Actions host**: the first custody watcher, then an isolated native credential bootstrap before serve. It does not resume the interrupted review, send a prompt, change permissions, create a grant, or produce a native verdict.

The source host is run46870857460 / job143434617692 / attempt2. That job ended after its lifetime limit. The final checkpoint retains parent head7574: the request at7572 has progress but no terminal result. A previous step-end at7563 does not terminate that later request. The empty in-memory execution map on a new process cannot change those historical facts.

The source review, V11 plan/context/VALID/C6 and thirteen permissions remain attributed to the source host. The future execution host is supplied only after its real run/job/attempt and workflow commit have been observed. No future IDs are embedded here.

## Scope and qualification

All new files were prepared as source. Independent review is static. The Linux workflow discovers and executes **28 synthetic Python tests** and retains its real outcomes. The suite uses new temporary SQLite databases and fake credential strings; it never opens owner auth, calls a provider, connects to a host, constructs a native Session or writes to an actual native database.

The tests cover the adaptation and its refusal paths. They do not claim that the real cold operation, first ACK, server boot, review recovery or native completion has happened. The isolated native TypeScript program is verified by its source pin and primary runtime contract; the actual operation must still produce its native readbacks and the complete database comparisons.

The existing credential primitive, runtime source proof, owner-auth primitive, watcher wrapper and SSH wrapper remain byte-exact. The new adapter does not call the old fixed-head credential preflight, old runtime process boundary, or old checkpoint extraction.

## Evidence and namespaces

Runtime stays at541ca9da4779a96a11eb6e0df36ec3c9aaf14127, tree5151455c82e888bcfdfd019fb46870326bf9de59. The source inventory is a read-only observation of the actual restored final pair:

- Inventory SHA256:85bf47eecb22e7f1e20640c2f692f706e48cc47ff9a7dffda4b0407d7b25f2f9.
- It covers75 non-credential tables,486 Sessions,487 aggregate heads and nine redacted credential rows.
- The companion native boundary facts SHA256 is f353bf51c402460762a1349b2cc1ac19266b6335ad6f01ae9005c55ca29c25b5. Its thirteen relevant Session fingerprints include raw head hashes, encoding and real event types. These fields are attributed to that companion read, not to fields absent from the original inventory.
- The actual parent/native-input count is preserved, including the observed pending count0. Pending0 does not imply that the interrupted request completed.
- The inventory and boundary facts are private inputs and are not members of this public source package.

Let ROOT be /home/runner/work/_temp/sol-native-recovery. New transport files are:

| File | Purpose |
| --- | --- |
| ROOT/operator/transport-r13/binding.json | Explicit preserved source facts and real final checkpoint pins |
| ROOT/operator/transport-r13/map.json | Actual new-host tuple, native binary observation, binding and helper pins |
| ROOT/operator/transport-r13/restoration-readback.json | Actual restore result linked to the binding and map bytes |
| ROOT/operator/transport-r13/restore_helper_r13.py | Reviewed filesystem/Git/cohort guard, loaded from verified bytes |
| ROOT/operator/transport-r13/database-inventory.json | Original private inventory bytes85bf |
| ROOT/operator/transport-r13/execution-source.json | Actual new run/attempt/workflow/branch |
| ROOT/operator/transport-r13/actions-job-id | Actual new job |
| ROOT/operator/credential-rehydration-r13/cold-bootstrap-complete-r13.json | New cold completion gate |

The historical r11/r12 mapping and bootstrap files remain historical. The source host's previous credential operation is preserved at:

ROOT/operator/history-r13/source-46870857460/operator/credential-rehydration-v10/

The active ROOT/operator/credential-rehydration-v10 directory must initially be absent. The byte-exact native credential program fixes that directory and uses a durable exclusive native-update-attempt.json marker. Its previous marker is preserved under history; it is never removed, reset or reused.

The new source gate uses a separate r13 directory. It does not replace any prior native record or historical operation.

The binding names the real final checkpoint receipt, ciphertext, artifact ZIP and paired database hashes. **No internal encrypted-manifest digest is required or invented.** The new materializationManifestSHA256, if present in the transport binding, identifies the new materialization record and is not relabeled as an internal d327 manifest.

The hash graph has no cycle: binding is frozen first; map pins binding; restoration-readback pins binding and map. Consumers receive all three exact raw hashes externally.

## Native credential sequence

The primary runtime source defines Credential.node with Database.node as its dependency. CredentialCipher is provided within the credential layer. LayerNode.compile walks those dependencies; this isolated construction does not build Session. Database initialization still performs its normal PRAGMAs, complete-journal checks and applicable migrations. The adapter therefore compares schema, migration journal and every non-credential table, instead of assuming that layer construction cannot change storage.

The initialization source requires exactly nine raw{} placeholders and the existing target identity. It constructs Credential.Service via LayerNode.compile(Credential.node), then verifies that the same nine rows are sealed and that Cipher.open returns{} for each. It does not call Credential.Service.update itself.

The separate byte-exact native credential program performs one supported Credential.Service.update on:

cred_2342217a90011cSCOUs58E33uJ

It preserves integration xai, label sol-native-tutubom-46773168140 and the historical key metadata{"type":"key"}. This is an update of an existing credential identity. It creates no new credential, provider turn, native input, permission, grant or verdict.

The historical metadata wrapper digest d8024fb91723551cf8e9667a27cf9cc3b766a0a05cfda00632de4c724edb8419 differs from the metadata object's canonical digest dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1. Both retain their original meanings.

### Inspect phase

Here inspect includes **one native cold initialization** followed by inspection. It is not advertised as a no-write action.

The phase creates an exclusive operation directory and durable initialization-attempt marker. Before constructing the credential layer, it verifies:

- The actual distinct host tuple and fresh restore/baseline/ACK evidence.
- No serve marker, matching serve process or listening native port.
- The exact restored pair hashes and source inventory, including all non-credential tables and credential metadata.
- Full recorded native prefixes, the existing thirteen-rule projection/event, retained native evidence, migration journal and scheduling counts.
- Qualified runtime bytes/revision/tree, native binary hash, configuration and explicit preserved filesystem roster.
- The retained hosted public key and envelopes, with hosted review still required.

It repeats the preflight immediately before initialization. After initialization, it permits only the native nine-row value/time_updated transformation, the normal delete-to-WAL transition and creation of the explicit native cipher file if previously absent. All credential identities and other metadata must remain equal. An existing cipher file must remain byte-identical and retain its identity.

The native inspection then opens the sealed placeholders using the supported cipher API. A further complete comparison must show no additional change. The result is cold-inspection-readback-r13.json with state cold-inspected-not-applied.

### Apply phase

Apply requires that exact prior inspection SHA and the unchanged observed post-initialization boundary. It rejects a previous native-update marker or cold completion directory.

Only this phase opens the existing reviewed owner auth namespace. The candidate travels only through subprocess stdin; it is not placed in command arguments or saved in evidence. The existing direct provider models probe requires grok-4.7 and at least3600 seconds of remaining validity, with no redirects. The same validity threshold is checked again before and after the update.

The adapter rechecks the full boundary after the probe, calls the byte-exact native apply once, and calls its supported verify mode in a fresh process. It then requires:

- Only the target row's value and time_updated changed since the sealed inspection.
- The other eight rows remain exact.
- All non-credential tables, native histories, metadata, schema and migration journal remain exact across initialization and update.
- Configuration, explicit preserved files, runtime/binary and existing cipher identity remain unchanged.
- Serve is still absent.

It saves cold-rehydration-readback-r13.json and then creates the separate cold completion gate exclusively.

### Uncertainty and retries

Every mutation phase has a durable exclusive marker before its native action. The native same-ID update also retains its own immutable wx marker. An exception, timeout, drift or incomplete readback stops the flow with stopped-reconcile-without-retry. The adapter never resubmits initialization or update, deletes a marker, reconstructs a completion gate from speculation, or starts serve on a failure.

The owner transport keeps the existing480-second outer bound. Native subprocess operations keep120 seconds. These are operational bounds, not a claim that an uncertain action had no effect. Raw native/provider stdout or stderr is not copied into public failure messages.

## Hosted review preservation

Hosted review remains required throughout the new environment:

- ORCHESTRA_REVIEW_CI_REQUIRED=1.
- The original worktree, receipt directory, diff-order setting and guard-base revision remain exact.
- The original public-key and envelope file bytes/modes remain pinned.
- ORCHESTRA_REVIEW_CI_PUBLIC_KEY uses the original base64 DER/SPKI file text with only trailing LF removed, matching the existing shell export. It is not converted to PEM, decoded/reencoded, normalized or printed.
- The new actual job ID is supplied separately. Historical native review/context records and hosted envelope provenance keep their source identities.

A different Actions host neither creates a review receipt nor changes an interrupted request into a terminal one.

## First custody watcher

The first watcher is created only in a new owner directory:

recovery-20261130/tutubom-custody-r13-REAL_RUN/

The source host and earlier retired hosts are rejected. The directory, launch attempt, watcher execution marker and diagnostics are exclusive. There is no successor/reset action on the source host and no automatic restart of the new watcher.

The wrapper and SSH adapter retain their existing bytes. They wrap the existing qualified d327 watcher whose SHA256 is319f3cfadb9c57b9e1926b287f5cdc2ef3a29fab81f00fcc94b9767dbbed2afd. Capture, receipt validation, ciphertext verification, fsync and acknowledgment order remain in those qualified primitives. The bounded retention rule applies only to that new watcher's own completed captures, after newer durable captures exist; historical baseline/final files and evidence are preserved.

| Limit | Value |
| --- | ---: |
| Capture interval |180 seconds |
| Maximum watcher runtime |18000 seconds |
| Maximum consecutive failures |3 |
| Maximum accepted native ACK age |900 seconds |
| SSH keepalive interval/count |15 seconds /3 |
| Qualified helper timeout |660 seconds |

The launcher verifies the real baseline artifact metadata against the actual new run/attempt/workflow SHA. It performs its read-only prestart while the pair still matches the original restored bytes and all nine credentials are raw placeholders. Starting this first watcher after sealing is refused. The driver must preserve this order:

1. Restore files and final paired checkpoint on the actual new host.
2. Observe the cold restoration and uploaded baseline artifact.
3. Launch the first watcher once, while the original raw pair and nine placeholders remain.
4. Wait for the actual first durable ACK.
5. Run cold inspect once.
6. Run cold apply once against the exact inspection receipt.
7. Verify the actual r13 completion gate and current ACK.
8. Start serve through the separately reviewed host workflow.
9. Before root's one recovery input, check the complete post-credential baseline again.

The launcher reports firstDurableAcknowledgmentObserved:false when it starts the watcher. It does not claim an ACK before observing one. The legacy wrapper's r11 diagnostic field names and environment variable names remain unchanged for byte fidelity; the actual binding, source package, new host and output namespace identify r13.

## Importable guards for root

Three modules compose the cold guards:

- qualified_credential_r12.py: byte-exact hash/delta/native primitives, imported without running its old main.
- transport_contract_r13.py: r13 source-host, new-host, native-boundary, policy and hosted-envelope checks.
- credential_cold_remote_r13.py: complete snapshots, cold operation and recovery proof readers.

Root can send their qualified bytes in an envelope and insert modules into sys.modules after checking the source manifest. The source loaders compile the exact verified bytes; they do not verify a path and then ask exec_module to reopen it.

The modular interface is:

read_context(expected, proof_raw)

expected has exactly bindingSHA256, transportMapSHA256 and restorationReadbackSHA256. proof_raw is the exact runtime source-proof-v9.json bytes with SHA c54b7b59c7cb4ea2ebc052fbc8161bf71a43c3facfbb75d7f6fb2356835a66a5. The function returns binding, mapping, restoration, proof, helper and hashes. Installed transport files and helper bytes are verified. The transport helper has its own explicit pinned dependencies and its own guarded loader.

snapshot(path, proof, binding)

This reads SQLite with mode=ro and query_only, closes the connection and returns metadata/hashes without credential values. Each non-credential table uses the existing algorithm: column names plus LF followed by sorted binary SHA256 row digests, with no separator inserted between those row digests. Raw Session event hashes retain their original raw-data serialization. The total-table comparison covers Sessions/aggregates outside the thirteen explicitly relevant prefixes as well.

completed_evidence(binding, mapping, restoration, source_manifest_sha=..., hashes=...)

This verifies the cold gate, exact linked inspection/update readbacks, source pins, same-ID transformation and recorded post-credential baseline. It does not inspect current native event tables. It can be used in an observer after the authorized recovery input has appended legitimate new events.

guard_cold_completed(binding, mapping, restoration, proof, helper, source_manifest_sha=..., hashes=..., require_server_absent=False)

This additionally reads the current full database/filesystem/cipher baseline and requires equality to the recorded post-credential state. It is intended immediately before the one recovery input. By default it does not require serve to be absent, because root calls it after boot. It still makes no native terminality claim. Setting require_server_absent=True is appropriate only before starting serve.

transport_readback(host, binding, mapping, proof, helper)

This checks host identity, current custody, runtime source, configuration, native binary, hosted evidence, authoring file, cipher metadata and the explicit filesystem/Git/cohort guard. It does not call the complete native snapshot. The helper's state(binding, False) and verify_cohort_files contracts are filesystem-only. Root may combine this with completed_evidence and its own immutable native-prefix/policy checks during observation after recovery.

The full baseline guard must not be imposed after legitimate new input. Conversely, historical completion evidence alone does not replace the complete pre-admission readback.

### Server-start barrier CLI

The separate host workflow installs this public package in ROOT/operator/credentials-source-r13. It invokes verify_cold_gate_r13.py with --source-manifest-sha256, --binding-sha256, --transport-map-sha256 and --restoration-readback-sha256, all actual pinned values.

The CLI checks the complete source roster, compiles the verified q/contract/cold module bytes, loads the explicit context, and calls guard_cold_completed with require_server_absent=True. It exits successfully only after the full current baseline matches the completed credential receipt. Its JSON summary includes the actual gate SHA and source/context pins. The driver must inspect the successful result before serve; mere existence of the gate file is insufficient. The CLI creates no file, native input or verdict.

## Cold gate contract

The new gate schema is sol-native-credential-cold-bootstrap-complete-r13. It contains the actual sourceHost and executionHost, runtimeRevision, existing credentialID, exact binding/map/restoration hashes, sourcePins, finalCheckpointReceiptSHA256, sourceDatabaseInventorySHA256, inspectionSHA256, rehydrationReadbackSHA256 and postCredentialDatabaseSHA256.

It records initializationCompleted:true, nativeUpdateCount:1, freshReadbackCompleted:true, allNonCredentialTablesUnchanged:true, nativeInputsPreserved:true and the actual preserved nativeInputsPending count. serverProcessAbsent:true describes the completion observation before serve. nativeTerminalityClaimed, nativeInputsCreated and nativeVerdictCreated are all false.

The gate is an operator readback that permits the separately reviewed server-start step. It is not a native review, approval, authorization, dispatch or final-result verdict.

## Linux qualification and publication

source-manifest.json lists every reviewed flat source member with bytes and SHA256. The workflow pins the manifest, checks all bytes, parses Python sources, discovers exactly28 tests, executes them and records their individual outcomes. Failure, error, skip, expected failure, unexpected success or a wrong count fails qualification. The evidence directory is deliberately not hidden so artifact upload retains it with default action behavior.

The real workflow result must be read from its actual run/job/attempt/commit and artifact digest before any native operation. A source review or test-definition count is not a PASS result. The workflow does not operate the host, read owner auth, or claim native initialization succeeded.

The public source package excludes the actual database inventory, boundary-facts payload, checkpoint/receipt bodies, native review/C6 content, owner auth, credential key, SSH key, provider candidate and future actual host tuple. Private binding data remains in the separately reviewed materialization/transport inputs.

The later recovery admission is a separate root-owned operation. It must use one new native input with explicit interrupted-review provenance and let the runtime publish its supported Tool.Failed transition before retrying the same review. This package does not submit that input or choose a subset of hunts to replay.
