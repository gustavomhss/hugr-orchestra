# Cold-host attachment and input staging v10 — SOURCE ONLY

These helpers do not dispatch a workflow or start a runtime/provider. No future
run/job/artifact identifiers are populated. Every future invocation requires
actual IDs, exact source/readback hashes, and new exclusive output directories.
The existing trusted sol-ratified-ssh helper is reused with its strict known_hosts
policy. No key, account, tunnel binary, runtime/model or access rule is replaced.

## Mandatory Linux source validation

Copy the package to a new temporary directory on the existing Actions host:

    GITHUB_ACTIONS=true GITHUB_RUN_ID=46773168140 python3 \
      /ACTUAL/SOURCE/validate-cold-staging-on-actions-v10.py \
      --manifest-sha256 ACTUAL_PACKAGE_MANIFEST_SHA256 \
      --output-directory /ACTUAL/NEW/VALIDATION/DIRECTORY

The tests use synthetic API/route fixtures and temporary files only. No gh,
SSH, native API/DB, provider or credential is used. No tests run on the Mac.

## 1. Bind the actual new route artifact

attach-cold-host-v10.py requires:
--run, --job, --attempt, --workflow-source, --route-artifact-id,
--route-artifact-sha256, --package-manifest-sha256, --prepared-directory,
--preparation-sha256 and --output-directory.

The prepared directory is the real output of prepare-rehost-v10.py from the
accepted current-state paired/cohort evidence. preparation-sha256 is the exact
source-preparation-v10.json SHA256.

The helper reads actual GitHub run/job/artifact API metadata, requires the active
campaign on the intended Linux host and exact workflow commit/branch, verifies
the workflow and bootstrap helper bytes in that commit against prepared source,
downloads the exact route artifact and checks its digest. The artifact must
contain exactly seven bounded public files with the original runtime/case/path
pins, runner account and one host-specific ssh-ed25519 known_hosts line.

It creates only a new host-RUN directory under the existing
/tmp/sol-native-reopen location. It preserves the existing macOS /tmp physical
alias. Every route file is exclusive. It emits attachment-readback-v10.json.
This phase does not run SSH.

## 2. Stage only the actual job marker and public keys

stage-cold-inputs-v10.py public takes the same run/job/attempt/workflow/artifact
arguments plus --attachment-readback and --attachment-sha256, the prepared source
directory/hash, package manifest hash and a new output directory.

It checks every bound route file, then uses the trusted SSH helper. The remote
source checks operator/execution-source.json, installed helper SHA, qualified
runtime HEAD/tree, clean cold case and absence of DB/runtime/listener/global config/
upload-complete. It writes exclusively:
- operator/actions-job-id;
- operator/recipient.agepub (63 bytes, SHA256
  647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b);
- operator/hosted-review-public-key (60 bytes, SHA256
  79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a).

Those public bytes are read from P9/public-bootstrap-inputs-v10 and match the
actual preserved old-host public inputs. No private key is read. The effective
runtime configuration is supplied later by the private cohort, never by this
public stage.

## 3. Use the separately reviewed private-state transport

Invoke revision-02/owner-transport-v10.py --phase stage and then --phase install
with the actual new host, prepared binding/helper hashes and original encrypted
filesystem cohort. Its exclusive install proof must report the exact current
case/index/refs/overlays, both arms, failed candidate and no precreated DB/runtime.

The existing private install timeout is300 seconds. The measured complete source
capture took129.8 seconds for about809MB, so no additional timeout extension is
made here. The workflow waits20 minutes for upload-complete. Preserve any partial
attempt and reconcile; no helper automatically retries or overwrites.

## 4. Stage and verify the exact paired database ZIP

Run stage-cold-inputs-v10.py checkpoint with the common actual attachment/source
arguments and:
--private-install-readback /ACTUAL/private-state-restoration-readback-v10.json
--private-install-sha256 ACTUAL_SHA256
--paired-readback /ACTUAL/paired-transport-readback.json
--paired-readback-sha256 ACTUAL_SHA256

The original private install proof is checked locally and remotely by exact raw
hash. Remote case/cohort preservation is checked again. The exact private ZIP
travels only through SSH stdin; it never appears in arguments/logs. The receiver
writes a new partial file, bounds the byte count to the actual paired ZIP size,
verifies the ZIP hash and both database members against qualified pairedFiles,
then links it exclusively to ROOT/checkpoint.zip. Any preexisting or partial file
causes refusal and remains available for reconciliation.

No database is extracted or opened by these staging helpers. The workflow's
bound controller owns that subsequent action.

## 5. Write upload-complete LAST

Run stage-cold-inputs-v10.py complete with the same actual arguments and another
new output directory. It requires the real remote private installation proof,
real paired upload receipt, unchanged uploaded ZIP, original public inputs,
the exact current case state and every preserved cohort file. It refuses an
already-started runtime, DB, global config or prior upload-complete marker.

It writes a readiness proof first. Its LAST cold-host filesystem mutation is the
exclusive operator/upload-complete marker. The returned local receipt confirms
that marker was created; the controller may immediately begin its own restore.
The readiness evidence describes the state observed before the marker, not a
claim that the DB remains absent afterward.

There is no provider connection, native prompt, credential update, plan approval,
native event creation, replay or SQL mutation in these helpers.

## Remaining bootstrap sequence

After the marker, the controller verifies paired DB redactions and exact current
history, emits current-state-restoration-bootstrap-v10.json, and creates a NEW
baseline checkpoint artifact. Use owner-transport-v10.py --phase readback to
produce transport-map-v10.json and its restoration readback. Launch the separately
reviewed v10 watcher against those actual bindings; its first durable ACK permits
normal idle runtime startup. Source checkpoint provenance remains distinct from
this new baseline artifact.

Then perform supported same-ID credential rehydration, explicit case baseline
cleanup, required permission/documentary stages and the fresh reviewed plan in
their separately recorded order. No stage receipt here is native qualification.
