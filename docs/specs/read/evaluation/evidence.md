# Read evaluation evidence — 3 December 2026

Status: **BLOCKED_AUTH**. The model usability comparison remains pending.

The [first finite campaign](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070) stopped during its two prerequisite accounting jobs. Both first requests returned HTTP 401 with the provider message **“API key expired.”** Each request was the shared grep-only control. The workflow persisted both failures and their budget reservations, skipped the task matrix, and produced a failing completion report. No read-definition probe or task request reached a successful provider response.

## Source and frozen scope

| Item | Recorded value |
|---|---|
| Evaluated checkout | [`759c4ad3c7820683bc45d7ca1df45764f2c47ebd`](https://github.com/gustavomhss/hugr-orchestra/commit/759c4ad3c7820683bc45d7ca1df45764f2c47ebd) |
| Qualified runtime | [`5c5de69ba3f5950690afb4e805fc6dfae99b6d54`](https://github.com/gustavomhss/hugr-orchestra/commit/5c5de69ba3f5950690afb4e805fc6dfae99b6d54) |
| Deterministic qualification receipt | [Actions run 47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925) |
| Live campaign | [Actions run 47159375070, attempt 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070) |
| Planned core comparison | 180 episodes: 10 cases × 3 surfaces × 2 models × 3 repetitions |
| Planned adapter qualification | 10 separate C2 episodes: 5 cases × 2 models |
| Planned definition accounting | 8 probes: grep-only common control and C0/C1/C2 for each model |
| Recorded task episodes | **0 core, 0 adapter** |
| Recorded accounting probes | **2 attempted, 0 completed; 6 never attempted** |
| Original aggregate budget ceiling | **$20** |

The live checkout changes no core, LLM or schema source, dependency lockfile, provider setting or task fixture relative to the qualified runtime. The freeze job verified the runtime-source equality and retained the exact definitions, 70 normalized initial task bodies, eight normalized probe bodies, fixture bytes and hashes, expected answers, provider settings, reachability rules and complete schedule.

The full **1,144,749-byte manifest** is preserved as `manifest.json` inside [complete.zip](run-47159375070/complete.zip). Its SHA-256 is `98fba528291a350689db8e0ee363e571daa4e4d455d9a60b93ed47c507d709e5`. [manifest-index.json](run-47159375070/manifest-index.json) provides the readable configuration and a digest for every archived file.

## Actual provider observations and accounting

| Model | Attempted probe | HTTP result | Request bytes | Provider token usage | Provider billing | Retained budget reservation |
|---|---|---|---:|---|---|---:|
| `openai/gpt-5.5` | Common grep-only | 401, API key expired | 1,792 | Unreported | Unreported | $0.075520 |
| `anthropic/claude-haiku-4.5` | Common grep-only | 401, API key expired | 1,791 | Unreported | Unreported | $0.013055 |
| **Total** | **2 sent attempts** | **Authentication refused** | — | **Unavailable** | **Unavailable** | **$0.088575** |

These amounts use `reserved-upper-bound` accounting. They are conservative budget liabilities retained because the failed requests supplied no usage or billed-cost meter. The generic `chargedUSD` field in [summary.json](run-47159375070/summary.json) therefore does **not** establish that the provider billed $0.088575.

The ledger calculation reserves request UTF-8 bytes plus 1,024 framing tokens, then the full 2,048-token output allowance, at the pinned model prices. It reproduces both recorded amounts. Preserving those reservations leaves **$19.911425** available within the original ceiling.

Both requests and their sanitized raw responses are available as readable files:

- [GPT common probe](run-47159375070/probes/gpt55-probe-common.json) and [GPT ledger](run-47159375070/ledgers/gpt55-0.json).
- [Haiku common probe](run-47159375070/probes/haiku45-probe-common.json) and [Haiku ledger](run-47159375070/ledgers/haiku45-0.json).

Each ledger contains exactly one sent attempt. The normalized request bodies contain no authorization headers. Raw responses contain the authentication challenge, not a successful model answer. The approximately 98 ms and 139 ms transport timings describe these refused requests; they cannot measure task latency or model speed.

The prerecorded safeguards worked at their intended boundary: a failed probe was written before its rejection, the task jobs required both probe jobs to succeed, the report restored the probe ledgers even with no task artifacts, and the completion gate returned failure.

## What this run can and cannot establish

The run establishes the frozen input contract, the deterministic adapter-fixture replay, the independent parser timings below, and the failed-preflight accounting. It supplies **no model task-quality, calls-to-completion, token-efficiency, marginal read-token, invalid-call, cache-hit or paired-cost result**.

Zero task rows and empty violation arrays in the generated report mean that no task observations exist. They do not establish a zero-percent task success rate, a model-specific regression, or live integrity qualification. The earlier deterministic test receipts remain separate evidence.

The scoring contract was corrected before this freeze: natural tasks accept sufficient actual canonical read **or grep** evidence, together with the exact hidden answer and phase-specific markers. Legitimate grep-only solutions can enter paired-success comparisons. R09 still requires its initial read and an actual denied-read assertion before access restoration. R10 still requires fresh read content and verifies its presence in the final normalized request after prior context is removed. Read-receipt source, revision and coverage violations continue to prevent success.

Most scenarios deliberately use a **40-line / 4096-byte output budget**. R03 and R09 use **8 lines / 1024 bytes**. These are shared experimental stress conditions, not measured ordinary production behavior.

## Public-surface accounting available from the freeze

| Surface | Top-level fields | Description words | Normalized read-definition bytes |
|---|---:|---:|---:|
| C0 | 3 | 113 | 1,201 |
| C1 | 4 | 114 | 1,343 |
| C2 | 5 | 177 | 4,395 |

Both provider routes prepared the same byte counts for the read function object. C2 stays within the 180-word description target. Its normalized definition is approximately **3.66× C0 by bytes**. Bytes are not tokenizer counts: the planned paired provider probes did not complete, so the 1.5× token target remains unmeasured.

C0 is the documented generous experimental control over the corrected implementation, including supplied recovery-path aliases. C1 adds references; C2 exposes the complete shipped selector contract. No efficiency conclusion or choice among those surfaces follows from the authentication failure.

## Independent parser timing

The freeze job completed five fresh-process samples against the same **8,380-byte, 200-function TypeScript fixture**. Each sample first performed an ordinary one-line read, then selected the same known symbol six times through the actual registry. The first structural call therefore measures cold parser initialization after a file read, not a cold filesystem cache.

| Measurement | Observations | Median |
|---|---:|---:|
| Ordinary one-line read | 5 | 32.94 ms |
| First structural tool call per process | 5 | 256.61 ms |
| Parser phase of that first structural call | 5 | 219.81 ms |
| Subsequent structural tool calls | 25 | 19.94 ms |
| Parser phase of subsequent calls | 25 | 4.95 ms |

[parser-timing.json](run-47159375070/parser-timing.json) retains all samples. These measurements use the actual tree-sitter fallback, with no active LSP snapshot. They include the measured parser-service initialization and do not qualify external language-server startup. Tool latency includes source handling, validation, retention and settlement; subtracting the parser phase does not isolate pure filesystem I/O.

The same freeze also replayed the exact frozen workbook, PDF, CSV, rotated-log and Git fixtures through the canonical reader and integrity oracle. All five adapter checks, including both log phases, succeeded. [adapter-validation.json](run-47159375070/adapter-validation.json) is deterministic fixture validation; the ten adapter model episodes remain unattempted.

## Permanent evidence and continuation

The complete original [Actions artifact](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070/artifacts/15754666347) is preserved byte-for-byte as [complete.zip](run-47159375070/complete.zip), SHA-256 `00ba9fb55f779fd628e3f6c154e536563adaba69f8d30adef4edc17a6f86f4d3`. It contains the full manifest, generated summary, both raw probes and ledgers, five timing samples and adapter replay receipt. Downloaded artifact digests were checked against GitHub metadata before extraction. [artifact-index.json](run-47159375070/artifact-index.json) records the original artifact identities and digests.

A valid replacement GitHub Actions `OPENROUTER_API_KEY` is required to continue. [resumption-plan.md](resumption-plan.md) specifies the minimal budget-preserving continuation. No paid rerun, extra task episode, model substitution or campaign extension was launched after the authentication failure. The product remains awaiting the real usability gate.
