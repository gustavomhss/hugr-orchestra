# C6 types qualification

**PASS** — One selected seven-package gate passed, zero failures, two cases intentionally filtered. Case duration 96457.15 ms. The log does not emit an expect-call count; null is recorded. Bun duration: 96.68s.

Run [47469488689](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469488689), event push, attempt 1. Main Linux test and cleanup jobs completed successfully.

Source: 168e818b7be9ce0ecef67f03d2bfde4b3f498956; source tree: 5becbddbed0fcb0fc1527e2fbf898f375cd2e4f6.

Snapshot and exact checkout observed in the log: 0ec33d8cfacbc30bb1d81a093c381fc9cb74f53a.

Source-to-snapshot difference: only .ci-run.json was added. The 247-byte compact request matches the planned request byte-for-byte, has no LF, and matches Git blob 2ce415c42a0e3fae4b37bb23018d97f166598327.

Main job step outcomes: {"success": 16, "skipped": 15}; cleanup: {"success": 3}. Optional workflow skips are distinct from test outcomes. Full steps/timestamps are preserved in jobs.json and receipt.json.

One test process; no failed or skipped test records and no retry evidence. Frozen installation: Checked 1530 installs across 1699 packages (no changes) [4.19s].

The source-defined loop checks schema, core, client, server, app-shell, session-ui and ui. The log explicitly records bun run typecheck:e2e && tsgo -b and tsgo -p e2e/tsconfig.json. The separate E2E case is filtered, but the E2E type program runs through the app command. This is not a whole-monorepo typecheck claim.

Omni explicitly reports not applicable (focused: no declaring test ran), with no spawn made or delegated. No functional spawn proof is claimed.

Artifact count: 0. Exact decoded job logs and their SHA-256/byte counts are preserved. C5 evidence was not overwritten.

No local product/test/build/typecheck execution, remote mutation or rerun occurred. No human acceptance or interactive T1/T2 measurement is asserted.
