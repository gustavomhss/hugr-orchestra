# Native debit 10 · canonical card recognition

[Run 49455080449](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49455080449)
read DEBIT-1 and immediately dispatched the same card. The conductor denied the
dispatch because it had recorded no issue read for the canonical selector.

## Intervention

Start from dev at `c4ca60e2613c7162f953ae65a5e0d92376421882`.
Resolve card identity in one place for the board tool and the conductor.
Keep the existing successful-read requirement, write revisions, session scope
and project-only restrictions. Prove the new regression fails on the original
conductor and passes on the candidate before authorizing the native attempt.
Keep the 09 prompt, actual session inputs and first-refusal rule unchanged.

## Fixed scope

- Task `hugr-site-debit-10`. One manual launch from dev on attempt 1,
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
corrected conductor. It cannot be paired retrospectively with 06.

## Source record

Derived under the repository MIT license (LICENSE) at the base above from
`script/site-task-proof-09.py`, `script/site-task-proof-09.md`,
`script/site-proof-09-preflight.py` and `.github/workflows/site-proof-preflight.yml`.
The changes identify 10, include the shared resolver and conductor changes,
and qualify the new regression against both versions. The 09 sources, original
exercise, monitor, card verifier and review modules are unchanged.
