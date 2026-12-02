---
name: archie-plan-modernization
description: Author a bounded legacy modernization pilot with source-cited business rules, exact behavioral seams, same-input comparisons, and independent evidence review.
when: Replacing or translating legacy code while preserving its externally observed behavior.
not-when: A local cleanup with adequate existing checks, or a feature whose behavior is intentionally changing.
---

# Modernization pilot

Author a plan within the existing `archie` remit. Maestro owns adoption, scheduling and authorization;
`backend` executes; `lucy` reviews cold. This recipe grants no execution or publication powers.

## Evidence before translation

Use the owner demand, baseline commit, observed source inventory, known inputs/outputs and existing test
results. Ask Maestro for bounded `jimmy` discovery when the acquisition is missing. Use current Atlas Own
facts and source identities for ownership; a rule card extracted from code is a cited hypothesis until its
meaning is reviewed. Do not invent a business rule to explain an incidental implementation detail.

Select one representative module with a bounded input/output seam for the pilot. Record its callers,
dependencies, state/external effects, error behavior, rounding, ordering, null/empty cases, encodings and
date/time behavior where they affect this seam. An unobserved dependency or unavailable legacy runner
is an explicit gap. Changes in behavior are separate acceptance decisions, never silently translated away.

## Plan contract

Carry the existing governed card headings and author these materials inside the assigned paths:

| Material | Required content |
| --- | --- |
| Baseline and target | Immutable baseline Git SHA; target source/test paths; source SHA-256 digests; exact write scope |
| Rule cards | Stable ID, P0/P1/P2 priority, Given/When/Then, baseline path/digest and 1-based line range, known uncertainty |
| Pilot seam | Exact input/output/error contract, dependencies, state reset and rollback; smallest meaningful representative slice |
| Named assertions | Assertion ID, rule ID, expected values/errors, target test path/digest/lines, suite ID and exact reported test ID |
| Case corpus | Retained identical input supplied to both implementations; separate original outputs; development versus fresh cases |
| Fresh cases | At least ten distinct fresh inputs disjoint from development, with at least one fresh assertion-linked case per P0 rule |
| Test teeth | One representative mutation in a disposable copy; changed source bytes and the same named clean assertion failing |
| Runner evidence | Project-approved runner/CI route, environment and source identity, original JUnit/TRX reports and logs; failed/skipped/unavailable cases remain visible |
| Acceptance | Native retained-evidence assessment, independent semantic review, applicable performance/security/integration checks, rollout and rollback criteria |

Require value/error assertions, not just rule IDs in test names. Do not generate a second copy of the
production algorithm as the expected-value oracle. Give the fresh-case task only the frozen seam and
rule cards, and keep the final semantic reviewer separate from the implementation author. State what
the actual host can and cannot establish about that separation.

## Native route

1. Propose discovery and rule review, bounded pilot implementation, corpus/tests, fresh evaluation, cold
   review, then incremental expansion. Do not schedule mass translation before pilot evidence is assessed.
2. Delegate runner commands to the execution role under the project's instructions. If tests are CI-only,
   preserve that route. Evidence assessment itself executes no producer commands.
3. Include an `evidence/manifest.json` work product using `modernization-evidence-v1`. Maestro loads
   `maestro-modernization` for the complete native contract and calls
   `maestro_assess_modernization({"manifest":"evidence/manifest.json"})` after the source commit exists.
   The manifest and reports are retained after that commit, so their embedded target SHA is not circular.
4. Route code and assertion semantics to the existing cold `lucy` review. Supply the demand, frozen seam,
   rule/source identities and machine findings, never the author's reasoning transcript as the oracle.
5. Propose expansion only when pilot gaps have been resolved or explicitly accepted under the existing
   governance process. A JSON status does not adopt the plan or approve a release.

For a repeatable adopted process, draft a Relay workflow through `archie_draft_workflow`, retaining exact
parameters and write paths and the existing final host checks. The draft remains unpublished. Do not add
an alternate workflow engine or import upstream executable plugins.

## Honest completion

The native assessor returns `consistent`, `incomplete` or `contradictory` for **retained evidence**.
It pins current committed HEAD, checks cited source and file bytes, named test outcomes, exact output
comparisons and the retained canary. It always reports execution provenance as unverified. Imported
files do not prove that commands ran, inputs reached both programs, a mutation caused the failure,
the evaluator was independent, all rules were discovered, or behavior is equivalent on unseen inputs.
Record those limits alongside current runner receipts and cold findings. Never relabel a missing check
as successful or call this a behavioral proof.

## Source method

Original Orchestra integration inspired by the pilot, rule-traceability, fresh-case and mutation-control
patterns in Anthropic's Apache-2.0 `code-modernization` plugin at
`5b63c100df08a2fc30f728fb908b574416b08499`:
https://github.com/anthropics/claude-plugins-official/tree/5b63c100df08a2fc30f728fb908b574416b08499/plugins/code-modernization
No upstream executable code or Claude-specific workflow runtime is installed by this recipe.
