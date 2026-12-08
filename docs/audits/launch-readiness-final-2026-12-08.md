# Launch Readiness — final integration record

Date: 2026-12-08  
Integration PR: #1959  
Residual closure PR: #1965  
Modular candidate: #1924

This record closes factual drift at the end of the Launch Readiness remediation campaign. It supplements, rather than rewrites, `launch-readiness-2026-12-07.md`: historical observations and receipts remain historical. Where this record describes a later scoped repair, it supersedes only the corresponding earlier open statement.

## Decision boundary

This is an **integration candidate**, not a release approval. The final merge is permitted only after the current virtual merge tree passes repository guards and the exact applicable qualification matrix for Core, LLM, Server, Maestro, Desktop Bun, Desktop Node and App Shell browser tests. A result from another source tree, a skipped test, a focused fixture, a typecheck or a guard does not substitute for an applicable exact-tree test.

No public release, signing promotion, updater promotion or marketing readiness claim is authorized by this record.

## Integrated remediation

The stacked candidate reconciles the Launch Readiness fixes with the modular candidate without weakening the modular ownership boundaries. It includes:

- direct Google AI Studio Gemini routing with explicit provider completion semantics;
- bounded and redacted WebSearch provider transport;
- digest-refreshed, fail-closed configuration admission, including duplicate, unknown and mixed-format handling while retaining explicitly retired compatibility keys;
- fallback credential-key validation, serialized POSIX publication and a Windows owner-bound DACL policy;
- truthful Bash timeout, truncation and background-deadline behavior;
- bounded capability MCP admission, hard request deadlines, remote HTTP cancellation proof and fatal stdio shutdown;
- data-only packaged skill parsing, collision rejection and actual seat-by-seat runtime admission evidence;
- deterministic mandatory final Relay acceptance identity;
- bounded Desktop deep-link admission, trusted receiver checks, retained delivery and explicit renderer acknowledgement;
- enforced packaged-renderer CSP with a separate development observation boundary;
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

Disposition: **FIX_COMMITTED; exact stacked qualification required; installed native journeys NOT_RUN**.

## LR-17 — packaged renderer CSP

PR #1965 closes the source-policy gap for packaged renderer documents:

- packaged `oc://renderer` documents enforce the production policy directly rather than carrying it only as report-only telemetry;
- executable content is restricted to the application origin plus explicit WebAssembly compilation;
- arbitrary JavaScript `unsafe-eval`, plugins and objects remain denied;
- provider transport, worker, media and frame surfaces are explicit instead of falling through a permissive default;
- development keeps a non-breaking enforced minimum and observes the production policy through a report-only header.

Disposition: **SOURCE POLICY FIX_COMMITTED; exact stacked qualification required; installed macOS/Windows packaged journeys NOT_RUN**.

## LR-18 — remote MCP cancellation and nonexecution

PR #1965 adds executable evidence through the normal graph, catalog and tool path against a real sessionful Streamable HTTP MCP server:

- the configured request deadline reaches the remote handler as an abort;
- a delayed mutation does not commit after timeout and no late result leaks back to the caller;
- the same MCP session remains usable after the cancelled operation;
- cleanup is bounded and does not add production networking or lifetime behavior.

This proves the cancellation contract at source/runtime level. It is not a live third-party-provider or installed-platform qualification.

Disposition: **SOURCE/RUNTIME PROOF COMMITTED; exact stacked qualification required; live external MCP provider journey NOT_RUN**.

## LR-19 — strict legacy configuration compatibility

PR #1965 preserves intended compatibility without reopening permissive admission:

- current `trusted_projects` survives migration beside an old-format MCP server map;
- the retired standalone `autoshare` key is accepted only for migration and is dropped from the current document;
- unknown top-level and nested properties remain fail-closed and value-redacted;
- project-local MCP configuration still cannot approve its own trust boundary.

Disposition: **FIX_COMMITTED; exact stacked qualification required**.

## LR-20 — Windows fallback credential-key ACL policy

PR #1965 closes the Windows source-policy half of the fallback-key residual:

- the key and key-related staging/lock paths use owner-bound DACLs and protected file ACLs;
- applicable or inheritable Allow rules are accepted only for the current account, LocalSystem, local Administrators and owner-rights semantics bound to the verified owner;
- aliases, special files and unexpected hardlinks are rejected before migration;
- a valid existing key is protected without replacing or re-encrypting its bytes;
- publication remains atomic and loading retains canonical-parent, `lstat`, descriptor identity and single-link checks;
- the static PowerShell helper receives a minimized environment, bounded output and a hard timeout, and fails closed on unavailable or malformed inspection.

Linux policy tests and typechecking do not impersonate Windows filesystem behavior.

Disposition: **SOURCE POLICY FIX_COMMITTED; exact stacked qualification required; native Windows ACL execution and Windows code signing NOT_RUN**.

## Evidence retained as limits

The following remain outside this campaign's verified launch claim and are not waived:

- sandbox/isolation architecture and its proofs: issue #1933;
- macOS and Windows installed journeys for the new candidate;
- native Windows filesystem/ACL execution and Windows code-signing qualification;
- live external-provider qualification with real provider credentials;
- CSP behavior in an installed packaged application, distinct from the enforced source policy and tests;
- live third-party remote MCP qualification, distinct from the sessionful HTTP cancellation fixture;
- human-authored Relay workflow steps and authenticated durable human decisions;
- historical Atlas corpus recovery/completeness owned by its separate campaign;
- public release, update-channel promotion and customer-facing launch approval.

Source/runtime evidence must be described as source/runtime evidence. Historical macOS signing receipts remain historical and cannot qualify this candidate. Unsupported or unavailable evidence remains BLOCKED or NOT_RUN, never PASS. Focused receipts recorded on #1965 establish their scoped contracts only and do not substitute for the exact #1959 integration tree.

## Final integration protocol

Before #1959 leaves draft status:

1. Resolve the current PR virtual merge and bind its two parent SHAs and Git tree.
2. Require exact-tree `guards` and `atlas-guard` success.
3. Run the independent applicable qualification lanes named above against that exact virtual merge, permitting only test-request or supervised test-harness additions whose tree delta is independently verified.
4. Record counts, declared skips, Omni control and zero failures from the raw job logs.
5. Confirm no unresolved review thread, requested change, stale head, merge conflict or unqualified tree change.
6. Merge with an expected-head lease and verify the resulting candidate tree is byte-identical to the qualified virtual merge tree.
7. Recompute and qualify the outer #1924 merge against the then-current `dev`; do not inherit #1959 receipts unless exact tree equivalence is proved.

The same protocol applies after any subsequent documentation, test, source or base change. No result is relabeled across a different tree.
