---
name: maestro-orchestra-tools-diagnostics
description: Read native session diagnostics and explain token, cost, duration, failure and coverage facts. Optional OTLP tracing is an owner-configured export.
internal: true
covers: []
when: The owner asks where session time or tokens went, which tools failed, or how to inspect or export execution measurements.
not-when: You need an earlier message or exact tool output; use context recall.
---

# Session diagnostics

Call `session_diagnostics` with `{}` for the current session and descendants. Use `{"includeChildren":false}` for just the current session. It reads existing V2 projections; it creates no analytics database and does not enable external telemetry. Each target requires the native permission check. Descendants in another project, directory or workspace are excluded, including worktree placements; do not describe this as the whole orchestration bill.

Interpret coverage before numbers. A response covers up to 32 sessions, the most recent 256 assistant turns per session and 512 tools within those turns. It shows at most eight model groups and eight tool groups, with omitted counts. Legacy messages are explicitly excluded. Truncation, unavailable sessions and unknown counts prevent a claim of complete accounting.

- `knownUsageTurns` supports the token sums. Unknown usage is not zero usage; input, output, reasoning and cache values retain their recorded categories.
- `costUSD.provider` is provider-reported cost; `catalog` is an estimate from configured prices. Neither attests an invoice. Missing sources, unavailable host accounting and estimates without known usage count as unknown.
- `completedTurnDurationMs` sums recorded completed turn durations. Parallel work may overlap; this is not elapsed task time. `observedWindowMs` spans the selected completed turns and is incomplete when durations or turns are missing.
- Tool calls, errors and incomplete calls are facts. Repeated calls alone do not establish a retry loop or identify its cause. A deliberately interrupted provider turn is separate from a failure.

Report the strongest supported observation, its scope and missing coverage. Diagnosis, quality judgments and A/B conclusions need additional evidence.

Historical provenance is read as recorded. Older versions could label an unpriced turn as a catalog zero; this tool cannot reconstruct the missing historical rate. New turns mark missing or inapplicable prices unavailable while preserving an explicit provider zero or a valid free rate.

## Optional external tracing

The existing OTLP exporter accepts `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` as a complete traces URL and `OTEL_EXPORTER_OTLP_TRACES_HEADERS` for authentication. The shared endpoint remains the fallback. Setting only the traces endpoint does not activate log or metric exporters. Export stays off when neither endpoint is set.

The provider-turn and native tool spans add bounded session/parent IDs, tool identities, model identities and available numeric usage. They add no prompt, transcript, tool arguments, results or raw errors. Traces are process observations, not a durable resume ledger. Do not promise a single cross-process trace after a restart or hosted engine's internal spans.

Langfuse can receive the existing OTLP/HTTP exporter at its documented `/api/public/otel/v1/traces` endpoint. The owner chooses a region/deployment and provides credentials in the server environment. Do not install a Claude plugin, collect JSONL transcripts or paste credentials into project files. Consult `https://langfuse.com/integrations/native/opentelemetry` for current endpoint/header requirements.
