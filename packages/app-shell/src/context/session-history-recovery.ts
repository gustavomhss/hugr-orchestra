export type HistoryRecoveryState = {
  readonly generation: number
  readonly status: "recovering" | "failed"
  readonly attempts: number
  readonly nextAt?: number
}

type Entry = {
  generation: number
  owner: object
  attempts: number
  nextAt: number
  first: PromiseWithResolvers<void>
}

/** Two HTTP recoveries at a time; exhausted fast retries remain visible and retry at a bounded background rate. */
export function createHistoryRecovery(input: {
  read: (sessionID: string) => Promise<void>
  owner: (sessionID: string) => object | undefined
  changed: (sessionID: string, state: HistoryRecoveryState | undefined) => void
  delays?: readonly number[]
  backgroundDelay?: number
}) {
  const pending = new Map<string, Entry>()
  const running = new Set<string>()
  const delays = input.delays ?? [500, 2_000, 8_000]
  const backgroundDelay = input.backgroundDelay ?? 30_000
  let serial = 0
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const forget = (id: string) => {
    const entry = pending.get(id)
    pending.delete(id)
    entry?.first.resolve()
    input.changed(id, undefined)
  }

  const complete = (id: string, generation: number | undefined) => {
    if (generation === undefined || pending.get(id)?.generation !== generation) return
    forget(id)
  }

  const pump = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    if (disposed) return
    for (const [id, entry] of pending) {
      if (input.owner(id) !== entry.owner) {
        forget(id)
        continue
      }
      if (running.size >= 2) break
      if (running.has(id) || entry.nextAt > Date.now()) continue
      running.add(id)
      entry.attempts++
      input.changed(id, { generation: entry.generation, status: "recovering", attempts: entry.attempts })
      void input.read(id).then(() => {
        if (!disposed && input.owner(id) === entry.owner) complete(id, entry.generation)
      }, (error: unknown) => {
        if (disposed || pending.get(id) !== entry || input.owner(id) !== entry.owner) return
        const delay = delays[entry.attempts - 1]
        entry.nextAt = Date.now() + (delay ?? backgroundDelay)
        input.changed(id, {
          generation: entry.generation,
          status: delay === undefined ? "failed" : "recovering",
          attempts: entry.attempts,
          nextAt: entry.nextAt,
        })
        console.error("Session history recovery failed", { sessionID: id, attempt: entry.attempts }, error)
      }).finally(() => {
        entry.first.resolve()
        running.delete(id)
        pump()
      })
    }
    if (running.size >= 2) return
    const due = [...pending].filter(([id]) => !running.has(id)).map(([, entry]) => entry.nextAt)
    if (due.length) timer = setTimeout(pump, Math.max(0, Math.min(...due) - Date.now()))
  }

  return {
    token: (id: string) => pending.get(id)?.generation,
    mark(ids: readonly string[]) {
      const first: Promise<void>[] = []
      for (const id of new Set(ids)) {
        const owner = input.owner(id)
        if (!owner || disposed) continue
        pending.get(id)?.first.resolve()
        const entry = { generation: ++serial, owner, attempts: 0, nextAt: Date.now(), first: Promise.withResolvers<void>() }
        pending.set(id, entry)
        input.changed(id, { generation: entry.generation, status: "recovering", attempts: 0 })
        first.push(entry.first.promise)
      }
      pump()
      return Promise.all(first).then(() => undefined)
    },
    retry(id: string) {
      const entry = pending.get(id)
      if (!entry || disposed) return Promise.resolve()
      if (running.has(id)) return entry.first.promise
      entry.nextAt = Date.now()
      entry.attempts = 0
      entry.first = Promise.withResolvers<void>()
      pump()
      return entry.first.promise
    },
    complete,
    forget,
    dispose() {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
      for (const id of pending.keys()) forget(id)
    },
  }
}
