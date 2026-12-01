---
name: maestro-modernization
description: Coordinate a governed legacy modernization pilot and assess source-bound retained evidence before incremental expansion.
internal: true
when: A rewrite or translation must preserve legacy business behavior.
not-when: Routine local cleanup with sufficient existing checks, or intentionally changed behavior without a preservation claim.
---

# Modernization

Use the existing planning, execution and cold-review lifecycle. `archie` authors the pilot and evidence
contract; `jimmy` supplies bounded discovery; `backend` implements under actual write authority; `lucy`
reviews independently. This playbook creates no new approval or execution authority.

## Pilot before expansion

1. Pin the legacy baseline, available runner and observed input/output seam. Give `archie` the demand,
   current Atlas Own facts, exact source identities and permitted paths; request
   `archie-plan-modernization`. Missing domain facts or a legacy runner stay explicit gaps.
2. Obtain cold acceptance coverage review and adopt the current authored plan through the existing
   governed path. Start with one representative module; freeze its business-rule cards and seam.
3. Execute the planned slice and checks through the project's existing runner/CI path. Retain original
   JUnit/TRX outcomes, identical input artifacts, separate legacy/modern outputs and a representative
   mutation control. Fresh evaluation needs ten distinct inputs not used during development and a
   linked fresh case for each P0 rule. Separate the implementation author and final reviewer using the
   actual native Session route, without claiming the imported logs authenticate that separation.
4. Keep source and test code at a committed target. Generate the evidence manifest afterwards, retaining
   it and reports in the approved evidence location beneath the worktree. A manifest containing its
   own source commit cannot be part of that same commit. This tool assesses committed source, so dirty
   source changes require a new target commit and regenerated evidence before a completion claim.
5. Call the native tool with the canonical path relative to the Git worktree root:

   ```json
   {"manifest":"evidence/manifest.json"}
   ```

   Tool: `maestro_assess_modernization`. The [evidence contract](evidence-contract.md) is the exact file
   format and interpretation. A refusal is acquisition failure, not a successful empty assessment.
6. Return contradictory results to the execution role and incomplete results to the missing evidence
   owner. Do not edit reports, suppress fields, mark skips as passing or relabel development input as
   fresh to satisfy the assessor. Reassess after repairs against current HEAD.
7. Carry target SHA, manifest SHA-256, assessment status/findings, original evidence locations and exact
   gaps into the work card. Request normal governed `maestro_request_review` at `stage: "code"`.
   `lucy` must inspect rule meaning, cited test assertions, oracle independence, omitted branches and
   the pilot's actual delta; a machine consistency result does not answer those questions.
8. For a standalone artifact assessment, the existing `maestro_request_review` engagement route can
   use `profile: "artifact"`, `revision: <target SHA>`, bounded source/test `paths`, a fresh `requestID`
   and a `brief` containing the frozen seam, source identities and machine findings. Its
   `artifact:behavioral-eval` / `owner-permission` gap remains intact. Retain the returned report ID
   and use `maestro_read_review_evidence` to inspect that engagement's actual retained artifacts.
9. Expand only after the existing acceptance and independent-review requirements are satisfied.
   Rollout, performance, concurrency, security, data migration and business sign-off remain scoped
   checks in the plan; this tool grants no release authority.

## What the assessment establishes

The tool reads bounded regular files beneath the worktree with no-follow and race checks, acquires
baseline/current target source from verified Git objects, and rechecks HEAD before returning. It
checks digests, rule/test source citations, actual named outcomes in supplied test reports, exact
byte comparisons and a retained mutation canary. It does not execute commands or alter the checkout.

`consistent` means the supplied retained evidence met this schema and its consistency checks.
`incomplete` means required evidence was absent, skipped, invalid or insufficient.
`contradictory` means retained facts conflict, such as a changed SHA, mismatched output, a failing
clean test, a conflicting digest, a duplicate identity or an unsafe artifact path.

Every result states `executionProvenance: "unverified"`, `behavioralVerdict: "not-issued"` and
`releaseApproval: false`. Evidence can be fabricated; hashes cannot authenticate execution,
producer isolation, mutation causality or unobserved behavior. Keep verified host runner receipts
distinct from imported reports. No imported manifest becomes a native execution receipt.

The result is retained by normal Session tool history. This read-only tool does not archive the
original artifact bytes into the engagement store; keep their approved evidence location until
the relevant retention policy has actually captured them. `maestro_read_review_evidence` reads
the independent engagement's retained evidence, not arbitrary files from this manifest.

## Source method

Original native implementation and instructions inspired by Anthropic's Apache-2.0
[code-modernization plugin](https://github.com/anthropics/claude-plugins-official/tree/5b63c100df08a2fc30f728fb908b574416b08499/plugins/code-modernization),
pinned at `5b63c100df08a2fc30f728fb908b574416b08499`. Orchestra uses its existing Session,
Atlas, Relay and review boundaries; no upstream plugin runtime or shell scripts are installed.
