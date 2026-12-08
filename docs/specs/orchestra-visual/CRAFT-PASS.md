# Orchestra — visual craft checkpoint

Date: 2026-12-08. Branch: `orchestra-craft-pass`. No merge or release acceptance is asserted.

## Candidate and scope

- Starting candidate: `44194200a2eb3ce1b1b99825358fce342b3a6138`.
- Focused qualified candidate: `b5c497f3595f8f11ecec7364a19121f30ccf8aca`.
- Temporary qualification workflows were added on this branch, executed against pinned candidates and removed. The cleanup commit `9b9e01df5896cb28f0bc788c182aa4c88093590f` preserves the qualified candidate's tree.
- Four product-refinement commits: Genesis provenance and review containment (`a76fe349`); adaptive Atlas screen directory (`0fe45b1b`); bounded perspective navigation (`e931ebe3`); session brief direction/alignment (`bc063e53`).
- Geometry and mixed-direction regression coverage and design notes: `b5c497f3`.
- Do not count temporary CI lifecycle commits or documentation-only changes as additional visual improvements.

## Executed qualification

[Initial Linux run 48171806221](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48171806221), pinned to `44194200`:

| Job | Result |
| --- | --- |
| 147851425019 | 78 guardrails, 223 paths, zero findings/warnings/errors; 15 UI and 16 palette tests passed; canonical regeneration and UI/app/E2E typechecks passed |
| 147851425360 | Shared controls and live overlay: 6 passed |
| 147851425551 | Operations: 32 passed |
| 147851425610 | Session: 8 passed, 1 failed; RTL session title brief alignment |
| 147851425827 | Production streaming benchmark passed |

[Focused Linux run 48172856621](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48172856621), pinned to `b5c497f3`: all four jobs passed.

| Job | Result |
| --- | --- |
| 147855089025 | 78 guardrails, 226 paths, zero findings/warnings/errors; 15 UI and 16 palette tests passed; canonical palette output unchanged; UI/app/E2E typechecks passed |
| 147855088720 | Session: 5 passed; opposite-direction brief alignment, live counts and touch controls |
| 147855088853 | Atlas: 10 production-channel tests passed, including Genesis, compact reading, selection, map keyboard disclosure and review/query identities |
| 147855088234 | Production streaming benchmark passed |

Actual screenshot review used session artifact 16222887786 and Atlas artifact 16224190255: RTL tool counts, touch copy and attachment removal, Genesis expanded at 390/1440 px, desktop screen selection and compact dark facts. The checked sample retains readable content, focus and containment. These are fixture-based screenshots, not proof of all possible application states or native knowledge-store completeness.

## Session benchmark comparison

Same benchmark configuration: Chromium/Linux, 30x CPU throttle, 320 historical turns, 160 SSE deltas, 16 ms cadence, review pane closed. One measurement per candidate.

| Metric | Before | After |
| --- | ---: | ---: |
| Completion observed (ms) | 27810 | 22291.1 |
| RAF gap p95 (ms) | 400 | 216.7 |
| Initial content observed (ms) | 130.39 | 265.84 |
| Long tasks | 251 | 194 |
| Delivered/pending deltas | 160/0 | 160/0 |
| Max/final distance from bottom (px) | 0/0 | 0/0 |
| Blank samples / bottom drift transitions | 0/0 | 0/0 |
| Header height (px) | 92 | 92 |
| Row or markdown replaced | no | no |

The single-run comparison is mixed on latency; it does not establish a statistically reliable speedup. Geometry, delivery and remount invariants held. Artifacts: 16223715530 and 16223342507.

## Remaining qualification

- Historical ELK lane-layout comparison remains unresolved on the current camera-based map. The original fixture expects lane/scope wrappers and projection semantics absent from the current renderer. A separately versioned camera-layout comparison is needed; do not rewrite the historical bounded B06 acceptance or weaken the original assertions to manufacture a pass.
- Focused green jobs are not a full branch-wide test matrix or merge authorization.
- The subsequent visual craft block remains open; no claim of 500 new independently audited improvements.
