# Read evolution

Status: **WP01–WP06 implemented and qualified within their declared deterministic scopes; actual-model qualification blocked by an expired provider key; full epic findings recorded**.

On 2026-12-03 the owner approved the four corrective findings and the full evolution: structural reading, versioned references, incremental rereading, usable continuations, format adapters, shared evidence, and an inspectable UI. The owner added a release condition: the tool must remain easy for models to use.

## Start here

- [Design](design.md): requirements, small public surface, invariants and architecture.
- [Work packages](work-packages.md): complete scope, dependencies, tasks and acceptance.
- [Model evaluation](model-evaluation.md): paired comparison against the corrected baseline.
- [Adversarial review](review.md): addressed findings and remaining proof obligations.
- [WP01 evidence](wp01-evidence.md): corrective source hashes, regression results and limits.
- [WP02 evidence](wp02-evidence.md): versioned continuations, retained replay, final coverage, review and CI receipts.
- [WP03 evidence](wp03-evidence.md): structural selections, source-bound symbols, pagination, independent review and CI receipts.
- [WP04 evidence](wp04-evidence.md): explicit retained baselines, reconstructable changes and scope limits.
- [WP05 evidence](wp05-evidence.md): five bounded adapters, source identity and canonical navigation.
- [WP06 evidence](wp06-evidence.md): deliberate Task sharing and inspection UI.
- [Evaluation runner](evaluation/README.md): finite manifest, raw artifacts, accounting and reproduction.
- [Integration audit](integration-audit.md): full-suite failures, focused closure and actual baseline comparisons.
- [WP07 delivery state](wp07-evidence.md): integrated sources, qualified resumption and the remaining release gates.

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
| Current implementation review | WP01–WP06 crossed implementation review; integration follow-ups recorded in review.md |
| Owner scope authorization | Recorded |
| Design and implementation breakdown | Prepared; independently reviewed with targeted corrections |
| Corrective implementation | WP01 implemented and qualified; see wp01-evidence.md |
| Revision/reference/coverage foundation | WP02 implemented for text and directories; see wp02-evidence.md |
| Structural selection | Implemented; source and deterministic gate in wp03-evidence.md; T03.5 model comparison pending |
| Deltas, adapters and UI | Implemented in integration PR #1849; increment evidence below |
| GitHub Actions regression tests | Final combined Core gate: 147 passing tests/13 files, 4,040 assertions and full Core typecheck; prior increment gates retained |
| Model usability comparison | Blocked before task execution: both common probes returned HTTP 401, expired provider key; run 47159375070 |
| UI qualification | Nine decoder tests and seven actual DOM/benchmark tests passed; package/app typechecks passed |
| Integration | PR #1839 records WP01; #1842 WP02; #1845 WP03; #1849 integrates the remaining approved increments |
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

Renew the expired provider credential, launch the qualified bounded resumption, reconcile model outcomes and the remaining epic findings, then complete PR #1849. The failed preflight and all deterministic evidence are retained; no task-usability result has been claimed. The runtime contract is five fields and a 177-word shipped description. Automatic context-dependent reuse remains disabled; explicit baseline comparison, all five adapters and authorized handoff are implemented.

Tests run on GitHub Actions under repository instructions. Use Linux for scoped campaign tests. Static review is not runtime or model qualification.
