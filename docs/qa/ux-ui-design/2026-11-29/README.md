# UX, UI and design remediation

The owner authorized addressing the complete audit on 2026-11-29. This campaign targets `dev`; publishing a release is outside its scope.

- `audit.json`: frozen 42-item audit, seven runtime investigations, acceptance criteria and source evidence.
- `status.json`: exclusive ownership, per-item disposition and validation evidence.

## Execution

Work starts at `e0e9896aba29cc6e3a5d91fbde0e8bc6077b84f6` in isolated branches `ux-campaign`, `ux-visual`, `ux-interaction`, and `ux-flows`. Changes are integrated serially, independently reviewed, and tested through Linux GitHub Actions. No tests run on the owner machine.

Session/timeline edits wait for the production baseline recorded in status.json. Before/after runs use the same scenarios, renderer and channel. All P3 refinements require explicit disposition; an unobserved runtime hypothesis is not reported as a reproduced failure.

Completion requires all audit IDs accounted for, scoped regression evidence, a reviewed integrated tree, the full epic gate, and merge into dev. Existing unrelated PRs remain owned by their current workstreams.
