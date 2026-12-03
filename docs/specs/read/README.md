# Read evolution

Status: **design prepared; implementation and qualification not started**.

On 2026-12-03 the owner approved the four corrective findings and the full evolution: structural reading, versioned references, incremental rereading, usable continuations, format adapters, shared evidence, and an inspectable UI. The owner added a release condition: the tool must remain easy for models to use.

## Start here

- [Design](design.md): requirements, small public surface, invariants and architecture.
- [Work packages](work-packages.md): complete scope, dependencies, tasks and acceptance.
- [Model evaluation](model-evaluation.md): paired comparison against the corrected baseline.
- [Adversarial review](review.md): addressed findings and remaining proof obligations.

Source baseline: **dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33** on dev.
Working branch: **read-evolution**.

Runtime guidance also belongs in the shipped tool description or runtime surfaces, as required by AGENTS.md; these documents alone do not ship.

## Current state

| Item | State |
|---|---|
| Current implementation review | Completed, static analysis |
| Owner scope authorization | Recorded |
| Design and implementation breakdown | Prepared; independently reviewed with targeted corrections |
| Corrective implementation | NOT_STARTED |
| Advanced implementation | NOT_STARTED |
| GitHub Actions regression tests | NOT_RUN |
| Model usability comparison | NOT_RUN |
| UI qualification | NOT_RUN |
| Merge / release | NOT_DONE |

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

Build the WP00 regression fixtures, then implement WP01. The common call must need no new argument. Do not delay existing bug fixes until every expansion is ready.

Tests run on GitHub Actions under repository instructions. Use Linux for scoped campaign tests. Static review is not runtime or model qualification.
