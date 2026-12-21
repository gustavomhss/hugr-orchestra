---
name: maestro-orchestra-work-workflows
description: How workflows are listed, drafted, approved and run through the governed chain, and which holds can stop a run.
internal: true
when: The owner asks what a workflow is, why one cannot run, how to run or draft one, or what a hold code means.
not-when: The owner asks about hooks (a different feature) or about ordinary dispatch to a seat.
covers: []
---

# Workflows

A workflow is a published Relay graph that Maestro can run with parameters. Only the published version runs.

## Reading them

`maestro_workflows` is read-only and Maestro only. Without arguments it lists published workflows: id, name, description, `publishedVersionID` and `parameters` (from `${name}` placeholders). With `workflow` (id or exact name) it resolves one. A match that cannot run appears under `unavailable` with a reason. The host adds package verification and cold review to the last step. A bound plan that still lacks the host checks `package-verification` and `cold-review` is unavailable with `WORKFLOW_GLOBAL_ACCEPTANCE_MISSING`.

## Drafting

`archie_draft_workflow` (`archie` only) saves an unpublished draft. It fails on lint errors, an invalid graph or a missing skill. In a folder that is not a git repository it says "Workflows need a git repository; this folder is not one." It never publishes or runs. Only the owner publishes.

## Running (governed chain)

Maestro loads the playbook `maestro-run-governed` first. Governed `maestro_*` tools are refused until it is loaded. The order:

1. `maestro_record_admission`
2. `maestro_catalog_context`
3. `maestro_record_plan_revision` (with `workflow` and parameters)
4. `maestro_record_context`
5. `maestro_record_validation`
6. `maestro_request_review` (plan stage, by `lucy`)
7. `maestro_present_approval`
8. `maestro_record_approval`: only "approve" or "aprovo" approves; "decline", "declino", "cancel" or "cancelar" declines
9. `maestro_grant_authorization`
10. `task` with `authorizationID`
11. A code-stage review, then resume

One authorization allows one dispatch. Preconditions: clean git tree, a reviewable delta of at most 262144 bytes, Atlas configured, Own fresh.

## Hold codes

`WORKFLOW_CODE_REVIEW_REQUIRED`, `WORKFLOW_CODE_REVIEW_UNADDRESSED`, `WORKFLOW_CODE_REVIEW_REJECTED`, `WORKFLOW_TRANSITION_ESCALATE`, `WORKFLOW_APPROVAL_BINDING_MISMATCH`.

## Human approval steps

A native workflow can pause for an owner decision before, between or after work steps. Include at least one work step. The authority Session presents a one-time permission request. Direct the owner to check the version, step, task and instructions in that request. Never answer for the owner or treat plan approval, a chat message or a saved grant as the step decision.

On `WORKFLOW_APPROVAL_REFUSED` or `WORKFLOW_APPROVAL_TIMEOUT`, report the hold. A rejection, Stop or 15-minute timeout leaves the step unchanged. Resume the same task only when asked. A new attempt requires a new reply. Checks and final review still apply. A release of an escalated gate cannot grant approval.

## Limits
- Run, Use in chat, release, rerun and cancel all happen in Maestro's chat.
- Five of nine templates can run. Design, planning, research-v2 and spec-decompose still require unavailable profile tools.
- Seat availability does not waive workflow authorization or completion checks.
