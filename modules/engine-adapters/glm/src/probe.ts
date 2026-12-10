export * as ZCodeProbe from "./probe"

import { Effect } from "effect"
import { NdjsonProcess } from "@orchestra/engine-common/ndjson-process"
import { ZCodeCommandEvidence } from "./command-evidence"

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

const startupPhases = new Set(["checking", "waiting_for_lock", "migrating", "committing", "ready", "failed"])

/** Read-only capability qualification; declared flags are not ExecutionHost capabilities. */
export function observe(options: Options) {
  return withProbe(options, async (request) => capabilities(await request("runtime/capabilities", {})))
}

/** Reconcile exact previously recorded command identities without submitting a command or resending input. */
export function queryCommands(options: Options, keys: readonly ZCodeCommandEvidence.Key[]) {
  return Effect.try({ try: () => ZCodeCommandEvidence.keys(keys), catch: () => new ProbeError("Invalid ZCode command keys") }).pipe(
    Effect.flatMap((commands) => withProbe(options, async (request) => {
      capabilities(await request("runtime/capabilities", {}))
      const result = await request("v4/commands/query", { commands })
      try {
        return { source: UPSTREAM_REVISION, results: ZCodeCommandEvidence.decode(commands, result) }
      } catch {
        throw new ProbeError("Invalid ZCode command evidence")
      }
    })),
  )
}

function capabilities(result: unknown): Observation {
  if (!record(result)) throw new ProbeError("Invalid ZCode capability response")
  const observed: Partial<Record<Field, boolean>> = {}
  for (const field of fields) {
    const value = result[field]
    if (value === undefined) continue
    if (typeof value !== "boolean") throw new ProbeError("Invalid ZCode capability field")
    observed[field] = value
  }
  if (typeof observed.sessionLifecycleWorkspace !== "boolean")
    throw new ProbeError("ZCode capability contract unavailable")
  return { source: UPSTREAM_REVISION, capabilities: observed }
}

type Request = (method: "runtime/capabilities" | "v4/commands/query", params: unknown) => Promise<unknown>

function withProbe<A>(options: Options, use: (request: Request) => Promise<A>) {
  return NdjsonProcess.withTransport({
    ...options, args: argumentsForCLI, diagnosticName: "ZCode qualification",
  }, (transport) => Effect.tryPromise({
    try: (signal) => negotiate(transport, signal, use),
    catch: (error) => error instanceof ProbeError ? error : new ProbeError("ZCode capability probe failed"),
  }).pipe(Effect.timeout("20 seconds")))
}

/** The only supported methods are the two fixed read-only probes; no general RPC or reverse-request executor. */
async function negotiate<A>(transport: NdjsonProcess.Transport, signal: AbortSignal, use: (request: Request) => Promise<A>): Promise<A> {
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
  let requestID = 0
  const nextFrame = async (label: string): Promise<Record<string, unknown>> => {
    for (;;) {
      signal.throwIfAborted()
      const lf = tail.indexOf("\n")
      if (lf < 0) {
        const read = await reader.read()
        signal.throwIfAborted()
        if (read.done) throw new ProbeError(`ZCode closed before its ${label} response`)
        bytes += read.value.byteLength
        if (bytes > 8 * 1024 * 1024) throw new ProbeError("ZCode capability probe exceeded its response budget")
        tail += decoder.decode(read.value, { stream: true })
        continue
      }
      const line = tail.slice(0, lf).trim()
      tail = tail.slice(lf + 1)
      if (!line) continue
      if (++frames > 256) throw new ProbeError("ZCode capability probe exceeded its frame count")
      let message: unknown
      try { message = JSON.parse(line) } catch { throw new ProbeError("Invalid ZCode protocol frame") }
      if (!record(message)) throw new ProbeError("Invalid ZCode protocol envelope")
      return message
    }
  }
  const request: Request = async (method, params) => {
    signal.throwIfAborted()
    const id = ++requestID
    const label = method === "runtime/capabilities" ? "capability" : "command query"
    await writer.write(new TextEncoder().encode(JSON.stringify({ id, method, params }) + "\n"))
    for (;;) {
      const message = await nextFrame(label)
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
      if (message.id !== id || Object.keys(message).length !== 2)
        throw new ProbeError(`Unmatched ZCode ${label} response`)
      if ("error" in message) throw new ProbeError(`ZCode ${label} request refused`)
      if (!("result" in message)) throw new ProbeError(`Invalid ZCode ${label} response`)
      return message.result
    }
  }
  try {
    return await use(request)
  } finally {
    signal.removeEventListener("abort", abort)
    reader.releaseLock()
    writer.releaseLock()
  }
}
