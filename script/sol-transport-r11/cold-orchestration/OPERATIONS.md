# Automatic cold phase handoff for the next actual host

This source package contains a local orchestration driver. It has not been run against a host. Root remains the sole actual operator. It calls only the existing reviewed cold staging, owner transport and custody launcher scripts. It never dispatches a workflow, enters credentials, changes native permissions, submits a Session input, or starts the runtime directly.

## Exact sequence

The driver performs one attempt per phase:

1. Attach the actual route artifact using cold staging r2. The existing helper verifies the live run/job/artifact/source metadata and exact public route files.
2. Stage public inputs.
3. Stage the original binding with the owner transport.
4. Install the composed reconstruction once using the owner transport.
5. Upload the original paired checkpoint.
6. Verify the cold filesystem and create upload-complete with the existing complete phase.
7. Wait only for the existing restore-verified and raw bootstrap-proof markers using read-only SSH. The probe also checks actual host identity and exact binding/helper hashes, and refuses runtime/ACK markers that would indicate another operator crossed the boundary.
8. Call owner readback once.
9. Call the custody r12 launcher immediately with the actual map and raw bootstrap hash. The launcher owns the already-reviewed baseline wait, actual baseline artifact metadata validation and single watcher launch.

No large-file hashing, manual approval, package preparation or other phase is inserted between owner readback and custody launch. The driver stops on any nonzero result, timeout, malformed response or proof mismatch. It never retries a mutating phase. The marker wait repeats only successful read-only WAITING responses, for at most 600 seconds; its SSH calls have at most 45 seconds and polling interval is 5 seconds.

A successful driver result means the watcher was launched once. Its result explicitly sets firstDurableAcknowledgmentObserved=false. Root must observe the real durable ACK and workflow gate before treating the runtime as running.

## Dependencies resolved before the first phase

The driver validates itself and all files in these existing source manifests:

| Package | Source manifest SHA-256 |
|---|---|
| Cold staging r2 | 63c88244a4c35237365f23c5eeb85d03673b01b5b752ce316bf9d463011f239f |
| Owner transport | 4ba60a0930414572cb28a85b45e81813efb130e5267a1028266fdafd74dca2b0 |
| Restore r12 | 942365fa5b2f8a9f4b4318211aa912b87354144793b42f6c85ff0aff2f82dbbd |
| Custody r12 | c6c0323988e106c5df969e5f7a702a06610dee016220258a24c932e23baabbb2 |
| Custody launcher r12 | Explicit CLI pin; reviewed source supplied separately |

It verifies the new preparation descriptor and its exact workflow/helper/vendor source files. The helper pin is 2e931071b34bb85145d1fb193827816906be5b0cb0ce0a574bab3713dabc1bd2; the binding remains fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09.

Before attachment it also verifies the composed encrypted archive and original paired ZIP, the paired proof, the stopped host comparison proof, public keys, ratified SSH helper, age executable, qualified watcher, local CLI availability, cloudflared, private-key metadata and measured custody disk space. Private key contents are not read by the preflight. The actual operators retain their own checks at use time.

The stopped host comparison proof is pinned to 7b832538aa7787f8e44a80502352fc4cb4e50edf7aed39d433517e665658858f. It records no runtime/input change and exact paired restoration/table equality for host 46860061545. The selected restoration source remains the real original V10 checkpoint, without relabeling the stopped host as its source.

## Placement and permissions

The source package belongs at:

transport-recovery-r11/integration-r12/cold-orchestration-source-r12

The prepared source directory is fixed to:

transport-recovery-r11/integration-r12

The driver reads the final source-preparation-r11.json and bound-source/rehost-binding-r11.json there. The preparation descriptor must be recreated from the actual final source bytes after the workflow's source/test roster is finalized.

The existing packages remain in their existing sibling paths under transport-recovery-r11. In particular, custody-launch-source-r12 and custody-source-r12 must be siblings. The launcher's source-manifest.json and binding must be private owner files (0600 or 0400); preflight checks those modes before attachment.

Choose a new output directory directly under integration-r12. The driver creates it exclusively, then each original operator creates its own exclusive phase directory. A prior route directory, prior custody directory, prior output directory or historical run/job is refused. Do not relaunch the driver to retry a partially completed attempt.

## Root invocation

All actual host/artifact and manifest arguments are required. There is no inferred run ID or workflow dispatch.

python3 drive-cold-host-r12.py \
  --run ACTUAL_RUN --job ACTUAL_CAMPAIGN_JOB --attempt ACTUAL_ATTEMPT \
  --workflow-source ACTUAL_WORKFLOW_COMMIT --branch sol-v10-transport \
  --route-artifact-id ACTUAL_ROUTE_ARTIFACT \
  --route-artifact-sha256 ACTUAL_ROUTE_ARCHIVE_SHA256 \
  --preparation-sha256 ACTUAL_NEW_PREPARATION_SHA256 \
  --launcher-manifest-sha256 REVIEWED_LAUNCHER_MANIFEST_SHA256 \
  --source-manifest-sha256 REVIEWED_DRIVER_MANIFEST_SHA256 \
  --output-directory ABSOLUTE_NEW_DIRECTORY_DIRECTLY_UNDER_INTEGRATION_R12

Preserve the driver's stdout/stderr outside the new operation directory if the calling shell redirects them. The driver creates private per-phase stdout/stderr files, exact argv/attempt records and outcomes under logs. A failure leaves driver-failure-r12.json plus the original operator records. A successful completion writes driver-readback-r12.json, actual map/bootstrap paths and watcher PID; it does not claim a durable ACK.

## Linux source guards

No tests have been run during authoring. After copying this package into script/sol-transport-r11/cold-orchestration, run on Linux Actions:

python3 script/sol-transport-r11/cold-orchestration/test_cold_driver_r12.py -v

The six tests use synthetic data and mocks only. They verify preflight-before-mutation ordering, the single phase sequence, exact host/source forwarding, immediate readback-to-launch handoff, stopping after uncertain install or unavailable bootstrap, bounded read-only waiting and one-time nonzero handling. They do not call SSH, GitHub, any native API or the actual operators.

The actual driver main refuses execution outside the authorized Mac. All native qualification, H3 index reading and subsequent continuation remain in their existing qualified packages.
