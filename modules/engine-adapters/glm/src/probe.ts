export * as ZCodeProbe from "./probe"

import { Effect } from "effect"
import { NdjsonProcess } from "@orchestra/engine-common/ndjson-process"

/** Exact upstream source contract, not an installed binary or product qualification receipt. */
export const UPSTREAM_REVISION = "82a618d43999f50b22115cfba5d602ec2c6b9e8b"
export const argumentsForCLI = ["app-server"] as const

export type Options = Omit<NdjsonProcess.Options, "args" | "diagnosticName">
const fields = [
  "sessionLifecycleWorkspace", "sessionWorkspaceRouting", "independentPlanState",
  "historyFirst", "residentRowsRange", "worktreeCwd", "extensionInputSource",
] as const
type Field = (typeof fields)[number]
export type Observation = {
  readonly source: typeof UPSTREAM_REVISION
  readonly capabilities: Readonly<Partial<Record<Field, boolean>>>
}

class ProbeError extends Error {}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const requestID = 1
const startupPhases = new Set(["checking", "waiting_for_lock", "migrating", "committing", "ready", "failed"])

/**
 * Read-only capability qualification. The pinned ZCode envelope has no JSON-RPC version field.
 * No session creation, reverse request fulfillment, authentication, configuration mutation or model prompt.
 * Unknown/unsupported messages fail the probe; declared fields are never promoted into ExecutionHost qualification.
 */
export function observe(options: Options) {
  return NdjsonProcess.withTransport({
    ...options, args: argumentsForCLI, diagnosticName: "ZCode qualification",
  }, (transport) => Effect.tryPromise({
    try: (signal) => negotiate(transport, signal),
    catch: (error) => error instanceof ProbeError ? error : new ProbeError("ZCode capability probe failed"),
  }).pipe(Effect.timeout("20 seconds")))
}

async function negotiate(transport: NdjsonProcess.Transport, signal: AbortSignal): Promise<Observation> {
  const reader = transport.input.getReader()
  const writer = transport.output.getWriter()
  const abort = () => {
    void reader.cancel().catch(() => undefined)
    void writer.abort().catch(() => undefined)
  }
  signal.addEventListener("abort", abort, { once: true })
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let tail = ""
  let bytes = 0
  let frames = 0
  try {
    signal.throwIfAborted()
    await writer.write(new TextEncoder().encode(JSON.stringify({
      id: requestID, method: "runtime/capabilities", params: {},
    }) + "\n"))
    for (;;) {
      const read = await reader.read()
      signal.throwIfAborted()
      if (read.done) throw new ProbeError("ZCode closed before its capability response")
      bytes += read.value.byteLength
      if (bytes > 8 * 1024 * 1024) throw new ProbeError("ZCode capability probe exceeded its response budget")
      tail += decoder.decode(read.value, { stream: true })
      let lf: number
      while ((lf = tail.indexOf("\n")) >= 0) {
        const line = tail.slice(0, lf).trim()
        tail = tail.slice(lf + 1)
        if (!line) continue
        if (++frames > 256) throw new ProbeError("ZCode capability probe exceeded its frame count")
        let message: unknown
        try { message = JSON.parse(line) } catch { throw new ProbeError("Invalid ZCode protocol frame") }
        if (!record(message)) throw new ProbeError("Invalid ZCode protocol envelope")
        if ("method" in message) {
          if ("id" in message) throw new ProbeError("Unexpected ZCode reverse request")
          if (message.method === "startup/pluginsDegraded") throw new ProbeError("ZCode startup degraded")
          if (message.method !== "startup/storageState") throw new ProbeError("Unexpected ZCode qualification notification")
          const state = message.params
          if (!record(state) || state.schemaVersion !== 1 || typeof state.attemptId !== "string" ||
              typeof state.databaseId !== "string" || !Number.isSafeInteger(state.sequence) ||
              typeof state.phase !== "string" || !startupPhases.has(state.phase))
            throw new ProbeError("Invalid ZCode startup observation")
          if (state.phase === "failed") throw new ProbeError("ZCode storage startup failed")
          continue
        }
        if (message.id !== requestID || Object.keys(message).length !== 2)
          throw new ProbeError("Unmatched ZCode capability response")
        if ("error" in message) throw new ProbeError("ZCode capability request refused")
        if (!record(message.result)) throw new ProbeError("Invalid ZCode capability response")
        const capabilities: Partial<Record<Field, boolean>> = {}
        for (const field of fields) {
          const value = message.result[field]
          if (value === undefined) continue
          if (typeof value !== "boolean") throw new ProbeError("Invalid ZCode capability field")
          capabilities[field] = value
        }
        if (typeof capabilities.sessionLifecycleWorkspace !== "boolean")
          throw new ProbeError("ZCode capability contract unavailable")
        return { source: UPSTREAM_REVISION, capabilities }
      }
    }
  } finally {
    signal.removeEventListener("abort", abort)
    reader.releaseLock()
    writer.releaseLock()
  }
}
