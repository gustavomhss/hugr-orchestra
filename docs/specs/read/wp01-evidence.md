# Read WP01: corrective implementation evidence

Date: 2026-12-03. Status: **implemented and qualified within the scope below**.

Implementation and integration record: [PR #1839](https://github.com/gustavomhss/hugr-orchestra/pull/1839).
Approved plan: [PR #1838](https://github.com/gustavomhss/hugr-orchestra/pull/1838), merged into dev at `eb5f5dd64983229b7f3bd57e9c76a7d2ebae6cc2`.

This increment addresses the four corrective findings and the additional acquisition/budget cases needed to make their recovery reliable. It does not implement structural selectors, versioned references, changes, format adapters, shared evidence or an inspection UI. The model-usability experiment remains **NOT_RUN**.

## Source and scope

| Revision | Purpose |
|---|---|
| `dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33` | Original static review baseline |
| `59f031ba1a7598ce0147d2f101a4e5aa755310c9` | Integrated acquisition, observation, projection and recovery implementation |
| `b51c209c35130bab4f79d3ed9d8f64c1a42b85d1` | Small-budget recovery and directory-name review corrections |
| `783f4ec67426e65767c42805e4c7143be148980f` | Fixture corrections; the 10-file regression run passed here |
| `a241c1dc52b83cb0fad3eae2b3c66093ef1345a4` | Final runtime revision; only an empty-page label and its assertion changed after the 10-file pass |

The subsequent evidence commit changes only documentation. Runtime identity is pinned by these Git blob hashes:

| Runtime path | Blob SHA at the final runtime revision |
|---|---|
| `packages/core/src/tool/read.ts` | `ce7acde96c8aa8adee5eac7cb6a8b659fd399d99` |
| `packages/core/src/tool/read-filesystem.ts` | `c9c2a96f7190933edc932929c4132fe0d60095f9` |
| `packages/core/src/tool/file-reads.ts` | `1d95fe519988bfaa31afbcc329d78d37346e7ba5` |
| `packages/core/src/tool/registry.ts` | `c85da47a36e37552899bd71ded0526336aa09978` |

Product changes are confined to those four runtime files, the existing `tool-read.test.ts` and `tool-read-filesystem.test.ts`, the new `tool-read-observation.test.ts` and `tool-read-output.test.ts`, and [the tools guide](../../guides/tools.md). This specification directory records their evidence and the remaining roadmap.

## Delivered behavior

### A successful observation matches the acquired source

For sources within the 4 MiB tracking cap, rendering and the overwrite digest use the same acquired byte sequence. Acquisition enforces the cap while reading, including growth after the initial stat. A file that crosses it fails explicitly instead of silently acquiring an unbounded buffer.

The reader stages data in an invocation-scoped observation. The registry confirms it only after successful canonical settlement, including normalization, projection, generic bounding and required output retention. A returned error, defect or interruption discards that invocation's candidate. A failed older invocation cannot roll back a newer successful observation.

The observation cell is created inside each actual settlement execution and finalized idempotently. It introduces neither an executable callback supplied by a tool nor a second authorization or execution route. Existing write, edit and apply-patch behavior continues to use the established guard service.

Sources initially above the cap use streaming and explicitly do not attest a full-source digest. A successful native untracked acquisition clears the corresponding obsolete full-source guard. This is a bounded acquired-byte guarantee, not an atomic filesystem or project snapshot.

### Long-line recovery preserves the selected content

The previous 2,000-character discard is removed. When a page needs fragments, it carries `representation: "line-chunks"` and JSONL records containing `line`, `part` and `text`. Concatenating each decoded `text` value in order reconstructs the selected source sequence, including BOM, CRLF/LF and the final terminator.

Each record is shorter than 2,000 UTF-16 code units and fits the effective UTF-8 byte budget after JSON escaping. The registry remains the sole generic output-bound owner. If a complete domain result is larger than its output allowance, the existing managed output store retains it; the ordinary `read(path, offset, limit)` interface reads that artifact.

An individual requested source line larger than 4 MiB fails with an actionable acquisition-limit error. A later line that cannot fit the current page remains available at the reported next source offset. Recovery of a retained page and continuation of the source are distinct steps and are exercised together in the end-to-end tests.

### Native projection respects the configured output budget

Ordinary text is projected as native model-visible text, with structured metadata retained internally. Paged output adds a concise continuation when required. Fragment output labels its reconstruction rule. Long path names use a compact continuation instead of an unbounded header.

Read obtains the current output limits privately from the existing output store. No public budget field is added. A small complete result may fit even below the pagination minimum. Paged recovery requires at least two lines and 512 bytes; an impractical configuration produces a typed `ReadOutputBudgetError` rather than recursively generating unreadable artifacts.

Directory entries remain one per line. Names containing control characters are quoted, preserving a filename containing a newline as one entry. A selected page with no entries says `(no entries in this page)`, which makes no claim that the entire directory is empty.

### Errors remain actionable

Offset, malformed UTF-8, unsupported path kind, binary input, media acquisition, read acquisition and output-budget errors preserve useful messages. Existing image errors and permission classification remain in their respective paths; defects and interruption retain their lifecycle behavior.

## Model-facing surface

The public input schema is unchanged: **`path`, `offset`, `limit`**. No new selector, reference, mode or format field is introduced. No new dependency, parser startup or LSP startup is added.

The shipped description explains the corrective behavior in approximately 170 words. Normal complete text has no fixed action menu. Additional recovery instructions appear only where the result needs them. This is a source-level surface check, not a measured provider-token or model-usability claim.

## Independent implementation review

The observation/settlement implementation at `59f031ba1a7598ce0147d2f101a4e5aa755310c9` received an independent review of candidate ownership, the settlement commit point, idempotency and discard behavior; no concrete blocker remained in that track.

The acquisition/projection review at the same revision found two additional defects:

1. Small configured budgets could make a recovery artifact produce another artifact recursively.
2. A directory filename containing a newline could be presented as multiple entries.

Both were corrected, and the reviewer checked their closure at `b51c209c35130bab4f79d3ed9d8f64c1a42b85d1`. Runtime code did not change in the subsequent fixture-correction commit. The final empty-page wording correction received a focused test run and a full core typecheck.

These reviews qualify the corrective increment. The advanced contract, adapters, UI and model comparison still require their own implementation evidence.

## GitHub Actions qualification

All executions below used Ubuntu 24.04 through the repository's `test-ci` workflow. No local test execution or Windows/macOS qualification is claimed.

| Run | Product source | Result |
|---|---|---|
| [#9571 / 47038573221](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47038573221) | `b51c209c35130bab4f79d3ed9d8f64c1a42b85d1` | 122 pass / 14 fail; 11 type diagnostics, all in new fixtures |
| [#9572 / 47039561507](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47039561507) | `783f4ec67426e65767c42805e4c7143be148980f` | **136 pass / 0 fail**, 1,035 assertions, 10 files; core typecheck **SUCCESS** |
| [#9573 / 47040101490](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47040101490) | `a241c1dc52b83cb0fad3eae2b3c66093ef1345a4` | **26 pass / 0 fail**, 56 assertions, 1 file; core typecheck **SUCCESS** |

The 26-test final gate is a focused rerun, not 26 additional unique cases. Cleanup succeeded on both passing runs.

### First-run failure and correction

The first run exposed errors in the new test fixtures:

- Three filesystem tests spread a real Effect File handle into an object and lost its prototype-backed `stat` accessor.
- Six observation tests failed to expose `FileReads.Service` to the fixture body.
- Five output tests failed to expose `ToolOutputStore.Service` and `FileReads.Service`.
- The type diagnostics were in these new fixtures, including optional continuation assertions that needed explicit narrowing.

The fixtures now retain the actual handle behavior, explicitly expose the required service nodes, and narrow optional continuation values before asserting them. This failed run is **not** evidence that the original implementation's defects were reproduced on an old source revision. Those defects were established by static review; the corrected implementation is covered by the passing regression cases below.

### Passing 10-file scope

The selected command ran these files with `--timeout 120000`:

```text
./test/tool-read.test.ts
./test/tool-read-filesystem.test.ts
./test/tool-read-observation.test.ts
./test/tool-read-output.test.ts
./test/tool-write.test.ts
./test/tool-edit.test.ts
./test/tool-apply-patch.test.ts
./test/tool-output-store.test.ts
./test/application-tools.test.ts
./test/session-runner-tool-registry.test.ts
```

The [Linux job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47039561507/job/144024165899) reported 4.57 seconds for test execution. Its separate `bun run typecheck` step ran `tsgo --noEmit` with zero diagnostics. The duration is not the total CI job duration.

The regression scope includes failed offset/retention/normalization rereads, interrupted reads, source changes after acquisition, overlapping observations, growth beyond the acquisition cap, explicitly untracked large sources, native-text projection, newline-containing directory entries, and actionable error classification.

The end-to-end recovery cases pass through filesystem → read tool → registry → managed artifact → read, preserving long Unicode/escaped content, BOM and CRLF. They also recover the retained page before following the next source offset. Small-budget cases include a two-line/1,000-byte configuration without recursive artifacts and a one-line impractical configuration that fails without confirming a new baseline.

### Final focused gate

The final runtime change replaces the empty-directory label with the scope-accurate empty-page label and updates its existing assertion. The [final Linux job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47040101490/job/144025999140) ran `./test/tool-read.test.ts --timeout 120000`: 26 pass / 0 fail in 1.62 seconds of test execution. It repeated the full core typecheck, again with zero diagnostics.

### Snapshot reproducibility

CI runs use temporary `ci-run-*` branches. These are execution snapshots, distinct from the product branch:

| Run | Snapshot SHA |
|---|---|
| #9571 | `f7c31e4f18b686e57a07f9ec70abe238cef084b3` |
| #9572 | `e3301d388419115f4568ad2de3c0df7d36ae86a8` |
| #9573 | `20b1cdf4aec4e3c7714f5cdc605fd72a8ef4945e` |

The passing snapshots were compared against their respective product revisions. Only `.ci-run.json` and `.github/workflows/test-ci.yml` differ. The request selects the files above, the core package, the Bun runner and the existing experimental Omni environment flag. The temporary workflow adds a separate `Typecheck core` step using `bun run typecheck`. No product source override or gate bypass is present.

The Omni evidence on the passing focused runs records one matching nonce/verdict: `not applicable (focused: no declaring test ran)`. It is not evidence of an Omni spawn.

## Remaining work and limits

- WP01 is qualified by the scoped runtime regressions, full core typecheck and independent review. The complete repository suite and cross-platform runs were not executed in this corrective increment.
- Tracking beyond the 4 MiB cap, atomic filesystem snapshots and project-wide snapshot consistency are not provided.
- Structural selectors, prepared references, version-aware comparisons, context-valid deltas, format adapters, shared evidence and an inspection UI remain WP02–WP07 work.
- The provider-visible token comparison and actual-model usability pilot remain pending in [model-evaluation.md](model-evaluation.md).
- PR #1839 is the canonical integration record. This evidence does not claim a production release.

The next implementation increment is WP02: source/revision identity, final coverage and prepared references, retaining the qualified corrective behavior and the small public interface.
