# Read evaluation credential resumption plan

Status: **QUALIFIED FOR RESUMPTION; awaiting credential replacement; no resumed calls launched**.

The first campaign, [47159375070](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070), has an immutable [evidence record](evidence.md). Both common probes received HTTP 401 “API key expired.” No task episode was attempted. Its two raw attempts and **$0.088575** of conservative reservations remain part of the evaluation history.

## Budget

Keep the originally approved ceiling at **$20**. Compute the new campaign allocation as:

`remaining = 20 - 0.088575 = 19.911425 USD`

Each of its six fresh ledgers receives `remaining / 6`, approximately **$3.318570833333…**. Derive that value; do not hard-code a rounded allocation. The existing per-episode cap, request-byte cap, call/time limits, token limit, model IDs, generation settings and pinned prices stay fixed.

New ledgers can start empty because their combined limits exclude the predecessor liability. Preserve the predecessor separately and add its reservation exactly once when reporting aggregate budget use:

`aggregateBudgetUse = priorReservedUSD + sum(currentLedgerChargesUSD)`

This quantity mixes metered charges and conservative reservations and must not be labeled observed provider billing.

## Implemented bookkeeping

1. **`docs/specs/read/evaluation/run.json`**: add an explicit resumption record containing the predecessor run ID, evaluated source SHA, complete-artifact digest, each historical ledger amount and their $0.088575 total. Keep `approvedMaximumUSD: 20`. The existing qualified runtime and unchanged contract remain pinned.
2. **`packages/core/test/fixture/read-evaluation-budget.ts`**: add a small allocation helper that rejects nonfinite, negative or excessive predecessor reservations and derives the remaining total and per-ledger limit. Budget admission must enforce that effective limit when validating restored ledgers as well as fresh ones; a stale full-sized ledger must fail before network access.
3. **`packages/core/script/read-evaluation.ts`**: freeze that allocation; initialize each new ledger with its reduced limit; report predecessor liability, current campaign charges and aggregate budget use separately. Check the aggregate against $20. Do not import or rename old attempt IDs.
4. **`packages/core/test/tool-read-evaluation.test.ts`**: add a focused regression proving all six new allocations plus the predecessor stay within $20, invalid carry values and stale full-sized ledgers fail before admission, and the predecessor is counted once.
5. Update the evaluation README with the resumption and immutable predecessor links. No public product code or schema change is required. The existing probe-prerequisite workflow and separate repetition-zero ledger transfer can stay intact.

## Qualification and launch

The scoped [qualification run 47165363976](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47165363976) passed on snapshot `f8877065c9dbb8e8af870517d71881806fb45e21` of implementation `c8182c5f76b330b02d08d72bebbda6c90736622c`. It ran 13 focused evaluator tests with 102 assertions and no failures, the whole-core typecheck, a dry freeze, all five canonical adapter replays (including both log-rotation phases), and no-call report assertions. Independent source review also passed. The temporary CI workflow and snapshot request are not product changes.

The dry manifest kept qualified runtime `5c5de69ba3f5950690afb4e805fc6dfae99b6d54`, 180 core episodes, 10 adapter episodes, eight probes, and normalized read-definition sizes of C0 1201 / C1 1343 / C2 4395 bytes for both providers. It derived the six-way allocation from the remaining amount: `19.911425 / 6 = 3.3185708333333337` USD per ledger. The generated report retained historical liability of $0.088575, current campaign charges of $0, and aggregate budget use of $0.088575. Its incomplete-experiment exit was expected and explicitly asserted; it is not a model evaluation result. The run uploaded `read-resumption-dry` for review.

No live credential or `RECORD=true` was supplied to this gate. The qualified runtime, schemas, scenarios, provider profiles, prices and paid workflow remain unchanged. No further broad product suite is required solely for this bookkeeping change.

Once the owner has replaced the expired GitHub Actions secret, root can create a new reviewed source commit and trigger a new first-attempt workflow. The previous failed run must remain intact; its report must not be overwritten or described as a completed benchmark.

The continuation still contains **180 pending core episodes, 10 pending adapter episodes and 8 planned accounting probes**. The two earlier failed authentication attempts are additional preserved preflight attempts, not completed definition probes or model task failures. Both new prerequisite probe jobs must pass before task admission. Any further authentication failure again persists evidence and stops admission within the reduced allocation.

The bookkeeping changes are implemented and qualified. The recorded campaign remains stopped; no resumed provider call has been made. Credential replacement is the remaining external prerequisite before root reviews the final source and launches the bounded continuation.

## Updated runtime pin after integration review

`run.json` now pins `5f9f75ddcad96177551f5b3188a2047f9e24b512`. Its targeted [Linux and Windows Read gate](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199282701) exercised both Git format suites and the evaluation harness. The pinned source's [Core typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199312625) also passed. The [dry replay on `b2e80703`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197072299) verified all 70 initial and eight accounting bodies against the archived experiment, along with canonical replays and the retained allocation. The later fixes preserve the published Read definitions, scenarios, model profiles, budget logic and schedule. The original failed authentication attempt and its $0.088575 reservation remain the campaign predecessor.
