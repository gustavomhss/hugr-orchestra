# Owner transport r11

This source adapts the qualified revision-02 owner-transport-v10.py. It performs transport and copies controller receipts only. It does not issue a native prompt, approve a plan, create an arm, alter native events or run a provider.

The actual source host remains 46811122274 / 143221740085 / attempt 1. The destination is a new actual Linux Actions tuple on branch sol-v10-transport, bound to its exact workflow commit. Runtime helper operator/sol-native-transport-recovery-r11.py and its exact qualified vendor must already have been installed by the reviewed workflow.

## Supported order

1. Root acquires and verifies the actual new route artifact and prepares the existing ratified SSH route.
2. The cold staging adapter writes only recipient.agepub, hosted-review-public-key and the actual actions-job-id marker.
3. Run owner transport phase stage with the exact public r11 binding.
4. Run owner transport phase install with the encrypted composed archive. The original historical cohort alone is not accepted.
5. The cold staging adapter uploads the exact final two-database checkpoint ZIP and verifies both members.
6. The cold staging adapter writes upload-complete last. The workflow owns database extraction, configuration copy, bootstrap verification and accepted baseline custody.
7. Run owner transport phase readback to copy the controller's immutable pre-runtime proof and derive the current transport map. This phase reads the bootstrap file; it does not query live native state.
8. Start the separately reviewed custody/credential/continuation sequence under the actual fresh host mapping.

CLI:

    python3 owner-transport-r11.py \
      --phase stage|install|readback \
      --run ACTUAL_RUN --job ACTUAL_JOB --attempt ACTUAL_ATTEMPT \
      --workflow-source ACTUAL_COMMIT --branch sol-v10-transport \
      --binding /absolute/path/rehost-binding-r11.json \
      --binding-sha256 EXACT_BINDING_SHA \
      --helper-sha256 EXACT_REVIEWED_HELPER_SHA \
      --output-directory NEW_ABSOLUTE_DIRECTORY_UNDER_RECOVERY_ROOT

Install additionally requires:

    --installation-cipher /absolute/path/approved-v10-reconstruction.zip.age

The ciphertext's identity is checked against binding.installationArchive.cipherSHA256 / cipherBytes, not binding.cohort. The age binary and existing identity path are unchanged. Decryption streams directly into the remote helper; the helper validates the full plaintext archive before any filesystem installation. No named plaintext archive is created by this owner transport.

The original ratified SSH helper remains R.parent/sol-ratified-ssh. It takes the actual run ID and resolves the already established route. This package does not alter that helper or invent a route, credential or server password.

## Outputs

Every phase creates a fresh exclusive operation directory and durable operation-attempt.json. Existing directories and uncertain outcomes must be reconciled, not blindly repeated.

- Stage: binding-stage-readback-r11.json and private raw transport stdout.
- Install: private-state-restoration-readback-r11.json and private raw transport stdout.
- Readback: bootstrap-controller-readback-r11.json, transport-map-r11.json, current-state-restoration-readback-r11.json.

The bootstrap-controller-readback file is exactly the returned bytes from operator/current-state-restoration-bootstrap-r11.json, including its original serialization. The map is schema sol-transport-recovery-map-r11 and records bootstrapControllerReadbackSHA256, bindingSHA256 and helperSHA256, plus the qualified vendor hash.

The separate final restoration readback adds transportMapSHA256 and bootstrapControllerReadbackSHA256 to the parsed verified bootstrap facts. It never overwrites the raw bootstrap or changes historical source tuples. This avoids a map/receipt hash cycle and supplies the unchanged custody and credential guards.

Both ciphertext and source-map facts distinguish the final V10 database checkpoint from the historical V9 filesystem base and the verified byte-recovery supplement. Negative full-filesystem/final-index capture claims remain false.

## Existing cold-staging route

The closest source is:

    P9/cold-host-staging-v10-revision-01/

Its attach-cold-host-v10.py, cold_stage_common_v10.py, stage-cold-inputs-v10.py and cold-stage-remote-v10.py implement the bounded public/checkpoint/complete route. They must be adapted for r11 before use, because they pin old branch names, helper paths, binding/private receipt schemas and old cohort readback keys.

The two original public files are in P9/public-bootstrap-inputs-v10:

- recipient.agepub: 63 bytes, SHA256 647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b
- hosted-review-public-key: 60 bytes, SHA256 79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a

The third is the actual job ID plus LF. Do not copy the old job marker.

The r11 bootstrap helper's verify_cohort_files result uses historicalManifestSHA256, historicalEntriesVerified, supplementManifestSHA256 and supplementEntriesVerified. A staging adapter must preserve that explicit attribution rather than assume the older manifestSHA256 / entriesVerified keys.

The paired checkpoint binding contains pairedFiles and is already the verified final V10 transport. The complete marker remains the last cold staging write. No runtime listener, native database, global configuration or upload-complete marker may exist during public staging.

## Independent builder review

The root archive builder build_uva123_archive_r11.py was reviewed without executing it. Its corrected copy.copy(ZipInfo) avoids mutating the original archive's member offsets. It verifies all original and supplement byte counts and hashes, preserves the original manifest, encrypts the composed archive, then decrypts and rechecks its complete member roster and contents. Private sources and outputs have explicit scope and exclusive creation; no key bytes are printed.

The root prepare_uva123_binding_r11.py was also reviewed without executing it. It ties the final paired source proof to the reconstructed archive, preserves the V9 filesystem provenance separately, normalizes the three final Session anchors without rewriting their data, retains twelve native event pins, and invokes only the reviewed pure binding and supplement validators. Its imported helper does not run main. The original historical binding already contains cohort.sourceHost = V9, so that copied field is supported.

No material blocker was found in those sources. This review is not a Linux execution result. Root remains responsible for actual source validation and operational dispatch.
