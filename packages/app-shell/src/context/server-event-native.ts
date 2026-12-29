import type { ClientEvent } from "@/session-types"
import type { ServerCurrentEvent } from "./server-sdk"
import { protectedContextSnapshot } from "@/utils/protected-context-snapshot"

type NativeEvent = {
  id: string
  type: string
  metadata?: Record<string, unknown>
  location?: unknown
  durable?: unknown
  data: Record<string, unknown>
}

/**
 * Translates the Orchestra V2 `session.next.*` stream into the bundled client's session events, which the
 * timeline reducer consumes. Canonical text and reasoning IDs survive this boundary, including when
 * this connection opens after earlier parts were already captured by an HTTP snapshot.
 * Tool success keeps its own decoder in `adaptServerEvent`; events with no bundled counterpart pass through.
 */
export function createNativeEventAdapter() {
  return (input: { type: string }): ClientEvent | undefined => {
    if (input.type === "session.compaction.ended") {
      // A compatibility wire event can never author a typed UI snapshot.
      // This branch is entered before the reader's raw-event fallback; only
      // the native V2 branch below may mint the display DTO.
      type End = Extract<ClientEvent, { type: "session.compaction.ended" }>
      const { protectedSnapshot: _topSnapshot, workingMemory: _topMemory, data, ...envelope } =
        input as End & { protectedSnapshot?: unknown; workingMemory?: unknown; data: End["data"] & { workingMemory?: unknown } }
      const { protectedSnapshot: _snapshot, workingMemory: _memory, ...visible } = data
      return { ...envelope, data: visible }
    }
    if (!input.type.startsWith("session.next.")) return
    const event = input as NativeEvent
    const data = event.data
    const base = { sessionID: data.sessionID }
    const step = { ...base, assistantMessageID: data.assistantMessageID }
    const tool = { ...step, callID: data.callID }
    const translated = (type: string, next: Record<string, unknown>) =>
      ({
        id: event.id,
        type,
        created: data.timestamp,
        metadata: event.metadata,
        location: event.location,
        durable: event.durable,
        data: next,
      }) as unknown as ClientEvent
    const prompt = data.prompt as { text?: string; files?: unknown; agents?: unknown } | undefined

    switch (event.type) {
      case "session.next.agent.switched":
        return translated("session.agent.selected", { ...base, agent: data.agent })
      case "session.next.model.switched":
        return translated("session.model.selected", { ...base, model: data.model })
      case "session.next.moved":
        return translated("session.moved", { ...base, location: data.location, subpath: data.subdirectory })
      case "session.next.prompt.admitted":
        return translated("session.input.admitted", {
          ...base,
          inputID: data.messageID,
          input: {
            type: "user",
            data: { text: prompt?.text ?? "", files: prompt?.files, agents: prompt?.agents },
            delivery: data.delivery,
          },
        })
      // A prompt that skipped admission is hydrated from the message route by the reducer's missing-input path.
      case "session.next.prompted":
        return translated("session.input.promoted", { ...base, inputID: data.messageID })
      case "session.next.synthetic":
        return translated("session.synthetic", { ...base, text: data.text })
      case "session.next.shell.started":
        return translated("session.shell.started", {
          ...base,
          messageID: data.messageID,
          shell: { id: data.callID, status: "running", command: data.command },
        })
      case "session.next.shell.ended": {
        const output = String(data.output ?? "")
        return translated("session.shell.ended", {
          ...base,
          shell: { id: data.callID, status: "exited" },
          output: { output, cursor: output.length, size: output.length, truncated: false },
        })
      }
      case "session.next.step.started":
        return translated("session.step.started", {
          ...step,
          agent: data.agent,
          model: data.model,
          snapshot: data.snapshot,
        })
      case "session.next.step.ended":
        return translated("session.step.ended", {
          ...step,
          finish: data.finish,
          cost: data.cost,
          tokens: data.tokens,
          snapshot: data.snapshot,
          files: data.files,
        })
      case "session.next.step.failed":
        return translated("session.step.failed", { ...step, error: data.error })
      case "session.next.text.started":
        return translated("session.text.started", { ...step, partID: data.textID })
      case "session.next.text.delta":
        return translated("session.text.delta", {
          ...step,
          partID: data.textID,
          delta: data.delta,
        })
      case "session.next.text.ended":
        return translated("session.text.ended", {
          ...step,
          partID: data.textID,
          text: data.text,
        })
      case "session.next.reasoning.started":
        return translated("session.reasoning.started", {
          ...step,
          partID: data.reasoningID,
          state: data.providerMetadata,
        })
      case "session.next.reasoning.delta":
        return translated("session.reasoning.delta", {
          ...step,
          partID: data.reasoningID,
          delta: data.delta,
        })
      case "session.next.reasoning.ended":
        return translated("session.reasoning.ended", {
          ...step,
          partID: data.reasoningID,
          text: data.text,
          state: data.providerMetadata,
        })
      case "session.next.tool.input.started":
        return translated("session.tool.input.started", { ...tool, name: data.name })
      case "session.next.tool.input.delta":
        return translated("session.tool.input.delta", { ...tool, delta: data.delta })
      case "session.next.tool.input.ended":
        return translated("session.tool.input.ended", { ...tool, text: data.text })
      case "session.next.tool.called": {
        const provider = data.provider as { executed?: boolean; metadata?: unknown } | undefined
        return translated("session.tool.called", {
          ...tool,
          input: data.input,
          executed: provider?.executed ?? false,
          state: provider?.metadata,
        })
      }
      case "session.next.tool.progress":
        return translated("session.tool.progress", { ...tool, metadata: data.structured })
      case "session.next.tool.failed": {
        const provider = data.provider as { executed?: boolean; metadata?: unknown } | undefined
        return translated("session.tool.failed", {
          ...tool,
          error: data.error,
          executed: provider?.executed ?? false,
          resultState: provider?.metadata,
        })
      }
      // V2 retries are not tied to an assistant message; the empty ID keeps the reducer a no-op while the
      // status line still shows the retry.
      case "session.next.retried":
        return translated("session.retry.scheduled", {
          ...base,
          assistantMessageID: "",
          attempt: data.attempt,
          at: data.timestamp,
          error: data.error,
        })
      case "session.next.compaction.started":
        return translated("session.compaction.started", {
          ...base,
          reason: data.reason,
          recent: "",
          inputID: data.messageID,
        })
      case "session.next.compaction.delta":
        return translated("session.compaction.delta", { ...base, text: data.text })
      case "session.next.compaction.ended": {
        const marker = typeof data.messageID === "string" && data.messageID ? data.messageID : undefined
        const durable = event.durable as { version?: unknown; aggregateID?: unknown; seq?: unknown } | undefined
        // The actual native host admits typed checkpoints only on durable V2
        // Ended. Legacy/plain/malformed events remain ordinary dividers.
        const snapshot = marker && typeof data.sessionID === "string" && durable?.version === 2 &&
          durable.aggregateID === data.sessionID && typeof durable.seq === "number" &&
          Number.isSafeInteger(durable.seq) && durable.seq >= 0
          ? protectedContextSnapshot(data.sessionID, data.workingMemory) : undefined
        return translated("session.compaction.ended", {
          ...base,
          ...(marker ? { messageID: marker } : {}),
          reason: data.reason,
          text: data.text,
          recent: data.recent,
          ...(snapshot ? { protectedSnapshot: snapshot } : {}),
        })
      }
      case "session.next.compaction.failed":
        return translated("session.compaction.failed", {
          ...base,
          messageID: data.messageID,
          reason: data.reason,
          error: data.error,
        })
      case "session.next.revert.staged":
        return translated("session.revert.staged", { ...base, revert: data.revert })
      case "session.next.revert.cleared":
        return translated("session.revert.cleared", base)
      case "session.next.revert.committed":
        return translated("session.revert.committed", { ...base, messageID: data.messageID })
      default:
        return
    }
  }
}

/**
 * Busy or idle from steps, since the V2 server has no execution events: a step start means busy, and a step that fails
 * or settles without asking for tool results ends the drain.
 */
export function executionStatus(event: ServerCurrentEvent) {
  if (event.type === "session.step.started") return "busy" as const
  if (event.type === "session.step.failed" || (event.type === "session.step.ended" && event.data.finish !== "tool-calls"))
    return "idle" as const
}

/** A session after the V2 server switched its agent or model, which it announces by event, not `session.updated`. */
export function sessionSelection<Info extends { agent?: string; model?: unknown; time: { updated: number } }>(
  info: Info,
  event: ServerCurrentEvent,
): Info | undefined {
  if (event.type === "session.model.selected")
    return { ...info, model: { ...event.data.model }, time: { ...info.time, updated: event.created } }
  if (event.type === "session.agent.selected")
    return { ...info, agent: event.data.agent, time: { ...info.time, updated: event.created } }
}

type Usage = {
  cost?: number
  tokens?: { input: number; output: number; reasoning: number; cache: { read: number; write: number } }
}

/**
 * A session's usage totals after an event: the V2 server sends no totals, so each settled step adds its own, as the
 * server's projection does. Undefined for any other event.
 */
export function sessionUsage<Info extends Usage>(info: Info, event: ServerCurrentEvent): Info | undefined {
  if (event.type !== "session.step.ended") return
  const step = event.data.tokens
  const tokens = info.tokens ?? { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }
  return {
    ...info,
    cost: (info.cost ?? 0) + event.data.cost,
    tokens: {
      input: tokens.input + step.input,
      output: tokens.output + step.output,
      reasoning: tokens.reasoning + step.reasoning,
      cache: { read: tokens.cache.read + step.cache.read, write: tokens.cache.write + step.cache.write },
    },
  }
}
