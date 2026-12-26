# Automatic source outline: evaluation

## Contract

The native `read` tool selects a body-free symbol outline only for an implicit path-only read when all conditions hold: supported code extension, at least 180 lines in a fully captured UTF-8 source, at least three function/class/method declarations (up to one nested level), and a complete symbol index. Existing read permissions, credential scanning, revision guards and output budgets apply. `offset:1` is the explicit literal-source escape hatch. No new model-facing tool or parameter is introduced.

The initial policy deliberately does not auto-outline a file whose whole source cannot already be captured within the ordinary output budget. Such files keep the existing paginated path, pending an independently qualified single-acquisition optimization. A path-only read with no confident structural understanding also stays literal.

## Evidence levels

1. **Correctness gate:** regression tests verify literal fallback, no body in outline, exact expansion, stable revision, and an explicit full-read path.
2. **Payload-only fixture:** compare UTF-8 bytes (and, if available, actual tokenizer counts) of the first ordinary response against the first outline response. This does **not** measure total task tokens or inference costs.
3. **Task-level A/B:** replay at least 20 deterministic real coding tasks against the same pinned repository revisions, same model/settings and execution budget, comparing an explicit literal `read({path,offset:1})` baseline against path-only progressive reads. Record total input/output model tokens across **all** turns, number of tool calls and expansions, wall-clock duration, time-to-correct-patch, test success, failed/refused reads, and file correctness.
4. **Rollout gate:** no correctness regression or increase in incomplete conclusions; review median and p95 total tokens and latency, not just the first response. Break out small files, 500-line modular files, large monolithic functions, mixed top-level initializers, malformed syntax, non-code and missing LSP servers.

## Reporting

Every A/B receipt must include model/provider ID, settings, source SHA, task ID, selected path and reference revisions, output budgets, tool transcript digests, tests, latency origin, and all failed attempts. Do not infer improvements from the first-response reduction alone, or publish a percentage without task-level evidence. The offline fixture cannot substitute for real-model runs. No real-model A/B results are claimed in this PR.
