export * as ZCodeTextProjection from "./text-projection"

import { LLMEvent } from "@orchestra/llm"
import { createHash } from "node:crypto"
import { ZCodeWireAssembly } from "./wire-assembly"
import { ZCodeSelection } from "./model-selection"
import { ZCodeProjectionState } from "./projection-state"
import type { ZCodeCommandEvidence } from "./command-evidence"

type TextRow = { readonly id: number; readonly type: "text" | "reasoning"; readonly text: string;
  readonly complete: boolean; readonly facts: string }
type ToolStatus = "inputStreaming" | "pendingApproval" | "running" | "success" | "error" | "cancelled"
type ToolRow = {
  readonly callId: string
  readonly identity: string
  readonly status: ToolStatus
  readonly inputText: string
  readonly inputDigest: string | undefined
  readonly outputText: string | undefined
  readonly bytes: number
}
type State = {
  seq: number | undefined
  ordinal: number | undefined
  lastRow: number
  header: number | undefined
  headerFacts: string | undefined
  turnId: string | undefined
  terminal: "completedSuccess" | "completedInterrupted" | "failed" | undefined
  userSeen: boolean
  userRow: { readonly id: number; readonly digest: string; readonly facts: string } | undefined
  history: readonly { readonly id: number; readonly turnId: string; readonly digest: string; readonly facts: string }[]
  rows: Map<number, TextRow>
  tools: Map<number, ToolRow>
  textBytes: number
  toolBytes: number
  lifecycle: ZCodeProjectionState.State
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
function facts(row: Record<string, unknown>, text = false) {
  return digest(Object.fromEntries(Object.entries(row).filter(([key]) =>
    key !== "actions" && (!text || (key !== "text" && key !== "state")))))
}
function actions(value: unknown) {
  return value === undefined || (record(value) && Object.entries(value).every(([key, item]) =>
    key === "editDisposition" ? item === "rewind" || item === "fork"
      : ["canFork", "canEdit", "canRetry", "canRewindFiles"].includes(key) && item === true))
}
function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}
function toolStatus(value: unknown): value is ToolStatus {
  return value === "inputStreaming" || value === "pendingApproval" || value === "running" ||
    value === "success" || value === "error" || value === "cancelled"
}
function toolTerminal(status: ToolStatus) {
  return status === "success" || status === "error" || status === "cancelled"
}
function toolPhase(status: ToolStatus) {
  return status === "inputStreaming" ? 0 : status === "pendingApproval" ? 1 : status === "running" ? 2 : 3
}

/** Pinned ZCode mcp/name.ts default; this bridge does not supply descriptor.name overrides. */
export function mcpToolName(serverName: string, toolName: string) {
  const part = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_") || "unknown"
  return `mcp__${part(serverName)}__${part(toolName)}`
}

/**
 * Internal qualification of the pinned V4 COMPLETE frame subset. Not a full vendor wire assembler,
 * transcript store, or live tool boundary. An existing idle snapshot is a watermark, never output.
 * Wire assembly is staged before this projection. Recovery is limited to a fully visible, quiescent,
 * same-epoch completed snapshot that preserves every already-observed row and text prefix.
 * Offered MCP tool rows are bounded observations, never execution or Core settlement receipts.
 * Tool recovery, background work, arbitrary resync and row rewrites remain unsupported.
 */
export function make(options: {
  readonly sessionId: string
  readonly subscriptionId: string
  readonly logEpoch: string
  readonly commandId: string
  readonly turnId?: string
  readonly blockPrefix: string
  /** For a delivery transaction, the native user row must carry exactly the submitted text. */
  readonly expectedText?: string
  readonly expectedSelection?: ZCodeSelection.Native
  /** Exact native names, after ZCode MCP name conversion; absent means no tool observations. */
  readonly toolNames?: readonly string[]
  readonly now?: () => number
}) {
  const offered = options.toolNames ?? []
  if ((options.turnId !== undefined && !identity(options.turnId)) || !Array.isArray(offered) || offered.length > 1024 ||
      offered.some((name) => !identity(name) || !/^mcp__[a-zA-Z0-9_-]+__[a-zA-Z0-9_-]+$/.test(name))) return invalid()
  const toolNames = new Set(offered)
  if (toolNames.size !== offered.length) return invalid()
  let state: State = {
    seq: undefined, ordinal: undefined, lastRow: -1, header: undefined, headerFacts: undefined, turnId: undefined,
    terminal: undefined, userSeen: false, userRow: undefined, history: [], rows: new Map(), tools: new Map(),
    textBytes: 0, toolBytes: 0, lifecycle: {},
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

  function observeTool(row: Record<string, unknown>, next: State, appended: boolean) {
    if (!next.userSeen || !nat(row.rowId) || !identity(row.toolCallId) || !identity(row.toolName) || !toolNames.has(row.toolName) ||
        !toolStatus(row.status) || typeof row.inputText !== "string" || row.backgrounded !== undefined ||
        row.workId !== undefined || row.cuaApp !== undefined || row.actions !== undefined ||
        (row.output !== undefined && (!record(row.output) || typeof row.output.text !== "string")) ||
        (row.error !== undefined && (!record(row.error) || typeof row.error.code !== "string" ||
          typeof row.error.message !== "string")) || (row.status === "error" && row.error === undefined)) return invalid()
    const prior = next.tools.get(row.rowId)
    const current: ToolRow = {
      // This native call identity is local to the observation map, never an MCP request ID.
      callId: row.toolCallId,
      identity: digest([row.toolCallId, row.toolName, row.turnId, row.entityId, row.productTurnId, row.createdAt, row.createdAtSeq]),
      status: row.status, inputText: row.inputText,
      inputDigest: row.input === undefined ? undefined : digest(row.input),
      outputText: record(row.output) ? row.output.text as string : undefined,
      bytes: Buffer.byteLength(JSON.stringify(row), "utf8"),
    }
    if (appended) {
      if (prior || next.tools.size >= 1024 || toolTerminal(current.status) ||
          [...next.tools.values()].some((tool) => tool.callId === current.callId)) return invalid()
    } else if (!prior || prior.identity !== current.identity || toolTerminal(prior.status) ||
        toolPhase(current.status) < toolPhase(prior.status) ||
        (prior.status === "inputStreaming" && prior.inputDigest === undefined
          ? current.inputDigest === undefined ? !current.inputText.startsWith(prior.inputText)
            : current.inputText !== JSON.stringify(row.input ?? {})
          : prior.inputText !== current.inputText || prior.inputDigest !== current.inputDigest) ||
        (prior.outputText !== undefined && (current.outputText === undefined || !current.outputText.startsWith(prior.outputText))))
      return invalid()
    next.toolBytes += current.bytes - (prior?.bytes ?? 0)
    next.tools.set(row.rowId, current)
  }

  function observeActions(row: Record<string, unknown>, next: State) {
    if (row.kind !== "turnHeader" && row.kind !== "userInput" && row.kind !== "assistantText") return false
    if (!actions(row.actions)) return invalid()
    const history = next.history.find((entry) => entry.id === row.rowId)
    if (history && facts(row) === history.facts) {
      next.history = next.history.map((entry) => entry === history ? { ...entry, digest: digest(row) } : entry)
      return true
    }
    if (row.rowId === next.header && facts(row) === next.headerFacts) return true
    if (next.userRow && row.rowId === next.userRow.id && facts(row) === next.userRow.facts) {
      next.userRow = { ...next.userRow, digest: digest(row) }
      return true
    }
    const prior = typeof row.rowId === "number" ? next.rows.get(row.rowId) : undefined
    return prior !== undefined && row.kind === "assistantText" && row.text === prior.text &&
      row.state === (prior.complete ? "complete" : "streaming") && facts(row, true) === prior.facts
  }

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
    // The original explicit-turn fixture subset does not qualify live lifecycle/config restoration.
    if (options.turnId === undefined || !record(snapshot) || !record(snapshot.control) || snapshot.control.sessionEnded !== true ||
        !next.userRow || next.header === undefined || next.terminal !== undefined || next.tools.size) return invalid()
    const rows = snapshotRows(snapshot, seq)
    if (rows.length < next.history.length + 2) return invalid()
    for (const [index, prior] of next.history.entries()) {
      const row = rows[index]
      if (!row || row.rowId !== prior.id || digest(row) !== prior.digest) return invalid()
    }
    const current = rows.slice(next.history.length)
    const header = current[0]
    const user = current[1]
    if (!header || header.rowId !== next.header || header.turnId !== next.turnId ||
        header.kind !== "turnHeader" || header.origin !== "userInput" || header.executionKind !== "agent" ||
        header.sourceCommandId !== options.commandId || header.state !== "completedSuccess" ||
        !user || user.rowId !== next.userRow.id || digest(user) !== next.userRow.digest) return invalid()
    const seen = new Set<number>()
    for (const row of current.slice(2)) {
      if (!nat(row.rowId) || row.turnId !== next.turnId ||
          (row.kind !== "assistantText" && row.kind !== "reasoning") || row.state !== "complete" ||
          typeof row.text !== "string") return invalid()
      const id = row.rowId
      const type = row.kind === "assistantText" ? "text" : "reasoning"
      const restored: TextRow = { id, type, text: row.text, complete: true, facts: facts(row, true) }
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
    const next: State = { ...state, rows: new Map(state.rows), tools: new Map(state.tools) }
    if (next.seq === undefined) {
      if (value.deliveryKind !== "initial" || payload.kind !== "snapshot" || frame.fromSeq !== 0) return invalid()
      const rows = snapshotRows(payload.snapshot, frame.toSeq)
      next.lifecycle = ZCodeProjectionState.initial(payload.snapshot as Record<string, unknown>)
      for (const row of rows) {
        if (!nat(row.rowId) || !identity(row.turnId) || row.turnId === options.turnId ||
            row.sourceCommandId === options.commandId || row.state === "running" || row.state === "streaming" ||
            row.status === "running" || row.status === "inputStreaming" || row.status === "pendingApproval" ||
            row.backgrounded === true) return invalid()
        next.lastRow = row.rowId
      }
      next.history = rows.map((row) => ({ id: row.rowId as number, turnId: row.turnId as string,
        digest: digest(row), facts: facts(row) }))
    } else if (value.deliveryKind === "recovery") {
      if (payload.kind !== "snapshot" || frame.fromSeq !== 0 || frame.toSeq <= next.seq ||
          value.logicalFrameOrdinal <= next.ordinal!) return invalid()
      recover(payload.snapshot, next, frame.toSeq, events)
    } else {
      if (value.deliveryKind !== "online" || value.logicalFrameOrdinal !== next.ordinal! + 1 ||
          frame.fromSeq !== next.seq || frame.toSeq <= next.seq || payload.kind !== "deltas" ||
          !Array.isArray(payload.deltas) || payload.deltas.length > 4096) return invalid()
      for (const item of payload.deltas) {
        if (!record(item)) return invalid()
        if (item.op === "state.updated") {
          next.lifecycle = ZCodeProjectionState.apply(item.patch, next.lifecycle, {
            commandId: options.commandId, selection: options.expectedSelection, terminal: next.terminal,
          })
          continue
        }
        if (item.op === "row.upserted" && record(item.row) && observeActions(item.row, next)) continue
        if (next.terminal !== undefined) return invalid()
        if (item.op === "row.delta") {
          if (!nat(item.rowId) || typeof item.append !== "string") return invalid()
          const tool = next.tools.get(item.rowId)
          if (tool) {
            const bytes = Buffer.byteLength(item.append, "utf8")
            if (item.path === "inputText" && tool.status === "inputStreaming" && tool.inputDigest === undefined)
              next.tools.set(item.rowId, { ...tool, inputText: tool.inputText + item.append, bytes: tool.bytes + bytes })
            else if (item.path === "output.text" && tool.status === "running")
              next.tools.set(item.rowId, { ...tool, outputText: (tool.outputText ?? "") + item.append, bytes: tool.bytes + bytes })
            else return invalid()
            next.toolBytes += bytes
          } else {
            const row = next.rows.get(item.rowId)
            if (item.path !== "text" || !row || row.complete) return invalid()
            next.textBytes += Buffer.byteLength(item.append, "utf8")
            next.rows.set(row.id, { ...row, text: row.text + item.append })
            if (item.append) events.push(delta(row, item.append))
          }
        } else if (item.op === "row.appended" || item.op === "row.upserted") {
          const row = item.row
          if (!record(row) || !nat(row.rowId) || !identity(row.turnId) || !actions(row.actions)) return invalid()
          const id = row.rowId
          const appended = item.op === "row.appended"
          if (next.turnId === undefined) {
            if (!appended || row.kind !== "turnHeader" || row.state !== "running" ||
                row.sourceCommandId !== options.commandId || row.origin !== "userInput" || row.executionKind !== "agent" ||
                (options.turnId !== undefined && row.turnId !== options.turnId) ||
                next.history.some((prior) => prior.turnId === row.turnId)) return invalid()
            next.turnId = row.turnId
          }
          if (row.turnId !== next.turnId) return invalid()
          if (appended) {
            if (id <= next.lastRow) return invalid()
            next.lastRow = id
          }
          if (row.kind === "turnHeader") {
            if (row.sourceCommandId !== options.commandId || row.origin !== "userInput" || row.executionKind !== "agent")
              return invalid()
            next.headerFacts = facts(row)
            if (appended) {
              if (next.header !== undefined || row.state !== "running") return invalid()
              next.header = id
              events.push(LLMEvent.stepStart({ index: 0 }))
            } else {
              if (next.header !== id || !next.userSeen) return invalid()
              if (row.state === "running") continue
              if (row.state !== "completedSuccess" && row.state !== "completedInterrupted" && row.state !== "failed")
                return invalid()
              if (row.state === "completedSuccess" && ([...next.rows.values()].some((entry) => !entry.complete) ||
                  [...next.tools.values()].some((entry) => !toolTerminal(entry.status)))) return invalid()
              next.terminal = row.state
            }
          } else if (row.kind === "userInput") {
            if (!appended || next.header === undefined || next.userSeen || row.sourceCommandId !== options.commandId ||
                row.origin !== "realUser" || (row.inputKind !== undefined && row.inputKind !== "sendText") || typeof row.text !== "string" ||
                (options.expectedText !== undefined && row.text !== options.expectedText) ||
                (options.expectedSelection !== undefined && !ZCodeSelection.matches(options.expectedSelection, row.modelSelection)) ||
                (row.attachments !== undefined && (!Array.isArray(row.attachments) || row.attachments.length))) return invalid()
            next.userSeen = true
            next.userRow = { id, digest: digest(row), facts: facts(row) }
          } else if (row.kind === "toolCall") {
            observeTool(row, next, appended)
          } else if (row.kind === "assistantText" || row.kind === "reasoning") {
            if (!next.userSeen || typeof row.text !== "string" || (row.state !== "streaming" && row.state !== "complete")) return invalid()
            const type = row.kind === "assistantText" ? "text" : "reasoning"
            const current: TextRow = { id, type, text: row.text, complete: row.state === "complete", facts: facts(row, true) }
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
        if (next.textBytes > 4 * 1024 * 1024 || next.toolBytes > 4 * 1024 * 1024) return invalid()
      }
    }
    next.seq = frame.toSeq
    next.ordinal = value.logicalFrameOrdinal
    state = next
    return events
  }

  return {
    status() {
      return { initial: state.seq !== undefined,
        ...(state.turnId === undefined ? {} : { turnId: state.turnId }),
        ...(state.terminal === undefined ? {} : { terminal: state.terminal }) }
    },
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
          evidence.receipt.input.delivery !== "startNow" || !evidence.turn || evidence.turn.turnId !== state.turnId ||
          evidence.turn.state !== "completedSuccess") {
        unavailable = true
        return invalid()
      }
      settled = true
      return LLMEvent.stepFinish({ index: 0, reason: "stop" })
    },
  }
}

