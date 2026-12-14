# Native debit 06 · bounded capture

Status — approved scope, pending source qualification and review. The branch
workflow has no provider key. Its success cannot establish implementation,
review, merge, product readiness or a productivity improvement.

## Prior result

In run 47809572332 (artifact 16055965450), board_issue produced a numeric
issue number. Maestro supplied a string to board_read 27 times. It did not
dispatch an implementation. Four tests still failed, the diff was empty and
no independent review was established. Preserve this outcome.

## Preserved preparation failure

Run 49332432853 on fc207c85a8df28ac358a4ede16cf69d3736f6f82 passed all
eight board cases but the suite-level Omni control required a native process.
The board-only selection made zero spawns. Typecheck and sandbox were skipped.
Add the existing isolated Omni pair to that same command and require its suite
verdict. Keep the original eight tests and suite control enabled.

## Inputs and limits

- Task hugr-site-debit-06. Runtime base 7a32f2582a509f6507bf48c402d1bfb9f09e4410.
  Record the exact qualified source, launcher SHA, run and first attempt.
  The previous dev launcher selects 05 and must not be used for 06.
- Keep the original fixture, instructions and seven tests. Starting debit.py
  SHA-256 97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75.
  Test SHA-256 2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629.
  Confirm all three controls before any live work. Keep controls outside the task.
- One manual dev run after review, first attempt only, no reruns, Ubuntu 22.04,
  native confinement required, 25 minutes per job, 480 seconds for the turn.
  Use openrouter/nvidia/nemotron-3-ultra-550b-a55b:free only. No paid fallback.
  Generation cap 4096 per turn. Step caps Maestro 32, backend 16, lucy 16, archie 4.
- Require the reviewed immutable checkout and explicit task ID in the launcher.
  The runner records the exact launch identity. Check the dispatch history
  before launch. An interrupted run still consumes this attempt.

## Acceptance

The credential-free preparation checks two created issues through the actual
registry. Each read must return the right issue, including its ID, and quoting
a number must fail. Test first-refusal handling with a disposable process.
Record the guard, core typecheck and native sandbox results on the same SHA.

During the live turn only the first exact missing-project response is expected.
Require creation, project read, issue creation, the matching issue page and
a backend task in order. The monitor requests shutdown at the first observed
refusal or retry. It observes root CLI output asynchronously. Check exported
sessions for in-flight events, child failures and owner requests. Never count
a rejected or repeated call as success. Do not rewrite tool inputs.

Only backend may implement debit.py. Require all seven checks, unchanged
inputs, a clean fixture and one local commit by Maestro. Verify the returned
child identity and the single independent native PR review against the exact
base, head and canonical binary diff digest. Verify the verdict and final
summary independently. The job retains failures. No push of the fixture or
remote merge. Record human acceptance separately.

## Comparison boundary

For a paired result, preregister the team's usual method, reviewer, order,
isolated inputs and budgets before either measured run. Record all human
interventions, active minutes, wall time, token usage and measured cost.
Give the same reviewer anonymized diffs. An incomplete arm gets time to
failure only. The hand-written positive control is never a team baseline.
