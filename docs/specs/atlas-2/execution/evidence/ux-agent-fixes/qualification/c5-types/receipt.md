# C5 selected types qualification

**PASS** — 1 selected gate passed, 0 failed; 2 cases intentionally filtered out by the exact request. Bun duration 96.93s; selected case 96721.11 ms. The log does not report an expect-call count; receipt.json records null, not an inferred zero.

- Source: `2ce994f4ef27cf4924e67df0c6d595f580ffa749`; source tree `0df08a5b9a26f0c51944487bf1465027b5e422d4`.
- Snapshot and exact checkout observed in the log: `993283ac5c545efe84f0c20753ac117a95aa1856`.
- Run: [47467890727](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467890727), event `push`, attempt 1. The Linux test job and cleanup job both completed with success.
- Source-to-snapshot delta: one added `.ci-run.json`, with no product changes. The compact request has 247 bytes, no LF, blob `2ce415c42a0e3fae4b37bb23018d97f166598327`, and matches the planned gate and timeout of 600000 ms.
- The selected source-defined gate sequentially typechecks schema, core, client, server, app-shell, session-ui and ui. Its immutable source is preserved as selected-gate-source.ts (blob `8354c9b5b68528042ba7b69a4759113d2907567f`). All seven calls completed within the passed gate.
- The app command explicitly ran `bun run typecheck:e2e && tsgo -b`; the log also records `tsgo -p e2e/tsconfig.json`. The separately named E2E test case is filtered, while the E2E type program is included through the app command.
- One test process, no failed or skipped test records, no retry evidence. All workflow step outcomes and timestamps are preserved; optional workflow skips are distinct from the two intentionally filtered tests.
- Frozen dependency installation: Checked 1530 installs across 1699 packages (no changes) [3.44s].
- Omni reported **not applicable (focused: no declaring test ran)** and explicitly stated that it made no spawn and delegated none. No functional Omni proof is claimed.
- Artifact count: 0. Exact decoded logs, byte counts and SHA-256 are recorded in receipt.json.

This is the selected seven-package gate, not a claim that every package in the monorepo was checked. No local product/test/build/typecheck execution, remote mutation, rerun, or user acceptance was performed.
