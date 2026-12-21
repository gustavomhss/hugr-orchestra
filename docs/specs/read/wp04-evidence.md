# WP04 evidence: explicit scoped comparisons

Status: **implemented; scoped runtime and Core typecheck qualified**. The final combined gate passed on `1fa189fce0ab4ec6604c343113d54a3c2cdf0a0a`: [147 tests across 13 files, 4,040 assertions and full Core typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141022484). Actual-model evidence is recorded with WP07. Automatic context-dependent reuse remains disabled.

## Implementation

The WP04 component ends at `89672d47eb16195645a31b6e6e119442c69a0b76`. It adds `read-baselines.ts` and `read-changes.ts`, integrates the existing read/reference/evidence path, and exercises the canonical registry in `tool-read-changes.test.ts`. The combined source at `3932575df5badb7cb32894652bd0cafd623ee989` includes the zero-byte retained-file correction.

- Comparable content gets an explicit `readbase_` identifier with a retained scope: a complete file, an acquired structural selection, or an explicitly positional line window. Knowing the source fingerprint alone never creates a whole-file comparison baseline.
- `select:{since:id}` verifies the original path and current source permission before loading the retained baseline. It acquires and hashes the current source once, re-resolves a structural selector, and emits a reconstructable UTF-16 replacement patch plus before/after revision and scope.
- Patch boundaries preserve surrogate pairs. An unchanged scope has no patches. A removed structural target is marked missing; ambiguous or incomplete selection is an explicit failure. Raw line windows retain their documented positional semantics.
- Optional retention failure preserves the ordinary successful read without a comparison ID. For a complete UTF-8 result, the optional ID is omitted if its header would itself force truncation.
- A fully acquired empty file is a valid empty baseline. Retention still creates the owned file exclusively, but does not issue a zero-byte platform write.
- Baselines activate only at canonical successful settlement. Failed or interrupted calls activate no candidate. Comparison state remains separate from the full-file overwrite guard.

## Runtime evidence

| Gate | Source and result |
|---|---|
| Initial WP04 broad regression | Source `966fc3a389dbc4294f05475ab2c765b2c33f787c`; snapshot `9d00aa036ec1874fdf6065a4cd4f139a68483d5d`; [run 47131753990](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131753990), job `144343034928`: 248 passed, seven presentation assertions failed; full Core typecheck passed. Assertions were updated to account for the explicit baseline header. |
| First combined gate | Source `9cbef2cfb456e12f2fcb83e4216474b7df7f2277`; snapshot `7482063cfb98ee141ea54daebf68d4f046347b80`; [run 47135573165](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47135573165), job `144356620244`: 277 passed, three failed across 27 files; 2,385 assertions. One failure exposed empty-file retention; two belonged to format presentation. Core typecheck passed. |
| Corrective gate | Source `3932575df5badb7cb32894652bd0cafd623ee989`; snapshot `07c6c5e54a252a59fba3ce59b723c084cb857b41`; [run 47137480468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47137480468), job `144363441571`: **51 passed, zero failed, 379 assertions across four files**; full Core typecheck passed. All 13 comparison cases passed. Cleanup job `144364842456` succeeded. |

The corrective gate also ran the reference-store, output-store and canonical format-output regressions. Omni receipt `c0d46e4b1212b42eea6a91739c25fd93` passed: two declared spawning tests, 36 Omni spawns and zero delegated spawns. Tests ran on GitHub Actions; no local test execution is claimed.

## Independent review

The comparison and adapter implementers cross-reviewed scope identity, explicit baselines, missing selections, reconstruction and source-version handling. Findings about positional-empty-file scope and presentation were incorporated. The combined runtime gate then found the separate zero-byte retention issue, fixed without weakening the baseline assertion. Later sharing review binds retained baseline artifacts to their exact comparison scope and suppresses inaccessible nested baseline capabilities in shared replay receipts.

## Limits

Source acquisition for comparisons is bounded to 4 MiB; retained comparison output remains within the existing artifact and metadata limits. A missing current file has no live revision and returns an explicit limitation, rather than an invented empty digest. A positional window does not track the same logical region after insertion. Baseline retention and a delivered receipt do not prove that the baseline is present in a later model request. Automatic omission/delta reuse is therefore disabled; ordinary reads keep content semantics.

Actual-model task success, total tokens and acquisition/parser timing are separate evidence in the model evaluation. The deterministic results above are not model-usability measurements.
