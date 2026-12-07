---
name: session-core-maintenance
description: Maintaining the V2 session run coordinator - wake, interrupt and failure semantics and the tests that pin them. Use when changing packages/core/src/session/run-coordinator.ts, packages/core/src/host/session-execution.ts or its session/execution/local.ts compatibility entry.
---

# Session core maintenance

Code: `packages/core/src/session/run-coordinator.ts` (per-Session serialization), `session/execution.ts` (port), `packages/core/src/host/session-execution.ts` (canonical routing to the runner) and `session/execution/local.ts` (compatibility). Spec: `docs/specs/v2/session.md`.

## Wake and interrupt

- `wake` while a drain runs only sets `pendingWake`. It reports durable inbox work admitted after the drain began, and the coordinator cannot see the inbox, so that flag is the only thing that will promote it.
- `interrupt` stops the drain and leaves the inbox alone. A wake recorded before or during the interrupt still runs one follow-up (`settle` creates the successor). Do not clear `pendingWake` in `stop`: the steer would stay pending until an unrelated wake. `{ discardPending: true }` exists for a Session being removed; `V2Session.remove` should pass it.
- A wake for a Session that no longer exists is a no-op in `host/session-execution.ts` (the canonical provider behind `session/execution/local.ts`); only a forced `run` of a missing Session is a defect.
- A failed drain also gets one successor when a wake arrived meanwhile. Inputs already pending before that drain began are not re-woken after a caught failure. A recovery hold prevents the successor from starting provider work until an explicit review.

## Crash recovery

`docs/specs/v2/session-recovery.md` is the execution/retry policy. The local execution service acquires the lifetime SQLite ownership fence before reconciling attempts. A heartbeat, absent in-memory coordinator entry or changed process token is never proof of a dead owner. Never unlink the sibling lock database.

`SessionInput.admit` persists the local wake intention in the admission transaction. Keep `resume:false` admit-only. Only flagged pending inputs, prepared pre-dispatch attempts and durably settled continuations can restart automatically. The runner writes per-attempt intent before promotion and dispatch evidence before provider/host execution. Tool authorization and invocation acquire durable intent; real tool results and receipts commit together. Synthetic interruption failures must never clear uncertainty.

Held Sessions admit input but cannot execute another agent turn. Recovery review identifies the exact attempt, validates every unresolved tool receipt before writing, preserves unknown observations, and records a synthetic explanation. `stop` schedules nothing; `summarize` permits one terminal no-tools turn without promoting the inbox. New admissions after the review transaction keep their own wake. The public status retains the last review after later turns.

The Schema/Protocol contract is `SessionRecovery`; the generator must run after changes. The new SQL schema uses the official migration generator; the separate `hold_interrupted_sessions` data migration conservatively holds pre-journal running tools after the tables exist.

## History retention

`SessionHistory.entriesForRunner` keeps a decoded prefix and re-decodes the mutable boundary plus its appended tail. The LRU is limited by a 32 MiB estimated payload budget and 64 Sessions; an oversized window is returned but not retained. `runnerCacheStats` exposes aggregate retained cost and decoded row/UTF-8 payload counters for the hosted `script/benchmark-session-history.ts` harness. Cost is a stable UTF-16 payload estimate with entry overhead, not a heap measurement.

`ExecutionHost.state` serializes callbacks within the turn. Each callback must merge its own fields into the current supplied value; the SQL write preserves unrelated metadata keys.

## Tests

`packages/core/test/session-run-coordinator.test.ts` pins each rule with gates, no sleeps:

- "runs one follow-up for a wake recorded during it" and "promotes a steer admitted mid-drain after the drain is interrupted" (interrupt)
- "drops a wake ... with discardPending"
- "promotes an input admitted mid-drain with exactly one successor when the drain fails" and "does not chain successors when the successor of a failed drain fails too" (failure)

Run them with `bun run test:ci core test/session-run-coordinator.test.ts`.
