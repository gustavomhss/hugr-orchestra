# Proposed V2 selection locality correction

Status: engineering proposal, files prepared but no product, typecheck, test or CI executed. This is not a review vote or acceptance evidence. All base files are from runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`. The archived runtime and campaign state were not edited.

## Finding and scope

The current governed V2 port has three complete-candidate checks on every read:

1. `adapter-io/src/evaluation-manifest-binding.ts` requires every candidate observation to match the current host.
2. The same function loads and verifies every entry's artifact and receipt before selection.
3. `knowledge/src/ownership/read.ts` starts V2 traversal at every manifest entry, including disconnected entries.

Therefore changing a declared SDK input blocks an otherwise current Session closure. Expanding the candidate's inputs cannot remove this global-current-selection behavior and would broaden the dependency graph; it is not a fix for this reader issue.

The original source contract defines coherence for requested scope and declared required closure, and says local invalidity should not block independent valid scopes. This proposal interprets G2.2 RB-20's complete-inventory requirement as a preparation/attachment requirement and preserves that full default. Treating independent required closures within one admitted candidate as separable current selections is an explicit product fit decision; it still needs to be recorded and reviewed. It does not treat the failing old-R M5 observation as a pass.

Relevant pinned sources:

- [Ownership design, section 3 and AC-09](https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/modules/atlas/docs/design/genesis-ownership-plan.md)
- [G2.2 contract, RB-20](https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/docs/design/genesis-g2.2-contract.md)
- [V2 candidate binding](https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/evaluation-manifest-binding.ts)
- [Governed port](https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/ownership-access.ts)
- [CAS resolver](https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/knowledge/src/ownership/read.ts)
- [Attachment checks](https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/ownership-attachment.ts)

## Proposed semantics

| Boundary | Behavior |
|---|---|
| Native admission, attachment, preparation/finalization default | Continue to validate every required manifest entry. No selector is supplied. Existing disconnected mixed-authority regression is unchanged. |
| Governed current read/index | Resolve requested key or need, then follow candidate build dependencies. Navigation does not add required dependencies. |
| Shared boundary | Always check host policy/provenance, manifest hash and authority, candidate hash/scope/root/evaluation/runtime, roots and exact key coverage. Explicit authority input paths remain global even when an entry also declares them; observations outside all entry inputs remain global as a conservative fallback. |
| Selected closure | Check exact artifact/receipt mapping against candidate, live input versions, then body/result/contracts/reviews/dependency versions through the existing resolver. |
| Unselected local source/object invalidity | Does not prevent a compatible selected closure from serving. If that entry is later selected or required, it must pass its checks. |
| Corrupt/missing manifest, candidate, shared provenance or policy | HOLD or host refusal remains global. |
| Historical request through governed V2 port | Still requires current compatibility of the selected closure and shared evidence. `historical: true` labels a compatible response; it does not authorize stale-input serving. |
| Budgets | Same charge calls, descriptors and finite ledger implementation. No campaign budget or policy change. |

This classification assumes the complete manifest was admitted through the existing full checker. A local missing artifact after admission is not a change to the content-addressed manifest. A different manifest, candidate or carrier remains subject to the shared authority checks.

The new optional resolver mode is explicit and used only by the governed read/index adapter. The existing default V2 resolver remains full-inventory so admission and existing callers keep their original behavior. The low-level historical resolver behavior is unchanged; the governed selector continues to impose the live binding before calling it.

### Shared input overlap

Shared authority is not inferred only from the complement of entry inputs. The binding now derives explicit paths from the exact candidate plus content-addressed plan lineage: candidate `plan_path`; original plan `original_prepared`, `obligations`, each entry's `semantic_refs`, and implementation paths; obligation-set `normative_refs` and `oracle_refs`. Rebuild plans are followed through `original_plan`, with hash validation and cycle rejection. Every derived path must have a captured candidate observation, and its live version must match even if another entry declares the same path. Missing lineage, malformed references or missing observations refuse the binding.

This mirrors the authority-file capture performed by `prepareEvaluation`; expected versions remain those of the exact admitted candidate. It introduces no schema, credential, new authority file or state mutation. The oracle reference paths are checked as metadata; this engineering review did not read any reserved oracle contents.

## Files changed

- `adapter-io/src/evaluation-manifest-binding.ts`: optional key/need selection, exact candidate key/input-observation coverage, explicit shared authority paths derived from candidate and immutable plan lineage, selected required closure mapping/current-input checks.
- `adapter-io/src/ownership-access.ts`: pass actual query selection and explicitly request closure resolution after binding.
- `knowledge/src/ownership/read.ts`: additive optional `OwnershipReadOptions.evaluationSelection`; default integral behavior retained; index forwards the same option.
- `adapter-io/test/genesis-evaluation.test.ts`: extend the actual native synthetic admission fixture with separately declared finite consumer cases.
- `knowledge/test/ownership-evaluation.test.ts`: scoped-resolution and required-dependency regressions alongside unchanged full-inventory defaults.

## Regressions prepared, not executed

The adapter test uses real source files, native preparation, exact synthetic test bindings, native admission, host policy, disk CAS, composed port and durable finite budgets. Synthetic decisions remain explicitly test fixtures, not campaign reviewer decisions.

Prepared scenarios:

1. Change the input used by entry plus required evidence; affected read HOLD, disconnected navigation current read READY, independent index succeeds.
2. Historical affected read still HOLD; compatible independent historical read is labelled historical; restoring original bytes permits a labelled compatible historical response.
3. Remove an unrelated local artifact CAS file; selected compatible entry remains readable, selecting the missing artifact HOLD.
4. Change shared admission evidence that is also declared as the unrelated navigation entry's input; both selections and index HOLD. The independent entry does not declare that file, so this catches a complement-only implementation.
5. Remove the shared accepted manifest; both selections and index HOLD.
6. Low-level full-inventory resolution remains the default; explicit closure resolution selects only dependencies and still refuses a missing required dependency input.
7. The pre-existing disconnected wrong-authority test stays unchanged and must still pass.
8. Append a byte to the live plan source, also declared only by navigation; both selections and the independent entry index HOLD. The original fixture uses a placeholder plan file before isolated preparation so the overlap exists in the exact prepared package without creating a circular candidate identity.

## Required before adoption

A new explicit runtime revision is necessary; old R is not requalified retroactively. The new runtime identity changes the candidate binding, so a new prepared candidate, exact binding/admission decisions and governed admission are required. The source-selection and live-read evidence affected by this change must be repeated under the new identities without resetting old counters.

At minimum, CI must run the affected knowledge/evaluation and adapter native/evaluation suites, including existing attachment, source-drift, missing-entry, malformed-authority, isolation and finite-budget cases. The prepared regression additions have not been compiled or run, so their syntax, types and outcomes remain unverified.

After those product gates, the real bounded campaign canary must prove affected SDK/dependent refusal, independent current Session readability in the same actual source condition, and shared-boundary refusal. Stale historical readability remains unimplemented and must not be claimed as an outcome of this change. M5's original historical expectation still needs an explicit disposition if it requires incompatible-input history to be served.

## Deliverables

- `scope-local-v2.patch`: unified diff against the pinned R files.
- `base/`: exact source copies used for the diff.
- `proposed/`: isolated proposed files.

