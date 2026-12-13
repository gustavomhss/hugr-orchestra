export * as AcpSession from "./acp-session"

import type {
  McpServer,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionNotification,
  SessionConfigOption,
} from "@agentclientprotocol/sdk"
import { AcpPermissions } from "./acp-permissions"

/**
 * Transport for the vendor's documented ACP subprocess. The adapter owns native configuration and
 * admission; this module owns one connection over caller-owned byte streams and process lifetime.
 */
export interface Options {
  readonly input: ReadableStream<Uint8Array>
  readonly output: WritableStream<Uint8Array>
  readonly cwd: string
  /** Adapter-owned diagnostic label, not a command or capability grant. */
  readonly diagnosticName?: string
  readonly mcpServers?: ReadonlyArray<McpServer>
  readonly resumeID?: string
  /** Exact values advertised by the vendor, never inferred from display names. */
  readonly model?: string
  readonly thoughtLevel?: string
  /** Exact native mode, when required by the adapter's supported composition. */
  readonly mode?: string
  /** An explicitly qualified adapter policy may admit its owned Core MCP transport only.
   * Raw extension fields are correlated before SDK normalization; omission always refuses. */
  readonly onPermission?: (request: RequestPermissionRequest, raw: Readonly<Record<string, unknown>>) => RequestPermissionResponse
  readonly onUpdate: (notification: SessionNotification) => void
}

/** Default permission policy: no native tool grant. */
export function refusePermission(request: RequestPermissionRequest): RequestPermissionResponse {
  const reject = request.options.find((option) => option.kind === "reject_once")
  return { outcome: reject ? { outcome: "selected", optionId: reject.optionId } : { outcome: "cancelled" } }
}

/**
 * One connection owns one conversation. Resume by its durable identity only, with no implicit history replay.
 * Opening or prompting failures invalidate the connection; callers must not retry an ambiguous prompt.
 */
export async function open(options: Options, signal?: AbortSignal) {
  const label = options.diagnosticName ?? "ACP"
  if (options.resumeID !== undefined && !options.resumeID.trim()) throw new Error(`${label} conversation ID is empty`)
  let sessionID = options.resumeID
  const { ClientSideConnection, PROTOCOL_VERSION, RequestError, ndJsonStream } = await import("@agentclientprotocol/sdk")
  // The owning transport can time out or be interrupted while the SDK initializes.
  signal?.throwIfAborted()
  type ActivePrompt = {
    readonly fault: Promise<Error>
    readonly fail: (error: Error) => void
    cancellationRequested: boolean
    cancellationTimer?: ReturnType<typeof setTimeout>
  }
  let active: ActivePrompt | undefined
  let invalid = false
  let opening = true
  const invalidate = (message: string) => {
    invalid = true
    active?.fail(new Error(`${label} ${message}`))
  }
  const deny = () => Promise.reject(RequestError.methodNotFound("Unsupported client capability"))
  const wire = ndJsonStream(options.output, options.input)
  const permissions = options.onPermission ? AcpPermissions.make() : undefined
  const connection = new ClientSideConnection(
    () => ({
      requestPermission: async (request) => {
        let raw: Readonly<Record<string, unknown>> | undefined
        try { raw = permissions?.take(request) } catch {
          invalidate("permission correlation failed")
          return { outcome: { outcome: "cancelled" } }
        }
        if (opening || request.sessionId !== sessionID || !active || invalid)
          return { outcome: { outcome: "cancelled" } }
        if (raw && options.onPermission) {
          try { return options.onPermission(request, raw) } catch {
            invalidate("permission decision failed")
            return { outcome: { outcome: "cancelled" } }
          }
        }
        return refusePermission(request)
      },
      sessionUpdate: async (notification) => {
        // Setup may send configuration updates. Do not publish replay/setup as a new response.
        if (opening || invalid) return
        if (notification.sessionId !== sessionID) {
          invalidate("session update failed qualification")
          return
        }
        try {
          if (notification.update.sessionUpdate === "config_option_update")
            verifySelection(notification.update.configOptions, options, label)
          if (active) options.onUpdate(notification)
        } catch {
          // Do not wait for a terminal response from a peer that has already violated the contract.
          invalidate("session update failed qualification")
        }
      },
      readTextFile: deny,
      writeTextFile: deny,
      createTerminal: deny,
      terminalOutput: deny,
      waitForTerminalExit: deny,
      killTerminal: deny,
      releaseTerminal: deny,
    }),
    { ...wire, readable: permissions ? permissions.observe(wire.readable) : wire.readable },
  )
  void connection.closed.then(
    () => { permissions?.clear(); invalidate("connection closed") },
    () => { permissions?.clear(); invalidate("connection failed") },
  )
  const initialized = await connection.initialize({
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: {},
    clientInfo: { name: "orchestra", title: "Orchestra", version: "0.0.0" },
  })
  if (initialized.protocolVersion !== PROTOCOL_VERSION) throw new Error(`Unsupported ${label} protocol version`)
  const capabilities = initialized.agentCapabilities
  const setup = { cwd: options.cwd, mcpServers: [...(options.mcpServers ?? [])] }
  // ACP requires stdio support; HTTP and SSE are optional and must be advertised before session setup.
  for (const server of setup.mcpServers) {
    if ("type" in server && capabilities?.mcpCapabilities?.[server.type] !== true)
      throw new Error(`${label} does not advertise MCP ${server.type} transport`)
  }
  let config: ReadonlyArray<SessionConfigOption>
  if (sessionID !== undefined) {
    if (!capabilities?.sessionCapabilities?.resume) throw new Error(`${label} does not advertise session resume`)
    const resumed = await connection.resumeSession({ ...setup, sessionId: sessionID })
    config = resumed.configOptions ?? []
  } else {
    const created = await connection.newSession(setup)
    if (typeof created.sessionId !== "string" || !created.sessionId.trim()) throw new Error(`${label} returned no session ID`)
    sessionID = created.sessionId
    config = created.configOptions ?? []
  }
  const id = sessionID
  // Selecting the model can change the offered thinking levels. Use the full response to resolve the next option.
  for (const [category, value] of selections(options)) {
    const option = selector(config, category, value, label)
    if (option.currentValue === value) continue
    const selected = await connection.setSessionConfigOption({ sessionId: id, configId: option.id, value })
    config = selected.configOptions
    if (selector(config, category, value, label).currentValue !== value)
      throw new Error(`${label} did not confirm the requested ${category}`)
  }
  verifySelection(config, options, label)
  if (invalid) throw new Error(`${label} connection closed during setup`)
  opening = false
  return {
    id,
    capabilities,
    configOptions: config,
    closed: connection.closed,
    async prompt(text: string) {
      if (invalid || active) throw new Error(`${label} connection is unavailable or already prompting`)
      const fault = Promise.withResolvers<Error>()
      const attempt: ActivePrompt = {
        fault: fault.promise, fail: fault.resolve, cancellationRequested: false,
      }
      active = attempt
      try {
        // The losing SDK request remains owned by the transport. Its eventual response/rejection
        // cannot publish success or leak an unhandled rejection after the scope closes.
        const result = await Promise.race([
          connection.prompt({ sessionId: id, prompt: [{ type: "text", text }] }),
          attempt.fault.then((error) => { throw error }),
        ])
        if (invalid) throw new Error(`${label} session update failed qualification`)
        if (attempt.cancellationRequested && result.stopReason !== "cancelled")
          throw new Error(`${label} completed after cancellation; outcome must be reconciled`)
        // Cancellation never makes an ambiguous conversation eligible for another prompt.
        if (result.stopReason === "cancelled") invalid = true
        return result
      } catch (error) {
        invalid = true
        throw error
      } finally {
        if (attempt.cancellationTimer !== undefined) clearTimeout(attempt.cancellationTimer)
        active = undefined
      }
    },
    async cancel() {
      const attempt = active
      if (!attempt || invalid || attempt.cancellationRequested) return
      attempt.cancellationRequested = true
      // An ACP notification is not a cancellation receipt. Bound the wait for the actual stop
      // result; on timeout the owning process scope closes and delivery remains unresolved.
      attempt.cancellationTimer = setTimeout(() => {
        if (active === attempt) invalidate("cancellation was not confirmed; outcome must be reconciled")
      }, 2_000)
      try {
        await Promise.race([
          connection.cancel({ sessionId: id }),
          attempt.fault.then((error) => { throw error }),
        ])
      } catch (error) {
        if (active === attempt) invalidate("cancellation failed; outcome must be reconciled")
        throw error
      }
    },
  }
}

function selections(options: Options): ReadonlyArray<readonly ["model" | "thought_level" | "mode", string]> {
  return [
    ...(options.model === undefined ? [] : [["model", options.model] as const]),
    ...(options.thoughtLevel === undefined ? [] : [["thought_level", options.thoughtLevel] as const]),
    ...(options.mode === undefined ? [] : [["mode", options.mode] as const]),
  ]
}

function selector(config: ReadonlyArray<SessionConfigOption>, category: "model" | "thought_level" | "mode", value: string, label: string) {
  const matches = config.filter((option) => category === "mode" ? option.id === "mode" : option.category === category)
  const selected = matches[0]
  if (matches.length !== 1 || !selected || selected.type !== "select")
    throw new Error(`${label} has no unambiguous ${category} selector`)
  const values = selected.options.flatMap((option) => "options" in option ? option.options.map((item) => item.value) : [option.value])
  if (!value.trim() || values.filter((item) => item === value).length !== 1)
    throw new Error(`${label} does not offer the requested ${category}`)
  return selected
}

function verifySelection(config: ReadonlyArray<SessionConfigOption>, options: Options, label: string) {
  for (const [category, value] of selections(options)) {
    if (selector(config, category, value, label).currentValue !== value)
      throw new Error(`${label} did not confirm the requested ${category}`)
  }
}


