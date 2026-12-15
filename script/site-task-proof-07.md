# Native debit 07 · recovery protocol

This is a proposal for one isolated native run. The branch push qualifies
its environment without model credentials. Launch requires a separate decision
after review and integration into dev. Never rerun 06 or reuse its dispatch.

## Question

In [06](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49335802425)
the model supplied a quoted issue number. The first refusal ended the attempt
before implementation. Four frozen tests failed and no review took place.
Can Maestro use the new typed handoff, dispatch one implementation and obtain
an independent review of that exact commit?

## Fixed conditions

- Task `hugr-site-debit-07` starts at `5eeb46918250bbff8bd9765ed133c98e7e6f80b7`
  from #2017. Pin the qualified commit separately in the launcher. Record the
  launcher SHA and capture SHA, run ID, attempt and artifact digest.
- Preserve the 06 SQLite fixture, its instructions and all seven tests.
  Initial source SHA-256 is `97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75`.
  Test SHA-256 is `2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629`.
  Keep the three controls outside the model workspace.
- Use Ubuntu 22.04 and native confinement. Limit the job to 25 minutes,
  the live turn to 480 seconds and generation to 4096 tokens per turn.
  Use only `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`.
  Step caps are Maestro 32, backend 16, lucy 16 and archie 4.
- Check dispatch history before a single manual launch on dev. An interrupted
  run consumes the attempt. No fallback, paid model, repair or automatic rerun.

## Evidence required

1. Require all preparation steps, including two real board issue handoffs,
   rejection of quoted input, first-refusal termination, negative review
   controls, Omni process checks, guardrails, core typecheck and one sandbox
   probe. This establishes readiness only.
2. Allow only the exact initial missing-project response. After creation
   require project read, issue creation, the returned typed board_read
   arguments and a matching issue page before backend dispatch. The monitor
   observes root output asynchronously. Stop at refusal or retry and check
   the exported transcripts for in-flight activity. Never rewrite a tool call.
3. Require a single backend task, all seven checks, unchanged inputs, clean
   fixture and exactly one local commit by Maestro touching only debit.py.
   No remote push or merge of the fixture.
4. Require exactly one native PR review. Bind the host result to the base,
   head and binary diff SHA-256. Verify the backend and lucy lead exports
   against their parent and model. A blocked or non-APPROVE result fails.
   Inspect all transcripts, authorship, owner requests and the final summary
   independently before citing completion. Record human review separately.

## Interpretation

Preserve both 06 outcomes. This recovery has a changed runtime and prompt.
Keep it separate from any paired comparison. A new pair requires fresh
preregistration before either arm, equal budgets, isolated tasks and blind
review. Record wall time, active human minutes, interventions, total tokens
and measured cost. Incomplete work has only time to failure. A successful
fixture alone establishes neither customer productivity nor Desktop behavior.

## Source record

Derived under the repository MIT license (LICENSE) from
`script/site-proof-06-preflight.py`, `script/site-task-proof-06.py`,
`script/site-task-proof-06.md` and `.github/workflows/site-proof-preflight.yml`
at the base SHA above. Changes cover capture identity, typed arguments,
session and review checks, and their controls. The 06 launcher and sources
remain recoverable at their original pinned revisions.
