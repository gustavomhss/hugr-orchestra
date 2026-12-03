# Read evolution: adversarial design review

Review date: 2026-12-03. Source baseline: `dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33`.

Three independent review tracks examined model ergonomics, correctness and evaluation design. These are design findings. No implementation, benchmark, UI test or production readiness is implied.

## Findings incorporated into the plan

| Concern | Design disposition | Proof still required |
|---|---|---|
| Minimizing fields can increase tool calls | Compare reference-led discovery with direct structural selection; preserve one-call known-symbol access. | Paired tasks with actual supported models. |
| References alone can make outline/delta/ranges unreachable | Specify the complete discovery and invocation workflow before freezing the public schema. Do not call a capability supported merely because an internal adapter exists. | Reachability cases and runtime examples for every operation. |
| New format means another global option | Use private adapters and bounded prepared actions; reject a format-specific top-level field by default. | Provider-visible schema inspection and model tasks. |
| A compact string can hide a complicated DSL | Use typed selectors and supplied references; no model-constructed opaque identifiers. | Invalid-input and ambiguity recovery cases. |
| Action menus can dominate short reads | No fixed menu on ordinary completed text; one required continuation plus at most two useful optional actions when justified. | Actual settled output/token measurements. |
| Capture before success can still observe different bytes | A failed read cannot confirm a baseline; a successful baseline must correspond to the acquired source version. Hash-before/hash-after alone does not prove absence of an ABA race. | Concurrent-change and failed-reread regressions. |
| Producer success does not prove final delivery | Final coverage is determined after generic registry bounding, including disjoint head/tail fragments. | Real filesystem → tool → registry → recovery tests. |
| A file descriptor or batch is not an immutable snapshot | Distinguish retained bytes, optimistic source verification and immutable Git sources; no accidental project-wide snapshot claim. | Change-between-pages and retained-fragment cases. |
| Session history does not prove active model context | Automatic delta requires proof from final request assembly after selection/compaction; otherwise use explicit delta or ordinary content. | Compaction, new-agent and history-selection cases. |
| LSP can be cold, absent or stale | Normal reads remain independent; explicit structural requests may use bounded discovery with revision validation and a useful fallback. | Cold/warm latency and stale-index fixtures. |
| Extraction can appear byte-exact | Label transformed representation and source anchors; source excerpts and extraction have different guarantees. | JSON/CSV/PDF/spreadsheet cases. |
| UI metadata can enlarge every model response | Separate detailed inspection data from concise model-visible decision information. | Provider request and UI inspection. |
| A smaller response can worsen the full task | Measure all calls, input and output tokens, retries, success and latency. | Paired model evaluation and raw results. |
| A new interface could win because its baseline still has bugs | Compare against the same corrected engine and safety properties. | Versioned C0/C1/C2 definitions and fixtures. |

## Contract questions to resolve before runtime implementation

- Choose the exact public candidate from the complete examples in design.md; count normalized provider schema and description tokens, not just top-level properties.
- Confirm that outline, baseline comparison and format ranges are reachable without a mandatory discovery call on ordinary reads.
- Confirm unambiguous source selection, stable units for offset/limit and explicit rejection of incompatible fields.
- Choose retention limits and the ownership/transfer policy using existing storage and permission boundaries.

These are implementation decisions with explicit acceptance checks, not requests to reauthorize the approved scope.

## Evidence status

- Static source review: completed at the pinned baseline.
- Independent design challenges: incorporated above.
- Concrete document review: pending until the package has an immutable commit.
- Corrective implementation: NOT_STARTED.
- Deterministic and integration CI: NOT_RUN.
- Model comparison: NOT_RUN.
- UI qualification: NOT_RUN.

A documentation commit may be approved as a plan. It must not be reported as qualification of the read implementation.
