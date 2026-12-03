# R14 handoff invocation recipe

All commands below are an operator recipe. This file has not executed them. Replace symbolic paths, hashes, IDs and heads only with acquired actual evidence; none is a future receipt.

Global CLI options precede the subcommand:

```text
python3 HANDOFF_SOURCE/handoff_r14.py
  --source-dir HANDOFF_SOURCE
  --source-manifest-sha256 ACTUAL_HANDOFF_MANIFEST_SHA256
  --cold-source-dir QUALIFIED_COLD_SOURCE
  SUBCOMMAND ...
```

1. Acquire the actual qualified R6 source qualification and the actual R6 export-authority.json after its independent Standard review. Acquire exact raw attempts from native-c2-round-r14/{plan,validation,review}/attempt.json. The plan attempt belongs to0cff, the sole validation attempt belongs tod6, and the review attempt belongs to348a. The export retains the separate original R5 validation-envelope bundle, its qualification and observer failure. Preserve all bytes and hashes, including large integers.

2. Build the pure authority bundle:

```text
prepare-authority
  --authority EXPORT_PATH --authority-sha256 EXPORT_SHA256
  --plan-attempt PLAN_ATTEMPT_PATH --plan-attempt-sha256 PLAN_ATTEMPT_SHA256
  --validation-attempt VALIDATION_ATTEMPT_PATH --validation-attempt-sha256 VALIDATION_ATTEMPT_SHA256
  --review-attempt REVIEW_ATTEMPT_PATH --review-attempt-sha256 REVIEW_ATTEMPT_SHA256
  --qualification-dir ACTUAL_R6_ACQUISITION_SOURCE_DIRECTORY
  --qualification-job-id ACTUAL_R6_JOB_ID
  --out EXCLUSIVE_BUNDLE_DIRECTORY
```

The qualification directory contains run.json, jobs.json and artifact/{source-roster.json,run-metadata.json,test-results.json,tests.log}. Output is r14-authority-bundle.json. No operation may proceed unless the reconstructed result is an actual fresh Standard APPROVE.

3. Prepare the matching presentation using the actual terminal sequence in that authority:

```text
prepare-presentation
  --authority-bundle BUNDLE_PATH --authority-bundle-sha256 BUNDLE_SHA256
  --context-dir FOUR_TRANSPORT_CONTEXT_FILES
  --expected-seq ACTUAL_REVIEW_TERMINAL_SEQUENCE
  --out CURRENT_NATIVE_SOURCE_DIRECTORY
```

The context contains binding.json, map.json, restoration-readback.json and cold-bootstrap-complete-r13.json. Output is prepared-presentation-r14.json plus deterministic current source copies.

4. Build presentation-inspect packet with `packet --phase presentation-inspect --preparation PATH --preparation-sha256 SHA --out NEW_DIRECTORY`. Run only on the actual qualified Linux installation through the established custody/transport route, passing exact packet bytes on stdin and --packet-sha256. For presentation-apply, additionally bind the actual successful inspection with --inspection PATH --inspection-sha256 SHA. Apply is one shot. Observe with presentation-verify and the actual observed parent head; no uncertain admission is retried.

5. Capture the completed presentation with capture-presentation, the same --authority-bundle and --context-dir, exact --response PATH/--response-sha256 and --out CURRENT_NATIVE_SOURCE_DIRECTORY. This preserves native-presentation.json, presentation-handoff-readback.json and presentation-rendered.txt only after the matching terminal native handoff is verified.

6. Prepare the already delegated normal first reply:

```text
prepare-owner
  --authority-bundle BUNDLE_PATH --authority-bundle-sha256 BUNDLE_SHA256
  --context-dir FOUR_TRANSPORT_CONTEXT_FILES
  --native-dir CURRENT_NATIVE_SOURCE_DIRECTORY
  --owner-scope EXACT_HISTORICAL_OWNER_AUTHORIZATION
  --expected-seq ACTUAL_PRESENTATION_TERMINAL_SEQUENCE
  --out EXCLUSIVE_OWNER_DIRECTORY
```

Output is prepared-reply.json. Use owner-inspect then owner-apply packets, binding the exact actual successful inspection. The qualified original owner instructions submit normal aprovo only after the corresponding presentation; native approval/grant/arm/Task controls remain authoritative.

7. Observe dispatch with dispatch-observe and the actual head. Only if the qualified observation proves the same unused grant and absent first Task may prepare-fallback create the separately inspected fallback request. Existing attempts or an actual Task forbid another admission.

8. Observe H3 with held-observe, the exact owner preparation, actual head and --first-dispatch PATH/--first-dispatch-sha256 SHA. Transfer exact owner/bundle, first dispatch and H3 raw bytes/hashes to the separately qualified Tail. H3 alone never supplies a C2 PASS, C publication, native code verdict, landing or Atlas receipt.

The canonical live source is operator/handoff-source-r14-r5; the operational namespace is operator/native-c2-handoff-r14. Run mode refuses another installation. Keep stdin/output acquisition limits compatible with the bounded128MiB private evidence packets, and preserve Python integer precision.
