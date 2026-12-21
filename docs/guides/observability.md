# Session diagnostics and optional observability

## Inspect the current session

Ask Maestro to inspect the session's usage, duration or tool failures. The native `session_diagnostics` tool reads existing V2 session records and returns measurements without prompts, transcript text, tool arguments, outputs or error messages. No external service or separate analytics database is required.

The default includes the current session and authorized descendants in the same project, directory and workspace. Descendants running in another worktree are outside that scope. Set `includeChildren` to `false` to inspect only the current session. Permission rules are checked for each target; a refusal is returned rather than silently counting a denied session as empty.

| Result | Interpretation |
| --- | --- |
| `accounting.tokens` | Sums for turns with known, valid usage. Read `knownUsageTurns` and `unknownUsageTurns` beside the totals. Recorded input, output, reasoning and cache categories are kept separate. |
| `accounting.attribution` | Optional provider breakdown by component, also available per model and on individual completed steps. Input includes cache reads and writes. Output includes reasoning. Add only input and output to obtain the total. |
| `accounting.costUSD.provider` | Provider-reported USD. This is not invoice reconciliation. |
| `accounting.costUSD.catalog` | Estimated USD from model prices and known usage. A missing price/source or unavailable host accounting is counted in `unknownTurns`. |
| `completedTurnDurationMs` | Sum of recorded completed provider-turn durations. Overlapping work must not be presented as elapsed task time. |
| `observedWindowMs` | Window between the earliest start and latest end among the selected completed turns. Missing durations and truncated history limit it. |
| `turns` and `tools` | Completed, failed and incomplete counts. Deliberate provider-turn interruption is separate. Repeated tool calls do not by themselves prove a retry. |
| `coverage` | Whether bounds or omitted history prevent complete accounting. Legacy transcript messages are excluded and flagged. |

One call reads up to 32 sessions, the latest 256 assistant turns per session and 512 tools within those turns. Each session lists its eight largest model/tool groups with omitted-group counts. Truncation and unknown measurements stay explicit; zero is a known measured zero only when the accompanying coverage supports it. A running session can change while the report is read.

For example, 10 input tokens including 3 reads and 1 write, plus 5 output tokens including 2 reasoning tokens, represent 15 tokens. The session counters store 6 fresh input, 3 reads, 1 write, 3 other output and 2 reasoning tokens. The corresponding trace reports 10 input and 5 output.

OpenAI Responses can break usage down into instructions, tool definitions, messages, function items, reasoning and other fields. Function items can include both calls and results. These categories cannot identify individual tools or distinguish all prompt sources. The breakdown excludes nested content subtotals and item IDs. When the selected turns include detail, `unattributed` covers any remaining known tokens, including turns without usable detail. A missing cache write count leaves the turn unknown. An explicit zero counts as reported. New settlements update session totals without recalculating old sessions.

New turns label cost unavailable when usage or an applicable catalog rate is missing; an explicit provider zero or a valid free catalog rate stays known. Historical rows retain their recorded provenance. Older versions could record a catalog zero without verifying a price; diagnostics do not reconstruct or reprice those old turns.

## Export traces to an OTLP receiver

Tracing is opt-in. Set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` to a complete OTLP/HTTP traces URL before starting the server. If it is absent, tracing falls back to `OTEL_EXPORTER_OTLP_ENDPOINT` with `/v1/traces` appended. With neither endpoint configured, Orchestra starts no trace exporter.

`OTEL_EXPORTER_OTLP_TRACES_HEADERS` overrides the common `OTEL_EXPORTER_OTLP_HEADERS`. Values use comma-separated `Name=value` entries; explicitly empty trace headers suppress inherited common headers. Keep credentials in the server environment or secret manager. Do not put them in resource attributes or repository configuration.

Setting only the traces endpoint leaves log and metric exporters off. A common endpoint continues to receive the other configured signals. The existing exporter and batch lifecycle are reused; no Langfuse SDK, transcript collector or Claude Code plugin is installed.

Native provider-turn and tool spans include bounded session/parent IDs, agent/tool/model identifiers, step number and available usage/cost measurements. These added annotations exclude content and raw errors. Existing instrumentation and custom resource attributes still belong to the configured trace stream; review a collector's policy before exporting that stream. Traces represent process activity, so they do not establish durable execution identity, guarantee continuity after restart or reveal a hosted engine's internal spans.

### Optional Langfuse receiver

Choose the endpoint for your own Langfuse region or deployment. For the EU cloud region, provide these server environment variables:

```sh
export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT="https://cloud.langfuse.com/api/public/otel/v1/traces"
export OTEL_EXPORTER_OTLP_TRACES_HEADERS="Authorization=Basic ${LANGFUSE_AUTH_STRING},x-langfuse-ingestion-version=4"
```

`LANGFUSE_AUTH_STRING` represents the Base64 encoding of that project's public key, a colon and secret key, injected through your secret-management setup. The example is a traces-only configuration when the common endpoint is unset. Langfuse supports this OTLP/HTTP path; its [current integration documentation](https://langfuse.com/integrations/native/opentelemetry) lists other regions and ingestion headers. Correlate native spans by session and parent IDs. Treat Langfuse dashboards as operational views, with the same missing-accounting limits as native diagnostics.

## Export LLM request metrics

Set `OTEL_EXPORTER_OTLP_ENDPOINT` before starting the Orchestra server to export Effect metrics over OTLP/HTTP JSON. Use the collector's base URL, for example `http://127.0.0.1:4318`; Orchestra sends metrics to `/v1/metrics`. Without this variable the server starts no metric exporter.

The exporter uses the existing `OTEL_EXPORTER_OTLP_HEADERS` configuration for collector authentication and `OTEL_RESOURCE_ATTRIBUTES` for resource attributes. The resource identifies the `orchestra` service, installation version, release channel, client, and process run. Do not put credentials in resource attributes.

The server exports a cumulative snapshot every ten seconds and attempts a final flush when its application scope closes. Shutdown flushing is bounded to three seconds. An interrupted process can lose measurements since the last successful export; these metrics are operational observations and are not a durable usage ledger.

| Metric | Meaning | Data point attributes |
| --- | --- | --- |
| `orchestra.llm.request.wait.duration` | Histogram of elapsed waiting time in milliseconds, ending when the wait completes, fails, or is cancelled. It excludes model response consumption. | `kind`: `capacity`, `rate_limit`, or `provider_retry`; `outcome`: `completed`, `cancelled`, or `failed`; `time_unit`: `milliseconds`. |
| `orchestra.llm.provider.errors` | Counter of provider HTTP error responses and normalized provider error events in streams. Retried HTTP failures count once per failed attempt. | `source`: `http_status` or `stream`. |

These data points do not carry provider or model names, URLs, headers, credentials, Session IDs, or inherited application metric attributes. Local admission rejection, transport failures without a provider response, and cancellation are not counted as provider errors.

The daemon, `serve`, and embedded server route composition share the same ownership rule: each application graph owns one exporter for its inherited Effect registry. Requests and filesystem Locations do not start additional exporters. Disposing the graph stops its export worker and cancels an outstanding export request.
