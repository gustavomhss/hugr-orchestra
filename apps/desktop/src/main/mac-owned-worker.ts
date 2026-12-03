import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { MessageChannel, Worker, type MessagePort } from "node:worker_threads"
import { makeMacWorkerChild } from "./mac-worker-child"

export type MacWorkerInput = {
  resourcesPath: string
  userDataPath: string
  version: string
  cwd: string
  port: MessagePort
}

export type MacWorkerLaunch = {
  cli: { path: string; expectedVersion: string }
  env: Record<string, string | undefined>
  shellPath?: string
  port: number
  password: string
  startedAt: number
  bootstrapSecret: Uint8Array
}

export type MacWorkerCommand = { type: "dock"; env: Record<string, string> } | { type: "cancel" }
export type MacWorkerMessage =
  | { type: "launched"; launch: MacWorkerLaunch }
  | { type: "failure"; message: string }
  | { type: "log"; level: "log" | "warn"; message: string; meta?: Record<string, unknown> }

export function startMacOwnedWorker(
  input: Omit<MacWorkerInput, "port">,
  logger: { log(message: string, meta?: Record<string, unknown>): void; warn(message: string, meta?: Record<string, unknown>): void },
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const channel = new MessageChannel()
  const child = makeMacWorkerChild(channel.port1)
  const ready = Promise.withResolvers<MacWorkerLaunch>()
  const exited = Promise.withResolvers<void>()
  const entry = join(input.resourcesPath, "app.asar.unpacked", "out", "main", "mac-owned-launch-worker.mjs")
  const worker = (() => {
    try {
      return new Worker(entry, {
        workerData: { ...input, port: channel.port2 },
        transferList: [channel.port2],
        execArgv: [],
      })
    } catch (error) {
      channel.port1.close()
      channel.port2.close()
      throw error
    }
  })()
  let pendingLaunch: MacWorkerLaunch | undefined
  let workerExited = false
  let closing: Promise<void> | undefined
  const cancel = () => {
    if (!workerExited) worker.postMessage({ type: "cancel" } satisfies MacWorkerCommand)
  }
  const abort = () => {
    pendingLaunch?.bootstrapSecret.fill(0)
    cancel()
    ready.reject(signal.reason)
  }
  signal.addEventListener("abort", abort, { once: true })
  worker.on("message", (value: MacWorkerMessage) => {
    if (value.type === "launched") {
      if (closing || signal.aborted) value.launch.bootstrapSecret.fill(0)
      else {
        pendingLaunch = value.launch
        ready.resolve(value.launch)
      }
      return
    }
    if (value.type === "failure") return ready.reject(new Error(value.message))
    if (value.message === "desktop CLI preparation milestones") {
      logger.log(`${value.message} ${JSON.stringify(value.meta?.milestones)}`)
      return
    }
    logger[value.level](value.message, value.meta)
  })
  worker.once("error", ready.reject)
  worker.once("exit", (code) => {
    workerExited = true
    signal.removeEventListener("abort", abort)
    ready.reject(new Error(`Owned server launch worker exited before adoption (${code})`))
    exited.resolve()
  })
  void ready.promise.catch(() => undefined)
  function close() {
    closing ??= (async () => {
      signal.removeEventListener("abort", abort)
      pendingLaunch?.bootstrapSecret.fill(0)
      pendingLaunch = undefined
      cancel()
      channel.port1.close()
      const timeout = new AbortController()
      try {
        const done = await Promise.race([
          exited.promise.then(() => true),
          setTimeout(15_000, false, { signal: timeout.signal }),
        ])
        if (!done) await worker.terminate()
      } finally {
        timeout.abort()
      }
    })()
    return closing
  }
  return {
    child,
    ready: ready.promise,
    setDock: (env: Record<string, string>) => {
      if (!workerExited) worker.postMessage({ type: "dock", env } satisfies MacWorkerCommand)
    },
    adopt: () => {
      pendingLaunch = undefined
      signal.removeEventListener("abort", abort)
    },
    close,
  }
}
