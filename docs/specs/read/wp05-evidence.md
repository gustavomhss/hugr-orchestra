# WP05 evidence: bounded document and Git adapters

Status: **all five adapters implemented and runtime-qualified; actual-model qualification in progress**.

## Sources and integration

The independently qualified component is `6925a2c9ff22111df00d557c7c8875a4791b3cb8` on `read-formats`. Private adapter modules are `read-format-select.ts`, `read-formats.ts`, `read-format-document.ts` and `read-format-git.ts`. Existing document/sheet source APIs provide extraction; no extraction dependency was added.

The root integration adds `read-format-output.ts` and canonical `read.ts` routing, format reference validation, rendered-coordinate receipts, and `tool-read-format-output.test.ts`. The source at `3932575df5badb7cb32894652bd0cafd623ee989` closes two-line Unicode paging, visible XLSX preview labels and Git child authorization through mutable worktree symlinks.

| Adapter | Shipped entry and guarantee |
|---|---|
| CSV/TSV | Explicit typed data-row range or outline, separate header, strict quoted/multiline parsing and literal string cells. Data rows are one-based, inclusive and exclude the header. |
| XLSX | Default labeled first-sheet preview, sheet outline and directly reachable named-sheet A1 rectangle. Formula text and cached values remain separate, including zero/false/absent cache values. No recalculation or macros. |
| PDF | Initial extracted page, page-count outline and direct page range, with at most four pages per adapter acquisition. Missing extractable text says scanned-or-blank; no implicit OCR. |
| Logs | Literal bounded tail with original line endings and line anchors. Verified continuation refuses rotation, truncation or edits. |
| Git | Repository-root path plus commit-resolvable revision and optional committed path. Pin the resolved commit and verify captured blob/tree content identity. No checkout, network fetch, symlink traversal or submodule traversal. |

Every adapter captures at most 4 MiB and renders bounded normalized content. The common `offset`/`limit` meanings remain lines/entries; pages/cells/rows have their own explicit selector units. All producers return through the existing Tool/Tools/registry, shared output bound and invocation-scoped reference lifecycle.

## Provenance and authorization

Expected source digests are checked against the captured bytes before mutable decoding/extraction. Root canonical identity is rechecked before capture. All current permissions are enforced at the read leaf, including retained replay. Immutable Git child authorization uses the committed lexical resource, independent of a mutable worktree symlink or a missing historical directory.

Only commit-resolvable Git revisions are accepted; arbitrary blob/tree aliases cannot bypass path permission by hiding a child path. Prepared Git child choices pin the commit but mark child bytes unverified until acquired; a parent's tree digest is not a child digest.

Normalized format text and generated navigation claim no literal source-byte delivery. Receipts separate acquired source bytes, full normalization anchors, current rendered UTF-16 extent and final visible rendered ranges. A complete current page may still have a continuation. Adapter/Git reads do not stage the live full-file overwrite guard.

## CI and review receipts

| Gate | Result |
|---|---|
| Initial component | Immutable snapshot `8c8c9324d1169a1c595e57cae8530a7531f22bc5`; [run 47132344884](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132344884), job `144345152327`: 45 passed, one PDF range-ordering assertion failed; Core typecheck passed. The three existing document/sheet regression files passed. |
| Final component | Source `6925a2c9ff22111df00d557c7c8875a4791b3cb8`; snapshot `941be1d34473a05acd8c5fc52d86d574fc9bcc1b`; [run 47133369958](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133369958), job `144348792287`: **11 passed, zero failed, 69 assertions**, full Core typecheck passed. Cleanup `144349956542` succeeded. Omni `8f9595f57b68b378bc366b1d8f526585`: one declared spawning test, 41 Omni spawns, zero delegated. |
| Canonical integration correction | Source `3932575df5badb7cb32894652bd0cafd623ee989`; [run 47137480468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47137480468), job `144363441571`: **51 passed, zero failed**, including all 11 actual-leaf format cases; full Core typecheck passed. The previous combined failure and its fixes are recorded in WP04 evidence. |

Independent reviews required commit-only Git entry, same-buffer object/digest verification, PDF range validation before extraction, lexical child authorization, two-line encoded output progress and an explicit XLSX preview label. The component and first integration findings were closed by crossed review. Final navigation lifetime, compact long-name labeling and recipient-owned action cases passed at `1fa189fce0ab4ec6604c343113d54a3c2cdf0a0a`. [Run 47141022484](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141022484), snapshot `b3512b1b2e9922bed6daa641fd9cc4947f13fe18`, job `144376235121`: **147 passed, zero failed, 4,040 assertions across 13 files**, including all 14 format-leaf cases and all 11 adapter component cases. Full Core typecheck and cleanup `144378053920` passed. Omni `96e82b94aeea2b2035d93f37cb6bcc2d`: three declared tests, 139 Omni spawns and zero delegated. Crossed review closed all blocking format/shared-navigation findings on that source.

## Operational limits

Sources: 4 MiB. XLSX: 20 sheets, 10,000 bounded cells, row 10,000 and column IV. PDF: 100 pages, at most four extracted per adapter acquisition. CSV: bounded rows/cells/columns/string lengths and UTF-8 only. Logs: 2,000 tail lines, no inferred timestamp filter. Git trees: at most 4,096 entries with bounded discovery actions; explicit known paths remain direct. Unsupported binary Git blobs fail explicitly.

Exact retained replay preserves its original rendered bytes. It does not make the entire unseen source immutable, renew embedded IDs or transfer their permissions. Navigation actions are prepared only when their complete fixed-width call becomes visible, preventing expiry/eviction before discovery during more than 256 tiny pages. A complete action is atomic across producer pages. An unavailable cached action is prepared for the current recipient; the subsequent read still reauthorizes its source. Shared retained content remains byte-exact and explicitly warns that embedded IDs retain their own access and expiry. The sharing marker follows original artifact ownership across recipient-owned replay continuations.

Five adapter task scenarios on each of the two selected real models are recorded separately from the 180 core surface episodes. Internal adapter tests alone do not satisfy that whole-task qualification.

## Final native-path qualification

The full epic exposed a valid Windows root whose Git long-path spelling differed from the filesystem's 8.3 spelling. A first path-normalization attempt was insufficient and is retained as a failed qualification in the integration audit. The final implementation verifies the exact Git root through Git's own root/prefix semantics, then rechecks the authorized filesystem location. Ordinary, alternate Windows spelling, nested directory, metadata directory, bare root, bare nested directory and captured-object integrity cases are exercised.

Final product `5c5de69ba3f5950690afb4e805fc6dfae99b6d54`, snapshot `f96c43006cd355f3824ab613bb0a1909c2869823`, [run 47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925): **59 passed, zero failed on each platform**, Core typechecks and cleanup passed. Linux job `144430723005` recorded 2,998 assertions; Windows job `144430723452` recorded 2,999. Source, source-safety and model-harness cases share this focused gate; it is not a second full-suite run.
