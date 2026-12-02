import { createHash } from "node:crypto"
import { writeFileSync } from "node:fs"
import { basename } from "node:path"
import { gzipSync } from "node:zlib"
import { Context, Tracer } from "effect"

type NativeReadSpan = { name: string; durationMs: number; outcome: "Success" | "Failure" }
type ReadObservation = {
  sequence: number
  requestStartedAt: string
  method: string
  path: string
  status: number | null
  returnedResponse: boolean
  handlerMs: number
  nativeSpanCount: number
  nativeSpans: NativeReadSpan[]
}

/** Per-request observation of the unchanged route; never retains the native value or reads it a second time. */
export function createAtlasReadDiagnostics(
  emit: (record: ReadObservation) => void,
  emitNativeSpan?: (record: NativeReadSpan & { sequence: number; spanIndex: number; requestStartedAt: string }) => void,
) {
  let sequence = 0
  const summary = {
    enabled: true,
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    capacity: 16,
    overflow: 0,
    emissionFailures: 0,
    observations: [] as ReadObservation[],
  }
  return {
    summary,
    async run(
      handler: (request: Request, context?: Context.Context<never>) => Promise<Response>,
      request: Request,
    ) {
      const path = new URL(request.url).pathname
      if (request.method !== "GET" || path !== "/api/atlas/snapshot") return handler(request)
      sequence++
      if (sequence > summary.capacity) {
        summary.overflow++
        return handler(request)
      }
      const record: ReadObservation = {
        sequence, requestStartedAt: new Date().toISOString(), method: request.method, path,
        status: null, returnedResponse: false, handlerMs: 0, nativeSpanCount: 0, nativeSpans: [],
      }
      const tracer = Tracer.make({
        span(options) {
          const span = new Tracer.NativeSpan(options)
          const end = span.end.bind(span)
          span.end = (endTime, exit) => {
            end(endTime, exit)
            if (options.name !== "AtlasSurface.snapshot") return
            record.nativeSpanCount++
            if (record.nativeSpans.length >= summary.capacity) return
            const completed: NativeReadSpan = {
              name: options.name,
              durationMs: Number(endTime - options.startTime) / 1_000_000,
              outcome: exit._tag,
            }
            record.nativeSpans.push(completed)
            // Preserve a completed native read even if later response work never returns.
            try {
              emitNativeSpan?.({
                ...completed, sequence: record.sequence, spanIndex: record.nativeSpanCount,
                requestStartedAt: record.requestStartedAt,
              })
            } catch { summary.emissionFailures++ }
          }
          return span
        },
      })
      const started = performance.now()
      try {
        const response = await handler(request, Context.make(Tracer.Tracer, tracer))
        record.status = response.status
        record.returnedResponse = true
        return response
      } finally {
        record.handlerMs = performance.now() - started
        summary.observations.push(record)
        // Failed telemetry cannot replace the real route's response or exception.
        try { emit(record) } catch { summary.emissionFailures++ }
      }
    },
  }
}

/** Preserve the exact HTTP body losslessly. Hashing, compression and parsing occur after the body timing. */
export async function captureAtlasReadBody<A>(response: Response, path: string, decode: (value: unknown) => A) {
  const started = performance.now()
  const bytes = Buffer.from(await response.arrayBuffer())
  const bodyCompleteAt = performance.now()
  const archive = gzipSync(bytes)
  writeFileSync(path, archive)
  return {
    value: decode(JSON.parse(bytes.toString("utf8"))),
    bodyCompleteAt,
    receipt: {
      status: response.status,
      contentType: response.headers.get("content-type"),
      declaredBytes: response.headers.get("content-length"),
      bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      file: basename(path),
      compression: "gzip",
      archiveSha256: createHash("sha256").update(archive).digest("hex"),
      bodyReadMs: bodyCompleteAt - started,
    },
  }
}
