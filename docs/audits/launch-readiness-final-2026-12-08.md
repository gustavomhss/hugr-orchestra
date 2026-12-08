# Launch Readiness — final integration record

Date: 2026-12-08  
Integration PR: #1959  
Modular candidate: #1924

This record closes factual drift at the end of the Launch Readiness remediation campaign. It supplements, rather than rewrites, `launch-readiness-2026-12-07.md`: historical observations and receipts remain historical. Where this record describes a later scoped repair, it supersedes only the corresponding earlier open statement.

## Decision boundary

This is an **integration candidate**, not a release approval. The final merge is permitted only after the current virtual merge tree passes both repository guards and the exact Linux qualification matrix for Core, LLM, Server, Maestro, Desktop Bun, Desktop Node and App Shell browser tests. A result from another source tree, a skipped test, a focused fixture, a typecheck or a guard does not substitute for an applicable exact-tree test.

No public release, signing promotion, updater promotion or marketing readiness claim is authorized by this record.

## Integrated remediation

The stacked candidate reconciles the Launch Readiness fixes with the modular candidate without weakening the modular ownership boundaries. It includes:

- direct Google AI Studio Gemini routing with explicit provider completion semantics;
- bounded and redacted WebSearch provider transport;
- digest-refreshed, fail-closed configuration admission, including duplicate, unknown and mixed-format handling while retaining explicitly retired compatibility keys;
- fallback credential-key validation and serialized POSIX publication;
- truthful Bash timeout, truncation and background-deadline behavior;
- bounded capability MCP admission, hard request deadlines and fatal stdio shutdown;
- data-only packaged skill parsing, collision rejection and actual seat-by-seat runtime admission evidence;
- deterministic mandatory final Relay acceptance identity;
- bounded Desktop deep-link admission, trusted receiver checks, retained delivery and explicit renderer acknowledgement;
- current documentation of supported providers, seats, skills and platform limits.

## LR-16 — durable deep-link delivery

PR #1963 closes the remaining **source/runtime durable renderer acknowledgement** gap on top of the integrated candidate:

- every admitted batch receives a monotonic delivery ID for the lifetime of the Desktop main process;
- main retains one immutable in-flight batch until the exact trusted renderer acknowledges that ID;
- transport failure, navigation, remount, reload, crash or a lost acknowledgement cannot silently discard the in-flight batch;
- stale, malformed and foreign-window acknowledgements cannot clear work;
- pending and renderer-retained queues remain bounded;
- the Live tray uses the same ingress path;
- payload contents remain absent from diagnostics.

The contract is intentionally **at-least-once after renderer failure**. A route side effect and the main-process acknowledgement are not one atomic transaction. Consumers performing externally non-idempotent work remain responsible for a domain idempotency key; this implementation does not claim impossible process-spanning exactly-once execution.

Focused exact-source evidence for #1963 is workflow run `47980462499`: five Desktop tests and three App Shell browser tests passed, both package typechecks passed, and `guards` plus `atlas-guard` passed on `562d33cb120fbd31d3b2fa1e1d5f1ead4e5c936b`. Those receipts establish the scoped repair, not an installed-platform journey or the final stacked tree.

Disposition: **FIX_COMMITTED; exact stacked Linux qualification required; installed native journeys NOT_RUN**.

## Evidence retained as limits

The following remain outside this campaign's verified launch claim and are not waived:

- sandbox/isolation architecture and its proofs: issue #1933;
- macOS and Windows installed journeys for the new candidate;
- Windows ACL and code-signing qualification;
- live external-provider qualification with real provider credentials;
- CSP enforcement as an installed packaged-app claim;
- human-authored Relay workflow steps and authenticated durable human decisions;
- remote MCP cancellation/nonexecution guarantees not covered by the integrated fixes;
- historical Atlas corpus recovery/completeness owned by its separate campaign;
- public release, update-channel promotion and customer-facing launch approval.

Linux source/runtime evidence must be described as Linux source/runtime evidence. Historical macOS signing receipts remain historical and cannot qualify this candidate. Unsupported or unavailable evidence remains BLOCKED or NOT_RUN, never PASS.

## Final integration protocol

Before #1959 leaves draft status:

1. Resolve the current PR virtual merge and bind its two parent SHAs and Git tree.
2. Require exact-tree `guards` and `atlas-guard` success.
3. Run the seven independent Linux lanes named above against that exact virtual merge, permitting only test-request or supervised test-harness additions whose tree delta is independently verified.
4. Record counts, declared skips, Omni control and zero failures from the raw job logs.
5. Confirm no unresolved review thread, requested change, stale head, merge conflict or unqualified tree change.
6. Merge with an expected-head lease and verify the resulting candidate tree is byte-identical to the qualified virtual merge tree.
7. Recompute and qualify the outer #1924 merge against the then-current `dev`; do not inherit #1959 receipts unless exact tree equivalence is proved.

The same protocol applies after any subsequent documentation, test, source or base change. No result is relabeled across a different tree.