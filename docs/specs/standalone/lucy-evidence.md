# Lucy evidence library preparation

Status: proposed extraction scope defined; new package, consumer installation and runtime qualification `NOT_RUN`.

Source baseline: [`fc8ae331eb481432f70208beb061bcbb63d1776c`](https://github.com/gustavomhss/hugr-orchestra/tree/fc8ae331eb481432f70208beb061bcbb63d1776c), inspected on 2026-12-02.

**HuGR Lucy Evidence** is a working label, not an existing standalone package or an allocated registry name. This proposal extracts report processing from Lucy; it does not assess whether the integrated Lucy product is complete.

## Purpose and bounded first release

Turn analyzer reports into a deterministic review input: normalize findings, compare base and head, deduplicate overlapping findings, handle suppressions, rank results and retain findings beyond the display budget.

The user supplies reports and changed-line ranges. The library does not run scanners, discover repositories, install tools, call a model, access credentials, publish review comments or decide whether a change is approved.

| Included | Outside the first release |
| --- | --- |
| The supported SARIF 2.1.0 subset already handled by the source parser | A claim to support every SARIF feature or scanner |
| A versioned neutral finding model and caller-supplied rule/severity mapping | Bundled scanner binaries, catalog provisioning and license acquisition |
| Fingerprints, base/head matching and debt separation | Source checkout, process confinement and scanner execution |
| Deduplication, suppressions, ranking and bounded visible results | Lucy review agents, Session, database, Relay and approval receipts |
| Explicit retained items, counts, exclusions and parse failures | UI, MCP transport, hosted service and additional report formats |

The first package accepts SARIF and the documented neutral model. Existing Gitleaks/ast-grep JSON adapters are follow-on work. Preserve their Orchestra behavior while isolating them from the standalone parser's dependency closure.

## Source evidence

| Existing behavior | Evidence | Status |
| --- | --- | --- |
| SARIF normalization distinguishes acquisition errors from parsed reports and records exclusions | [sarif.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/packages/core/src/review-toolkit/sarif.ts) | `SOURCE_VERIFIED` |
| Fingerprints use pack, rule, path and normalized snippet digest rather than line number | [item.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/packages/core/src/review-toolkit/item.ts) | `SOURCE_VERIFIED` |
| Pure pipeline compares revisions, deduplicates, honors suppressions, ranks and retains overflow | [noise.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/packages/core/src/review-toolkit/noise.ts) | `SOURCE_VERIFIED` |
| Focused tests cover these semantics, including malformed input and stable fingerprints | [sarif.test.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/packages/core/test/review-toolkit/sarif.test.ts), [noise.test.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/packages/core/test/review-toolkit/noise.test.ts) | `SOURCE_VERIFIED`; new run `NOT_RUN` |

These observations establish reusable source behavior. They do not establish a published API or a successful installation outside Orchestra.

## API and dependency cuts

Publish built Node.js ESM and TypeScript declarations. Pin the exact supported Node version in candidate CI. Keep one shared implementation, with an Orchestra adapter supplying its current catalog fields.

Separate SARIF decoding from pack-specific JSON parsing and `knownRule` imports. Replace the full `ReviewCatalog.Catalog` dependency at the public boundary with explicit mapping, ranking and item-budget inputs. Keep any required Effect version resolvable and declared; do not replace validation merely to advertise zero dependencies.

The standalone must not import Core, Session, scanner runners, filesystem acquisition or the full Lucy catalog. Parsing supplied paths performs normalization only; it does not open those paths. The caller supplies base/head identity and changed ranges; the library does not authenticate the reports or their provenance.

The API must expose parse status, parsed findings and exclusions before review filtering. An unreadable report is an acquisition error, not an empty passing result. Unknown rules or missing locations remain visible in exclusion accounting. An empty normalized list with exclusions does not certify a clean scan.

Base/head comparison preserves one-to-one matching, so a duplicated finding cannot disappear behind one baseline match. Existing debt is reported separately. The visible-item cap never silently discards the retained remainder; totals, retained items and per-group counts must agree under the documented suppression/deduplication rules.

Fingerprints support matching across line shifts and reindentation. They are not semantic equivalence proofs, scanner signatures or attestations. A report's absence of findings is not an application-security verdict.

## Finite implementation work

All tasks are `NOT_RUN`. No scanner integration or additional report format is required to close this scope.

| ID | Work | Acceptance |
| --- | --- | --- |
| LUC-01 | Freeze the public data contract and name | Select a repository/package name after checking ownership; record the supported SARIF subset, neutral model version, result statuses, exclusion semantics and inherited source attribution. |
| LUC-02 | Extract parsing and item identity | SARIF parsing, normalization and fingerprints work through the package entry; pack-specific JSON imports are absent; malformed reports and unsupported mappings remain explicit; Orchestra uses the same shared implementation. |
| LUC-03 | Extract comparison and prioritization | Caller-supplied configuration replaces the full catalog dependency; base/head matching, debt, deduplication, suppressions, ranking and retained results preserve the selected source semantics. |
| LUC-04 | Qualify fixtures in Linux/Azure CI | Source-relevant fixtures pass through the new package; verify line shift, changed snippet, duplicate baseline matching, overlapping sources, added suppression, exclusions, invalid report and cap/retained accounting. |
| LUC-05 | Install a tarball in an independent consumer | A job without Orchestra source installs the exact packed artifact, imports built ESM, checks declarations and compares two supplied SARIF fixtures under the pinned Node runtime; no scanner or Orchestra service is needed. |
| LUC-06 | Assemble the candidate receipt | Retain source SHA, version, tarball hash, public schema, supported-subset README, example input/output, dependency/license inventory and CI URLs; all required checks pass on that artifact; publication remains separate. |

LUC-02 follows LUC-01; LUC-03 follows LUC-02. LUC-04 and LUC-05 qualify the resulting package. LUC-06 closes the candidate. Reuse the existing MIT-licensed source with its applicable notices; review any copied dependency material as part of this finite inventory.

## Consumer proof and completion

The independent example supplies a base report, a head report and changed-line ranges. It must show a pre-existing finding in debt, a genuinely new finding in the review set, merged evidence for overlapping duplicates, and retained findings beyond the chosen visible cap. A second input with invalid SARIF must produce an explicit acquisition error.

Run this proof on Linux/Azure against the packed artifact with no checkout, workspace links or injected Orchestra services. Record the artifact hash and job URL. This preparation does not request local tests or macOS/Windows runners. Missing imports, unreadable fixtures, skipped checks and unresolved `workspace:`/`catalog:` dependencies do not satisfy LUC-05.

**Preparation is complete when this bounded scope and LUC-01 through LUC-06 are documented for review.** This file supplies that planning result.

**The standalone candidate is complete when LUC-01 through LUC-06 pass for one identified tarball.** Adding runners, an MCP server, more report formats, a scanner marketplace or the full Lucy workflow is separate work.

Current outcome: extraction `NOT_RUN`; external installation `NOT_RUN`; new package validation `NOT_RUN`; package/repository publication `NOT_RUN`.
