# Atlas R35 — qualification of the combined candidate

The three final Linux gates passed on product source `b96c055f5f416b246773cc05c07f6239d888f9e0`. Each execution snapshot has this exact single parent and adds only `.ci-run.json`: all 43 other root entries retain the same mode, type and Git object SHA. `source-bindings.json` records the exact comparison, request bytes, checkout SHA and primary metadata.

| Final gate | Run / test job / cleanup job | Observed result |
| --- | --- | --- |
| UI regressions | [47132373967](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132373967) / 144345259003 / 144346503547 | 37 pass, 0 fail, 132 expect calls in 3 unit files; real Solid DOM harness: 2 pass, 0 fail, 41 expect calls, including atomic publication |
| Combined types | [47132383743](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132383743) / 144345292143 / 144348211431 | 1 pass, 0 fail, 2 intentionally filtered out; includes `typecheck:e2e` |
| Production page refresh | [47132394330](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132394330) / 144345328903 / 144347630842 | 1 passed; 1 attempt; 0 skips, retries or flaky results; clean stability receipt |

All six final jobs are completed/success on attempt 1. Cleanup logs show branch deletion commands without an API error; the command uses `|| true`, so job success alone is not an independent proof of branch absence.

## Scope and limits

The final E2E receipt is `COMPLETED`: 9 fixture HTTP GETs, no unexpected request, no page error, and complete page/event-stream cleanup. It checks refreshed labels and relations under the same HEAD/manifest while preserving selection, plus the existing identical-response step. Its data are explicitly synthetic HTTP fixtures on the production bundle. This is not native repository/store qualification, a performance measurement, physical-focus qualification, human findability evidence, or global acceptance. The listing-only Playwright JSON reports a skipped case because it is test discovery; the runtime and stability JSON report the executed test with zero skips. The UI harness, rather than the page receipt, covers internal identity and atomic reactive publication.

## Retained history

| Historical run | Original outcome | Resolution |
| --- | --- | --- |
| [47130026918](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130026918) | UI success: 37 tests / 132 expect calls plus 1 harness test / 40 expect calls | Earlier candidate only; final combined UI evidence is above |
| [47130035870](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130035870) | Types failure: TS6307 for `kit/icons.ts` missing from the E2E tsconfig file list | Corrected in the final candidate; final types gate passed |
| [47130046718](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47130046718) | Request rejected: the Atlas spec was paired with `e2e/performance/playwright.config.ts`; the test did not execute | Correct request uses `e2e/playwright.production.config.ts` |
| [47131235651](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131235651) | Corrected E2E request passed 1 test (40.9 s) | Earlier snapshot only; final combined E2E evidence is above |

The historical failures remain failures in the preserved metadata; later successful runs document their correction. Their snapshots are recorded explicitly and are not treated as tests of the final source.

## Archive and audit

`metadata/` preserves observed GitHub API payloads and connector metadata. `logs/` holds all 14 complete job logs as deterministic gzip files; `logs/index.json` gives both compressed and decoded UTF-8 hashes. `inputs/` contains the coordinator's request manifest and byte-exact final `.ci-run.json` files. `gates.json` contains results and exact log line references.

`artifacts/atlas-r35-page-final.zip` is the original Actions artifact 15739180353: **2,039,883 bytes**, SHA256 **d9aafb8fd14c01690ab3c99eac51011e1c4ebbca9aed76bcffa97ead096b244e**. Size, published digest and all ZIP CRCs were verified. The archive has 12 members, including 6 PNG copies of 2 unique pre-existing captures. No new screenshots were taken. Runtime, discovery, request and stability JSON are also available separately; the receipt was decoded exactly from its runtime attachment. `artifacts/inventory.json` hashes every original member.

`manifest.json` hashes every file in this directory except itself. Verification performed here was offline parsing, hashing, compression and archive inspection only; no local product execution, test, build, typecheck, CI dispatch or repository mutation was performed.
