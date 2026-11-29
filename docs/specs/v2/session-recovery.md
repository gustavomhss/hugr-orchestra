# Single-process Session recovery

## Scope and ownership

Durable prompt admission and process-local drains remain separate. A provider attempt has a durable identity; a drain does not. No distributed execution or lease expiry is introduced.

The execution service holds `BEGIN EXCLUSIVE` on a private connection to a sibling SQLite database for its entire lifetime. The sibling name derives from the canonical application database filename. It is never deleted or replaced. A paused live owner retains the operating-system lock; a killed owner releases it. The application database is not locked by this fence. A private `:memory:` database needs no cross-process fence. Named/shared memory databases, hard-linked database aliases and unknown store identities fail closed because there is no supported persistent ownership boundary for them.

Startup reconciliation runs only after this ownership fence is acquired. A different process token or an expired heartbeat never proves the old owner is dead.

## Durable evidence

Prompt admission stores its local wake intention in the same transaction as the admitted event. `resume:false` remains admit-only. Historical admissions without this field default to no recovery wake; migration never guesses that an old prompt was meant to execute.

Before promotion, each provider attempt records its identity and step. Promotion and step reset are committed together. A dispatch marker is persisted before entering a provider/host or a compaction path that may invoke one. It means dispatch may have occurred; it never claims a request definitely reached the provider. Completed attempts persist their continuation step before the next attempt begins.

Tool intent is journalled before Orchestra invokes a tool or releases a hosted authorization. Provider-executed calls observed in a stream also acquire evidence. A genuine tool-result event and its settlement receipt commit together. Synthetic cancellation/error cleanup does not count as evidence that an external effect did not happen. Authorization without a known receipt remains uncertain.

## Recovery decisions

An admitted wake that was never promoted is safe to schedule. A prepared attempt with no dispatch marker can resume from the persisted projected history and step. A durably settled attempt whose continuation is pending can continue. A dispatched attempt without a durable terminal settlement is held, even if all observed tools have results: the provider or hosted engine may have done unobserved work. Any unresolved tool intent holds the Session as well. Held Sessions accept admission but cannot execute another provider/tool attempt.

Ordinary caught failures and cancellations settle the attempt when all tool outcomes are known. They are not automatically retried. A process crash leaves evidence for startup to classify. Existing pre-journal running tool projections are held on upgrade rather than marked as if their effects were absent.

## Explicit reconciliation

`GET /api/session/:sessionID/recovery` returns the current state and latest attempt with tool evidence. `POST /api/session/:sessionID/recovery/reconcile` identifies the exact held attempt, supplies a bounded review note, and supplies one bounded receipt for every unresolved call. Receipts may honestly say `unknown`; acknowledging uncertainty does not turn it into success or failure. Validation and stale-attempt checks precede all writes.

`stop` resolves the hold without scheduling model work. `summarize` permits exactly one terminal no-tools turn over the recorded evidence and then stops. Neither action replays a tool, blindly retries the interrupted attempt, or promotes the pending inbox. Both retain the original evidence and a durable synthetic explanation in the transcript. A later explicit user prompt can start new work with that explanation present.

A required context-compaction transition retains the summary's terminal authority in durable continuation state. Rebuilding its request cannot reopen tools or consume the inbox, including after a restart. The summary does not reconcile or advance an attached workflow.

The recovery route uses the existing authenticated, Session-location API surface. This contract does not grant authority to invent evidence about external systems. Tool receipts identify observations supplied by the reviewer; they remain distinguishable from runtime receipts.

## Validation

Hosted fault tests cover admission versus wake, admit-only restart, promotion before dispatch, dispatch before response, a tool effect before receipt, settlement before continuation, stale/partial reconciliation, terminal summary, and concurrent ownership. Actual subprocess tests use Omni, pause a live owner, refuse a contender, kill the owner, and reacquire the same lock inode. Benchmarks and tests run in GitHub Actions.
