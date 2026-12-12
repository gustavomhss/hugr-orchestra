export * as ZCodeCommand from "./command"

import path from "node:path"
import { ZCodeCommandEvidence } from "./command-evidence"
import { ZCodeSelection } from "./model-selection"

/** Adapter-owned encoders for the pinned command and runtime MCP configuration. */
interface Common {
  readonly commandId: string
  readonly clientId: string
  readonly issuedAt: number
  readonly workspace: { readonly workspacePath: string; readonly workspaceKey: string }
}

/** The official protocol keeps HTTP headers as entries, not a runtime header record. */
export type McpServer = {
  readonly name: string
  readonly type: "http"
  readonly url: string
  readonly headers: readonly { readonly name: string; readonly value: string }[]
}

function identity(value: string) {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}

function envelope(input: Common) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.commandId) ||
      !identity(input.clientId) || !identity(input.workspace.workspaceKey) ||
      !path.isAbsolute(input.workspace.workspacePath) || !Number.isSafeInteger(input.issuedAt) || input.issuedAt < 0)
    throw new Error("Invalid ZCode qualification command identity")
  return {
    commandId: input.commandId, clientId: input.clientId, issuedAt: input.issuedAt,
    workspace: { workspacePath: input.workspace.workspacePath, workspaceKey: input.workspace.workspaceKey },
  }
}

/** Copy the caller-owned HTTP endpoint before any asynchronous native setup. */
export function mcpServers(input: readonly McpServer[]): McpServer[] {
  if (!Array.isArray(input) || input.length > 16) throw new Error("Invalid ZCode MCP configuration")
  const names = new Set<string>()
  return input.map((server) => {
    if (!identity(server.name) || names.has(server.name) || server.type !== "http" ||
        typeof server.url !== "string" || server.url.length > 2048 ||
        !Array.isArray(server.headers) || server.headers.length > 32)
      throw new Error("Invalid ZCode MCP configuration")
    names.add(server.name)
    const url = new URL(server.url)
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.hash)
      throw new Error("Invalid ZCode MCP endpoint")
    const headers = new Set<string>()
    return {
      name: server.name, type: "http", url: server.url,
      headers: server.headers.map((header: McpServer["headers"][number]) => {
        if (!/^[A-Za-z0-9-]+$/.test(header.name) || headers.has(header.name.toLowerCase()) ||
            typeof header.value !== "string" || header.value.length > 8192 || /[\r\n\x00]/.test(header.value))
          throw new Error("Invalid ZCode MCP header")
        headers.add(header.name.toLowerCase())
        return { name: header.name, value: header.value }
      }),
    }
  })
}

/** Exact Orchestra MCP names only; an empty list must stay explicit at every runtime boundary. */
export function toolAllowlist(input: readonly string[] = []): string[] {
  if (!Array.isArray(input) || input.length > 1024 || new Set(input).size !== input.length ||
      input.some((name) => !identity(name) || !/^mcp__orchestra__[a-zA-Z0-9_-]+$/.test(name)))
    throw new Error("Invalid ZCode Orchestra MCP tool allowlist")
  return [...input]
}

/** Create a draft identity only. MCP is startup configuration; no firstInput or implicit model execution. */
export function createDraft(input: Common & { readonly sessionId: string; readonly mcpServers?: readonly McpServer[] }) {
  if (!identity(input.sessionId)) throw new Error("Invalid ZCode draft identity")
  return {
    ...envelope(input), sessionId: null, type: "createSession" as const,
    payload: {
      sessionId: input.sessionId, workspaceId: input.workspace.workspaceKey,
      ...(input.mcpServers === undefined ? {} : { mcpServers: mcpServers(input.mcpServers) }),
    },
  }
}

/** Encode text only. Never request preemption, change permissions, clear a queue or include model credentials. */
export function text(input: Common & { readonly sessionId: string; readonly text: string; readonly modelSelection: ZCodeSelection.Native }) {
  if (!identity(input.sessionId) || typeof input.text !== "string" || !input.text.trim() ||
      Buffer.byteLength(input.text, "utf8") > 1024 * 1024)
    throw new Error("Invalid ZCode qualification text")
  return {
    ...envelope(input), sessionId: input.sessionId, type: "sendText" as const,
    payload: { text: input.text, modelSelection: ZCodeSelection.decode(input.modelSelection) },
  }
}

/** Direct ACK uses the same decoder as the query path. No ACK alone is completion evidence. */
export function acknowledge(command: ReturnType<typeof createDraft> | ReturnType<typeof text>, ack: unknown) {
  const key = { commandId: command.commandId, sessionId: command.sessionId }
  const observed = ZCodeCommandEvidence.decode([key], { results: [{ key, result: ack }] })[0]!
  if (observed.acknowledgement !== "accepted" && observed.acknowledgement !== "duplicate")
    return observed
  if (!("receipt" in observed) || !observed.receipt)
    throw new Error("ZCode command acceptance has no input or session receipt")
  if (command.type === "createSession") {
    if (observed.receipt.type !== "createSession" || observed.receipt.sessionId !== command.payload.sessionId ||
        observed.receipt.input !== undefined)
      throw new Error("ZCode draft acceptance does not match the reserved identity")
  } else if (observed.receipt.type !== "inputAccepted") {
    throw new Error("ZCode text acceptance does not match the submitted command")
  }
  return observed
}

