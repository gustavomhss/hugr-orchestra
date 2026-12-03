import { type Duration, Layer } from "effect"
import { FetchHttpClient, type Headers } from "effect/unstable/http"
import { OtlpLogger, OtlpMetrics, OtlpSerialization } from "effect/unstable/observability"
import { Flag } from "../flag/flag"
import { InstallationChannel, InstallationVersion } from "../installation/version"
import { runID } from "./shared"

const endpoint = Flag.OTEL_EXPORTER_OTLP_ENDPOINT

const headers = Flag.OTEL_EXPORTER_OTLP_HEADERS
  ? Flag.OTEL_EXPORTER_OTLP_HEADERS.split(",").reduce(
      (acc, entry) => {
        const [key, ...value] = entry.split("=")
        acc[key] = value.join("=")
        return acc
      },
      {} as Record<string, string>,
    )
  : undefined

function resourceAttributes() {
  const value = process.env.OTEL_RESOURCE_ATTRIBUTES
  if (!value) return {}
  try {
    return Object.fromEntries(
      value.split(",").map((entry) => {
        const index = entry.indexOf("=")
        if (index < 1) throw new Error("Invalid OTEL_RESOURCE_ATTRIBUTES entry")
        return [decodeURIComponent(entry.slice(0, index)), decodeURIComponent(entry.slice(index + 1))]
      }),
    )
  } catch {
    return {}
  }
}

export function resource(): { serviceName: string; serviceVersion: string; attributes: Record<string, string> } {
  return {
    serviceName: "orchestra",
    serviceVersion: InstallationVersion,
    attributes: {
      ...resourceAttributes(),
      "deployment.environment.name": InstallationChannel,
      "orchestra.client": Flag.ORCHESTRA_CLIENT,
      "orchestra.run": runID,
      "service.instance.id": runID,
    },
  }
}

export function loggers() {
  if (!endpoint) return []
  return [OtlpLogger.make({ url: `${endpoint}/v1/logs`, resource: resource(), headers })]
}

/** The server root owns this scoped exporter; it snapshots the inherited Effect metric registry. */
export function metricsLayer(options: {
  readonly endpoint?: string
  readonly headers?: Headers.Input
  readonly exportInterval?: Duration.Input
  readonly shutdownTimeout?: Duration.Input
} = { endpoint, headers }) {
  if (!options.endpoint) return Layer.empty
  return OtlpMetrics.layer({
    url: `${options.endpoint.replace(/\/+$/, "")}/v1/metrics`,
    resource: resource(),
    headers: options.headers,
    exportInterval: options.exportInterval,
    shutdownTimeout: options.shutdownTimeout,
  }).pipe(
    Layer.provide(OtlpSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
  )
}

/** A signal-specific endpoint is a complete URL; the common endpoint is a base URL. */
export function tracingOptions(options: {
  readonly endpoint?: string
  readonly headers?: string
  readonly tracesEndpoint?: string
  readonly tracesHeaders?: string
} = {
  endpoint,
  headers: Flag.OTEL_EXPORTER_OTLP_HEADERS,
  tracesEndpoint: Flag.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT,
  tracesHeaders: Flag.OTEL_EXPORTER_OTLP_TRACES_HEADERS,
}) {
  const url = options.tracesEndpoint ?? (options.endpoint ? `${options.endpoint.replace(/\/+$/, "")}/v1/traces` : undefined)
  if (!url) return undefined
  const value = options.tracesHeaders ?? options.headers
  return { url, headers: value === undefined ? undefined : Object.fromEntries(value.split(",").flatMap((entry) => {
    const index = entry.indexOf("=")
    const key = entry.slice(0, index).trim()
    return index > 0 && key ? [[key, entry.slice(index + 1).trim()] as const] : []
  })) }
}

export async function tracingLayer() {
  const options = tracingOptions()
  if (!options) return Layer.empty
  const NodeSdk = await import("@effect/opentelemetry/NodeSdk")
  const OTLP = await import("@opentelemetry/exporter-trace-otlp-http")
  const SdkBase = await import("@opentelemetry/sdk-trace-base")
  const { AsyncLocalStorageContextManager } = await import("@opentelemetry/context-async-hooks")
  const { context } = await import("@opentelemetry/api")

  // The Effect Node SDK does not register a global context manager, but the AI SDK uses it to parent spans.
  const manager = new AsyncLocalStorageContextManager()
  manager.enable()
  context.setGlobalContextManager(manager)

  return NodeSdk.layer(() => ({
    resource: resource(),
    spanProcessor: new SdkBase.BatchSpanProcessor(new OTLP.OTLPTraceExporter(options)),
  }))
}

export * as Otlp from "./otlp"
