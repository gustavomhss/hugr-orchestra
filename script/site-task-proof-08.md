# Native debit 08 · canonical card recovery

[Run 49438248322](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49438248322)
recorded an integer at creation and a quoted number on the next read. That attempt
ended without an implementation. Preserve its result and the original blind review.

## Intervention

Start from the merge of #2024 at `6d21f04e84b7d37feb339202593a73675f8a99ff`.
Use the actual returned `issue.ref` as the sole selector in `board_read` and
reuse it in `task.card`. Verify against the Maestro session export. Keep the
original typed handoff check, page identity checks and strict numeric validation.
Never insert or rewrite model arguments. Refuse mismatched identities and mixed
selectors. Record the first refusal, retries and any activity in flight.

## Fixed scope

- Task `hugr-site-debit-08`. One manual launch from dev on attempt 1,
  after successful credential-free qualification and review. Pin that exact
  source in the launcher. Verify dispatch history first. Interruption consumes
  the attempt. No second submission, fallback provider or paid model.
- Keep Ubuntu 22.04, the native sandbox, 25 minutes per job and a 480-second
  live turn. Only `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`.
  Generation cap 4096 per turn. Step caps Maestro 32, backend 16, lucy 16,
  archie 4. Keep the original permissions, inputs and seven tests.
- Initial SHA-256 `97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75`.
  Suite SHA-256 `2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629`.
  All three controls must pass outside the task workspace.
- Require all ten preparation stages, the actual board registry, positive
  Omni control, chat stream and selector controls, typecheck, guardrails,
  monitor and review controls, and a single confined probe with no model.

## Acceptance

Allow only the exact first missing-project response. Require project creation
and read, issue creation and matching page, then a single backend dispatch.
Only backend edits debit.py. Require all seven tests, unchanged inputs, clean
fixture, one local commit by Maestro, and one independent native quick PR
review by lucy returning APPROVE on that base, head and binary diff digest.
Check session identities, model, authorship, owner requests, child outcomes
and the final summary against the retained evidence. No remote fixture push
or merge. Human acceptance remains separate. This is a recovery run with a
changed runtime and selector. It cannot be paired retrospectively with 06.

## Source record

Derived under the repository MIT license (LICENSE) at the base above from
`script/site-task-proof-07.py`, `script/site-task-proof-07.md`,
`script/site-proof-07-preflight.py` and `.github/workflows/site-proof-preflight.yml`.
The changes identify 08, select and verify the canonical card, and add controls.
The prior runner, fixture, watch and review modules stay at their original paths.
