<a id="context-continuity-and-lean"></a>

# Context: Rivet and Lean

Rivet manages what a running session carries into the model's next request: structured working memory, authorized recall, ordinary archive masking, and optional decision context from already acquired evidence. Lean removes output noise without discarding the retained original. They are different stages of the same session, not competing context engines.

<a id="context-continuity"></a>

## Rivet

Reverting a session retains system context that the session already received. Before removing later messages, Orchestra folds their durable context updates into the session baseline and keeps the source snapshot. The next turn can still reconcile subsequent source changes. Older reverted sessions receive the same repair when their next turn prepares context, even if a source is temporarily unavailable.

Long sessions are where agents degrade: the window fills, old tool output crowds out the task, and a summary loses the detail that mattered. On eligible native Sessions, Rivet's default lifecycle preserves the session's intent and useful evidence in a **typed Working Memory checkpoint** rather than repeatedly rewriting a prose summary. It covers a complete, host-verified safe prefix of settled native history. The current direct input, newer or unresolved records and current system context are kept separately. Older covered raw data is still available through authorized recall, not repeated in every request.

```text
Native Session history
  -> complete, settled safe cut -> validated Working Memory (update by delta)
  -> current input + newer/unresolved history + current system context
     -> final model request (optional decision context, default OFF)
Held original history -> authorized recall on demand
Ordinary history without a typed checkpoint -> independent archive pressure relief
```

| | Genuine plain compaction (Rivet disabled) | Rivet lifecycle (default, eligible native turn) |
| --- | --- | --- |
| When compaction happens | Automatically when the request no longer fits: window less the larger of the output reserve and a 20,000-token buffer, capped by the model's input limit | After the step that crosses 40% of the window (`rivet.trigger`, above 0 and below 0.7), in the background; the next turn waits for it |
| Old tool output | Truncated or omitted from the request by the legacy summary and recent tail | Covered raw output is omitted from the typed view; permitted exact stored sources remain recallable |
| What the model sees | Historical prose checkpoint plus the last ~8,000 tokens, tool results in that tail cut to 2,000 characters | Validated structured memory, current direct input once, current system context and the physical suffix beyond the safe cut |
| A detail not retained in memory | Absent from the current request; history may still be available | Recall by a currently authorized source alias, stored identity or archive reference, if available |

**Working Memory.** Seven semantic spaces organize the session: objective, rules, decisions, findings, failures, reusable exact values, and plan. A separate Now records the current action and next move; the host derives the file-mutation and ongoing delegation inventory. Stable item IDs preserve the objective, standing rules and owner/agreed decisions across compactions. A change to protected owner intent requires new owner evidence and explicit retirement/replacement, not a silent edit. Exact quotes, values and errors reference their actual stored sources. The producer submits a bounded delta over the previous accepted checkpoint and newly covered history; the host checks source identity, coverage, evidence, permissions and budget before atomic publication. Memory is historical advisory context, not a new instruction, proof that an interpretation is correct, or a grant.

The native producer uses the still-current compatible agent/model and connection, no tools, and at most 4,096 output tokens with one bounded named correction only for an eligible response rejection. A stale pass is discarded; three consecutive automatic failures stop the background circuit. Preventive compaction respects `compaction.auto: false` and `ORCHESTRA_DISABLE_AUTOCOMPACT=1`; neither disables independently authorized ordinary archive pressure relief, explicit compaction or recovery from an actual provider context overflow. Eligible explicit and overflow compaction use the typed path, not a silent plain-summary or mask-only success. Hosted engine turns start no native producer.

**Legacy compatibility.** Genuine disabled/legacy plain compaction retains the five fixed headings (Objective, Important Details, Work State, Next Move, Relevant Files), summary update and recent tail. This is not a fallback format for a typed checkpoint. If a typed checkpoint cannot be validated or its use is disabled or denied, Orchestra prepares a bounded authorized raw native view or explicitly stops; it never re-labels typed summary text as a legacy checkpoint.

**Ordinary archive masking.** This is independent of the typed checkpoint and automatic-compaction switch. It protects eligible ordinary history under pressure; it is not a typed commit or a way to bypass an inactive typed checkpoint.

- Limit: 70% of the window, or the window less the output reserve if smaller.
- Tool results outside the last five assistant steps become a stub naming the call, a scrubbed archive reference, and the exact stored message/call identity.
- A failed call (error or non-zero exit) keeps its first 20 lines before the stub.
- Still too big: eligible old results except the latest message are masked.
- Stored messages are never rewritten. Mask membership persists, but Rivet applies it only when recall is available and the request is eligible. The exact original may be visible again while a recorded mask remains; membership alone proves neither current projection nor an ability to recall.
- Never masked: skill loads, todo lists, recalls, delegations, review requests, provider-run results and results with file/media content. Rivet does not replace pixels with an unrecoverable text label. A seat that cannot call `context_recall` is not masked at all.

**Aliases.** User messages, assistant text and tool calls get short aliases (`u12`, `a40`, `t87`). Typed memory preserves their exact stored identity and reserved ordinals across safe cuts; legacy recall uses the retained history's alias numbering. Compaction itself does not invalidate a retained alias. Deletion, unavailable records or denied access can still prevent resolution; a failed typed lookup never resolves to a different original.

**Recall tools.**

| Tool | What it does |
| --- | --- |
| `context_recall` | Reads by alias, archive reference, stored message id or text query, or searches and lists the archive. A typed alias resolves the exact stored row/part under current authorization; a typed summary is not a raw original. Pages are bounded to at most 8,000 characters and by response bytes, labelled as historical data. Search is lexical (phrase, title and proximity ranking), no embeddings. Recall requires current authorization and available retained records; archive chunks may be scrubbed. A first reference can page across a bounded, verified full call archive only when the exact ordered retained chunks agree with one canonical stored assistant row (up to 2 MiB). Each page rechecks at most 64 fragments / 2 MiB of archive material; it does not load the whole transcript to prove the series. Otherwise the response labels an individual fragment, not the complete series. Use the stored message/call identity for authorized historical JSON; attached media is metadata only, not recovered pixels. Archive search considers all indexed candidates (at most 512 / 16 MiB), reads each body once per query and checks actual source roles; it refuses inconsistent or over-limit input rather than presenting an incomplete ranking. |
| `context_compact` | Asks for compaction before the next turn. |

**Storage.** The native checkpoint is stored in the existing versioned compaction event and projected message, bound to its actual source range. The original covered messages stay in the session; the checkpoint is not a second archive. Masked ordinary tool results use the existing content-addressed archive (SHA-256 chunks with at most 32 KiB of payload, credential shapes scrubbed). Recall is confined to the current session, even if another session of the same seat has a committed archive. Reopen verifies the actual checkpoint and bounded retained sources; a valid render can be reused while its binding remains current. Missing, corrupt or denied sources do not become guessed evidence. This is not a measured or billed provider cache result.

### Private task handoff to Atlas

Rivet and Atlas can connect at the existing Board bundle record boundary. This is separately off by default and requires an explicit, exact host grant for one project/repository/task/attempt/seat/session. The host sets `ORCHESTRA_RIVET_ATLAS_CONTEXT` to one compact JSON object with those identifiers; for example (illustrative IDs, not a usable grant):

```sh
ORCHESTRA_RIVET_ATLAS_CONTEXT='{"projectId":"project-id","repo":"owner/private-repo","taskId":"BOARD-42","attempt":1,"member":"backend","sessionId":"ses_example"}'
```

The grant is not a project setting or something the model may supply. Launch the host with this exact consent after the native task/session assignment is known; there is no live grant editor. Withdraw or change it by restarting the relevant host with the new environment. A running process cannot be assumed to inherit another process's environment change. Unknown or invalid consent, public or unknown repository visibility, foreign ownership, unresolved execution, or revoked current recall permission do not export context. The selected native task's already retained, verified archive is offered to the existing record commit; both body and metadata stay out of public and unknown-visibility export. Privacy is checked to begin assembly and again before the candidate branch and the final base push. These are point-in-time observations, not an atomic GitHub lock against visibility changes; repositories requiring a stronger guarantee must restrict visibility changes themselves. There is no automatic previous-session lookup or per-turn Atlas request.

For an explicit private candidate, a pre-write export refusal is reported in the local host log as a bounded reason (unsupported platform, authority unavailable, archive empty/limit/invalid, or source-proof mismatch). It is restricted to configured local file/stderr sinks without inherited request annotations or spans; it is not sent to telemetry/custom sinks. It writes no export metadata, bundle marker, archive payload or new receipt. Failures after writing still abort the existing detached candidate rather than reporting a harmless skip.

An explicit Atlas checkpoint resume uses its actual landed task and checkpoint source, current host grant and permissions, and that exact prior session's committed bytes. The native task checkpoint itself must already be included in the marked, landed private Board record, as well as the exact retained context; merely finding it in a mutable project store is insufficient. This handoff does not automatically stage or copy native task Memory. A later valid append does not replace the selected checkpoint. Explicit resume reads the bounded selected native task shard and session archive; the surrounding Atlas read manifest still covers project-wide observations, including other tasks.

A new origin session uses the selected destination model or, without a choice, the exact recorded checkpoint model and variant. Before admission the host checks the exact historical prompt against the current structurally supported model's input/context/output limits and configured compaction reserve. The conservative byte limit is not a provider tokenizer or a guarantee about the eventual full request. If the model or its recorded variant is unavailable, or the prompt exceeds the limit, the host refuses admission without trimming the preview or silently changing the destination model; explicitly choose a larger available model to retry. Unknown operation retries retain the admitted intent; a destination/model change before input admission does not create a new delivery. A preview is not a delivered model request, and a delivered receipt proves input admission rather than provider visibility or inference. Withdrawing consent blocks future authorized use; it cannot erase material previously committed to a private repository, stored in an owner-local historical preview or already delivered to a session. This is the existing single-owner project trust domain, not per-human or per-seat isolation on a shared server. The existing private bundle record is subject to the bundle's checks and may be ejected later; this is not a promise to erase earlier authorized private candidate commits. See the [handoff boundary](../specs/rivet/atlas-handoff.md).

<a id="optional-final-wire-observation-and-recorded-facts"></a>

### Optional decision context

Rivet's existing lifecycle is the only engine for masks, archives, recall and background compaction. Its optional host-side stage observes the actual final normalized request, after the lifecycle and ordinary tool-history projection. It is off by default. The host may explicitly select `ORCHESTRA_RIVET_DECISION_CONTEXT=shadow` or `ORCHESTRA_RIVET_DECISION_CONTEXT=facts`; both require the enabled Rivet lifecycle capability. Plain compaction and protected execution paths are unchanged.

| Mode | What happens |
| --- | --- |
| `off` (default) | No extra observation or decision context. |
| `shadow` | Observe exact native read-result residency; no request or tool changes. |
| `facts` | Observe residency, and only when eligible supply bounded closed recorded decision context. |

These modes apply in the host process, not through a project config or the general experimental switch. The former `ORCHESTRA_FRONTIER` is supported as a fallback only when the canonical switch is unset. If both are set, they must be exactly equal and valid, otherwise the mode remains off.

Shadow mode checks exact native read-result residency using bounded process-local provenance for actual settled local whole-file UTF-8 reads. It changes neither the request nor the tools. An exact visible original is at the acquired revision, not proof that the mutable file remains unchanged or that the model read it. Only the already-loaded mask map can corroborate that a mask is known; that is not an exact projection or a recall guarantee. A checkpoint, alias, stub, provider-executed receipt or equal source text does not prove original visibility.

Facts mode additionally permits a bounded host-authored part containing only closed recorded Maestro admission, proposed-plan and validation states for the actual same current direct input, under explicit configured allow and current read-only permission assessment (saved-only grants abstain), exact source/cut checks and no historical same-input seat, model or placement transition. These are recorded states, not current Git, a test result, an approval or an execution grant. If evidence is uncertain, the original result is already sufficiently visible, or the existing advisory/model-capacity headroom is insufficient, it abstains. The stage does not acquire evidence, call recall, launch new model requests, add a retrieval tool, write a transcript or introduce a second context engine. It does not establish model quality, actual provider token usage, billing or cache savings.

**What was actually observed.** The December 24, 2026 PR #2075 comparison (prior V2 lifecycle, merge `91cf2f48f6843229a4533a83cfc37b2c3847e775`) reported 13 to 10 requests in its original scenario; that is historical, not a savings result for restored Working Memory. In the separate private Linux scripted native Maestro comparison of restored memory at `e1e73353ab9d8dcafade7b9e5104b4bc8361ce9a` (repeated unchanged at R4 `51866866e95d6613d9956e8f9ed08037cb395ec8`), both OFF and Facts ON completed the same task with eight consumer requests, one memory producer request and zero recall requests. OFF sent 281,840 normalized serialized input bytes; ON sent 282,064 (+224), including one eligible canonical Fact overlapping the already sufficient typed value. There was no incremental benefit from Facts in that scenario. The default remains OFF. These are actual captured fixture requests, not live model inference, provider tokens or costs. The restoration was merged in [PR #2080](https://github.com/gustavomhss/hugr-orchestra/pull/2080) at [`d8f61117`](https://github.com/gustavomhss/hugr-orchestra/commit/d8f611178d5e3cb03cc0e98629d2dfc92c3cfca8) after the [full hosted epic](https://github.com/gustavomhss/hugr-orchestra/actions/runs/51965478512) passed 114/114 jobs and the [native conformance aggregate](https://github.com/gustavomhss/hugr-orchestra/actions/runs/51965478604/job/160673700780) passed on Linux and Windows. The aggregate is now a required GitHub Actions check on `dev`; see the [qualification receipt](../specs/rivet/working-memory.md#final-hosted-qualification-and-server-enforcement-2026-12-26). This confirms engineering qualification, not live provider savings or activation of the optional mode.

### Configure Rivet

The canonical project setting is:

```json
{
  "rivet": {
    "enabled": true,
    "trigger": 0.4
  }
}
```

The lifecycle defaults to enabled at the 40% trigger. The trigger must be strictly above zero and below 0.7; an out-of-range trigger falls back to 0.4. The old `continuity` spelling remains an alias. The highest-priority document specifying either key supplies the whole lifecycle setting, with defaults filling omitted fields. If both appear in the same document, their normalized settings must agree; otherwise Rivet is disabled (default trigger). Genuine legacy plain history keeps its ordinary compaction behavior; a prior typed checkpoint becomes inactive, never plain text. Neither project setting enables the optional host decision context. The tool names `context_recall` and `context_compact` are unchanged. The existing plain v1 history and archive remain readable; typed checkpoints add a versioned event/message shape.

### Rivet and the other parts of Orchestra

- **CodeMode** orchestrates code-based tool execution; Rivet observes and manages the session context afterward, not tool authority or execution.
- **Lean** is zero-loss noise reduction with original retrieval, not a semantic compressor or context summary.
- **HuGR Composer** provides backend building blocks and composition; Rivet does not scaffold code or run Composer's checks.
- **Atlas** owns cross-session project knowledge and can receive existing governed context exports. Rivet's existing runtime archive and recall implementation manage session history; Atlas export does not add authority or imply custody of every runtime record.
- **Relay** governs workflow sequencing and gates. Rivet can relay already-recorded closed decision states into the current authorized context; it does not set those gates, approve work or execute steps.

See the [Rivet identity and compatibility decision](../specs/rivet/identity.md) for the retained protocol boundaries.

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

The full test output, exact assertion and old files are absent from the current request except for what the summary or recent tail retained. Stored historical records may still be available through authorized history access.

**Rivet.** The native memory pass can start after the settled step that crosses 80,000 tokens. Once a complete safe cut is bound, the next request carries memory rather than replaying the old raw test logs. An illustrative, abridged example (not an actual captured checkpoint):

```text
# Working memory
## Now
Doing: "Add an idempotency key"
Next: "Re-run the payment test"
Sources: a40
## objective
m1 · done_when: "One charge per double click" · goal: "Fix duplicate payment" · why: "Customers are charged twice" · src u3
## failures
m2 · cause: "Unknown" · error: "expected 1 charge, received 2" · lesson: "Verify idempotency before publishing" · tried: "Payment tests" · src t14
## values
m3 · name: "Payment handler" · value: "src/pay/submit.ts" · src t12
```

The current request is carried separately even if its stored row is in the cut; newer work remains outside the checkpoint. The exact test assertion is retained; original details not shown can be requested using `context_recall {"reference":"t14"}`, if the stored source is still available and authorized. The next compaction can add the newly observed test result to memory without retelling all previous history. On ordinary history before such a typed checkpoint, a 70% pressure limit may instead produce archive-backed stubs, even if preventive compaction is off. A stub is not a typed memory checkpoint, and missing or denied originals must remain unavailable.

### In Claude mode

Claude Code owns compaction inside its own session. Orchestra keeps its context in step around it:

- The baseline and the active workflow are hashed (SHA-256); a prompt carries them again only when the hash changes.
- After Claude Code compacts, Orchestra injects the project context and the todo list again and saves Claude Code's summary.

## Lean

Shell commands, file reads and web fetches often return far more text than the model needs: a test run prints hundreds of passing lines around one failure. Lean removes noise from the view before it enters the context and retains the admitted original for exact retrieval within the store's limits. It is zero-loss noise reduction, not a semantic compressor; safety inspection and the separate output bound run first.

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
- `lean_recall <id>` with an optional line range (`120-240`, `120-` or `120`) returns the corresponding original retained bytes when available and authorized.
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

For each seat turn, Orchestra estimates the size of its instructions, history and tool definitions. Separate core requests to generate text, create a title, produce typed working memory or a legacy compaction summary, or consolidate a meeting measure their own normalized input. These helper requests keep their original prompts and output allowances; their measurements are not charged to the current user-input estimate. The target is advice for choosing what to show, not a spending cap, an output limit or permission to skip work. It reserves room for the model's answer and later decisions. Measured usage from the current user input and turns whose usage is unknown are recorded separately. A checkpoint is not a new user request: genuine plain compaction may remove the direct input from the visible window, while a typed view carries it once. Orchestra accounts for the current input and covered usage without loading old tool output for typed budget accounting. A new user input starts a new budget. A local estimate is not an invoice; for an external engine, Orchestra can see only the material it hands over, not the engine’s private prompt.

On a seat with a working `discover_tools` navigator, Orchestra usually starts with up to five relevant tools plus the navigator. Admitted tool names, short descriptions, recent successful actions and the seat’s current phase help decide which. A small admitted dependency can take priority over a broad tie to avoid another navigation turn, while explicit identities and meaningful MCP matches are protected. An MCP tool can match the words in a request even when its invocation ID is opaque. These are lexical matches, not new permissions. Open the exact admitted tool or its group for the original schemas, even if the group exceeds the target. A wide group remains fully available for the requested action; after use, the next turn can prioritize different tools. The same navigation works for installed seats and extension tools. It does not make denied tools or private host capabilities available. A fixed workflow, terminal step, constrained review or external engine keeps its own contract.

Where full guidance can be retrieved, a short skill index points to matching names. A missing name in a shortlist is not a denial. Open `/instructions` for the full admitted listing independently of the current tool group. On a budgeted native turn, the next offer also includes the original `skill` schema if it remains admitted, without dropping explicit tool opens. Fixed and expanded guidance keep the existing non-budget compact layout; this never turns guidance into a grant. Admitted governed prerequisites stay visible when listed in a short index. The approximate 500–700-token target is not a reason to truncate author-written rules, omit an error or lose evidence. On an eligible native turn, `discover_tools` at `/history` requests the pre-budget observations from the current authorized window. Its receipt is a request, not proof that a later checkpoint, archive mask or change of access could be reversed. The transient view can fold exact duplicate observations and sampled skill file lists. It can also retire an authenticated tool-index page under pressure after two completed turns, but never substitutes a similarly named extension’s result. After a hard checkpoint removes the owner from this window, the budget does not rewrite that checkpoint or shrink earlier results again. If older evidence is missing, use an available authorized `context_recall` reference or request the saved transcript; otherwise report the gap. The transient budget view does not rewrite the session or its evidence.
