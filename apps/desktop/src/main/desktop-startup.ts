import { setTimeout } from "node:timers/promises"

/** The desktop-owned child is the default; only "shared" selects the shared daemon. */
export function sidecarMode(value: string | undefined) {
  if (value === "shared") return "shared" as const
  return "owned" as const
}

export const custodyKeys = { socket: "ORCHESTRA_ACTIVITY_CUSTODY_SOCKET", fd: "ORCHESTRA_ACTIVITY_CUSTODY_FD" } as const

/** Even an empty inherited value must be consumed before a child can inherit it. */
export function hasActivityCustody(env: NodeJS.ProcessEnv) {
  return env[custodyKeys.socket] !== undefined || env[custodyKeys.fd] !== undefined
}

/** Give acquisition priority while allowing a slow launch to show the window. */
export async function prioritizeOwnedStartup(owned: Promise<unknown>, nativeReady: Promise<unknown>, graceMs = 2_000) {
  const timer = new AbortController()
  try {
    return await Promise.race([
      owned.then(() => true, () => true),
      nativeReady.then(() => setTimeout(graceMs, false, { signal: timer.signal })),
    ])
  } finally {
    timer.abort()
  }
}

export type StartupFence = {
  acquire<A>(start: (signal: AbortSignal) => Promise<A>, adopt: (resource: A) => void, release: (resource: A) => Promise<void>): Promise<A>
  close(): Promise<void>
}

// Main must own every asynchronous acquisition until synchronous adoption or joined late-resource cleanup.
export function createStartupFence(): StartupFence {
  const jobs = new Set<Promise<unknown>>()
  const failures: unknown[] = []
  const cancellation = new AbortController()
  const state = { closed: false, closing: undefined as Promise<void> | undefined }
  return {
    acquire(start, adopt, release) {
      if (state.closed) return Promise.reject(new Error("Desktop startup is closed"))
      // Defer start until its job is visible to a close reentered by the acquisition itself.
      const job = Promise.resolve().then(async () => {
        if (state.closed) throw new Error("Desktop startup is closed")
        const resource = await start(cancellation.signal).catch((error: unknown) => {
          // A confirmed cancellation uses the exact signal reason; a failed stop must remain observable.
          if (state.closed && error !== cancellation.signal.reason) failures.push(error)
          throw error
        })
        try {
          if (state.closed) throw new Error("Desktop startup closed during acquisition")
          adopt(resource)
          return resource
        } catch (error) {
          try { await release(resource) } catch (cleanup) {
            failures.push(cleanup)
            throw new AggregateError([error, cleanup], "Desktop startup adoption and cleanup failed")
          }
          throw error
        }
      })
      jobs.add(job)
      job.then(() => jobs.delete(job), () => jobs.delete(job))
      return job
    },
    close() {
      if (state.closing) return state.closing
      state.closed = true
      // Publish the close before aborting: an acquisition's abort handler may reenter close synchronously.
      const closing = Promise.withResolvers<void>()
      state.closing = closing.promise
      cancellation.abort()
      void Promise.allSettled([...jobs]).then(() => {
        if (failures.length) throw new AggregateError([...failures], "Desktop startup cleanup failed")
      }).then(closing.resolve, closing.reject)
      return state.closing
    },
  }
}
