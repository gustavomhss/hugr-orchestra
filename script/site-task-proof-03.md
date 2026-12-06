# Native site proof 03 — frozen protocol

Prepared under the founder's “ok do it all” authorization for the V32 review.

## Question and outcome boundary

Can one native Maestro session delegate a small implementation to the backend
seat, obtain a committed result that passes adequate frozen checks, request a
valid independent native PR review of that result, and report its actual outcome?

This is a headless Python/SQLite fixture. It does not execute the site's
illustrative FastAPI/SQLAlchemy service, qualify Desktop or Relay, establish a
general success rate, prove transaction concurrency/nesting, or imply human
release acceptance. A quick review is a bounded code review, not exhaustive
security or semantic qualification.

## Frozen inputs

- Runtime base: `8e4b0cd98dd894dac5f1130387b5b2dfaf216bd2`.
- Task: `hugr-site-debit-03`.
- Provider/model: `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`.
- No paid fallback and no automatic workflow rerun.
- One dispatched attempt, eight-minute live wall limit, 4096 maximum generated
  tokens per provider turn, finite seat allowances.
- Only the backend seat edits `debit.py`. The fixture already isolates this work
  from any user repository; no new worktree promise is implied.
- The caller supplies an idle SQLite connection. The operation owns the
  transaction and leaves it closed on success or failure.
- Seven immutable tests cover success, immediate external state on failure,
  writer closure/state, later commit, subsequent reuse, insufficient funds and
  invalid amount.
- Before any model call, Linux CI must reject both the premature-commit mutant
  and the pending-writer mutant and pass the explicitly labeled deterministic
  transaction-owner control. That control stays outside the model's fixture.
- The original failed attempts and their inputs remain unchanged.

## Native execution

1. Capture source identity and qualify the frozen fixture without credentials.
2. Check the configured repository credential and exact model's catalog entry.
3. Start one native Maestro prompt. Its first work action delegates to backend;
   Maestro's agent configuration denies direct editing.
4. Backend reproduces the failure, changes only `debit.py`, runs frozen tests and
   returns observed evidence. A refusal is a recorded stop.
5. Maestro checks the return, runs the frozen tests and commits only the change
   locally. The initial commit has the immutable `proof-base` tag.
6. Maestro calls `maestro_request_review` once with `kind: pr`, `baseRef:
   proof-base`, `headRef: HEAD`, `tier: quick`. The runtime establishes the review
   context; an ordinary task to the review seat is insufficient.
7. Retain complete native transcripts, structured tool return, local commits,
   diff, frozen checks, hashes, limitations and all interventions.
8. Run the same acceptance tests independently with a minimal noncredential
   environment. Verify immutable inputs, allowed paths, clean final result and
   exact review binding. Report the actual result, even if incomplete.

The binding uses the native PR capture's exact committed-diff flags:
`git diff --binary --no-ext-diff --no-textconv --no-renames <base> <head> --`.
Git errors remain unavailable evidence, never a clean or unchanged result.
The final cleanup always stops this isolated runtime, including when transcript
export reopens it after an earlier timeout stop.

## Acceptance of this evidence

Require an observed backend child and implementation, no coordinator edits,
unchanged frozen inputs, only the authorized source change, all seven checks
passing, a completed native PR review with a host-validated card and identity
matching the final commit/diff, and a truthful final coordinator summary.

The website may describe a completed bounded native example only if all of those
conditions are observed. A model's prose, job exit success or passing tests alone
cannot satisfy them. The final editorial assessment is separate from raw output.

## Stops

Missing credential, unavailable model, provider error, runtime refusal,
owner-only authorization, timeout, changed frozen input, invalid review, failed
check or unsupported summary remain visible. The launcher defaults disarmed,
accepts only an explicitly dispatched first attempt on dev, and pins the capture
checkout before credential use. No repair or new attempt follows silently.

## Source basis

At the pinned runtime, `modules/maestro/coordination/src/v2/tools/review-pr.ts`
provides the native local-ref review request and validates its returned card.
`review-pr-evidence.ts` rejects an empty diff and binds base/head commits and diff.
`packages/core/src/review/catalog/entries.ts` defines quick review with bounded
scope. `packages/core/src/config/agent.ts` supplies per-agent permission rules.
