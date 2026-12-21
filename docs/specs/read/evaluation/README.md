# Read evaluation runner

This directory records the finite read usability experiment. The runner is repository-only; it adds no execution path or prompt instructions to the shipped product.

## Frozen plan

The core comparison contains **180 task episodes**: ten scenarios, three model-facing variants, two actual OpenRouter model IDs, and three repetitions. Five later adapter tasks add **10 separate C2-only episodes** (one per model). Eight short accounting requests measure the marginal read definition over a shared grep-only control. These accounting probes are not task episodes.

- `openai/gpt-5.5`: maximum 2048 output tokens, reasoning effort low; no temperature parameter.
- `anthropic/claude-haiku-4.5`: maximum 2048 output tokens, temperature 0.
- Both use the repository's real OpenRouter provider, `LLMClient.prepare` and `LLMClient.generate`, cache placement none and requested usage reporting. Automatic provider caching can still occur; reported cached input is preserved.
- Each episode permits at most 12 tool calls, 16 provider turns, 120 seconds and $0.75. Each actual HTTP attempt admits at most 65,536 request bytes and retains at most 1 MiB of response data.
- The original approved ceiling is **$20**, including adapter episodes, accounting probes, errors and retries. Six model/repetition ledgers divide the frozen allocation after any recorded historical reservation. The first authentication-only campaign retained $0.088575 without reported billing; its immutable evidence and both raw attempts remain in [evidence.md](evidence.md). The credential resumption therefore allocates $19.911425 across six fresh ledgers, deriving each limit as remaining/6. Admission rejects restored ledgers whose limits exceed that effective ceiling. A request reserves its UTF-8 body bytes plus 1024 framing tokens and maximum output at the pinned model prices before network access. Reported provider cost settles the reservation; otherwise reported input/output tokens are priced. Unmetered attempts retain their conservative reservation. No usage is invented.
- Repetition 0 is cold. Repetitions 1 and 2 prewarm the same unrelated TypeScript parser input for every variant. Each task runs in a fresh Bun process with a new fixture directory, Session graph and retention store. Five additional fresh processes measure ordinary reads and first/warm structural calls independently.
- Most task fixtures deliberately stress recovery with a **40-line / 4096-byte output budget**. R03 and R09 tighten that to **8 lines / 1024 bytes**. These are experimental limits, not a claim about ordinary production defaults; all variants receive the same limit for a case.
- At most three model jobs run concurrently while the epic suite is active.

Before any live request, `freeze` verifies any predecessor archive and ledger hashes, checks their reservation total, and writes the actual definitions and normalized initial core/adapter request bodies plus all eight accounting probes, source SHA, deterministic gate URL, exact fixture hashes and expected answers, provider settings, ordered 190-episode schedule and eight probes. Binary adapter fixtures and the Git object database are generated once and retained as exact bytes for both models. A model episode checks its fixture and definition hash against that manifest.

## Controls and execution

C2 is the exact shipped definition, including all five top-level fields and all shipped typed selectors. C0 publishes only path/offset/limit; C1 adds ref. All variants settle through the actual `ToolRegistry` and use the same real grep tool. C0's supplied `@read-recovery/` paths map only references actually advertised in that episode back to canonical `read({ref})`; they retain the same source, revision, authorization, expiry and budgets. This is a deliberately generous experimental control over corrected machinery, not the historical product.

C1 does not publish direct discovery or changes selectors. C0/C1 can compare literal baseline content with later reads and use the same search/range information. Neither experimental subset is a complete replacement for the approved production capabilities.

Natural task success requires the exact hidden JSON answer and sufficient source markers from actual successful read or grep results in the relevant phase. A complete grep result can satisfy a task without an unnecessary read call; an answer alone or an insufficient match cannot. Receipt-oracle violations still prevent success. The lifecycle cases retain their specific read obligations: R09 requires an initial successful read and a blocked read assertion for the original fixture before access is restored; an input error cannot satisfy it. R10 removes earlier messages, requires a fresh successful read, proves that the first normalized request lacks the removed content, and proves the final normalized request contains newly acquired source content.

An independent fixture oracle records every detected source, revision or coverage mismatch. It checks source hashes, permissible revision/retained replay distinctions, source byte range bounds, and whether claimed literal bytes occur in the actual model-facing result. For immutable Git, it verifies commit/path/object relationships from the frozen loose object database. Generated adapter representations must not claim literal source-byte delivery. Ordinary directory navigation is labeled separately; the oracle does not claim an independent directory-listing hash proof.

## Running and evidence

The credential-resumption bookkeeping passed its [scoped deterministic gate](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47165363976): 13 tests, 102 assertions, whole-core typecheck, dry freeze, all five adapter replays and preserved-budget report assertions. See the [qualified resumption plan](resumption-plan.md) for source pins and launch prerequisites. No resumed provider call was made by that gate.

The workflow is manual or triggered only by `read-evaluation-run`. The lead first fills `run.json` with the qualified product SHA and Actions gate URL. The workflow requires that product source to be unchanged in the evaluated checkout. Live calls require both `RECORD=true` and the configured provider key; keys and authorization headers are never serialized.

The eight existing accounting probes run first as two prerequisite jobs. A failed provider or schema probe records its sanitized response, error, usage and charge, then fails task admission. No task shard starts unless both models pass. Each model's repetition-zero shard restores its original probe ledger and continues charging that same allocation; the workflow does not reset or duplicate the budget. The report collects probe evidence even if all task shards were blocked, and prefers each completed shard's later ledger over the probe checkpoint.

The workflow uses shell loops for fresh processes. Product grep/Git/document workers continue to use the existing process services and Omni. It records:

- The frozen manifest and independent parser timing samples.
- Every prepared provider body, actual request body, sanitized raw provider response/SSE and reported usage.
- Every canonical tool call/result, permission assertion trace and settled receipt, including errors.
- Per-episode outcomes, full and tool/parser latency, budget reservations and final charges.
- Paired successful comparisons, all failure costs, per-model/per-scenario counts, accounting probes and the separate adapter outcomes.

Artifacts are uploaded with explicit hidden-path inclusion scoped to the generated `.read-evaluation` directory and retained for 90 days. The evidence report must cite the Actions run and qualified source SHA; permanent review records should retain the manifest, summary and relevant raw cases in the repository as well.

The report shows historical reserved liability, current campaign ledger charges and aggregate budget use separately. Aggregate use includes each historical reservation once and is not necessarily observed provider billing. Invalid restored-ledger ceilings also fail qualification.

The report command fails its gate for incomplete coverage, missing probes, budget overruns, any receipt/permission violation or the prespecified recurring basic-task regression. Other task failures remain visible for the design decision; a completed workflow is not a claim that every model task succeeded.

No open-ended repeats are allowed. The separate core comparison extension schedule remains at most 36 focused repetitions and, if needed, 27 third-model episodes from the design plan; any extension requires a new frozen reason and remaining budget. Adapter episodes and accounting probes are reported separately.
