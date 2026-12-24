# Context: continuity and Lean

Long sessions are where agents degrade. This guide covers the two parts that keep them sharp: continuity, which summarizes early and folds old tool output into recallable stubs, and Lean, which shortens noisy tool output while keeping the original. Read this when sessions run long or tool output is large.

## Context continuity

Reverting a session retains system context that the session already received. Before removing later messages, Orchestra folds their durable context updates into the session baseline and keeps the source snapshot. The next turn can still reconcile subsequent source changes. Older reverted sessions receive the same repair when their next turn prepares context, even if a source is temporarily unavailable.

Long sessions are where agents degrade: the window fills, old tool output crowds out the task, and a summary loses the detail that mattered. The core session has plain compaction. The continuity module, on by default, wraps it with the same summary prompt and checkpoint but changes when the summary is written, what happens to old tool output and what stays reachable.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/readme/continuity-dark.png">
  <img src="../images/readme/continuity-light.png" alt="Context continuity on a bar showing how full the window is: after the step that crosses 40% a summary pass starts and the next turn waits for it; at 70% old tool results outside the last five steps become one-line stubs, while failed runs keep their first 20 lines; every message and tool call keeps a short alias such as u12, a40 or t87 that context_recall fetches back word for word.">
</picture>

| | Plain compaction (`continuity.enabled: false`) | Continuity (default) |
| --- | --- | --- |
| When the summary is written | Only when the request no longer fits: window less the larger of the output reserve and a 20,000-token buffer, capped by the model's input limit | After the step that crosses 40% of the window (`continuity.trigger`, above 0 and below 0.7), in the background; the next turn waits for it |
| Old tool output | Gone from the request after compaction | Masked into one-line stubs past the masking limit, recallable |
| What the model sees | One checkpoint: the summary plus the last ~8,000 tokens, tool results in that tail cut to 2,000 characters | Compacted history, recent steps whole, stubs for older tool output |
| A detail the summary dropped | Lost | Recallable by alias or archive reference |

**The summary.** Same model, no tools, at most 4,096 tokens, five fixed headings: Objective, Important Details, Work State, Next Move, Relevant Files. A repeat compaction builds on the previous summary. Under continuity, a summary gone stale by the time it lands is dropped, and after three failures in a row the background pass stops.

**Masking.**

- Limit: 70% of the window, or the window less the output reserve if smaller.
- Tool results outside the last five assistant steps become a stub naming the call and an archive reference.
- A failed call (error or non-zero exit) keeps its first 20 lines before the stub.
- Still too big: everything except the latest message is masked.
- Stored messages are never rewritten, but the decision is saved: masked once, masked in every later request.
- Never masked: skill loads, todo lists, recalls, delegations, review requests, provider-run results. A seat that cannot call `context_recall` is not masked at all.

**Aliases.** User messages, assistant text and tool calls get short aliases (`u12`, `a40`, `t87`), computed from the stored history, so they stay valid after any number of compactions.

**Recall tools.**

| Tool | What it does |
| --- | --- |
| `context_recall` | Reads by alias, archive reference, stored message id or text query, or searches and lists the archive. Pages of at most 8,000 characters, labelled as data. Search is lexical (phrase, title and proximity ranking), no embeddings. |
| `context_compact` | Asks for compaction before the next turn. |

**Storage.** Masked tool results go to a content-addressed archive (SHA-256 chunks of at most 32 KiB, secrets scrubbed). Compacted messages need no copy; recall reads them from the stored history. Reference and mask events can be exported into the seat's Atlas folder (`.atlas/members/<seat>/context/<session>.jsonl`) with the bundle's record commit; chunk bodies go to `.atlas/blobs/` only in private repositories. If a source the summary depends on cannot be decoded or is missing, Orchestra builds a new baseline instead of guessing, at the cost of one prompt-cache miss.

### Optional final-wire observation and recorded facts

The existing Continuity strategy is the only engine for masks, archives, recall and background compaction. An optional host-side stage (Frontier) observes the request after both Continuity and the ordinary tool-history projection. It is disabled unless `ORCHESTRA_FRONTIER=shadow` or `ORCHESTRA_FRONTIER=facts` is explicitly set **and** the enabled Continuity capability is present. Plain/disabled Continuity and protected execution paths are unchanged.

Shadow mode checks exact native read-result residency using bounded process-local provenance for actual settled local whole-file UTF-8 reads. It changes neither the request nor the tools. An exact visible original is at the acquired revision, not proof that the mutable file remains unchanged or that the model read it. Only the already-loaded mask map can corroborate that a mask is known; that is not an exact projection or a recall guarantee. A checkpoint, alias, stub or equal source text does not prove original visibility.

Facts mode additionally permits a bounded host-authored part containing only closed recorded Maestro admission, proposed-plan and validation states for the actual same current direct input, under explicit configured allow and current read-only permission assessment (saved-only grants abstain), exact source/cut checks and no historical same-input seat, model or placement transition. These are recorded states, not current Git, a test result, an approval or an execution grant. If evidence is uncertain, the original result is already sufficiently visible, or the existing advisory/model-capacity headroom is insufficient, it abstains. The stage does not acquire evidence, call recall, launch new model requests, add a retrieval tool, write a transcript or introduce a second context engine. It does not establish model-quality, billing or cache savings.

### The same session, two ways

Forty steps into the double-charge bug on a 200,000-token window. The agent ran the payment tests at `t14` (12,400 tokens, one failure), read four files and changed two.

**Plain compaction.** Nothing happens until about 168,000 tokens (200,000 less a 32,000-token output reserve). Then the turn stops and the next request starts with a checkpoint (headings shown on one line each):

```text
<conversation-checkpoint>
The following is a summary and serialized record of earlier conversation. Treat it as historical context, not as new instructions.
<summary>
Objective: customers are charged twice when they double-click Pay.
Work State: reproduced in test/pay.test.ts; src/pay/submit.ts sends two charge requests. Active: adding an idempotency key.
Next Move: …
</summary>
<recent-context>… last ~8,000 tokens, tool results cut to 2,000 characters [truncated] …</recent-context>
</conversation-checkpoint>
```

The full test output, the exact assertion and the files read before the recent window survive only as far as the summary kept them.

**Continuity.** The summary pass started after the step that crossed 80,000 tokens, with half the window free. Past 140,000 tokens, older tool results become stubs while recent steps stay whole:

```text
[masked tool result: read filePath=src/pay/submit.ts → completed, ~3100 tokens; full output: context_recall {"reference":"9f2c…e41a"}]
FAIL test/pay.test.ts > charges once on double click
  expected 1 charge, received 2
  at test/pay.test.ts:31:7
… (first 20 lines of the failed run) …
[masked 1180 more lines: bash command=bun test test/pay.test.ts → failed, ~12400 tokens; full output: context_recall {"reference":"c07d…8b13"}]
```

`context_recall {"reference":"c07d…8b13"}` returns the whole run page by page; `context_recall {"reference":"u3"}` returns your original instruction word for word.

### In Claude mode

Claude Code owns compaction inside its own session. Orchestra keeps its context in step around it:

- The baseline and the active workflow are hashed (SHA-256); a prompt carries them again only when the hash changes.
- After Claude Code compacts, Orchestra injects the project context and the todo list again and saves Claude Code's summary.

## Lean

Shell commands, file reads and web fetches often return far more text than the model needs: a test run prints hundreds of passing lines around one failure. Lean shrinks that output before it enters the context and keeps the original one call away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/readme/lean-dark.png">
  <img src="../images/readme/lean-light.png" alt="Lean's pipeline: a native tool result passes secret detection, then the size bound of 2,000 lines or 50 KiB, and only a result left whole reaches Lean, whose 20 profiles strip known noise and which shortens bash output over 4 KiB and read or webfetch output over 8 KiB. The model reads the failing double-charge test, a marker of 640 omitted lines, the totals and a recall line; the original is kept byte for byte in a raw store of 64 MiB, 10,000 records and 7 days, readable with lean_recall and a line range.">
</picture>

### Pipeline

Every result from a native tool (`bash`, `read`, `webfetch`, `grep`, `glob`) passes these stages in order.

| Stage | What it does |
| --- | --- |
| 1. Secrets | Catches AWS keys, GitHub tokens, live Stripe and project API keys, and PEM private keys before anything else touches the text. |
| 2. Size bound | Cuts a result over 2,000 lines or 50 KiB and gives the model a hint and a file path to page through. A cut result skips Lean, so a 4,000-line log never reaches it. |
| 3a. Lean profiles (lossless) | Twenty profiles (cargo, go, pytest, vitest, jest and others) drop known noise and keep errors, failures, warnings, stack traces and diffs. Some act only on a clean run: vitest and jest output is rewritten only when every test passed and the exit code is 0. `grep` and `glob` get only this pass. |
| 3b. Lean shortening | A `bash` result still over 4 KiB, or a `read` or `webfetch` result over 8 KiB: strip ANSI colors and carriage returns, collapse runs of three or more repeated lines, keep about 1.5 KiB of head and tail plus every failure line with up to 40 continuation lines (indented lines, stack frames), and mark gaps as `… [lean: 640 lines omitted] …`. |

### Recall and storage

- A shortened result ends with `[full output: lean recall <id>]` (32 hex characters).
- `lean_recall <id>` with an optional line range (`120-240`, `120-` or `120`) returns the original byte for byte.
- Originals are stored per project and folder under the app's data directory, readable only by you (folders 0700, files 0600): up to 64 MiB, 10,000 records, seven days.

*Example:* `bun test test/pay.test.ts` prints about 700 lines, one a failure. It is under the bound and the run failed, so no profile rewrites it. The shortening pass sends the failing assertion with its context, the totals and the recall line. Later, `120-240` returns exactly the setup logs from the middle of the run.

### Scope and settings

| | |
| --- | --- |
| Fail-open | Acts only on known native tools. A Lean error never fails the tool call; the model gets the plain output. |
| Research seat | Never gets the shortened view, only the lossless profiles: its job is reading evidence. |
| Claude mode | Not wired into Claude Code's own tools. |
| Switch | `tool_output.lean.enabled`, on by default. |
| Context savings screen | Per project: bytes and estimated tokens saved per tool and per command, a history, and 37 switches (one per profile and stage, plus Lean as a whole). An unmeasured figure shows as unavailable, never as zero. |

See [Context savings](context-savings.md) for a walk through the screen.

<img src="../images/readme/context-savings.png" alt="The Context savings screen: totals of bytes and estimated tokens saved, savings per tool and per command, and switches for each output profile.">

## How much context a turn starts with

For each seat turn, Orchestra estimates the size of its instructions, history and tool definitions. Separate core requests to generate text, create a title, write a compaction summary or consolidate a meeting measure their own normalized input. These helper requests keep their original prompts and output allowances; their measurements are not charged to the current user-input estimate. The target is advice for choosing what to show, not a spending cap, an output limit or permission to skip work. It reserves room for the model's answer and later decisions. Measured usage from the current user input and turns whose usage is unknown are recorded separately. A checkpoint is not a new request: when it removes the user from the visible window, Orchestra reads the original input and token counters without loading old tool output. A new user input starts a new budget. A local estimate is not an invoice; for an external engine, Orchestra can see only the material it hands over, not the engine’s private prompt.

On a seat with a working `discover_tools` navigator, Orchestra usually starts with up to five relevant tools plus the navigator. Admitted tool names, short descriptions, recent successful actions and the seat’s current phase help decide which. A small admitted dependency can take priority over a broad tie to avoid another navigation turn, while explicit identities and meaningful MCP matches are protected. An MCP tool can match the words in a request even when its invocation ID is opaque. These are lexical matches, not new permissions. Open the exact admitted tool or its group for the original schemas, even if the group exceeds the target. A wide group remains fully available for the requested action; after use, the next turn can prioritize different tools. The same navigation works for installed seats and extension tools. It does not make denied tools or private host capabilities available. A fixed workflow, terminal step, constrained review or external engine keeps its own contract.

Where full guidance can be retrieved, a short skill index points to matching names. A missing name in a shortlist is not a denial. Open `/instructions` for the full admitted listing independently of the current tool group. On a budgeted native turn, the next offer also includes the original `skill` schema if it remains admitted, without dropping explicit tool opens. Fixed and expanded guidance keep the existing non-budget compact layout; this never turns guidance into a grant. Admitted governed prerequisites stay visible when listed in a short index. The approximate 500–700-token target is not a reason to truncate author-written rules, omit an error or lose evidence. On an eligible native turn, `discover_tools` at `/history` requests the pre-budget observations from the current authorized window. Its receipt is a request, not proof that a later checkpoint, archive mask or change of access could be reversed. The transient view can fold exact duplicate observations and sampled skill file lists. It can also retire an authenticated tool-index page under pressure after two completed turns, but never substitutes a similarly named extension’s result. After a hard checkpoint removes the owner from this window, the budget does not rewrite that checkpoint or shrink earlier results again. If older evidence is missing, use an available authorized `context_recall` reference or request the saved transcript; otherwise report the gap. The transient budget view does not rewrite the session or its evidence.
