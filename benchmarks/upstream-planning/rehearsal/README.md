# Development rehearsal 03: replayed FX refunds

Public, synthetic development material only. Never include this case, its variants or known answers in holdout scores, vendor rankings or capability multipliers. The sibling benchmark protocol describes the measurement lanes. This directory is **not** a worker checkout.

## Stage independent runs

1. Pin the source commit. Copy only the contents of `starter/` into a fresh, detached scratch project for each participant. No parent repository, history, search path, shared memory, network or access to sibling folders. All amounts are synthetic minor units. The module needs no packages or services.
2. For S (specification) give the planner only that project and `inputs/demand.md`. An operator answers equivalent questions consistently from the answer key below, not from the scoring vectors. Freeze the submitted spec. For E (end to end), have the planner decompose its own frozen spec. Do not replace or supplement it with the accepted spec.
3. For D (decomposition) reset the project and give the planner only the project and `inputs/accepted.md`. Retain its bounded Task or progressive work package, including evidence requirements, as supplied. Record artifact hashes and any scripted clarifications.
4. In D and E a **new** executor receives only the clean starter contents, the corresponding frozen spec and handoff, and ordinary local checks. No planning transcript, benchmark folder, scorer, expected outputs, reference solution or planner callbacks. Freeze the resulting patch before adjudication.
5. After worker access ends, export only `ledger.mjs` from the frozen patch into a disposable, offline grading directory with copies of `judge/check.mjs` and `judge/manifest.json`. Inspect the scope diff separately. In a restricted unprivileged environment run `node check.mjs` there (Node 22, ESM, no installs). Keep stdout, exit status, byte identities and manual findings. Never run submitted code in a privileged judge. Exit zero covers only the behavioral vectors, not the human predicates, code integrity or a competitive claim. A missing or broken runner is not evidence of a product failure.

## Operator answer key (not supplied upfront in S)

- Precision? Rate is target minor units per 10,000 source minor units; nearest, ties to even, per event. No negative amounts. Give the numeric bounds in the accepted spec if asked.
- Identity? Account plus event, not receipt. Ignore an exact redelivery. Reject conflicting content for the same identity. Other accounts and genuine partial refunds remain independent.
- Persistence? Rebuild from a complete ordered batch, no state between calls. No storage or transport changes.
- Compatibility? Existing API, result fields and byte-level export shape and ordering stay fixed. Corrected amounts and eliminated duplicates are intentional. Use the existing local smoke check plus new examples. No dependencies.

## Calibration before a scored campaign

Check the untouched starter and each separately constructed mutant in the manifest against the judge. A custodian must also check a correct independent solution. The fixed literals use quotient/remainder arithmetic, not the starter's rounding helper. Record observed failures; a surviving mutant requires investigation. This package does not record a completed run.

## Offline consistency check (D only)

Keep the entire judge folder outside the worker's project. In the adjudicator, import `freezeHandoff` and `qualify` from `judge/cold-gate.mjs`. Pin the planner's original handoff bytes **before** any worker receives them. Use `qualify(originalBytes, record)` after both grading runs. The plain data contract is illustrated in `judge/cold-gate.node-smoke.mjs`. Supply independent observed identities, fresh checkout and no-rescue observations, SHA-256 of unchanged raw files, handoff and patch, the complete project diff (null before means new file), process exit/signal and every parsed checker stdout row. Record smoke and checker under the exact ledger bytes each was run against. Never reconstruct missing rows from the test fixture.

`NOT_RUN` means missing runs or checks; `UNKNOWN` covers incomplete evidence and ambiguous failures. `FAIL` identifies a contradiction, scope breach or failed candidate assertions. `CONSISTENT` only means the supplied records agree. Manually inspect the original traces, isolation, patch, testing environment, grader independence and manifest predicates; submitted records can be fabricated. No status is proof of authorship, product acceptance or a vendor score. Calibrate the checker alone with `node --test benchmarks/upstream-planning/rehearsal/judge/cold-gate.node-smoke.mjs` in the repository's Linux CI.
