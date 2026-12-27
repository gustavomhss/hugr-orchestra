# Rivet: one context lifecycle, one identity

**Status:** Accepted identity and compatibility decision.

## Decision

Rivet is the public name of the existing session context lifecycle: early successful summaries, masking of eligible old tool output, and authorized retrieval of retained history. Its optional final-wire observation and closed recorded decision context are capabilities of that same lifecycle. There is no independent Frontier product, second context engine, new retrieval service, or new acquisition/authorization layer.

The lifecycle is on by default. The final-wire feature is off by default and must be explicitly selected at the host. Its two positive modes are:

- **Shadow:** observe exact native whole-file UTF-8 read-result residency at the acquired revision, without changing model-facing requests or tools.
- **Facts:** the same observation, plus a bounded host-authored part for eligible, current, closed recorded Maestro admission, proposed-plan and validation states not already sufficiently visible. It requires exact canonical record/current-input binding, live configured permission and admission checks, and existing capacity/headroom. It abstains on uncertainty. Recorded state is not evidence of a current worktree, test execution, approval, authorization or a model's understanding.

## Configuration compatibility

| Project configuration | Meaning |
| --- | --- |
| Neither spelling present | Enabled lifecycle, summary trigger `0.4`. |
| Canonical `rivet: { enabled?, trigger? }` | Configure lifecycle. |
| Legacy `continuity: { enabled?, trigger? }` alone in the effective document | Same setting, accepted for compatibility. |
| Both in the effective document; normalized settings equal | Accept their common settings. |
| Both in the effective document; normalized settings differ | Fail closed to disabled lifecycle (plain compaction), trigger `0.4`. |

Defaults fill omissions. The strictly accepted trigger range is `0 < trigger < 0.7`; an out-of-range trigger uses `0.4`. The latest/highest-priority document specifying either key wins as a whole, preserving prior document precedence; earlier documents do not fill individual fields. A disabled lifecycle disables eligibility for optional decision context too.

The host-only process switch is `ORCHESTRA_RIVET_DECISION_CONTEXT` with exact allowed values `off`, `shadow` and `facts` (default `off`). When it is unset, the legacy `ORCHESTRA_FRONTIER` spelling supplies the fallback. When both are set, raw strings must agree and be valid; disagreement, empty or invalid modes result in `off`. This is not a project configuration field, global experimental flag or grant of permission. External engines, fixed or constrained execution and other ineligible paths retain their existing contract.

## Retained interfaces and data

- `context_recall` and `context_compact` names, schemas, authorization and limits stay unchanged.
- The existing `@orchestra/continuity` package, contribution ID, internal Continuity/Frontier module names and trace keys `orchestra.frontier.*` stay unchanged. These are compatibility/implementation identities, not parallel product names.
- Checkpoint markers, aliases, archive references, content-addressing, storage/schema formats, source receipts and history are not rewritten or migrated.
- Historical documentation and unrelated Atlas frontier terminology are not renamed. The context guide path and existing inbound anchor remain valid.

Rivet observes what is actually lowered into the final normalized request. An alias, stub, summary, matching text, or provider-executed receipt alone does not attest that the exact original is visible. Persisted mask membership is applied only on eligible requests where recall is available. An exact original may be visible despite known mask membership. A known mask is neither an exact projection nor a retrieval guarantee. Compaction alone does not invalidate aliases for retained history, but retention, availability and access still determine whether they resolve. Recall remains subject to current authorization, retention, archive scrubbing and availability; it must not fabricate missing material. The optional stage neither acquires evidence nor makes a model call, invokes a tool, adds a new tool, grants access or rewrites durable history.

## Boundaries

CodeMode executes code-based tooling subject to its own authority. Lean is zero-loss output-noise reduction with retained original retrieval, not a semantic compressor. HuGR Composer supplies composable backend building blocks. Atlas owns durable cross-session project knowledge and can receive existing governed exports; Rivet's existing runtime archive and recall implementation serve the session. Export does not assign Atlas authority or custody over all runtime records. Relay governs workflow steps and their evidence-backed decisions. Rivet does not subsume any of these roles.

This consolidation changes identity and compatibility resolution rather than introducing a new execution mechanism. It does not establish model-quality, billed-token, cache, actual provider usage or deployment claims; fixture observations stay distinct from measured production behavior. No activation, migration of existing records or new release is implied by the identity decision.
