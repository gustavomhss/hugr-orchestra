export * as ZCodeCommandEvidence from "./command-evidence"

/** Pinned V4 command-key, acknowledgement and turn observations. A query is not a command or an execution grant. */
export type Key = { readonly sessionId: string | null; readonly commandId: string }

const statuses = ["accepted", "rejected", "stale", "duplicate", "noop", "failed"] as const
const turnStates = ["running", "completedSuccess", "completedInterrupted", "failed"] as const
const deliveries = ["startNow", "queue", "guide"] as const

type InputReceipt = {
  readonly delivery: (typeof deliveries)[number]
  readonly inputId: string
  readonly messageId?: string
}
type Receipt = {
  readonly type: "inputAccepted"
  readonly input: InputReceipt
} | {
  readonly type: "createSession"
  readonly sessionId: string
  readonly input?: InputReceipt
}
type Turn = { readonly turnId: string; readonly state: (typeof turnStates)[number] }

export type Observation = {
  readonly key: Key
  readonly acknowledgement: "unknown" | "query-unavailable"
} | {
  readonly key: Key
  readonly acknowledgement: (typeof statuses)[number]
  readonly revisionAtDecision: number
  readonly receipt?: Receipt
  /** A separate native projection fact; it is not derived from accepted/duplicate. */
  readonly turn?: Turn
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function identity(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= 512 && !/[\x00-\x1f\x7f]/.test(value)
}
function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && values.some((item) => item === value)
}
function invalid(): never {
  throw new Error("Invalid ZCode command evidence")
}
function key(value: unknown): Key {
  if (!record(value) || !identity(value.commandId) ||
      (value.sessionId !== null && !identity(value.sessionId))) return invalid()
  return { sessionId: value.sessionId, commandId: value.commandId }
}
function fingerprint(value: Key) {
  return JSON.stringify([value.sessionId, value.commandId])
}

/** Enforce the upstream 1..64 contract and refuse duplicate/invalid keys before opening a process. */
export function keys(input: readonly Key[]): Key[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > 64) return invalid()
  const result = input.map(key)
  if (new Set(result.map(fingerprint)).size !== result.length) return invalid()
  return result
}

function inputReceipt(value: unknown): InputReceipt {
  if (!record(value) || !oneOf(deliveries, value.delivery) || !identity(value.inputId) ||
      (value.messageId !== undefined && !identity(value.messageId))) return invalid()
  return { delivery: value.delivery, inputId: value.inputId,
    ...(value.messageId === undefined ? {} : { messageId: value.messageId }) }
}
function receipt(value: unknown, expected: Key): Receipt | undefined {
  if (value === undefined) return undefined
  if (!record(value)) return invalid()
  if (value.type === "inputAccepted" && expected.sessionId !== null)
    return { type: "inputAccepted", input: inputReceipt(value) }
  if (value.type === "createSession" && expected.sessionId === null && identity(value.sessionId))
    return { type: "createSession", sessionId: value.sessionId,
      ...(value.input === undefined ? {} : { input: inputReceipt(value.input) }) }
  // Other V4 command types are outside this create/text qualification seam.
  return invalid()
}

/** Strictly project requested keys. Raw message/reason text and unrelated vendor metadata never leave the decoder. */
export function decode(requested: readonly Key[], value: unknown): Observation[] {
  const expected = keys(requested)
  if (!record(value) || !Array.isArray(value.results) || value.results.length !== expected.length) return invalid()
  const pending = new Map(expected.map((item) => [fingerprint(item), item]))
  const observed = new Map<string, Observation>()
  for (const item of value.results) {
    if (!record(item)) return invalid()
    const actual = key(item.key)
    const id = fingerprint(actual)
    const wanted = pending.get(id)
    if (!wanted || !pending.delete(id)) return invalid()
    const ack = item.result
    if (ack === "unknown") {
      if (item.turn !== undefined) return invalid()
      observed.set(id, { key: wanted, acknowledgement: "unknown" })
      continue
    }
    if (!record(ack) || ack.commandId !== wanted.commandId || !oneOf(statuses, ack.status) ||
        typeof ack.revisionAtDecision !== "number" || !Number.isSafeInteger(ack.revisionAtDecision) ||
        ack.revisionAtDecision < 0) return invalid()
    // Vendor read failure means the outcome is unknown, not that the command failed.
    if (ack.reasonCode === "fault.command.queryUnavailable") {
      if (ack.status !== "failed") return invalid()
      observed.set(id, { key: wanted, acknowledgement: "query-unavailable" })
      continue
    }
    let turn: Turn | undefined
    if (item.turn !== undefined) {
      if (wanted.sessionId === null || !record(item.turn) || !identity(item.turn.turnId) ||
          !oneOf(turnStates, item.turn.state)) return invalid()
      turn = { turnId: item.turn.turnId, state: item.turn.state }
    }
    const result = receipt(ack.result, wanted)
    observed.set(id, {
      key: wanted, acknowledgement: ack.status, revisionAtDecision: ack.revisionAtDecision,
      ...(result ? { receipt: result } : {}), ...(turn ? { turn } : {}),
    })
  }
  if (pending.size) return invalid()
  return expected.map((item) => observed.get(fingerprint(item))!)
}
