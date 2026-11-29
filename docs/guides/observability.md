# Exporting LLM request metrics

Set `OTEL_EXPORTER_OTLP_ENDPOINT` before starting the Orchestra server to export Effect metrics over OTLP/HTTP JSON. Use the collector's base URL, for example `http://127.0.0.1:4318`; Orchestra sends metrics to `/v1/metrics`. Without this variable the server starts no metric exporter.

The exporter uses the existing `OTEL_EXPORTER_OTLP_HEADERS` configuration for collector authentication and `OTEL_RESOURCE_ATTRIBUTES` for resource attributes. The resource identifies the `orchestra` service, installation version, release channel, client, and process run. Do not put credentials in resource attributes.

The server exports a cumulative snapshot every ten seconds and attempts a final flush when its application scope closes. Shutdown flushing is bounded to three seconds. An interrupted process can lose measurements since the last successful export; these metrics are operational observations and are not a durable usage ledger.

| Metric | Meaning | Data point attributes |
| --- | --- | --- |
| `orchestra.llm.request.wait.duration` | Histogram of elapsed waiting time in milliseconds, ending when the wait completes, fails, or is cancelled. It excludes model response consumption. | `kind`: `capacity`, `rate_limit`, or `provider_retry`; `outcome`: `completed`, `cancelled`, or `failed`; `time_unit`: `milliseconds`. |
| `orchestra.llm.provider.errors` | Counter of provider HTTP error responses and normalized provider error events in streams. Retried HTTP failures count once per failed attempt. | `source`: `http_status` or `stream`. |

These data points do not carry provider or model names, URLs, headers, credentials, Session IDs, or inherited application metric attributes. Local admission rejection, transport failures without a provider response, and cancellation are not counted as provider errors.

The daemon, `serve`, and embedded server route composition share the same ownership rule: each application graph owns one exporter for its inherited Effect registry. Requests and filesystem Locations do not start additional exporters. Disposing the graph stops its export worker and cancels an outstanding export request.
