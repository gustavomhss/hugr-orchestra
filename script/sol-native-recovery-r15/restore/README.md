# R15 restoration of the closed 46952562052 checkpoint

This component restores the actual final checkpoint 8e4d215440234f2f9db06761c330fe5c.
It submits no native input and creates no review or product verdict. The previous
host ended at its finite limit; the retained parent ends at sequence 7704, with no
review call or receipt after its recorded VALID. Those plan/C6/VALID records remain
historical. Their card names the closed execution host, so the next host needs its
own current plan, C6, VALID and review.

## Identity and source graph

checkpointSourceHost and nativeProofHost retain the complete observed
46952562052 / 143717983196 / 1 identity. executionHost is a distinct observed host.
originalTransportSourceHost 46870857460 and runtimeDeltaSourceHost 46811122274
remain historical fields, not aliases for either new identity.

The external R2 package is verified in full at shared/restorer-r13, manifest
14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab. Its nine members,
its module globals and its original hashes are unchanged. Only its exact archive,
Git restoration, ledger, digest, copy and custody primitives are called. Its old
main, current-host binding validator and old COLD marker are never replayed as
current authority. The native index comparator is retained byte for byte as
qualified/index_stat_epoch_r13.py, SHA
7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454. R15 calls only its
generic pure comparison and physical readonly file reader.

The aggregate publication has one workflow and three component jobs. This
component has 24 new unittest methods. It does not rerun the 42 historical R2 or
66 historical observer methods or report those as new qualification.

## Exact materialization

The d327 checkpoint operator remains 9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986.
Its restore produced these exact private copies:

| Image | Bytes | SHA256 |
|---|---:|---|
| orchestra.sqlite | 976039936 | bf8187affe5c708b402c4a78069c2d2a86021f68d411a5775f3cd96709db50f6 |
| authoring.sqlite3 | 651264 | 94a5b84eb08aee31ece19418757ad006aa302d10df3c39b329535eb61abedfd7 |

The source inventory is 417093 bytes / 924bad04f275a00ddb44c65d3605050cef3406e6316f5c67e55981472542aff4.
It covers 75 noncredential tables, 490 Session prefixes, all aggregate heads and
nine literal credential placeholders. Native facts are 18506 bytes /
5155be9e262b86c51b4f6d8845c5464979019a75aacafcbca11acccb85bfde95. The raw facts and
inventory remain unchanged. project_boundary performs the explicit schema
projection required by the historical native snapshot: it requires
headEventType == headType, retains headType and adds the existing canonical
prefix encoding. It does not change the raw event data.

The filesystem combines the exact historical base archive and R13 supplement,
then the retained 10-file overlay b3c1662e45bf6b49fc90fa79151eea06f49f6bae5bb078030012694d8c5579f9.
The complete pre-host data composition has **373 members**, roster SHA256
eebb5d08e15bdf0d0d35caf4f8150514344837feccd92bbda4713f13a73c8f9d. The proof enforces
this complete roster, not just selected overlay members. The source preparation
has executionHost:null and does not claim native execution or qualification.

The source ACK establishes durable checkpoint ciphertext and receipt. It is not a
filesystem snapshot. The overlay names actual retained local raw sources. It
contains the observed index, validation preparation, unbound validation
observation, original validation attempt, refused observer stderr, index
comparison facts/receipt, and three original transport documents. Historical
files are new readonly 0400 copies in operator/history-r15; their old physical
inodes and modes are not relabeled as current observations.

## Index scope

Cold installation writes the captured 28fd4707aadd6cfaa12bdd564dd32df01ed198f9d4f5992143911de807a2e2fe
index byte for byte, at mode0600, once after Git restoration. It also preserves an
exclusive 0400 source baseline. The prior 8172 index is a distinct historical
copy. No current guard writes, resets or chmods the canonical index.

Before the first current Task call, a read-only guard permits only the six stat
fields in the first24 bytes of each Git v2 entry to differ from the 28fd baseline.
Both checksums must be valid. All paths, OIDs, modes, complete flags, stages,
padding, uid/gid/size and extensions must remain byte-identical. Both files must
remain physical owner files with one link, exact modes and stable metadata.
Readback identifies actual current SHA and comparator source. The writer remains
unknown. The historical 8172-to-28fd epoch is not reattributed.

This permission ends at current Task dispatch. verify_current and verify_native
with mode='prefix' refuse a Task call after the captured boundary.
verify_preserved_prefixes is a separate post-dispatch historical-prefix check;
verify_protected_cohort excludes exactly CASE/.git/index and the two authorized
TUI write paths. The actual Task/H3 must then bind those three current files.
Neither post-dispatch primitive asserts that the current case is still clean or
authorizes new execution.

## APIs

bootstrap(source_directory, expected_manifest_sha, legacy_source_directory)
returns an immutable per-instance helper facade plus the complete source files.
Qualified old modules and globals are not mutated.

- validate_bundle(bundle, expected_source_host=None, expected_native_proof_host=None)
  validates nine raw assets and returns sol-transport-restoration-proof-r15.
- project_boundary(facts) is the explicit pure boundary schema projection.
- load_context(transport_directory, expected_pins) accepts three common transport
  pins or the full five, and always validates inventory/facts pins. It reads proof
  only; it is usable after Task.
- verify_current(context, native_mode='prefix', idle=True) returns proof,
  currentState, filesystem and nativeBoundary, and applies the pre-Task boundary.
- state(binding, False), verify_cohort_files(binding), hosted_files(binding),
  verify_native(db,binding,mode='prefix',idle=True) serve current COLD/native
  callers. Baseline mode compares the complete original image/table/prefix roster.
- verify_protected_cohort(binding) and verify_preserved_prefixes(db,binding) are
  the explicitly limited post-Task seams described above.

The nine bundle assets are binding, mapping, restoration, inventory, facts,
checkpointReceipt, sourceRestoration, filesystemManifest and pairedInstallation.
Each asset is {bytes,sha256,dataB64}. New documents are canonical JSON. Current
source qualification is supplied and checked separately by the caller; these
data receipts never claim that a missing CI run passed.

## Operator sequence

All source packages and the three actual Linux qualification jobs must be
complete before rendering or opening the next host. The renderer accepts only
observed operator commit/manifest/run/job identities. It emits a workflow file
without dispatching it. Its source preflight checks seven complete packages plus
all three actual successful Linux jobs. The finite workflow and watcher timing
values remain unchanged.

Prepare a binding using prepare_binding_r15.py with the actual host JSON, exact
historical binding, inventory and facts. Global arguments to driver_r15.py are:

    --source-directory ROOT/operator/transport-r15
    --source-manifest-sha256 ACTUAL_RESTORER_MANIFEST
    --legacy-source-directory ROOT/operator/restore-primitives-r13

Before upload-ready, install these private sources at operator/transport-r15:

- binding.json (new current binding)
- database-inventory.json (924bad source raw)
- native-boundary-facts.json (5155be source raw)
- source-checkpoint-receipt.json (8bf9ea source raw)
- source-checkpoint-restoration.json (d327 stdout, 437 bytes / 679929)

The incoming directory contains base.zip, supplement.zip, overlay.private.zip,
orchestra.sqlite, authoring.sqlite3 and the original recipient.agepub (0400).
The current driver authenticates every archive and whole pair and resolves all
filesystem conflicts before its exclusive attempt marker. A failed attempt is
preserved; it is not silently retried.

The host calls restore with the explicit binding hash and actual Bun path,
captures the baseline, obtains the first fresh custody ACK, and waits for the
new R15 COLD gate. Current credential initialization starts from nine redacted
placeholders and receives a new proof; the old encrypted key is absent from the
checkpoint and is not exported.

To verify that gate, upload the prepared COLD verification packet as
operator/transport-r15/credential-gate-packet.json and its exact digest as
credential-gate-packet.sha256 before the gate appears. The template passes this
packet to the qualified current COLD verify-gate entry. It never invokes the old
COLD main. Serve explicitly receives ORCHESTRA_CONFIG_DIR=ROOT/config/orchestra
and ORCHESTRA_CREDENTIAL_KEY_FILE=ROOT/data/orchestra/credential.key, with
DBUS_SESSION_BUS_ADDRESS unset, matching the current COLD file-key boundary.
The review CI job marker is read from ROOT/operator/actions-job-id, which the
restorer writes only after its complete source proof; the separate transport job
marker remains the actual observed pre-install input.

export-bundle --output NEW_PRIVATE_FILE emits the current nine-asset proof bundle
for COLD and the new native round. It reads retained raw files, preserves all
origins, and submits no native input. The native component, current Handoff and
later Tail remain separate authority boundaries.

## Qualification limits

The new suite covers explicit source/host and full-roster bindings, byte hashes,
native prefix retention and dispatch scope, readonly index mutations, mode/link
refusal, filesystem collision refusal, immutable qualified dependency globals,
one-shot restoration and the finite three-job host template. The COLD job adds a
real composed test of project_boundary with the unchanged frozen snapshot/native
verifier. The native job composes the actual contract APIs. A synthetic PASS does
not claim a new host, provider credential, plan, C6, VALID, review, Task or product
publication.
