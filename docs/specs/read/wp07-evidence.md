# WP07 delivery state

Status: **implementation and deterministic read qualification complete; model-usability decision and final merge pending**. The actual-model campaign is blocked by expired provider credentials. This is a reviewable implementation in [draft PR #1849](https://github.com/gustavomhss/hugr-orchestra/pull/1849), not a completed release claim.

## Integrated scope

WP01–WP03 were merged in PRs #1839, #1842 and #1845. PR #1849 contains explicit scoped comparisons, all five format adapters, exact authorized Task handoff, lazy inspection, runtime/user guidance and the finite model evaluation runner. It retains the five-field public contract. Automatic context-dependent omission remains disabled, as required until final-request presence proof exists for an enabled optimization.

The final qualified read runtime is `5c5de69ba3f5950690afb4e805fc6dfae99b6d54`. Merge `e6234e1a4f785c6912a6d4172b3e9c618e690141` incorporated live dev `f3cc2f739bd7e6454b008383dd2d34d73e39903f`, preserving the independent Atlas and agent-focus fixes. That merge changed no Core, LLM or Schema runtime relative to the qualified read source. The overlapping safety fixture retained both the upstream correction and the stronger reconstruction/credential-denial assertions.

## Qualification

| Evidence | Actual scope and result |
|---|---|
| [Combined Core — 47141022484](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141022484) | 147 tests across 13 files, 4,040 assertions and full Core typecheck passed. Later changed Git-root paths received separate qualification. |
| [Final native-path/harness gate — 47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925) | 59 tests passed on Linux and on Windows; 2,998/2,999 assertions, both Core typechecks and cleanup passed. |
| [Linux inspection — 47153439016](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153439016) and [Windows inspection — 47154070652](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47154070652) | Six actual Solid DOM cases and 42 assertions per platform passed through public package exports. Prior decoder and benchmark receipts remain in WP06 evidence. |
| [Whole-workspace types — 47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141) | All 31 tasks passed. The old Omni fixture failure in this run is preserved and closed by the final gate above. |
| [Budget-preserving resumption — 47165363976](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47165363976) | 13 tests, 102 assertions, whole-Core typecheck, dry freeze, five adapter replays and no-call budget assertions passed; cleanup passed. |

Independent implementers crossed the runtime, sharing, UI, evaluation integrity, accounting, public-guide and resumption code. Material findings and failed attempts are preserved in [review.md](review.md) and the increment evidence files. The public guide matches the current API. No public Protocol or HttpApi schema changed, so generated clients were not rewritten.

## Full-suite limits

The original full epic was run once and failed: 74 successful jobs, 21 failed, four cancelled and one skipped. Focused closure is not a replacement claim of full-suite success. [integration-audit.md](integration-audit.md) records every original nonpassing lane, exact source/snapshot provenance, subsequent narrow closures and actual baseline comparisons.

The strict boundary checker still reports three pre-existing Lean test imports, reproduced on baseline and candidate with zero added violations. The workflow-authoring coordinate assertions were reproduced on baseline. The authorized fresh CLI retry passed. Cassandra's original and repeated broad shard failed while its isolated baseline case passed; different process histories leave that cause unresolved. Remaining workflow browser failures and cancelled lanes are identified rather than silently treated as passing. No guard exemption or timeout weakening was applied.

## Actual-model stop and ready continuation

Frozen source `759c4ad3c7820683bc45d7ca1df45764f2c47ebd` produced the manifest and exact fixtures in [47159375070](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070). Both common/grep-only prerequisites received HTTP 401, `API key expired`. No read-schema probe and none of the 180 core or ten adapter tasks ran. Model task success, marginal definition tokens and paired cost remain unmeasured.

The [complete permanent evidence](evaluation/evidence.md) preserves both raw attempts, ledgers, manifest, report and verified archive. Its USD 0.088575 is a conservative unmetered reservation, not observed billing. The [implemented and qualified resumption](evaluation/resumption-plan.md) preserves this history, verifies its hashes, admits at most USD 19.911425 of new ledger capacity and keeps aggregate allocation within the originally approved USD 20.

Credential replacement in the repository's `OPENROUTER_API_KEY` Actions secret is required to resume. Then the remaining work is to execute and interpret the frozen comparison, make the measured surface decision, reconcile remaining integration findings and finish the PR. Production deployment is outside the authorized plan. This document does not mark those pending steps complete.

## Codex integration checkpoint

Merge `61f16185c1b253f2289b392a9115dab4def14119` reconciled the handoff with `dev` at `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25`. The directory fixture retains a legal Unicode filename on Windows, a direct newline-quoting assertion on both platforms, native canonical-path verification and the original receipt assertions. The frozen evaluation runtime is unchanged at that merge. The [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47190440431) passed and [Vite workflow qualification](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47190624464) recorded 25 passes plus the existing skip on that exact integration source. See the [Cassandra audit](integration-audit.md) for the two passing 55-file runs and their ordering limitation.

Independent cold review of that merge found issues in retained external-directory authorization, positional comparisons and disambiguated baselines, directory names with document suffixes, Git object provenance, and Read receipt inspection after history reload. Follow-up commits on #1849 address those findings and add regression assertions. The paid evaluator's qualified runtime pin now points to `5f9f75ddcad96177551f5b3188a2047f9e24b512`, following the targeted cross-platform checks below. The $0.088575 reservation and $20 aggregate ceiling still apply.

The follow-up review confirmed the corrected Task admission and linked Git boundaries in source. A Task prompt grant activates after durable admission or exact reconciliation, inside the existing interruption mask. Reply grants activate during canonical Task settlement. The linked Git reader obtains authorization before the first Git subprocess, retains the original external storage boundary for replay and verifies the pinned commit and selected tree chain. These checks apply to supported repository layouts and do not provide OS-level confinement of every Git configuration or object-file access.

| Hosted evidence | Verified scope |
|---|---|
| [Acquisition and safety 47194011351](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47194011351) | Linux and Windows passed acquisition, tool safety and evaluator tests at reconciled `61f16185`. |
| [Agents Vite 47190624636](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47190624636) | 27 Chromium cases and 12 keyboard repetitions at `61f16185`, with zero retries. |
| [Lean 47194378850](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47194378850) | One actual CLI and Solid integration case per OS at `cf6ac3d544`. Linux recorded 195 assertions and 17 Omni spawns. Windows recorded 144 assertions and nine spawns. The three private test imports were removed without new public exports. The root cause of the older Windows timeout remains undetermined. |
| [Inspection Chromium 47195000545](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47195000545) and [decoder 47195802757](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47195802757) | Three built-bundle browser cases and nine decoder tests at `9bdbd35a7`. The browser verifies keyboard disclosure, distinct recovery buttons and disjoint ranges. |
| [App 47195615639](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47195615639) and [history 47196948012](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47196948012) | The initial app run had 41 passing Happy DOM cases and one failing history fixture. The fixture now includes the owning user turn. The focused rerun at `b2e80703` passed eight tests and 28 assertions, including native receipt restoration and stale error state. |
| [Matched Cassandra 47197086158](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197086158) | `b2e80703` exercised the historical 55-file order. Both this candidate and the historical baseline recorded 369 passes, seven skips and zero failures with the original readiness deadline. The timeout's cause remains undetermined. |
| [Dry evaluator 47197072299](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197072299) | At `b2e80703`, 13 tests, 102 assertions, whole-Core typecheck and five canonical adapter replays passed. All 70 normalized initial bodies and eight probe bodies matched the prior manifest. The [verified artifact](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197072299/artifacts/15769948181) has SHA-256 `d80c1d4f51a32d698bc12559c1fb2b9e71f443a516646f61dada3ad3cb0649b9`. The dry ledger recorded $0 new spend and $0.088575 historical liability. |
| [Integrated Core 47197370541](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197370541) | Product `7943d0b5`, snapshot `8c6b3ba9`. Linux passed 152 tests and 4,076 assertions. Windows recorded 148 passes, one skip and three Git placement failures in the adapter component suite. The Windows canonical Git leaf and all Task tests passed. Windows Omni control and cleanup passed. |
| [Whole-workspace typecheck 47197429456](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197429456) | 31 of 31 tasks passed on `7943d0b5`. `4367ed862d` then moved the admission option types to the Session inbox module to meet the existing file-size gate. A TypeScript emission comparison produced identical JavaScript for both modified production files. |
| [Git and evaluator follow-up 47199282701](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199282701) and [Core typecheck 47199312625](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199312625) | The suites passed on Linux and Windows after Git discovery and acquisition began using the same Windows-native canonical path representation. The storage checks remain in force. Core typecheck passed for exact product `5f9f75dd`. |

The review-state browser fix is owned by [PR #1856](https://github.com/gustavomhss/hugr-orchestra/pull/1856). Its [21-case Vite receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47182131446) qualifies that upstream head. Combined qualification still depends on its integration into `dev` and a final epic gate covering the previously cancelled lanes.
