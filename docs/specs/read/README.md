# Read evolution

Status: **WP01 and the WP02 text/directory foundation are qualified; structural selection, later increments and model evaluation remain pending**.

On 2026-12-03 the owner approved the four corrective findings and the full evolution: structural reading, versioned references, incremental rereading, usable continuations, format adapters, shared evidence, and an inspectable UI. The owner added a release condition: the tool must remain easy for models to use.

## Start here

- [Design](design.md): requirements, small public surface, invariants and architecture.
- [Work packages](work-packages.md): complete scope, dependencies, tasks and acceptance.
- [Model evaluation](model-evaluation.md): paired comparison against the corrected baseline.
- [Adversarial review](review.md): addressed findings and remaining proof obligations.
- [WP01 evidence](wp01-evidence.md): corrective source hashes, regression results and limits.
- [WP02 evidence](wp02-evidence.md): versioned continuations, retained replay, final coverage, review and CI receipts.

Source baseline: **dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33** on dev.
Plan PR: **#1838**, merged into dev at `eb5f5dd64983229b7f3bd57e9c76a7d2ebae6cc2`.
Corrective implementation: **read-fixes**, PR **#1839**.
Qualified WP01 runtime: **a241c1dc52b83cb0fad3eae2b3c66093ef1345a4**.
Prepared references and coverage: **read-evidence**, PR **#1842**.
Qualified WP02 runtime: **300245fad4ec10a6b07588e7b3ab47f7ef2c4517**.

Runtime guidance also belongs in the shipped tool description or runtime surfaces, as required by AGENTS.md; these documents alone do not ship.

## Current state

| Item | State |
|---|---|
| Current implementation review | Independent WP02 implementation review completed; material findings closed |
| Owner scope authorization | Recorded |
| Design and implementation breakdown | Prepared; independently reviewed with targeted corrections |
| Corrective implementation | WP01 implemented and qualified; see wp01-evidence.md |
| Revision/reference/coverage foundation | WP02 implemented for text and directories; see wp02-evidence.md |
| Structural selection, deltas, adapters and UI | NOT_STARTED |
| GitHub Actions regression tests | Latest WP02 gate: 178 passed across 16 files; full core typecheck passed |
| Model usability comparison | NOT_RUN |
| UI qualification | NOT_RUN |
| Integration | PR #1839 records WP01; PR #1842 records the WP02 foundation |
| Production release | NOT_DONE |

Do not report the campaign complete from a documentation commit or a green subset.

## Delivery order

1. WP00: baseline, fixtures and model-use evaluation harness.
2. WP01: corrective fixes and exact recovery.
3. WP02: source revisions, final coverage and prepared references.
4. WP03: code, Markdown and JSON selection.
5. WP04: changes and context-valid reuse.
6. WP05: CSV, spreadsheet, PDF, log and Git adapters.
7. WP06: shared evidence and inspection UI.
8. WP07: qualification, runtime documentation and integration.

WP00 fixtures and WP01 can progress without waiting for advanced formats. Later dependencies are recorded in work-packages.md. Preserve source SHAs, review findings and CI receipts for each implementation increment.

## Next concrete action

Begin WP03 direct code-symbol, Markdown-heading and JSON-Pointer selection, plus bounded explicit outlines. Preserve the qualified read/replay behavior and the current four-field surface until a concrete structural contract is implemented and evaluated. WP00's actual model-evaluation runner and model selection remain pending. Future structure/adapter producers must connect their own source anchors to WP02; they are not implemented by the generic reference service.

Tests run on GitHub Actions under repository instructions. Use Linux for scoped campaign tests. Static review is not runtime or model qualification.
