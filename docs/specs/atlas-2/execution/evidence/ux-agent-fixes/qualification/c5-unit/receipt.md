# C5 unit qualification

**PASS** — 43 passed, 0 failed, 1408 expect calls; 43 tests across 5 files, Bun duration 685.00ms.

- Source: `2ce994f4ef27cf4924e67df0c6d595f580ffa749`; source tree `0df08a5b9a26f0c51944487bf1465027b5e422d4`.
- Snapshot and checkout observed in the log: `c7cbb332f6c7ca893c3fca053f738d9d4cb9c1f3`.
- Run: [47467897508](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467897508), event `push`, attempt 1. Both Linux test and cleanup jobs completed with success.
- The source-to-snapshot compare contains one added path: `.ci-run.json`. The exact compact request has 404 bytes, no LF, Git blob `69084b9b4bf48143a238d5d300ab75e413f3a844`, and matches the planned five-file selection with timeout 30000 ms and no name filter.
- Actual per-file counts: model 6, exploration 15, screen-data 7, original-content-translation-data 8, i18n parity 7. The provider-failure translation case passed; no harness timeout occurred.
- One test process, no failed or skipped test records, no retry evidence. The 15 skipped main-job workflow steps are optional setup/artifact lanes, not skipped tests; every step and timestamp is preserved in receipt.json/jobs.json.
- Frozen dependency installation reported 1530 installs across 1699 packages, no changes, in 5.34 s. No local installation or product execution occurred.
- Omni binaries and nonce steps succeeded, but this unit selection provides no functional spawn proof.
- Artifact count: 0. Exact decoded logs and their byte counts/SHA-256 are recorded in receipt.json.

This receipt qualifies only the five explicitly selected files on C5. It does not assert full-monorepo testing, translation quality, human acceptance, or interactive T1/T2 success.
