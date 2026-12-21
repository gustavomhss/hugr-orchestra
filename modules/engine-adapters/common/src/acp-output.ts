export * as AcpOutput from "./acp-output"

import type { SessionNotification } from "@agentclientprotocol/sdk"
import { LLMEvent } from "@orchestra/llm"

/**
 * Text/reasoning qualification projection, not a native tool bridge. The caller owns the stream and must supply
 * a unique turn-local block prefix. Local block identities are not provider or tool receipts. An unqualified
 * update fails the turn; a notification does not establish that a native tool was authorized or confined.
 */
export function make(options: {
  readonly sessionID: string
  readonly blockPrefix: string
  readonly emit: (event: LLMEvent) => void
}) {
  let sequence = 0
  let block: { readonly type: "text" | "reasoning"; readonly id: string } | undefined
  let ended = false
  let hasText = false
  const emit = options.emit
  emit(LLMEvent.stepStart({ index: 0 }))

  const close = () => {
    if (!block) return
    const current = block
    block = undefined
    emit(current.type === "text" ? LLMEvent.textEnd({ id: current.id }) : LLMEvent.reasoningEnd({ id: current.id }))
  }
  const fail = (message: string) => {
    if (ended) return
    ended = true
    close()
    emit(LLMEvent.providerError({ message, retryable: false }))
  }
  const reject = (message: string): never => {
    fail(message)
    throw new Error(message)
  }
  const chunk = (type: "text" | "reasoning", text: string) => {
    if (text.length === 0) return
    if (type === "text") hasText = true
    if (block?.type !== type) {
      close()
      const id = `${options.blockPrefix}:${++sequence}`
      block = { type, id }
      emit(type === "text" ? LLMEvent.textStart({ id }) : LLMEvent.reasoningStart({ id }))
    }
    const id = block.id
    emit(type === "text" ? LLMEvent.textDelta({ id, text }) : LLMEvent.reasoningDelta({ id, text }))
  }
  return {
    update(notification: SessionNotification) {
      if (ended) throw new Error("ACP output already ended")
      if (notification.sessionId !== options.sessionID) reject("ACP output has a foreign session identity")
      const update = notification.update
      // The transport verifies exact requested configuration. This notification is not assistant content.
      if (update.sessionUpdate === "config_option_update") return
      if (update.sessionUpdate !== "agent_message_chunk" && update.sessionUpdate !== "agent_thought_chunk")
        return reject("ACP text qualification received an unqualified update")
      if (update.content.type !== "text") return reject("ACP text qualification received unsupported content")
      chunk(update.sessionUpdate === "agent_message_chunk" ? "text" : "reasoning", update.content.text)
    },
    /** A successful provider response is required in addition to the streamed chunks. Never invent usage. */
    finish(stopReason: string) {
      if (ended) throw new Error("ACP output already ended")
      if (stopReason !== "end_turn" && stopReason !== "max_tokens") {
        fail(stopReason === "cancelled" ? "ACP prompt cancelled" : "ACP prompt did not complete successfully")
        return
      }
      if (!hasText) {
        fail("ACP text qualification returned no assistant text")
        return
      }
      ended = true
      close()
      emit(LLMEvent.stepFinish({ index: 0, reason: stopReason === "end_turn" ? "stop" : "length" }))
    },
    fail,
  }
}
