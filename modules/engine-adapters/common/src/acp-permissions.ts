export * as AcpPermissions from "./acp-permissions"

import type { RequestPermissionRequest } from "@agentclientprotocol/sdk"

const MAX_PENDING = 64
const MAX_REQUEST_BYTES = 64 * 1024
type RecordValue = Record<string, unknown>
const record = (value: unknown): RecordValue | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as RecordValue : undefined
const identity = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 512 &&
  value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)

/** Preserve one raw permission envelope before the SDK normalizes vendor extension fields.
 * This is correlation only. The adapter's explicit policy still decides whether the request
 * can reach its owned Core bridge; names, titles and raw input never authorize on their own. */
export function make() {
  const pending = new Map<string, RecordValue>()
  const key = (session: string, call: string) => JSON.stringify([session, call])
  return {
    observe<T>(input: ReadableStream<T>) {
      return input.pipeThrough(new TransformStream<T, T>({
        transform(message, controller) {
          const envelope = record(message)
          if (envelope?.method === "session/request_permission") {
            const params = record(envelope.params)
            const call = record(params?.toolCall)
            if (!params || !identity(params.sessionId) || !call || !identity(call.toolCallId) ||
                (typeof envelope.id !== "string" && typeof envelope.id !== "number"))
              throw new Error("ACP permission envelope has no stable request identity")
            const encoded = JSON.stringify(params)
            if (Buffer.byteLength(encoded, "utf8") > MAX_REQUEST_BYTES)
              throw new Error("ACP permission envelope exceeded its byte budget")
            const id = key(params.sessionId, call.toolCallId)
            if (pending.has(id) || pending.size >= MAX_PENDING)
              throw new Error("ACP permission envelope is ambiguous or exceeds its pending budget")
            pending.set(id, JSON.parse(encoded) as RecordValue)
          }
          controller.enqueue(message)
        },
      }))
    },
    take(request: RequestPermissionRequest): Readonly<RecordValue> {
      const id = key(request.sessionId, request.toolCall.toolCallId)
      const raw = pending.get(id)
      pending.delete(id)
      const call = record(raw?.toolCall)
      const options = Array.isArray(raw?.options) ? raw.options.map((item) => {
        const option = record(item)
        return [option?.optionId, option?.kind]
      }) : undefined
      if (!raw || !call || call.kind !== request.toolCall.kind || call.status !== request.toolCall.status ||
          JSON.stringify(call.rawInput) !== JSON.stringify(request.toolCall.rawInput) ||
          JSON.stringify(options) !== JSON.stringify(request.options.map((item) => [item.optionId, item.kind])))
        throw new Error("ACP permission envelope differs from the normalized request")
      return raw
    },
    clear() { pending.clear() },
  }
}
