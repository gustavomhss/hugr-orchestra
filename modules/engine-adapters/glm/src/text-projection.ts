export * as ZCodeTextProjection from "./text-projection"

import { LLMEvent } from "@orchestra/llm"
import type { ZCodeCommandEvidence } from "./command-evidence"

type TextRow = { readonly id: number; readonly type: "text" | "reasoning"; readonly text: string; readonly complete: boolean }
type State = {
  seq: number | undefined
  ordinal: number | undefined
  lastRow: number
  header: number | undefined
  terminal: "completedSuccess" | "completedInterrupted" | "failed" | undefined
  userSeen: boolean
  rows: Map<number, TextRow>
  textBytes: number
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function nat(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}
function invalid(): never { throw new Error("Invalid or unsupported ZCode text projection") }

/**
 * Internal qualification of the pinned V4 COMPLETE frame subset. Not a full vendor wire assembler,
 * transcript store, or live tool boundary. An existing idle snapshot is a watermark, never output.
 * Fragments, resync, tools, background work and row rewrites require independent qualification.
 */
export function make(options: {
  readonly sessionId: string
  readonly subscriptionId: string
  readonly logEpoch: string
  readonly commandId: string
  readonly turnId: string
  readonly blockPrefix: string
}) {
  let state: State = {
    seq: undefined, ordinal: undefined, lastRow: -1, header: undefined,
    terminal: undefined, userSeen: false, rows: new Map(), textBytes: 0,
  }
  let unavailable = false
  let settled = false
  const blockID = (id: number) => `${options.blockPrefix}:${id}`
  const start = (row: TextRow) => row.type === "text" ? LLMEvent.textStart({ id: blockID(row.id) })
    : LLMEvent.reasoningStart({ id: blockID(row.id) })
  const delta = (row: TextRow, text: string) => row.type === "text" ? LLMEvent.textDelta({ id: blockID(row.id), text })
    : LLMEvent.reasoningDelta({ id: blockID(row.id), text })
  const end = (row: TextRow) => row.type === "text" ? LLMEvent.textEnd({ id: blockID(row.id) })
    : LLMEvent.reasoningEnd({ id: blockID(row.id) })
  const topic = "conversation/" + options.sessionId

  function applyFrame(value: unknown): LLMEvent[] {
    if (!record(value) || value.wireVersion !== 3 || value.kind !== "complete" ||
        value.topic !== topic || value.subscriptionId !== options.subscriptionId ||
        !nat(value.logicalFrameOrdinal) || value.logicalFrameOrdinal === 0 ||
        typeof value.logicalFrameId !== "string" || !value.logicalFrameId ||
        !record(value.frame)) return invalid()
    const frame = value.frame
    if (frame.topic !== topic || frame.subscriptionId !== options.subscriptionId ||
        !nat(frame.fromSeq) || !nat(frame.toSeq) || !record(frame.payload)) return invalid()
    const payload = frame.payload
    const events: LLMEvent[] = []
    // Stage the whole frame; do not commit partial row state or events from a malformed frame.
    const next = { ...state, rows: new Map(state.rows) }
    if (next.seq === undefined) {
      const snapshot = payload.snapshot
      if (value.deliveryKind !== "initial" || payload.kind !== "snapshot" || frame.fromSeq !== 0 ||
          !record(snapshot) || snapshot.protocolVersion !== 1 || snapshot.sessionId !== options.sessionId ||
          snapshot.logEpoch !== options.logEpoch || snapshot.seq !== frame.toSeq ||
          !record(snapshot.control) || !Array.isArray(snapshot.control.activeWorks) || snapshot.control.activeWorks.length ||
          !Array.isArray(snapshot.pendingInteractions) || snapshot.pendingInteractions.length ||
          !record(snapshot.rows) || !Array.isArray(snapshot.rows.window) ||
          snapshot.rows.totalCount !== snapshot.rows.window.length) return invalid()
      for (const row of snapshot.rows.window) {
        if (!record(row) || !nat(row.rowId) || row.rowId <= next.lastRow ||
            row.turnId === options.turnId || row.sourceCommandId === options.commandId) return invalid()
        next.lastRow = row.rowId
      }
    } else {
      if (value.deliveryKind !== "online" || value.logicalFrameOrdinal !== next.ordinal! + 1 ||
          frame.fromSeq !== next.seq || frame.toSeq <= next.seq || payload.kind !== "deltas" ||
          !Array.isArray(payload.deltas) || payload.deltas.length > 4096) return invalid()
      for (const item of payload.deltas) {
        if (!record(item) || next.terminal !== undefined) return invalid()
        if (item.op === "row.delta") {
          if (!nat(item.rowId) || item.path !== "text" || typeof item.append !== "string") return invalid()
          const row = next.rows.get(item.rowId)
          if (!row || row.complete) return invalid()
          next.textBytes += Buffer.byteLength(item.append, "utf8")
          next.rows.set(row.id, { ...row, text: row.text + item.append })
          if (item.append) events.push(delta(row, item.append))
        } else if (item.op === "row.appended" || item.op === "row.upserted") {
          const row = item.row
          if (!record(row) || !nat(row.rowId) || row.turnId !== options.turnId) return invalid()
          const id = row.rowId
          const appended = item.op === "row.appended"
          if (appended) {
            if (id <= next.lastRow) return invalid()
            next.lastRow = id
          }
          if (row.kind === "turnHeader") {
            if (row.sourceCommandId !== options.commandId || row.origin !== "userInput" || row.executionKind !== "agent")
              return invalid()
            if (appended) {
              if (next.header !== undefined || row.state !== "running") return invalid()
              next.header = id
              events.push(LLMEvent.stepStart({ index: 0 }))
            } else {
              if (next.header !== id || !next.userSeen) return invalid()
              if (row.state === "running") continue
              if (row.state !== "completedSuccess" && row.state !== "completedInterrupted" && row.state !== "failed")
                return invalid()
              if (row.state === "completedSuccess" && [...next.rows.values()].some((entry) => !entry.complete)) return invalid()
              next.terminal = row.state
            }
          } else if (row.kind === "userInput") {
            if (!appended || next.header === undefined || next.userSeen || row.sourceCommandId !== options.commandId ||
                row.origin !== "realUser" || row.inputKind !== "sendText" || typeof row.text !== "string" ||
                (row.attachments !== undefined && (!Array.isArray(row.attachments) || row.attachments.length))) return invalid()
            next.userSeen = true
          } else if (row.kind === "assistantText" || row.kind === "reasoning") {
            if (!next.userSeen || typeof row.text !== "string" || (row.state !== "streaming" && row.state !== "complete")) return invalid()
            const type = row.kind === "assistantText" ? "text" : "reasoning"
            const current: TextRow = { id, type, text: row.text, complete: row.state === "complete" }
            if (appended) {
              if (next.rows.size >= 1024) return invalid()
              next.rows.set(id, current)
              next.textBytes += Buffer.byteLength(current.text, "utf8")
              events.push(start(current))
              if (current.text) events.push(delta(current, current.text))
              if (current.complete) events.push(end(current))
            } else {
              const prior = next.rows.get(id)
              if (!prior || prior.type !== type || prior.complete || !current.text.startsWith(prior.text)) return invalid()
              const added = current.text.slice(prior.text.length)
              next.textBytes += Buffer.byteLength(added, "utf8")
              next.rows.set(id, current)
              if (added) events.push(delta(current, added))
              if (current.complete) events.push(end(current))
            }
          } else return invalid()
        } else return invalid()
        if (next.textBytes > 4 * 1024 * 1024) return invalid()
      }
    }
    next.seq = frame.toSeq
    next.ordinal = value.logicalFrameOrdinal
    state = next
    return events
  }

  return {
    apply(value: unknown) {
      if (unavailable || settled) return invalid()
      try { return applyFrame(value) } catch (error) { unavailable = true; throw error }
    },
    /** Independent command ledger and turn-header terminal observations must agree. No invented usage or success. */
    settle(evidence: ZCodeCommandEvidence.Observation): LLMEvent {
      if (unavailable || settled) return invalid()
      if (state.terminal !== "completedSuccess" || !state.userSeen ||
          ![...state.rows.values()].some((row) => row.type === "text" && row.complete && row.text.trim()) ||
          evidence.key.sessionId !== options.sessionId || evidence.key.commandId !== options.commandId ||
          (evidence.acknowledgement !== "accepted" && evidence.acknowledgement !== "duplicate") ||
          !("receipt" in evidence) || evidence.receipt?.type !== "inputAccepted" ||
          evidence.receipt.input.delivery !== "startNow" || evidence.turn?.turnId !== options.turnId ||
          evidence.turn.state !== "completedSuccess") {
        unavailable = true
        return invalid()
      }
      settled = true
      return LLMEvent.stepFinish({ index: 0, reason: "stop" })
    },
  }
}
