import { basename, dirname } from "node:path"
import timers from "node:timers"
import { setTimeout } from "node:timers/promises"
import { fileURLToPath } from "node:url"

// Dev and native integration fixtures can load the module directly or from Rollup's out/main/chunks.
export function mainOutputDirectory(url: string) {
  const directory = dirname(fileURLToPath(url))
  return basename(directory) === "chunks" ? dirname(directory) : directory
}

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

// An ESM main entry can drain Node callbacks before Electron takes the main thread for native startup.
// Never wait for app.ready or server health here. A blocked shell or slow signature check must still
// let Electron initialize. The acquisition fence and authenticated health check keep their own owners.
export function createMacLaunchHandoff(maxMs = 1_250) {
  const pending = Promise.withResolvers<void>()
  const deadline = timers.setTimeout(() => pending.resolve(), maxMs)
  function release() {
    clearTimeout(deadline)
    pending.resolve()
  }
  return { released: pending.promise, release }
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

// Fatal startup and user Quit can race. Publish the single join before cleanup can re-enter,
// and let a failure upgrade a normal quit until all acquired resources have been released.
export function createShutdownRequest(
  state: { promise?: Promise<void>; done: boolean },
  cleanup: () => Promise<void>,
  exit: (code: 0 | 1) => void,
  report: (error: unknown) => void,
) {
  let failed = false
  return (code: 0 | 1) => {
    failed ||= code === 1
    if (state.promise) return state.promise
    const completed = Promise.withResolvers<void>()
    state.promise = completed.promise
    async function stop() {
      try {
        await cleanup()
      } catch (error) {
        report(error)
      } finally {
        state.done = true
        exit(failed ? 1 : 0)
      }
    }
    void stop().then(completed.resolve, completed.reject)
    void completed.promise.catch(report)
    return completed.promise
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

export function ensureLoopbackNoProxy() {
  const loopback = ["127.0.0.1", "localhost", "::1"]
  const upsert = (key: string) => {
    const items = (process.env[key] ?? "")
      .split(",")
      .map((value: string) => value.trim())
      .filter((value: string) => Boolean(value))

    for (const host of loopback) {
      if (items.some((value: string) => value.toLowerCase() === host)) continue
      items.push(host)
    }

    process.env[key] = items.join(",")
  }

  upsert("NO_PROXY")
  upsert("no_proxy")
}
