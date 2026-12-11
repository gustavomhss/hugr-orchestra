export * as ZCodeTextProjection from "./text-projection"

import { LLMEvent } from "@orchestra/llm"
import { createHash } from "node:crypto"
import { ZCodeWireAssembly } from "./wire-assembly"
import { ZCodeSelection } from "./model-selection"
import type { ZCodeCommandEvidence } from "./command-evidence"

type TextRow = { readonly id: number; readonly type: "text" | "reasoning"; readonly text: string; readonly complete: boolean }
type State = {
  seq: number | undefined
  ordinal: number | undefined
  lastRow: number
  header: number | undefined
  terminal: "completedSuccess" | "completedInterrupted" | "failed" | undefined
  userSeen: boolean
  userRow: { readonly id: number; readonly digest: string } | undefined
  history: readonly { readonly id: number; readonly digest: string }[]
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
function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

/**
 * Internal qualification of the pinned V4 COMPLETE frame subset. Not a full vendor wire assembler,
 * transcript store, or live tool boundary. An existing idle snapshot is a watermark, never output.
 * Wire assembly is staged before this projection. Recovery is limited to a fully visible, quiescent,
 * same-epoch completed snapshot that preserves every already-observed row and text prefix.
 * Tools, background work, arbitrary resync and row rewrites require independent qualification.
 */
export function make(options: {
  readonly sessionId: string
  readonly subscriptionId: string
  readonly logEpoch: string
  readonly commandId: string
  readonly turnId: string
  readonly blockPrefix: string
  /** For a delivery transaction, the native user row must carry exactly the submitted text. */
  readonly expectedText?: string
  readonly expectedSelection?: ZCodeSelection.Native
  readonly now?: () => number
}) {
  let state: State = {
    seq: undefined, ordinal: undefined, lastRow: -1, header: undefined,
    terminal: undefined, userSeen: false, userRow: undefined, history: [], rows: new Map(), textBytes: 0,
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
  const assembly = ZCodeWireAssembly.make({ topic, subscriptionId: options.subscriptionId, now: options.now })

  /** Full snapshot is required here, not the normal tail-only history window. */
  function snapshotRows(snapshot: unknown, seq: number) {
    if (!record(snapshot) || snapshot.protocolVersion !== 1 || snapshot.sessionId !== options.sessionId ||
        snapshot.logEpoch !== options.logEpoch || snapshot.seq !== seq ||
        !record(snapshot.control) || !Array.isArray(snapshot.control.activeWorks) || snapshot.control.activeWorks.length ||
        !Array.isArray(snapshot.pendingInteractions) || snapshot.pendingInteractions.length ||
        (snapshot.pendingCommands !== undefined && (!Array.isArray(snapshot.pendingCommands) || snapshot.pendingCommands.length)) ||
        (snapshot.backgroundWorks !== undefined && (!Array.isArray(snapshot.backgroundWorks) || snapshot.backgroundWorks.length)) ||
        !record(snapshot.rows) || !Array.isArray(snapshot.rows.window) ||
        snapshot.rows.totalCount !== snapshot.rows.window.length || snapshot.rows.window.length > 4096)
      return invalid()
    const rows: Record<string, unknown>[] = []
    let previous = -1
    for (const row of snapshot.rows.window) {
      if (!record(row) || !nat(row.rowId) || row.rowId <= previous) return invalid()
      previous = row.rowId
      rows.push(row)
    }
    if (snapshot.rows.firstRowId !== (rows[0]?.rowId ?? null)) return invalid()
    return rows
  }

  function recover(snapshot: unknown, next: State, seq: number, events: LLMEvent[]) {
    if (!record(snapshot) || !record(snapshot.control) || snapshot.control.sessionEnded !== true ||
        !next.userRow || next.header === undefined || next.terminal !== undefined) return invalid()
    const rows = snapshotRows(snapshot, seq)
    if (rows.length < next.history.length + 2) return invalid()
    for (const [index, prior] of next.history.entries()) {
      const row = rows[index]
      if (!row || row.rowId !== prior.id || digest(row) !== prior.digest) return invalid()
    }
    const current = rows.slice(next.history.length)
    const header = current[0]
    const user = current[1]
    if (!header || header.rowId !== next.header || header.turnId !== options.turnId ||
        header.kind !== "turnHeader" || header.origin !== "userInput" || header.executionKind !== "agent" ||
        header.sourceCommandId !== options.commandId || header.state !== "completedSuccess" ||
        !user || user.rowId !== next.userRow.id || digest(user) !== next.userRow.digest) return invalid()
    const seen = new Set<number>()
    for (const row of current.slice(2)) {
      if (!nat(row.rowId) || row.turnId !== options.turnId ||
          (row.kind !== "assistantText" && row.kind !== "reasoning") || row.state !== "complete" ||
          typeof row.text !== "string") return invalid()
      const id = row.rowId
      const type = row.kind === "assistantText" ? "text" : "reasoning"
      const restored: TextRow = { id, type, text: row.text, complete: true }
      const prior = next.rows.get(id)
      if (prior) {
        if (prior.type !== type || !restored.text.startsWith(prior.text) ||
            (prior.complete && restored.text !== prior.text)) return invalid()
        const added = restored.text.slice(prior.text.length)
        next.textBytes += Buffer.byteLength(added, "utf8")
        if (added) events.push(delta(restored, added))
        if (!prior.complete) events.push(end(restored))
      } else {
        if (id <= next.lastRow || next.rows.size >= 1024) return invalid()
        next.lastRow = id
        next.textBytes += Buffer.byteLength(restored.text, "utf8")
        events.push(start(restored))
        if (restored.text) events.push(delta(restored, restored.text))
        events.push(end(restored))
      }
      next.rows.set(id, restored)
      seen.add(id)
      if (next.textBytes > 4 * 1024 * 1024) return invalid()
    }
    if (seen.size !== next.rows.size || [...next.rows.keys()].some((id) => !seen.has(id))) return invalid()
    next.terminal = "completedSuccess"
  }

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
      if (value.deliveryKind !== "initial" || payload.kind !== "snapshot" || frame.fromSeq !== 0) return invalid()
      const rows = snapshotRows(payload.snapshot, frame.toSeq)
      for (const row of rows) {
        if (!nat(row.rowId) || row.turnId === options.turnId || row.sourceCommandId === options.commandId) return invalid()
        next.lastRow = row.rowId
      }
      next.history = rows.map((row) => ({ id: row.rowId as number, digest: digest(row) }))
    } else if (value.deliveryKind === "recovery") {
      if (payload.kind !== "snapshot" || frame.fromSeq !== 0 || frame.toSeq <= next.seq ||
          value.logicalFrameOrdinal <= next.ordinal!) return invalid()
      recover(payload.snapshot, next, frame.toSeq, events)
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
                (options.expectedText !== undefined && row.text !== options.expectedText) ||
                (options.expectedSelection !== undefined && !ZCodeSelection.matches(options.expectedSelection, row.modelSelection)) ||
                (row.attachments !== undefined && (!Array.isArray(row.attachments) || row.attachments.length))) return invalid()
            next.userSeen = true
            next.userRow = { id, digest: digest(row) }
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
      try {
        const frame = assembly.accept(value)
        return frame ? applyFrame(frame) : []
      } catch (error) { unavailable = true; throw error }
    },
    /** Independent command ledger and turn-header terminal observations must agree. No invented usage or success. */
    settle(evidence: ZCodeCommandEvidence.Observation): LLMEvent {
      if (unavailable || settled) return invalid()
      try { assembly.assertDrained() } catch (error) { unavailable = true; throw error }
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
