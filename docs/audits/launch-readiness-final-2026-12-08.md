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

Disposition: **SOURCE POLICY FIX_COMMITTED; scoped Windows ACL CI evidence recorded below; final #1959 qualification required; installed Windows journeys and Windows code signing NOT_RUN**.

## Child integration qualification — #1965

The residual PR merged as `36a9352652f393206471bffde259c781874948e3`. The actual merged tree and qualified virtual merge `fc2f06dc2e332ad448910322a9f43222163cd0c6` are identical: `e8a8f0c503397cd5c454c78ee1bca8066f1b8d00`.

- [Full matrix, run 48158420262 attempt 2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48158420262/attempts/2): terminal success, 103 applicable successful job names and one Atlas applicability skip. Attempt 1 had two cancellations, not assertion failures. The duplicate queued entries in the attempt-2 job listing were reconciled against the actual completed jobs and their original checkout/test logs.
- Windows Maestro 9/14: job `147834766107`, 67 pass / 0 fail across 12 files.
- Windows App Browser 1/3: job `147834766890`, 358 pass / 0 fail across 43 files.
- Windows Core 3/16: job `147834753733`, 412 pass / 0 fail; the checkout and invocation logs include `credential-windows-acl.test.ts` on the qualified virtual merge. This is scoped CI evidence, not installed Windows application qualification.
- Repository guards, Atlas guard, Native, scoped typecheck, Storybook and Nix evaluation succeeded. Omni artifact proof was skipped by applicability and is not a pass.

These are historical receipts for the child tree only. The parent PR #1959 targets `dev` directly and requires fresh qualification of its actual virtual merge, including any concurrent changes to `dev` and this record.

## Evidence retained as limits

The following remain outside this campaign's verified launch claim and are not waived:

- sandbox/isolation architecture and its proofs: issue #1933;
- macOS and Windows installed journeys for the new candidate;
- installed Windows filesystem/ACL journeys and Windows code-signing qualification (distinct from the scoped Windows CI test evidence above);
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
7. Verify that the merged `dev` commit contains the exact qualified tree. #1924 is already merged; #1959 is the outer integration directly into `dev`. Do not inherit child receipts across a different tree.

The same protocol applies after any subsequent documentation, test, source or base change. No result is relabeled across a different tree.
