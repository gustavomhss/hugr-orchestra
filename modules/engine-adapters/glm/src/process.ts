export * as ZCodeProcess from "./process"

import { NdjsonProcess } from "@orchestra/engine-common/ndjson-process"
import type { LLMEvent } from "@orchestra/llm"
import { Effect } from "effect"
import { ZCodeCommand } from "./command"
import { ZCodeCommandEvidence } from "./command-evidence"
import { ZCodeTextProjection } from "./text-projection"
import { ZCodeRequestAttribution } from "./request-attribution"

export type { McpServer } from "./command"
export type Options = Omit<NdjsonProcess.Options, "args" | "diagnosticName">
export type Plan = {
  readonly draft?: ReturnType<typeof ZCodeCommand.createDraft>
  readonly text: ReturnType<typeof ZCodeCommand.text>
}
export type Callbacks = {
  readonly mcpServers: readonly ZCodeCommand.McpServer[]
  readonly toolNames?: readonly string[]
  readonly beforePrompt: () => Promise<void>
  /** Seal and join the external MCP owner while its native HTTP client is still alive. */
  readonly beforeClose: () => Promise<void>
  readonly emit: (event: LLMEvent) => void
  readonly requireRequestAttribution?: boolean
}
export type Receipt = { readonly inputId: string; readonly turnId: string; readonly terminal: LLMEvent }

const BYTES = 64 * 1024 * 1024
const FRAMES = 16384
const startupPhases = new Set(["checking", "waiting_for_lock", "migrating", "committing", "ready", "failed"])
const observations = new Set([
  "session/event", "state.updated", "session/lifecycle/changed",
  "process/mcpTelemetry", "process/mcpResourceSamples", "process/resourceSample",
  "v4/telemetry/event", "v4/telemetry/local-ttft", "v4/telemetry/model-request-metrics",
  "v4/telemetry/turn-admission", "v4/telemetry/turn-failure", "v4/conversation/contextCompositionChanged",
])

class ProtocolError extends Error {}

/**
 * Private transport at ZCode 82a618d43999f50b22115cfba5d602ec2c6b9e8b. Each call owns a new
 * app-server: legacy session/create or session/resume supplies runtime MCP configuration and an
 * explicit tool allowlist before V4 subscribe. V4 createSession has no toolAllowlist field at this pin.
 * V4 cold subscribe alone cannot refresh it, and resume of a resident runtime ignores that configuration.
 * Native observations never execute tools; the caller owns Core settlement and durable acknowledgement.
 */
export function run(options: Options, plan: Plan, callbacks: Callbacks) {
  // Snapshot invocation, command identities and endpoint before subscription or metadata waits.
  const invocation = { executable: options.executable, cwd: options.cwd, env: { ...options.env } }
  const text = {
    ...plan.text, workspace: { ...plan.text.workspace },
    payload: { text: plan.text.payload.text, modelSelection: { ...plan.text.payload.modelSelection } },
  }
  const draft = plan.draft ? {
    ...plan.draft, workspace: { ...plan.draft.workspace },
    payload: { sessionId: plan.draft.payload.sessionId, workspaceId: plan.draft.payload.workspaceId },
  } : undefined
  const supplied = {
    ...callbacks,
    mcpServers: callbacks.mcpServers.map((server) => ({
      name: server.name, type: server.type, url: server.url,
      headers: server.headers.map((header) => ({ name: header.name, value: header.value })),
    })),
    toolNames: Array.isArray(callbacks.toolNames) ? [...callbacks.toolNames] : callbacks.toolNames,
  }
  return Effect.try({
    try: () => {
      const servers = ZCodeCommand.mcpServers(supplied.mcpServers)
      const toolNames = ZCodeCommand.toolAllowlist(supplied.toolNames)
      const command = ZCodeCommand.text({ ...text, text: text.payload.text, modelSelection: text.payload.modelSelection })
      // Pinned resolveWorkspaceRefFromId uses the local path itself as the key. Remote/worktree routing is outside this slice.
      if (command.workspace.workspaceKey !== command.workspace.workspacePath)
        throw new ProtocolError("ZCode private turns require the canonical local workspace path as their key")
      if (draft && (draft.payload.sessionId !== command.sessionId || draft.clientId !== command.clientId ||
          draft.workspace.workspacePath !== command.workspace.workspacePath ||
          draft.workspace.workspaceKey !== command.workspace.workspaceKey || draft.commandId === command.commandId))
        throw new ProtocolError("ZCode draft and text identities differ")
      const create = draft ? ZCodeCommand.createDraft({ ...draft, sessionId: draft.payload.sessionId }) : undefined
      return { plan: { ...(create ? { draft: create } : {}), text: command }, servers, toolNames }
    },
    catch: () => new ProtocolError("Invalid ZCode private invocation"),
  }).pipe(Effect.flatMap((prepared) => NdjsonProcess.withTransport({
    ...invocation, args: ["app-server"], diagnosticName: "ZCode private turn",
  }, (transport) => Effect.gen(function* () {
    const client = protocol(transport, prepared.plan, { ...supplied, mcpServers: prepared.servers, toolNames: prepared.toolNames })
    yield* Effect.addFinalizer(() => Effect.promise(() => client.close(true)))
    return yield* Effect.tryPromise({
      try: (signal) => client.run(signal),
      catch: (error) => error instanceof ProtocolError ? error : new ProtocolError("ZCode private turn failed"),
    }).pipe(Effect.timeout("10 minutes"))
  }))))
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function identity(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= 512 && !/[\x00-\x1f\x7f]/.test(value)
}
function requestIdentity(value: unknown): value is string | number {
  return identity(value) || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
}
function admitted(value: ZCodeCommandEvidence.Observation) {
  if ((value.acknowledgement !== "accepted" && value.acknowledgement !== "duplicate") ||
      !("receipt" in value) || !value.receipt)
    throw new ProtocolError("ZCode did not confirm command admission")
  return value.receipt
}

function protocol(transport: NdjsonProcess.Transport, plan: Plan, callbacks: Callbacks & { readonly toolNames: readonly string[] }) {
  const attribution = callbacks.requireRequestAttribution ? ZCodeRequestAttribution.make({
    sessionId: plan.text.sessionId, commandId: plan.text.commandId, model: plan.text.payload.modelSelection,
  }) : undefined
  const reader = transport.input.getReader()
  const writer = transport.output.getWriter()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  const encoder = new TextEncoder()
  let tail = ""
  let bytes = 0
  let frames = 0
  let requestID = 0
  let submitted = false
  let projection: ReturnType<typeof ZCodeTextProjection.make> | undefined
  let closing: Promise<void> | undefined

  // Cancellation joins both pipe operations. The existing NdjsonProcess scope owns the child itself.
  const close = (abort: boolean) => closing ??= (async () => {
    try {
      const results = await Promise.allSettled([reader.cancel(), abort ? writer.abort() : writer.close()])
      if (results.some((result) => result.status === "rejected"))
        throw new ProtocolError("ZCode protocol cleanup failed")
    } finally {
      reader.releaseLock()
      writer.releaseLock()
    }
  })()

  return {
    close,
    async run(signal: AbortSignal): Promise<Receipt> {
      const abort = () => { void close(true).catch(() => undefined) }
      signal.addEventListener("abort", abort, { once: true })
      const write = async (message: unknown) => {
        signal.throwIfAborted()
        if (closing) throw new ProtocolError("ZCode protocol is closed")
        await writer.write(encoder.encode(JSON.stringify(message) + "\n"))
        signal.throwIfAborted()
      }
      const next = async (): Promise<Record<string, unknown>> => {
        for (;;) {
          signal.throwIfAborted()
          if (closing) throw new ProtocolError("ZCode protocol is closed")
          const lf = tail.indexOf("\n")
          if (lf < 0) {
            const chunk = await reader.read()
            signal.throwIfAborted()
            if (chunk.done) throw new ProtocolError("ZCode closed before its turn receipt")
            bytes += chunk.value.byteLength
            if (bytes > BYTES) throw new ProtocolError("ZCode turn exceeded its response budget")
            tail += decoder.decode(chunk.value, { stream: true })
            continue
          }
          const line = tail.slice(0, lf).trim()
          tail = tail.slice(lf + 1)
          if (!line) continue
          if (++frames > FRAMES) throw new ProtocolError("ZCode turn exceeded its frame count")
          const message: unknown = JSON.parse(line)
          if (!record(message)) throw new ProtocolError("Invalid ZCode protocol envelope")
          return message
        }
      }
      const observe = async (message: Record<string, unknown>) => {
        if (typeof message.method !== "string" || !message.method ||
            Object.keys(message).some((key) => !["id", "method", "params", "trace"].includes(key)))
          throw new ProtocolError("Unexpected ZCode protocol message")
        if ("id" in message) {
          if (!requestIdentity(message.id)) throw new ProtocolError("Invalid ZCode reverse request identity")
          if (message.method === "interaction/requestPermission") {
            await write({ id: message.id, result: { decision: "deny", reason: "Native tool authorization is unavailable in this private transport." } })
            return
          }
          await write({ id: message.id, error: { code: -32601, message: "Unsupported ZCode client request" } })
          return
        }
        if (message.method === "startup/pluginsDegraded") throw new ProtocolError("ZCode startup degraded")
        if (message.method === "startup/storageState") {
          const state = message.params
          if (!record(state) || state.schemaVersion !== 1 || !identity(state.attemptId) || !identity(state.databaseId) ||
              !Number.isSafeInteger(state.sequence) || typeof state.phase !== "string" || !startupPhases.has(state.phase))
            throw new ProtocolError("Invalid ZCode storage observation")
          if (state.phase === "failed") throw new ProtocolError("ZCode storage startup failed")
          return
        }
        if (message.method === "v4/conversation/frame") {
          if (!projection || (projection.status().initial && !submitted))
            throw new ProtocolError("ZCode conversation activity preceded prompt admission")
          for (const event of projection.apply(message.params)) callbacks.emit(event)
          return
        }
        if (message.method === "computer-use/operation-event") {
          // The vendor emits these lifecycle observations for ordinary text turns too. They
          // do not authorize a tool or replace the V4 terminal and independent command receipt.
          const event = message.params
          if (!submitted || !record(event) || event.sessionId !== plan.text.sessionId ||
              Object.keys(event).some((key) => !["kind", "eventId", "sequenceNumber", "sessionId", "timestamp", "turnId"].includes(key)) ||
              (event.kind !== "turn-started" && event.kind !== "turn-completed" && event.kind !== "turn-failed") ||
              !identity(event.eventId) || !identity(event.turnId) ||
              typeof event.sequenceNumber !== "number" || !Number.isSafeInteger(event.sequenceNumber) || event.sequenceNumber < 0 ||
              typeof event.timestamp !== "number" || !Number.isSafeInteger(event.timestamp) || event.timestamp < 0)
            throw new ProtocolError("Unsupported ZCode turn lifecycle observation")
          return
        }
        if (observations.has(message.method)) {
          // These bounded, passive vendor observations are never tool execution or receipt authority.
          if (!record(message.params) || ("sessionId" in message.params && message.params.sessionId !== plan.text.sessionId))
            throw new ProtocolError("Unmatched ZCode observation")
          if (attribution && message.method === "v4/telemetry/event") attribution.observe(message.params)
          return
        }
        throw new ProtocolError("Unsupported ZCode notification")
      }
      const request = async (method: "runtime/capabilities" | "session/create" | "session/resume" | "v4/command" |
          "v4/conversation/subscribe" | "v4/commands/query", params: unknown, requestId?: string) => {
        const id = requestId ?? ++requestID
        await write({ id, method, params })
        for (;;) {
          const message = await next()
          if ("method" in message) { await observe(message); continue }
          if (message.id !== id || Object.keys(message).length !== 2 ||
              (("result" in message) === ("error" in message)))
            throw new ProtocolError("Unmatched ZCode response")
          if ("error" in message) throw new ProtocolError("ZCode refused a private turn request")
          return message.result
        }
      }

      try {
        const capabilities = await request("runtime/capabilities", { hostCapabilities: { sessionWorkspaceRouting: true } })
        if (!record(capabilities) || capabilities.sessionLifecycleWorkspace !== true || capabilities.sessionWorkspaceRouting !== true)
          throw new ProtocolError("ZCode workspace lifecycle capabilities are unavailable")
        // This process has no resident sessions. Both legacy boundaries apply the current list,
        // including [], before V4 can restore the runtime. Creation is an RPC, not a V4 receipt.
        const setup = {
          sessionId: plan.text.sessionId, workspace: plan.text.workspace,
          mcpServers: callbacks.mcpServers, toolAllowlist: callbacks.toolNames,
        }
        const bootstrap = plan.draft
          ? await request("session/create", { ...setup, persistence: "deferred" }, plan.draft.commandId)
          : await request("session/resume", setup)
        if (!record(bootstrap) || !record(bootstrap.protocol) || Object.keys(bootstrap.protocol).length !== 2 ||
            bootstrap.protocol.name !== "ZCode Protocol" || bootstrap.protocol.version !== 1 ||
            !record(bootstrap.session) || bootstrap.session.sessionId !== plan.text.sessionId ||
            bootstrap.session.sessionKind !== "interactive" || !record(bootstrap.session.workspace) ||
            Object.keys(bootstrap.session.workspace).length !== 2 ||
            bootstrap.session.workspace.workspacePath !== plan.text.workspace.workspacePath ||
            bootstrap.session.workspace.workspaceKey !== plan.text.workspace.workspaceKey)
          throw new ProtocolError("ZCode did not prepare the exact native conversation")
        const subscribed = await request("v4/conversation/subscribe", {
          topic: "conversation/" + plan.text.sessionId, connectionId: plan.text.clientId,
          clientMode: "desktop-continuous", workspace: plan.text.workspace,
        })
        if (!record(subscribed) || Object.keys(subscribed).length !== 1 || !record(subscribed.ack) ||
            subscribed.ack.mode !== "snapshot" || !identity(subscribed.ack.subscriptionId) || !identity(subscribed.ack.logEpoch))
          throw new ProtocolError("Invalid ZCode subscription acknowledgement")
        projection = ZCodeTextProjection.make({
          sessionId: plan.text.sessionId, commandId: plan.text.commandId,
          subscriptionId: subscribed.ack.subscriptionId, logEpoch: subscribed.ack.logEpoch,
          blockPrefix: plan.text.commandId, expectedText: plan.text.payload.text,
          expectedSelection: plan.text.payload.modelSelection, toolNames: callbacks.toolNames,
        })
        while (!projection.status().initial) await observe(await next())
        await callbacks.beforePrompt()
        signal.throwIfAborted()
        submitted = true
        const direct = admitted(ZCodeCommand.acknowledge(plan.text, await request("v4/command", plan.text)))
        if (direct.type !== "inputAccepted" || direct.input.delivery !== "startNow")
          throw new ProtocolError("ZCode did not admit the current input")
        while (!projection.status().terminal) await observe(await next())
        const status = projection.status()
        if (!status.turnId || status.terminal !== "completedSuccess")
          throw new ProtocolError("ZCode did not complete the current turn")
        const key = { sessionId: plan.text.sessionId, commandId: plan.text.commandId }
        const evidence = ZCodeCommandEvidence.decode([key], await request("v4/commands/query", { commands: [key] }))[0]!
        const reconciled = admitted(evidence)
        if (reconciled.type !== "inputAccepted" || reconciled.input.delivery !== "startNow" ||
            reconciled.input.inputId !== direct.input.inputId ||
            (direct.input.messageId !== undefined && reconciled.input.messageId !== direct.input.messageId))
          throw new ProtocolError("ZCode input receipt changed during reconciliation")
        const terminal = projection.settle(evidence)
        attribution?.complete(direct.input.inputId)
        await callbacks.beforeClose()
        signal.throwIfAborted()
        return { inputId: direct.input.inputId, turnId: status.turnId, terminal }
      } finally {
        signal.removeEventListener("abort", abort)
        // Ordinary protocol failures close stdin normally so NdjsonProcess cannot mask their
        // original error with an intentional input-pipe failure. Only cancellation aborts.
        await close(signal.aborted)
      }
    },
  }
}

