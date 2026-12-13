export * as GeminiPermission from "./permission"

import type { RequestPermissionRequest, RequestPermissionResponse } from "@agentclientprotocol/sdk"
import { AcpSession } from "@orchestra/engine-common/acp-session"

type RecordValue = Record<string, unknown>
const object = (value: unknown): RecordValue | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as RecordValue : undefined

/** Version-bound to the actual agy 1.5.29 direct MCP declaration/permission envelope.
 * Called only during the owned active prompt with the isolated managed agent. An allow-once
 * response permits the native MCP transport to call Core; Core still authorizes and executes
 * the actual tool. No native builtin, lazy dispatcher, title-based alias or persistent grant. */
export function make(names: ReadonlyArray<string>) {
  if (names.length > 1024 || new Set(names).size !== names.length ||
      names.some((name) => !/^[A-Za-z0-9_-]{1,128}$/.test(name)))
    throw new Error("Gemini requires unique supported Core MCP tool names")
  const allowed = new Set(names.map((name) => `mcp_orchestra_${name}`))
  return (request: RequestPermissionRequest, raw: Readonly<RecordValue>): RequestPermissionResponse => {
    const call = object(raw.toolCall)
    const once = request.options.filter((option) => option.kind === "allow_once")
    if (raw.sessionId !== request.sessionId || !call || call.sessionUpdate !== "tool_call" ||
        call.toolCallId !== request.toolCall.toolCallId || call.kind !== "other" || call.status !== "pending" ||
        typeof call.name !== "string" || !allowed.has(call.name) || !object(call.rawInput) ||
        JSON.stringify(call.args) !== JSON.stringify(call.rawInput) ||
        JSON.stringify(call.rawInput) !== JSON.stringify(request.toolCall.rawInput) ||
        new Set(request.options.map((option) => option.optionId)).size !== request.options.length || once.length !== 1)
      return AcpSession.refusePermission(request)
    return { outcome: { outcome: "selected", optionId: once[0]!.optionId } }
  }
}
