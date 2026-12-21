# C5 UI qualification receipt — failure

## Source and actual execution

Product source `2ce994f4ef27cf4924e67df0c6d595f580ffa749`, tree `0df08a5b9a26f0c51944487bf1465027b5e422d4`. UI snapshot `994b780f48312539087014d8cad137b6104120f6`, tree `0ce99eefe02142c46c0498a9e0ef4e1e3bf7e2d1`, branch `ci-run-linux-atlas-review-c5-ui`.

Run: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467879136 . Test job145509091917 failed in **Run tests**. Evidence upload succeeded. Cleanup job145511074383 succeeded and deleted the snapshot branch. Full executed/skipped steps and timestamps are preserved in `jobs.final.json` and `jobs-summary.json`; tests ran on Ubuntu24.04 Linux x64, not Windows/macOS.

GitHub source-to-snapshot comparison confirms one added commit and only `.ci-run.json` (blob `6566a26bef1b14a1c369aa209b86ecdb1e65fece`). Compact request bytes, checkout, selected spec/case identities, runtime and stability metadata agree. The checkout log prints the exact snapshot SHA. There was one configured/actual worker, retry0 and repeat1, using the production bundle and Chromium. The Omni nonce was recorded; no positive-control verdict line follows the failed command, so this receipt makes no Omni-pass claim.

**23 specs;57 selected and executed cases;50 passed;7 failed;0 skipped,0 flaky,0 retried;57 attempts.** Runtime259,933.833ms. Stability is `failed`, `admitted:false`. No reporter errors or unapproved case IDs are reported. This complete run is not green.

## Seven failures and proven cause

| Cases | Failure | Diagnosis |
|---|---|---|
|2 synthetic capture cases at1440 light/dark|Relation inspector never appears after Enter|The focused SVG connector is remounted when pending scroll geometry replaces path objects. In the light trace, the focus target marker disappears, path y coordinates move by-111px while lane scrollTop is111, and the URL remains object-selected without a relation.|
|4 synthetic capture cases at1024/390 light/dark|New assertion expects object=atlas-route.ts after relation selection; actual null|C4 and C5 handler intentionally set relation and clear object. The new assertion conflicts with the preserved contract. No product selection change is warranted.|
|1 Memory origin case|The complete directory code is hidden after opening only its outer disclosure|The full identity is in a separate nested disclosure. The test must open that disclosure by keyboard before asserting visibility, retaining its exact text and absence of file-opening actions.|

`failure-evidence.json` indexes all seven error contexts, retained traces and screenshots with SHA256. `relation-failure-diagnosis.json` preserves the decoded before-focus/after-focus/Enter snapshots and source-backed explanation. The original ZIP, trace archives and frozen C5 source remain unchanged. These observations supported a focal C6 repair; they do not declare that repair passed.

## Reached evidence and missing coverage

There are **153 PNG attachment entries/147 unique hashes**, copied without crop/edit and byte-verified against their original artifact members. There are51 synthetic provenance manifests:44 `COMPLETED`,7 `INCOMPLETE`. Their116 standard captures and **four initial first readings** are preserved. The expected eight first readings were not all reached: Facts390 and Query390, in both themes, were after the blocked map step.

All four first readings carry `adjustedByCapture:false` and scrollTop0. Source-first initial content at1440 and390, Memory390's resume action, and Ownership390's substantive first rule are fully within their viewports. Exact bounds, image digests and member paths are in `priority-evidence.json`.

| Priority | C5 evidence |
|---|---|
|R09 relation card names|Not qualified: all six synthetic journeys stopped before the new measurement/capture. Existing native map measurements below are a separate scenario.|
|R68 first rule at390|Passed. Rule `synthetic-fact-route-identity`, claim “A navegação preserva escopo, seleção e leitura como identidades independentes.” Bounds x92/y753.8125/w221/h75.5625; bottom829.375 in a900px viewport, scrollTop0. The original PNG confirms the full rule is visible.|
|R45 empty preparation390|Passed independent ownership-flow case. Original PNG shows zero files, no destinations, guidance to discard and no write CTA.|
|R88 positive preparation390|Passed independent ownership-write case. Original PNG shows SKILL.md/OWN-SNAPSHOT.json, their different effects and the complete “Gravar arquivos revisados” CTA inside the panel.|
|R89 unknown empty receipt|Captured in a passed independent case at1440light; no unsupported390 claim.|
|R90 reconciled empty receipt|Captured in the same passed independent recovery case at1440light.|
|Memory full reference at390×844|Independent memory-navigation case passed: keyboard opens outer+inner details, exact full path, computed font>=14px, no horizontal overflow, exact clipboard value and checkpoint continuity. This does not erase the separate Memory-origin test failure.|
|Impact editable versus recorded identity|Not reached. All six synthetic journeys stopped before those assertions.|
|English and Settings|Independent English case passed through selection/Escape/focus/persistence and unchanged authored content, with the final execute-request list exactly empty.|
|Translation|All three explicit-selection/cancellation/error-and-retry cases passed.|

The four available first-reading bottoms are source1440=560.6875, source390=564.1875, Memory390=863.03125 and Ownership390=829.375. Zero capture geometry violations or unexpected endpoints are reported among reached captures; that does not qualify missing states.

## Keyboard and existing native-map geometry

Both keyboard cases passed. In the1440×900 CSS200 variant, after “Ver próxima ação” and **before Tab**, the action bounds were x626/y777.75/w660/h76.59375 (bottom854.34375); panel body x554/y394/w804/h502 (bottom896), scrollTop819.5 with clientHeight251/scrollHeight1213. Group/action hit tests both returned true. The group was taller than the visible body but its CTA was entirely visible, and focus/Tab/Escape return assertions completed. The390 keyboard sequence also completed. `keyboard-geometry.json` preserves the full records. These are CSS magnification/keyboard observations, not native browser zoom or screen-reader validation.

The native-corpus capture case passed, including four1440/1024 light/dark variants, map/list continuity and source identity journeys. At1024 both themes kept external consumer y234.296875→379.671875, selected local y758.390625→878.765625 and inspector close y210→238 visible, with main bottom880, scrollTop380 and independently scrollable sticky boundary. All four measurements are in `map-geometry.json`.

The native manifest describes an eleven-source derived corpus, `productionStore:false`, snapshot-matching source/tree,12 standard captures,2 panel captures,4 map/list layout experiments and4 source journeys, with no browser errors. Its `visualReview:PENDING` and `baseGate:PENDING` remain preserved in `native-evidence-summary.json`; this monitor does not convert those fields into a new acceptance gate or override independent judgments.

## Artifact integrity

- Artifact15910695748, `playwright-ubuntu-24.04-1`.
- ZIP `atlas-review-c5-ui-47467879136.zip`,148,103,287 bytes.
- GitHub/upload/local SHA256 all equal `6f71cdd9efda05e379d59b99e11a4521e51f904398bced18667c82fe50b83894`.
-673 members;154,250,281 uncompressed bytes; duplicate/traversal/absolute paths and symlink/special file types checked before extraction.
-`zip-verification.json`, `screen-integrity.json`, `screens/index.json` and `log-integrity.json` retain verification details. Original source/capture names and artifact members are indexed, including failure PNGs.

All logs, selection/runtime/stability data, the complete ZIP/extraction, PNGs, error contexts and traces are retained. The active-run BlobNotFound log response was transient and is preserved separately as not a test failure. The run's final failed status comes from completed jobs and actual Playwright results.

## Limits

No product/test/build/typecheck/browser replay was executed locally and no remote mutation was made by this qualification task. Artifact files were treated as data only. C3/C5 frozen materials remain intact. Five-profile static review is distinct from automated UI results, and this receipt makes no individual T1/T2 agent success or task-time claim. The full C5 UI lane failed; positive partial observations are preserved to support diagnosis and subsequent qualification.
