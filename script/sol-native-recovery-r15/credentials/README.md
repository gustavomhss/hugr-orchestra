# R15 credential initialization and custody

This package consumes the final d327 checkpoint
d45fa3d57a29444688b5c46f6d12e781 at parent sequence 7756 from the closed
host 47037069403 / 144015895933 / attempt 1. The execution host is a
separately observed, distinct Actions host. The restored plan and CURRENT
retain their original provenance. The isolated successor uses the active
7756 database. The closed 7911 executor is retained as a separate historical
execution with the same sealed ancestor.

The actual checkpoint inventory and restoration prove nine existing credential
identities whose values were redacted to "{}" by d327. The earlier sealed rows
and same-ID refresh remain historical evidence; encrypted credentials and the
old native cipher key are not restored or relabeled as current credentials.
The source manifest pins the 7756 active source's historical COLD evidence
and separately pins the 7911 executor's historical COLD and same-ID renewal.
The successor requires its own COLD receipt, gate and fresh durable custody
acknowledgment from its own watcher.

## Composition and boundaries

The initializer remains byte-exact 21b7fef6. It constructs only Credential.node,
seals all nine placeholders, and verifies their plaintext is "{}". No Session
layer is constructed. The new native credential program is the exact original
2076457e program with one constant changed: its attempt/output directory is
operator/credential-cold-r15. The supported update API, native schema and output
tag, same credential ID, label, metadata, one-update marker, and fresh-process
verification remain intact.

The qualified q89f9 provider probe and credential-delta functions are reused.
The old cold operator f679 and old transport contract 5cb7 are retained as
immutable primitive sources. Only their snapshot, initializer, process-absence,
file-metadata, environment, and initialization-delta primitives are called.
Their old main, old host/source validation, old gate, and old admission guard
are never used to authorize this execution host.

The new producer checks the full restored inventory before initialization and
the complete semantic database before and after the same-ID update. The initial
journal transition is reported separately. The update may change only value
and time_updated of cred_2342217a90011cSCOUs58E33uJ; the other eight rows and every
noncredential table must remain exact. A new native cipher is required before
initialization. Each phase and native write has its own exclusive, durable
attempt marker. An uncertain result stops for reconciliation without retry.

Custody keeps the original qualified watcher 319f3cfa and its remote
capture and ACK operations. The R15 receive adapter uses one full SHA-256
readback after durable flush and exclusive publication with the original
descriptor held. It verifies that file's identity again immediately before
remote ACK.
The private timing record measures transport, full sync, hash readback,
publication and local receipt processing. The separate remote result proves
whether the runner accepted the ACK.
The R15 common/launcher adapter verifies the new restoration and baseline.
Cadence remains 180 seconds, lifetime 18000 seconds, at most three
consecutive failures, and ACK freshness at most 900 seconds. The first durable
ACK is required before COLD. Launch does not claim that first ACK has arrived.
Only the owner's own older captures are eligible for the unchanged two-capture
retention policy; source, baseline, final, receipts and diagnostic evidence are
preserved.

## Public interfaces

- credentials_r15.validate_bundle(bundle, restoration_proof,
  source_manifest_sha=..., qualifier=...) is pure. It validates exact source
  roster, actual Linux run/job/results/log, inventory, canonical new inspection,
  receipt and gate, both credential deltas, actual probe, freshness at
  completion, and the distinct historical receipts.
- credentials_r15.verify_current(bundle, restoration_proof, current,
  now=..., require_valid=True, source_manifest_sha=..., qualifier=...) is pure.
  It verifies the current nine sealed rows, process/binary/runtime, physical
  cipher metadata including exact mtime/ctime nanoseconds, actual exclusive gate/readbacks, baseline/config/hosted
  evidence and fresh custody. Admission requires at least 3600 seconds of
  remaining candidate validity. Read-only observation may pass
  require_valid=False and preserves the actual remaining validity.
- credential_runtime_r15.capture_current(bundle, restoration_proof, context)
  reads metadata and hashes without opening native cipher contents, reading
  owner auth, calling a provider, constructing a Session, or submitting input.
  It deliberately does not require whole-database equality after native work
  legitimately appends events. The native component separately guards its
  complete historical prefixes, current authority and one-attempt operation.
- credential_cold_r15.context_from_bundle(cold_bundle, restoration_bundle,
  source_directory, manifest_sha, restorer_directory, restorer_manifest_sha,
  legacy_directory) supplies the verified dependencies and installed context.
- The external restore_r15 facade is loaded only after its complete manifest
  roster and historical R2 dependency are checked. Its pure restoration proof
  retains checkpointSourceHost/nativeProofHost separately from executionHost.
  Its full inventory asset is linked through the exact inventory transport pin.

The current process evidence starts after serve starts; it is never claimed to
be the absent process captured during COLD. startTimeTicks is an exact integer
in this component. A consumer requiring the original /proc string must make
that projection explicitly and retain the original integer evidence.

## Package and qualification

Public source path: script/sol-native-recovery-r15/credentials.
Entry: credential_cold_r15.py.
Test discovery: test_credentials_r15.py, 39 methods.
The single qualification workflow is
.github/workflows/sol-native-recovery-r15.yml, with separate restore,
credentials, and native-bridge jobs. Each job uses its own manifest and count.
Only actual successful Linux output is qualification. Source preparation and
static review are not test execution.

All test hosts, credentials, process IDs, evidence receipts, and qualification
API responses are explicitly synthetic. The positive tests compose the real
source qualifier, credential-delta primitives, producer phase orchestration,
and pure consumer. A cross-component SQLite test calls the real R15 fact
projection and the byte-exact cold snapshot/verification primitives; it rejects
the raw source shape until the explicit encoding/head-type projection is made.
Other tests cover provenance substitution, changed IDs or
rows, unrelated storage, duplicate attempts, absent native fresh verification,
TTL, stale ACK, current process/cipher mismatch, native namespace derivation,
and keeping secrets out of arguments and saved evidence. No live native or
provider operation occurs in qualification.

## Operator sequence

Use actual values and exact acquired paths. The data-only commands never
supply or generate native IDs.

1. Qualify all three source components and preserve the successful run/job
   artifacts. Build the credentials qualification input with the qualification
   subcommand and its six explicit raw evidence paths plus the actual job ID.
2. Restore the paired checkpoint through the qualified R15 restorer into a new
   host. Obtain its exact restoration bundle and actual host/source paths.
3. Use prepare --mode prestart with the restoration bundle and qualification
   input. Start launch_custody_r15.py once using this exact packet, the actual
   map, route, source directories and dependency pins. Wait for a new durable
   ACK from that host.
4. Use prepare --mode inspect and the owner subcommand once. Inspect does not
   open owner auth. Preserve cold-inspection-readback-r15.json and its raw SHA.
5. Use prepare --mode apply with the exact inspection SHA, then owner once.
   Only this owner apply reads the already authorized auth namespace through
   the unchanged qualified candidate() primitive. It sends the candidate only
   through stdin. A new OAuth authorization is required only if that actual
   candidate is absent, invalid or too short-lived.
6. Acquire the three new remote raw records from
   ROOT/operator/credential-cold-r15. Run the verify-gate entry under the same
   installed qualified source and original prepared packet before serve.
   The host workflow may then start its ordinary runtime.
7. Use bundle with actual inspection, receipt, gate, inventory, original cold
   receipt, original cold gate, and original refresh receipt. The builder
   verifies every receipt and the actual qualification before saving one new
   exclusive JSON evidence bundle.
8. The new native authority component loads this bundle and calls the current
   capture/verification immediately before each admission. The restored
   R15 plan and CURRENT retain their original host fields. The earlier R14
   C6 and VALID receipts retain their historical provenance.

### CLI shapes

All source, restorer, legacy-source and output paths are absolute physical paths.
Every command saves a new output with exclusive creation.

    python3 credential_cold_r15.py qualification \
      --source-directory "$CRED_SOURCE" --source-manifest-sha256 "$CRED_MANIFEST" \
      --job-id "$CRED_JOB" --run "$RUN_RAW" --jobs "$JOBS_RAW" \
      --roster "$ROSTER_RAW" --run-metadata "$CONTEXT_RAW" \
      --results "$RESULTS_RAW" --log "$TEST_LOG" --output "$QUALIFICATION_INPUT"

    python3 credential_cold_r15.py prepare --mode inspect \
      --source-directory "$CRED_SOURCE" --source-manifest-sha256 "$CRED_MANIFEST" \
      --restorer-source-directory "$RESTORE_SOURCE" --restorer-manifest-sha256 "$RESTORE_MANIFEST" \
      --legacy-restorer-source-directory "$LEGACY_RESTORER_SOURCE" \
      --restoration-bundle "$RESTORATION_BUNDLE" --restoration-bundle-sha256 "$RESTORATION_BUNDLE_SHA" \
      --qualification "$QUALIFICATION_INPUT" --qualification-sha256 "$QUALIFICATION_INPUT_SHA" \
      --output "$INSPECTION_PACKET"

    python3 credential_cold_r15.py owner \
      --source-directory "$CRED_SOURCE" --source-manifest-sha256 "$CRED_MANIFEST" \
      --packet "$INSPECTION_PACKET" --packet-sha256 "$INSPECTION_PACKET_SHA" \
      --remote-source-directory "$REMOTE_CRED_SOURCE" \
      --remote-restorer-source-directory "$REMOTE_RESTORE_SOURCE" \
      --remote-legacy-restorer-source-directory "$REMOTE_LEGACY_RESTORER_SOURCE" \
      --output-directory "$NEW_INSPECTION_DIRECTORY"

Apply uses a new prepare --mode apply output with --inspection-sha256 set to
the actual inspection receipt hash. It uses a new local operation directory.
No packet contains a candidate until owner apply has recorded its attempt.
Do not save the private transmitted packet or native stdout/stderr.

The cold gate is
ROOT/operator/credential-cold-r15/cold-bootstrap-complete-r15.json.
The inspection and update receipts are
cold-inspection-readback-r15.json and cold-rehydration-readback-r15.json.
The gate verifier accepts --packet/--packet-sha256 pointing to the original
nonsecret prepared packet, plus all three installed source directories and the
credentials manifest. It performs a strict full-bootstrap equality check and
TTL check before ordinary serve can begin.

## Historical references

COLD c670, its e907 receipt and e7d820 gate, and refresh 4afbab/13c1 are retained
as distinct historical assets. They do not supply current expiry, current
cipher identity, new-host probe evidence, new native authority or permission to
replay a previous operation. The final d327 checkpoint's nine redactions are a
new measured source baseline, not evidence that credentials remained sealed
through encryption, transfer or restoration.

The R15 wrapper uses an R15 wrapper-owned scheduler: after durable receipt verification it runs the unchanged retention checks synchronously during the existing idle interval. The next capture waits until retention finishes and the original interval elapses. Retention errors retain the pending receipt and use the original retry behavior. All ciphertext verification passes remain in place.
