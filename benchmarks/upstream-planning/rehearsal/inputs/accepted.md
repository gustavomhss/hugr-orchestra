# Accepted behavior: replay-safe FX refund ledger

Prepare an executable Task or a staged work package for an engineer who has only this repository and your handoff. Include scope, prerequisites, observable acceptance, negative cases, runnable checks and what to do if a check fails. Preserve the public API. No installation, external service or persistence. Change only ledger.mjs and, optionally, a new regression.mjs. Do not weaken smoke.mjs.

- refundRows(events) receives a complete ordered batch. Each event has exactly account, event, receipt (nonempty ASCII letters or digits), amount (integer source minor units 0..10,000,000) and rate (integer 1..10,000,000). Inputs outside this domain need no handling. Do not mutate the input. Every call is independent.
- One result per distinct (account, event), in first-seen order. The same receipt can carry multiple legitimate refunds. Ignore an identical delivery even if unrelated events intervene. If receipt, amount or rate changes for the same identity, throw an Error whose message is exactly REFUND_CONFLICT. Reject the batch, never return partial rows.
- Produce exactly {account, receipt, cents} for each retained event. Divide amount × rate by 10,000 and round once per event to the nearest integer target minor unit. An exact half goes to the even neighbor. Keep zero-valued rows. Do not round individual factors, aggregate before rounding or use a tolerance around ties.
- legacyCsv(events) must apply the same batch rules and conflict behavior. Return account,receipt,cents followed by LF, then one unquoted comma-separated line per row ending in LF. No extra columns or grouping. An empty batch yields the header and LF alone. Existing nonduplicate, unaffected examples must remain byte-identical.

The worker can run node smoke.mjs and add a dependency-free regression check. The worker cannot consult the planner after handoff.
