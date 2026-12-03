# Read evolution

Status: **WP01–WP03 runtime increments are implemented and qualified within their declared deterministic scopes; later increments and actual-model evaluation remain pending**.

On 2026-12-03 the owner approved the four corrective findings and the full evolution: structural reading, versioned references, incremental rereading, usable continuations, format adapters, shared evidence, and an inspectable UI. The owner added a release condition: the tool must remain easy for models to use.

## Start here

- [Design](design.md): requirements, small public surface, invariants and architecture.
- [Work packages](work-packages.md): complete scope, dependencies, tasks and acceptance.
- [Model evaluation](model-evaluation.md): paired comparison against the corrected baseline.
- [Adversarial review](review.md): addressed findings and remaining proof obligations.
- [WP01 evidence](wp01-evidence.md): corrective source hashes, regression results and limits.
- [WP02 evidence](wp02-evidence.md): versioned continuations, retained replay, final coverage, review and CI receipts.
- [WP03 evidence](wp03-evidence.md): structural selections, source-bound symbols, pagination, independent review and CI receipts.

Source baseline: **dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33** on dev.
Plan PR: **#1838**, merged into dev at `eb5f5dd64983229b7f3bd57e9c76a7d2ebae6cc2`.
Corrective implementation: **read-fixes**, PR **#1839**.
Qualified WP01 runtime: **a241c1dc52b83cb0fad3eae2b3c66093ef1345a4**.
Prepared references and coverage: **read-evidence**, PR **#1842**.
Qualified WP02 runtime: **300245fad4ec10a6b07588e7b3ab47f7ef2c4517**.
Structural selections: **read-selection**, PR **#1845**; qualified runtime **08b01a3708c4fc7ccee848638586f6235a880208**.

Runtime guidance also belongs in the shipped tool description or runtime surfaces, as required by AGENTS.md; these documents alone do not ship.

## Current state

| Item | State |
|---|---|
| Current implementation review | WP03 crossed implementation review and closure recorded in wp03-evidence.md |
| Owner scope authorization | Recorded |
| Design and implementation breakdown | Prepared; independently reviewed with targeted corrections |
| Corrective implementation | WP01 implemented and qualified; see wp01-evidence.md |
| Revision/reference/coverage foundation | WP02 implemented for text and directories; see wp02-evidence.md |
| Structural selection | Implemented; source and deterministic gate in wp03-evidence.md; T03.5 model comparison pending |
| Deltas, adapters and UI | NOT_STARTED |
| GitHub Actions regression tests | WP03 broad gate: 241 passing tests/24 files; final changed-file gate: 25 passing tests/2 files and full core typecheck passed |
| Model usability comparison | NOT_RUN |
| UI qualification | NOT_RUN |
| Integration | PR #1839 records WP01; #1842 records WP02; #1845 records WP03 |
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

Begin WP04 explicit baseline comparison with exact scope and retained content. Preserve the current five-field interface and do not enable automatic reuse without final-request context-presence proof. WP00/T03.5 actual-model evaluation, model selection and provider-token accounting remain pending. Future adapters must implement and qualify their own source anchors and reachable selectors; they are not delivered by the generic reference service.

Tests run on GitHub Actions under repository instructions. Use Linux for scoped campaign tests. Static review is not runtime or model qualification.
