# C3 UI qualification receipt — success

## Source and execution identity

- Product source: `55e204e7d6107d675be3dc1f7ddd941f99bcd167`, product tree `1c81f56fc94bcd308a9d77714bdd2784857db6ab`.
- UI snapshot: `9bfe283a2253ce465d811b2f0ce30fe52c81ec86`, snapshot tree `6b083281db1672e57b363ee8e04ab0f7fd347a3c`.
- Branch: `ci-run-linux-atlas-review-c3-ui` (cleanup succeeded).
- Run: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47462555535
- Test job `145491373193`: success. Cleanup job `145494214235`: success.
- Source-to-snapshot compare confirms exactly one commit and only `.ci-run.json` added. No product or test source was changed by this CI snapshot.
- Request, checkout, selection, runtime and stability identities agree. Requested and selected spec paths match, and selected case IDs exactly equal executed case IDs.
- Linux x64; production bundle; Chromium; one configured and actual worker; repeatEach=1; retries=0.

## Actual outcome

**23 specs; 55 selected and executed cases; 55 passed; 0 failed, 0 skipped, 0 flaky, 0 retried; 55 attempts.** Runtime duration 399,018.363ms. Stability reports `clean`, `admitted:true`, with no unapproved cases.

| Previously pending area | Observed C3 result |
|---|---|
| Native map at 1024 light/dark | External consumer, selected local node and inspector close button all satisfy the retained full-viewport assertions; source/scope/target identities survive the complete journey |
| Keyboard 1440 plus CSS200 panel | Retained preview opens by keyboard; next-action group receives focus; CTA is fully visible and unobstructed before Tab; Tab reaches its visible focus indicator; Escape closes and restores the opener |
| Keyboard 390 | Full normal-magnification sequence passes, including compact navigation, agent selector Escape, checkpoint, preparation, source disclosure and focus return |
| Activity receipt details | Specific operation-receipt disclosure opens; the uncertain-intent regression completes |
| English / Settings | Accessible language option, Escape, Settings retention, trigger focus, EN→PT and PT→EN, storage/reload persistence and unchanged recorded content all pass |
| Translation | All three explicit-selection, cancellation/late-output and failure/explicit-retry cases pass |
| Query390 light/dark | First claim remains wholly visible on initial result reading; both full journeys pass |
| Ownership / source context | The exact `own` identity survives section-code inspection; source and reading identities remain checked |
| Execution feedback and continuity | Refusal reason/recovery, same-operation continuity, ownership write and retained preparation cases pass |

The keyboard test's final mutation list contains exactly the one preparation POST and no execution. The English test also asserts no execute request. No retry was used to turn a failure into this result.

## Measured keyboard geometry at CSS200

These measurements were collected after “Ver próxima ação” and **before Tab** could scroll the CTA into view. Both hit tests returned true.

| Element | Bounds in the 1440×900 viewport |
|---|---|
| Panel body | x554, y394, width804, height502; bottom896 |
| Decision group | x626, y295.5625, width660, height558.78125; bottom854.34375 |
| Create-session CTA | x626, y777.75, width660, height76.59375; bottom854.34375 |

The decision group is taller than the panel and has 460.34375px visible. Earlier destination content remains scrollable above; the CTA is entirely within the panel. The body reports clientHeight251, offsetHeight251, scrollHeight1213 and scrollTop819.5, consistent with the observed CSS scale2. `groupUncovered:true` and `actionUncovered:true`; semantic focus, CTA ratio1, keyboard focus indication and Escape return all pass.

The screenshot `screens/a30de22ce60603ad-atlas-v2-keyboard-css-magnification-200-1440-light.png` was visually reviewed: the action effect, member/task context, complete CTA and its keyboard focus indicator are visible. This qualifies CSS magnification only, not native browser zoom or a screen reader.

Full keyboard traversal and geometry receipts: `keyboard-geometry.json`, plus their original JSON attachments in `inline-evidence/`.

## Measured map geometry at 1024

Light and dark variants recorded the same bounds before their three visibility assertions, without test-driven corrective scrolling:

| Element | Top → bottom |
|---|---|
| External consumer button | 234.296875 → 379.671875 |
| Selected local button | 758.390625 → 878.765625 |
| Inspector close button | 210 → 238 |

The main reading viewport ends at880. The external boundary is sticky, with its own client/scroll height152 and scrollTop0; main scrollTop380. The local button and external consumer coexist in the visible map. The 1024 light PNG was visually reviewed, including the visible relationship path and inspector.

`map-geometry.json` contains all four 1440/1024 light/dark observations. The native integration manifest reports automatedCapture PASS, four map→list→map cycles and four completed fact→source→close identity-preserving journeys. Its provenance is a derived eleven-source corpus using the snapshot above, with `productionStore:false`, 12 standard captures, two panel captures and no browser errors. It explicitly retains `visualReview:PENDING` and `baseGate:PENDING`; this monitor does not override those separate judgments. See `native-evidence-summary.json`.

## Artifact integrity and indexes

- Artifact `15907897914`, `playwright-ubuntu-24.04-1`.
- ZIP: `atlas-review-c3-ui-47462555535.zip`, **234,303,172 bytes**.
- Verified SHA-256: `f1dc4af5153a24b5abd34f047e2e05be1b0162c72d565a2468a346a453d5127f`.
- 1,365 members / 245,359,989 uncompressed bytes. Safe paths and link types checked before extraction.
- **408 PNG attachment entries / 393 unique hashes**, indexed in `screens/index.json` with original artifact member, dimensions, digest, case and outcome.
- **49/49 synthetic capture provenances COMPLETED**, 374 standard capture entries and eight initial first readings.
- The first-reading records all have `adjustedByCapture:false`; exact bounds, scrollTop, screenshots and digests are indexed in `priority-evidence.json`.
- No unexpected endpoint, capture geometry violation or reporter error. Three deliberate failure-recovery journeys retain their expected console errors (conflict, unavailable lookup and translation failures); this is not a claim of zero console output.

The Query390 first-claim bounds remain x61/y781.34375/width268/height79.171875 in both themes, with scrollTop5. Facts390, Memory390, Ownership390 and source-first evidence are retained with the same explicit first-reading provenance. Query image hashes match the already-reviewed C2 images.

## Retained evidence and limits

Final run/jobs, full test/cleanup logs, source comparison, request/selection/runtime/stability records, verified ZIP, extracted artifact, all images, inline JSON attachments and priority summaries are retained in this directory. C1 and C2 files were not overwritten.

The monitor used read-only GitHub MCP operations and local inspection of downloaded data/images. It made no product/test edits, local product execution, remote mutation or production-store access. These results are automated CI evidence; five-profile review and the user's visual acceptance remain separate. No standalone Omnicontrol verdict is inferred from this UI lane.
