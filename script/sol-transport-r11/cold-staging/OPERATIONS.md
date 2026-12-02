# Cold staging for approved V10 transport recovery (r11)

This package only prepares owner-controlled attachment and cold filesystem staging. It creates no Session input, plan, approval, grant, credential value or runtime process. Root is the sole operator. The approved V10 native records remain in the exact final paired checkpoint.

## Source and proof boundaries

The reviewed source derives from `tutubom-recovery-v9-20261201/cold-host-staging-v10-revision-01`. Original files are retained byte-for-byte in `source-v10/`; their historical V9/V10 names and source attribution are unchanged. The public recipient and hosted review verification key remain the exact previously preserved public bytes. The third public file, `actions-job-id`, is generated from the new actual campaign job ID.

The new execution branch is `sol-v10-transport`. A distinct actual run, job, attempt and workflow commit are mandatory. Attachment validates active Linux campaign metadata, the route artifact digest and its exact seven files, and all three source files at the actual workflow commit:

- `.github/workflows/sol-native-resume.yml`
- `script/sol-native-transport-recovery-r11.py`
- `script/sol-native-rehost-v10-qualified.py`

The installation proof must bind the historical cohort, the V10 supplement and the composed installation archive separately. The complete phase consumes the exact four-field return from `verify_cohort_files`: historicalManifestSHA256, historicalEntriesVerified, supplementManifestSHA256, supplementEntriesVerified. It verifies 218 historical members and 34 supplement members. No complete final-host filesystem capture or final-host raw index identity is claimed.

The native source is final artifact 15589455373 from run 46811122274/job 143221740085/attempt 1, checkpoint 8a91c4c0c4984ef091f68817d5600e35. The exact paired restoration receipt SHA-256 is `4bc97097b36e10c97ea165a442f4d11b3dbaf17ef6a2bb58ebffcb539700b476`. The owner checks its actual bytes, artifact/cipher/paired ZIP pins, all nine sealed credential identities, three native event prefixes and retained approval/grant evidence. These are source facts, not facts attributed to the new host.

## Prepared descriptor

The operator supplies `--prepared-directory` pointing to `transport-recovery-r11/integration`. Before publishing the launch commit, create immutable `source-preparation-r11.json` there:

```json
{
  "schema": "sol-cold-staging-preparation-r11",
  "preparedAtUTC": "ACTUAL UTC TIMESTAMP",
  "futureExecutionHost": null,
  "workflowDispatched": false,
  "bindingRelativePath": "bound-source/rehost-binding-r11.json",
  "bindingSHA256": "ACTUAL BINDING SHA-256",
  "files": [
    {"path": "repository/.github/workflows/sol-native-resume.yml", "bytes": 1, "sha256": "ACTUAL SHA-256"},
    {"path": "repository/script/sol-native-transport-recovery-r11.py", "bytes": 1, "sha256": "ACTUAL SHA-256"},
    {"path": "repository/script/sol-native-rehost-v10-qualified.py", "bytes": 1, "sha256": "ACTUAL SHA-256"}
  ]
}
```

Replace the illustrative lengths and digest strings with actual file measurements. Exactly these three paths are required. Preparation fields describe the moment of source preparation; they are not a post-launch runtime assertion. The prepared directory must remain unchanged after the descriptor is bound.

## Source qualification

No tests were executed while preparing this package. Root must run the synthetic suite in Linux GitHub Actions before campaign access:

```sh
python3 script/sol-transport-r11/cold-staging/test-cold-staging-r11.py -v
```

Revision 2 corrects the remote branch literal to the already agreed `sol-v10-transport` and adds explicit branch assertions in owner/public/complete fixtures. Revision 1 remains untouched as review evidence.

The test entry point refuses execution outside Linux Actions. Its 21 cases use synthetic temporary files and mocks. They exercise actual guard functions, mock public/complete remote phases, enforce final-marker ordering, and reject source relabeling, incomplete filesystem verification, changed uploaded database members, wrong approval/grant prefixes and a different final receipt. They create no remote connection or native input.

## Operator arguments and phase order

All invocations require actual values; there are no predicted run IDs or fallbacks. Every operation needs a new exclusive output directory. Use `--package-manifest-sha256` with the SHA-256 of this package's `source-manifest.json`.

Attachment:

```sh
python3 attach-cold-host-r11.py \
  --run RUN --job JOB --attempt ATTEMPT --workflow-source WORKFLOW_COMMIT \
  --route-artifact-id ARTIFACT_ID --route-artifact-sha256 ROUTE_SHA256 \
  --package-manifest-sha256 PACKAGE_SHA256 \
  --prepared-directory INTEGRATION --preparation-sha256 PREPARATION_SHA256 \
  --output-directory FRESH_ATTACH_DIRECTORY
```

The resulting `attachment-readback-r11.json` binds the route. Subsequent stages share these arguments:

```sh
python3 stage-cold-inputs-r11.py PHASE \
  --run RUN --job JOB --attempt ATTEMPT --workflow-source WORKFLOW_COMMIT \
  --route-artifact-id ARTIFACT_ID --route-artifact-sha256 ROUTE_SHA256 \
  --package-manifest-sha256 PACKAGE_SHA256 \
  --attachment-readback ATTACH_READBACK --attachment-sha256 ATTACH_SHA256 \
  --prepared-directory INTEGRATION --preparation-sha256 PREPARATION_SHA256 \
  --output-directory FRESH_PHASE_DIRECTORY
```

1. Run `attach-cold-host-r11.py` after the actual campaign is active and route artifact exists. This uses read-only GitHub metadata/source retrieval and creates the exclusive local route directory; it does not use SSH.
2. Run stage `public`. It writes only the two preserved public keys, the actual job ID and cold staging receipts.
3. Run the separately reviewed `owner-transport-r11.py --phase stage`, then `--phase install --installation-cipher COMPOSED_CIPHER`. Do not use the historical cohort cipher as the installation archive. Preserve the actual private install receipt and its SHA-256.
4. Run stage `checkpoint`, adding the four flags below. The owner streams the already verified paired ZIP through stdin. The remote bounds the upload, hashes both exact database members and installs only `checkpoint.zip`; it does not extract databases.
5. Run stage `complete` with the same four proof flags and another fresh output directory. It rechecks the private installation, complete reconstructed filesystem, all public input bytes, upload receipt and exact paired ZIP. It writes an inputs-ready receipt, then writes `operator/upload-complete` as the last cold-host operation.
6. The workflow controller owns the paired DB restoration, verification and idle runtime startup. Root then uses the separate owner transport `readback` phase to preserve raw bootstrap bytes and derive the current map.

Required proof flags for checkpoint and complete:

```sh
--private-install-readback PRIVATE_INSTALL_READBACK \
--private-install-sha256 PRIVATE_INSTALL_SHA256 \
--paired-readback FINAL_PAIRED_READBACK \
--paired-readback-sha256 4bc97097b36e10c97ea165a442f4d11b3dbaf17ef6a2bb58ebffcb539700b476
```

The existing ratified SSH helper must retain SHA-256 `6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2`. The package never rewrites it. ZIP data is never placed in argv. Raw SSH stdout and failure stderr are retained privately. Any timeout, partial upload, uncertain output or existing destination requires reconciliation; no phase overwrites or automatically retries.

The remote stages refuse an existing runtime listener, native database, runtime marker, effective global config or upload-complete marker. Credentials, fresh custody ACKs and native continuation are separate later operations controlled by root.
