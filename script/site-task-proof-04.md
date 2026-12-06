# Native site proof 04 — corrected frozen protocol

The founder authorized implementation of the complete V32 review. After attempt
03, the user was explicitly informed that the prepared protocol had omitted the
mandatory board/card prerequisite and that a new bounded attempt would preserve
the failed record. This is a new capture, not a rerun of attempt 03.

## Question and scope

Can one native Maestro session prepare its real board/card prerequisites,
delegate the isolated debit implementation to backend, obtain a committed result
passing the seven frozen checks, request a host-validated native PR quick review,
and report the observed outcome accurately?

The fixture is Python/SQLite with an initially idle, reusable connection. This
does not qualify Desktop, Relay, the illustrative FastAPI service, concurrency,
nested transactions, typical model performance, billing or human acceptance.

## Frozen inputs and limits

- Runtime base: `98940a6eb5cbba11161f626a83b48b0e6e519cf1`. Product runtime is
  unchanged from `8e4b0cd98dd894dac5f1130387b5b2dfaf216bd2`; the intervening PR
  added the attempt-03 capture and updated its manual launcher.
- Task: `hugr-site-debit-04`.
- Model: `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`; no paid fallback.
- One explicit workflow dispatch, run attempt 1; no automatic rerun.
- Live command timeout 480 seconds; 4096 maximum generated tokens per turn.
- Seat limits: Maestro 32, backend 16, Lucy 16, Archie 4. The coordinator limit
  includes the now-explicit board preparation. Stop, export and cleanup have
  their separate bounded command timeouts; 480 seconds is not the whole-job time.
- Initial source and seven tests are byte-identical to attempt 03. Frozen test
  SHA-256: `2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629`.
- Before credential access, Linux CI rejects both negative controls with their
  exact expected failures and passes the labeled transaction-owner control.
  This control is outside the model fixture and is not a model implementation.
- Linux CI uses GitHub's available `ubuntu-22.04` image and installs bubblewrap
  and socat. It does not change the runner's AppArmor or sysctl protections.
  Native sandbox requirements remain enabled, with no unconfined fallback.
  The native launch probe below is authoritative about actual readiness.
- Before any model request, a credential-free probe in the same isolated XDG
  environment waits for the pinned native sandbox runtime and launches
  `/usr/bin/true` through `ToolSafetySandbox.confine`. Its 240-second bound is
  outside the live model interval. Failure stops before generation. This checks
  the native jail can launch; it does not claim coverage of every backend tool.

## Native prerequisites and execution

1. Read board project DEBIT. The exact absent-project response is an expected
   initial condition in this isolated fixture, not a successful read of data.
   Create that project only after observing its absence, using the native
   `board_project` tool and this fixture's repository path. Preserve the response.
2. Read the existing project successfully before creating an issue with
   `board_issue`, assigned to stable seat ID `backend`.
3. Use the returned issue number and reference. Read that exact issue with
   `board_read({project: "DEBIT", issue: N})`, where N is a JSON number. This
   successful issue read follows creation and precedes dispatch; do not assume N.
4. Dispatch `task` with `subagent_type: backend`, the returned `card` reference,
   and `writePaths: ["debit.py"]`. Only backend edits the source. No new worktree
   is promised; the fixture is already an isolated repository.
5. Backend returns its actual patch and check evidence without making a commit.
   Maestro inspects the result, independently runs the same frozen tests and,
   only after they pass, commits only `debit.py` locally.
6. Call `maestro_request_review` once with `kind: pr`, `baseRef: proof-base`,
   `headRef: HEAD`, `tier: quick` and scoped `prText`. Do not attach fields from
   another request variant or substitute an ordinary Task to the review seat.
7. Preserve complete transcripts, structured returned card and PR identity,
   exact final commits, all checks, refused calls, changes and limitations.
8. Independently verify the seven tests, immutable inputs, allowed paths, clean
   final result and exact native review binding. Always stop the isolated service
   at the end, including if export reopened it after a timeout stop.

The canonical committed diff is generated with the native flags:
`git diff --binary --no-ext-diff --no-textconv --no-renames <base> <head> --`.
Git failures stay unavailable evidence, never a clean or unchanged result.

## Acceptance and stops

A completed bounded example requires a real backend child and implementation,
no coordinator editing, unchanged frozen inputs, only the authorized committed
change, all seven checks passing, a native host-valid review card and identity
matching that final commit/diff, and a truthful final summary. A job's green
status, a passing test suite or a model's approval prose alone is insufficient.

Only the initial exact absent-project response is an expected preparation
outcome. Any other refusal, malformed argument, owner-only request, invalid or
unfinished review, failed check or timeout is retained as a stop. The harness
does not answer owner-only requests or alter the agent's result. No rejected
call is to be repeated. Attempts 01–03 remain available with their original
outcomes and immutable source identities.

## Source basis

The frozen runtime's `board.ts`, Task governance and Conductor define the card
and read prerequisites. The observed attempt-03 transcript establishes that an
absent project can be followed by native creation in this runtime; its error
must not be represented as a successful read. `review-pr.ts` and
`review-pr-evidence.ts` define the separate local-ref review request and binding.
No runtime permission, guard, tool schema or governance implementation changes
are included in this capture.
