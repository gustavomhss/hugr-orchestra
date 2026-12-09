export * as GeminiSession from "./session"

import {
  ClientSideConnection,
  PROTOCOL_VERSION,
  RequestError,
  ndJsonStream,
  type McpServer,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
} from "@agentclientprotocol/sdk"

/**
 * Qualification transport for the vendor's documented ACP subprocess. The caller owns the byte streams
 * and their process lifetime. Do not register this as an ExecutionHost until native tool enforcement is proven.
 */
export interface Options {
  readonly input: ReadableStream<Uint8Array>
  readonly output: WritableStream<Uint8Array>
  readonly cwd: string
  readonly mcpServers?: ReadonlyArray<McpServer>
  readonly resumeID?: string
  readonly onUpdate: (notification: SessionNotification) => void
}

export const argumentsForCLI = ["acp"] as const

/** No client capability or permission grant is offered during transport qualification. */
export function refusePermission(request: RequestPermissionRequest): RequestPermissionResponse {
  const reject = request.options.find((option) => option.kind === "reject_once")
  return { outcome: reject ? { outcome: "selected", optionId: reject.optionId } : { outcome: "cancelled" } }
}

/**
 * One connection owns one conversation. Resume by its durable identity only, with no implicit history replay.
 * Opening or prompting failures invalidate the connection; callers must not retry an ambiguous prompt.
 */
export async function open(options: Options) {
  if (options.resumeID !== undefined && !options.resumeID.trim()) throw new Error("Gemini conversation ID is empty")
  let sessionID = options.resumeID
  let active = false
  let invalid = false
  let opening = true
  const deny = () => Promise.reject(RequestError.methodNotFound("Unsupported client capability"))
  const connection = new ClientSideConnection(
    () => ({
      requestPermission: async (request) => {
        if (opening || request.sessionId !== sessionID || !active || invalid)
          return { outcome: { outcome: "cancelled" } }
        return refusePermission(request)
      },
      sessionUpdate: async (notification) => {
        // Setup may send configuration updates. Do not publish replay/setup as a new response.
        if (opening || !active || invalid) return
        if (notification.sessionId !== sessionID) {
          invalid = true
          return
        }
        try {
          options.onUpdate(notification)
        } catch {
          invalid = true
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
    ndJsonStream(options.output, options.input),
  )
  const initialized = await connection.initialize({
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: {},
    clientInfo: { name: "orchestra", title: "Orchestra", version: "0.0.0" },
  })
  if (initialized.protocolVersion !== PROTOCOL_VERSION) throw new Error("Unsupported Gemini ACP protocol version")
  const capabilities = initialized.agentCapabilities
  const setup = { cwd: options.cwd, mcpServers: [...(options.mcpServers ?? [])] }
  if (sessionID !== undefined) {
    if (!capabilities?.sessionCapabilities?.resume) throw new Error("Gemini ACP does not advertise session resume")
    await connection.resumeSession({ ...setup, sessionId: sessionID })
  } else {
    const created = await connection.newSession(setup)
    if (typeof created.sessionId !== "string" || !created.sessionId.trim()) throw new Error("Gemini ACP returned no session ID")
    sessionID = created.sessionId
  }
  const id = sessionID
  opening = false
  return {
    id,
    capabilities,
    closed: connection.closed,
    async prompt(text: string) {
      if (invalid || active) throw new Error("Gemini ACP connection is unavailable or already prompting")
      active = true
      try {
        const result = await connection.prompt({ sessionId: id, prompt: [{ type: "text", text }] })
        if (invalid) throw new Error("Gemini ACP session update failed qualification")
        return result
      } catch (error) {
        invalid = true
        throw error
      } finally {
        active = false
      }
    },
    async cancel() {
      if (!active) return
      await connection.cancel({ sessionId: id })
    },
  }
}
