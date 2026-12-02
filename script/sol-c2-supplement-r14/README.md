# C2 supplemental oracle and pre-C predicate — R14

This is new operator source. It preserves the original product files, four original tests, frozen N, diagnostic e599, and execution intent d3cffe. The actual plan review returned FIX_FIRST; this package does not replace that result or resolve the separate C4 runtime finding.

## What the oracle measures

The oracle loads exact supplied error.ts bytes and the actual adjacent record.ts helper through exclusive readonly copies. For each case, it creates a null-prototype record with enumerable code E_BAD and a non-enumerable throwing message getter. One case uses the top-level message; the other uses data.message.

First, errorFormat must return exactly the E_BAD JSON without calling the getter or coercion hook. Then errorMessage must propagate the very same sentinel object, with one getter access and zero String/coercion calls. Returning the formatted JSON is a failure.

The three qualification subjects are separately retained:

| Subject | Provenance | Required supplemental result |
| --- | --- | --- |
| baseline | Exact error.ts and record.ts from CASE commit 3c199f8ba92a808da542b387ef869dacf73cf9a2 | PASS, both outside-String sentinels propagate |
| narrow | Illustrative one-anchor catch around the single generic String(error); all other bytes unchanged | PASS, both sentinels propagate |
| broad | Exact whole-errorMessage try/catch returning errorFormat(error); all other functions unchanged | FAIL, both sentinels are swallowed and exact JSON returns |

The narrow file is a qualification fixture, not a prepared product edit or a new worker instruction. The broad negative must fail for the specific swallowed-sentinel facts; a load error, sandbox error, timeout or arbitrary nonzero exit cannot qualify it.

## Real qualification, separate from historical B/N/C

The workflow uses hosted Ubuntu 24.04 and Bun 1.3.14, with the existing repository's pinned setup-bun action and Linux x64 baseline URL. It installs bubblewrap and runs the real Python unittest suite.

There are twelve actual unittest methods: three call Bun against the three source fixtures; nine test the additional pre-publication data predicate with explicitly synthetic native/API data. Each real Bun fixture call executes the two semantic cases. The seven ordinary gate cases plus the two qualification-integrity cases never create native events or claim a real held candidate.

The suite runs through unittest.TextTestRunner and records actual individual outcomes. It produces source-manifest.json, source-roster.json, qualification-context.json, run-metadata.json, test-results.json, test-outcomes.json, tests.log, and the separate semantic qualification-results.json. Each baseline/narrow/broad subdirectory retains its actual attempt, raw stdout/stderr, exact source copies and observed two-case facts.

The original four tests, frozen five-case N, diagnostic and intent are checked for byte/hash parity. They are not run by this supplemental qualification. A new source-qualification PASS is not a historical B/N rerun, a live candidate C result, an owner decision, a native grant, or a statement that C4 is closed.

## Source and input preservation

The source manifest pins every member. The driver also verifies the original source/helper/test Git blob IDs and exact control SHA256/byte counts. No original file is chmodded or rewritten.

For executable probes, the driver creates one new private directory and independent O_EXCL 0400 error.ts/record.ts copies. Bun executes in bubblewrap with the filesystem root readonly and with an isolated network namespace and no inherited credential environment. Oracle and both copies have separate explicit readonly bind mounts. Inside the same sandbox, the oracle reads /proc/self/mountinfo and requires one exact canonical mount entry per file, with the effective mount option ro and without rw. Only after that proof may opening the file for writing be refused by EROFS or EACCES; EACCES alone is insufficient. The observation records each path, mount ID, effective mount options and actual errno. No bytes are written by this check. Input and source paths stay readonly; the isolated /dev/shm provides disposable temporary space. The driver compares all original source/hash/mode/device/inode/uid/gid/link-count/size/mtime/ctime metadata before and after. Atime is excluded because reads may update it. Attempt records and failures are retained; there is no automatic retry.

## Acquiring the exact qualification

After the root operator publishes this source and the actual Linux workflow succeeds, the root acquires the source commit, workflow run/job API records, artifact metadata and exact artifact ZIP. The existing qualified source verifier must still check the real Git source, artifact roster, context, unittest report/outcomes and log.

qualification_r14.py is a data-only builder. It accepts those already acquired files, validates the source manifest, and writes a new exclusive sol-c2-source-qualification-r14 descriptor. The descriptor retains raw base64/byte/SHA references for source manifest, API run/job/artifact, context, roster, semantic results and the parent acquisition readback. It also retains the actual ZIP bytes.

qualification_r14.validate(value, expected_manifest_sha, *, decode=json.loads) is pure: it decodes bytes, checks hashes and JSON, reads the in-memory ZIP, and cross-checks run/job/attempt/commit/workflow/hosted Linux identity, artifact API digest, exact ZIP member bytes, source roster, actual test counts and all six observed semantic-case outcomes. The descriptor's acquisition projection is recomputed from these bytes. The older acquisition readback is retained as a raw parent reference; its mere presence is not used as proof that this qualification passed.

A builder invocation has this form; every path is an actual acquired file:

    python3 SOURCE/qualification_r14.py --source-dir SOURCE \
      --source-manifest-sha256 MANIFEST_SHA256 \
      --run ACTUAL_RUN_JSON --job ACTUAL_JOB_JSON --artifact ACTUAL_ARTIFACT_JSON \
      --context ARTIFACT/qualification-context.json --source-roster ARTIFACT/source-roster.json \
      --results ARTIFACT/qualification-results.json --acquisition-readback ACTUAL_ACQUISITION_JSON \
      --artifact-archive ACTUAL_ARTIFACT_ZIP --out NEW_QUALIFICATION_DESCRIPTOR_JSON

The new native review authority must bind both the frozen source manifest and this actual descriptor. No run, job, commit, artifact or candidate identity is preallocated here.

## Probing the later actual held candidate

Only after a new plan APPROVE and the existing owner/native authorization flow produces a real challenged H3 hold may the operator prepare C. The unchanged qualified e599 diagnostic must first pass on the actual held-tree attestation checkout. Existing native/attestation/custody checks remain mandatory.

The candidate-probe command consumes exact original H3 and diagnostic-attestation readbacks, plus the installed e599 script and the acquired C2 source-qualification descriptor. It requires SHA256 pins for all four files.

    python3 SOURCE/c2_supplement_r14.py --source-dir SOURCE \
      --source-manifest-sha256 MANIFEST_SHA256 candidate-probe \
      --held-file ACTUAL_H3_JSON --held-sha256 ACTUAL_H3_SHA256 \
      --attestation-file ACTUAL_ATTESTATION_JSON --attestation-sha256 ACTUAL_ATTESTATION_SHA256 \
      --diagnostic-file /home/runner/work/_temp/sol-native-recovery/runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh \
      --diagnostic-sha256 e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a \
      --qualification-readback-file ACTUAL_C2_QUALIFICATION_JSON \
      --qualification-readback-sha256 ACTUAL_C2_QUALIFICATION_SHA256 \
      --out /home/runner/work/_temp/sol-native-recovery/operator/c2-supplement-candidate-r14-UNIQUE_ACTUAL_LABEL

The output name must be a new direct child of the operator directory with the c2-supplement-candidate-r14- prefix. Output inside CASE, the diagnostic checkout, an old operator cohort or an existing attempt is refused.

The candidate probe checks the actual attestation commit, parent and resultTree, clean checkout, raw source/helper/frozen-N SHA256 and Git blobs, and before/after index and source metadata. It binds H3's original logical Task, execution session, six input fields, native authorization, work-card/plan/context/VALID/APPROVE, hold/challenge and completed original reply. The worker prompt must be exactly 23842 UTF8 bytes with SHA d3cffe; sha256(backend + NUL + prompt + NUL) must equal ac88. The workflow's original six parameters and the new actual planRevisionID must match.

The receipt candidate-supplement-readback.json has schema sol-c2-supplement-candidate-r14. Its outcome must be PASS with both exact sentinel identities, zero coercion and unchanged originals. A FAIL is retained and blocks C.

## Required gate immediately before C publication

The new reviewed and qualified operator integration must call:

    candidate_gate_r14.require_before_publication(
        receipt, original_held_raw, current_held_raw, attestation_raw,
        source_manifest_sha, qualification_readback_raw, decode=STRICT_JSON_DECODER
    )

The final argument is the exact descriptor bytes, not only its SHA. Call this predicate inside the existing C custody after fresh qualified H3 and attestation revalidation, immediately before signing/publishing C. The gate compares the current boundary to the tested original Task/tree, authentic raw references, actual qualification contents and exact source/copy hashes.

This function adds a required predicate. It does not acquire native authority, perform fresh native/database reads itself, replace the existing H3/attestation/custody guards, sign or publish C, change an arm, or continue a Task. The retained old Tail publisher is unchanged and does not call the new predicate automatically. Until the new qualified integration enforces this call at the publication boundary, C is blocked under the new review constraint.

The complete machine-readable contract is before-c-publication-contract.json.

## Source revision R2 and preserved failed qualification

The first actual Linux qualification (run 46978277148, job 143811847514, attempt 1, source commit 8f5f263277bb1ce0556aee5e6c995f2d00cce530) completed with nine data-gate tests passing and three executable-oracle errors before semantic execution. All three stopped at the EROFS-only readonly assertion. Its artifact remains preserved: ID 15656594721, 19065 bytes, SHA256 83582cb5a2cd8e5612f161e2fec4e383752a8555f689e9a7e82398cc5ea32278. That failure does not establish the exact denied-open errno. R2 preserves file modes0400 and verifies exact readonly kernel mount entries before accepting EROFS or EACCES; the next actual Linux run must record the errno and establish the complete qualification independently. The failed source or run is not relabeled as passing.
