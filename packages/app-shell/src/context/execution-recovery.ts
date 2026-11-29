import { Option, Schema } from "effect"
import type { Orchestra } from "@orchestra/client"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { createEffect, on, onCleanup, type Accessor } from "solid-js"
import { createStore, reconcile } from "solid-js/store"

type Api = Pick<ReturnType<typeof Orchestra.make>["sessions"], "recovery" | "reconcileRecovery">
export type ExecutionRecoverySource = {
  readonly owner: object
  readonly sessionID: string
  readonly connectionEpoch: number
  readonly status: string
  readonly api: Api
}
type Draft = { callID: string; outcome: SessionRecovery.Outcome | ""; evidence: string }
type State = {
  snapshot: SessionRecovery.Status | undefined
  loading: boolean
  submitting: boolean
  error: "load" | "submit" | undefined
  note: string
  receipts: Draft[]
}

/** One visible session owns its reads and review. A stale request can never publish into its replacement. */
export function createExecutionRecovery(input: {
  source: Accessor<ExecutionRecoverySource | undefined>
  onReconciled?: (sessionID: string) => void
}) {
  const [state, setState] = createStore<State>({
    snapshot: undefined, loading: false, submitting: false, error: undefined, note: "", receipts: [],
  })
  const lifetime = { disposed: false, generation: 0, read: 0, refreshPending: false }
  let target: ExecutionRecoverySource | undefined
  let reading: AbortController | undefined
  let writing: AbortController | undefined
  const current = (source: ExecutionRecoverySource, generation: number) =>
    !lifetime.disposed && lifetime.generation === generation && same(source, input.source())
  const decode = (value: unknown, sessionID: string) => {
    const snapshot = Schema.decodeUnknownSync(SessionRecovery.Status)(value)
    if (snapshot.sessionID !== sessionID) throw new Error("Recovery response belongs to a different session")
    return snapshot
  }
  const publish = (snapshot: SessionRecovery.Status) => {
    const attempt = snapshot.state === "held" && snapshot.attempt?.phase === "held" ? snapshot.attempt : undefined
    const keep = attempt?.id === state.snapshot?.attempt?.id
    const receipts = attempt?.tools.filter((tool) => tool.source === undefined).map((tool): Draft => {
      const prior = keep ? state.receipts.find((receipt) => receipt.callID === tool.callID) : undefined
      return prior ? { ...prior } : { callID: tool.callID, outcome: "", evidence: "" }
    }) ?? []
    if (!keep || !attempt) setState("note", "")
    setState("receipts", reconcile(receipts, { key: "callID" }))
    setState("snapshot", reconcile(snapshot))
  }
  const refresh = async () => {
    const source = input.source()
    if (!source || lifetime.disposed) return false
    if (state.submitting) {
      lifetime.refreshPending = true
      return false
    }
    lifetime.refreshPending = false
    const generation = lifetime.generation
    const read = ++lifetime.read
    reading?.abort()
    const controller = new AbortController()
    reading = controller
    setState({ loading: true, error: undefined })
    try {
      const snapshot = decode(await source.api.recovery({ sessionID: source.sessionID }, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
      }), source.sessionID)
      if (!current(source, generation) || read !== lifetime.read || controller.signal.aborted) return false
      publish(snapshot)
      return true
    } catch (error) {
      if (!current(source, generation) || read !== lifetime.read || controller.signal.aborted) return false
      console.error("Failed to read session execution recovery", { sessionID: source.sessionID, error })
      setState("error", "load")
      return false
    } finally {
      if (current(source, generation) && read === lifetime.read) setState("loading", false)
      if (reading === controller) reading = undefined
    }
  }
  const review = (action: SessionRecovery.Reconcile["action"]) => {
    const attempt = state.snapshot?.attempt
    if (!same(target, input.source()) || state.loading || state.submitting || state.error || state.snapshot?.state !== "held" || attempt?.phase !== "held") return
    const result = Schema.decodeUnknownOption(SessionRecovery.Reconcile)({
      attemptID: attempt.id, action, note: state.note.trim(),
      tools: state.receipts.map((receipt) => ({ ...receipt, evidence: receipt.evidence.trim() })),
    })
    return Option.isSome(result) ? result.value : undefined
  }
  const submit = async (action: SessionRecovery.Reconcile["action"]) => {
    const source = input.source()
    const payload = review(action)
    if (!source || !payload || lifetime.disposed || state.snapshot?.sessionID !== source.sessionID) return false
    const generation = lifetime.generation
    const controller = new AbortController()
    writing = controller
    reading?.abort()
    lifetime.read++
    setState({ submitting: true, loading: false, error: undefined })
    try {
      const snapshot = decode(await source.api.reconcileRecovery({ sessionID: source.sessionID, ...payload }, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
      }), source.sessionID)
      if (!current(source, generation) || controller.signal.aborted) return false
      const confirmed = snapshot.review ?? snapshot.attempt
      if (confirmed?.id !== payload.attemptID || confirmed.phase !== "resolved" || confirmed.resolution !== payload.action)
        throw new Error("Recovery review was not confirmed by the server")
      publish(snapshot)
      input.onReconciled?.(source.sessionID)
      return true
    } catch (error) {
      if (!current(source, generation) || controller.signal.aborted) return false
      console.error("Failed to reconcile session execution recovery", { sessionID: source.sessionID, error })
      // The POST may have reached the server. Require a fresh read before another explicit submission.
      setState("error", "submit")
      return false
    } finally {
      if (current(source, generation)) {
        setState("submitting", false)
        // Live status may have changed after the POST captured its response. Do not lose that invalidation.
        if (lifetime.refreshPending && !state.error) void refresh()
      }
      if (writing === controller) writing = undefined
    }
  }
  createEffect(on(input.source, (source) => {
    const replaced = !same(source, target)
    target = source
    if (replaced) {
      lifetime.generation++
      lifetime.read++
      lifetime.refreshPending = false
      reading?.abort()
      writing?.abort()
      setState({ snapshot: undefined, loading: false, submitting: false, error: undefined, note: "", receipts: [] })
    }
    // An uncertain POST needs an explicit status refresh even if later live events arrive for this owner.
    if (source && state.error !== "submit") void refresh()
  }))
  onCleanup(() => {
    lifetime.disposed = true
    lifetime.generation++
    reading?.abort()
    writing?.abort()
  })
  return {
    state, refresh, submit,
    canSubmit: () => review("stop") !== undefined,
    setNote: (note: string) => { if (!state.submitting) setState("note", note) },
    setOutcome(callID: string, outcome: string) {
      if (state.submitting || !["", "unknown", "succeeded", "failed"].includes(outcome)) return
      const index = state.receipts.findIndex((receipt) => receipt.callID === callID)
      if (index !== -1) setState("receipts", index, "outcome", outcome as Draft["outcome"])
    },
    setEvidence(callID: string, evidence: string) {
      if (state.submitting) return
      const index = state.receipts.findIndex((receipt) => receipt.callID === callID)
      if (index !== -1) setState("receipts", index, "evidence", evidence)
    },
  }
}

export type ExecutionRecoveryController = ReturnType<typeof createExecutionRecovery>

function same(left: ExecutionRecoverySource | undefined, right: ExecutionRecoverySource | undefined) {
  if (!left || !right) return left === right
  return left.owner === right.owner && left.api === right.api && left.sessionID === right.sessionID && left.connectionEpoch === right.connectionEpoch
}
