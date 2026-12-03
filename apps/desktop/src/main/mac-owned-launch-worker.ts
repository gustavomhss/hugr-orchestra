import { randomUUID } from "node:crypto"
import { parentPort, workerData } from "node:worker_threads"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { prepareMacOwnedLaunch } from "./mac-owned-preparation"
import type { MacWorkerCommand, MacWorkerInput, MacWorkerMessage } from "./mac-owned-worker"
import { relayMacWorkerChild } from "./mac-worker-child"
import { freePort, HOSTNAME, ownedServeEnv, spawnOwnedServeChild } from "./owned-serve-launch"

if (!parentPort) throw new Error("Owned server launch requires its Desktop worker host")
const parent = parentPort
const input = workerData as MacWorkerInput
const controller = new AbortController()
const dock = Promise.withResolvers<Record<string, string>>()
let closed: Promise<void> | undefined
let child: ReturnType<typeof spawnOwnedServeChild> | undefined
const post = (message: MacWorkerMessage) => parent.postMessage(message)
parent.on("message", (message: MacWorkerCommand) => {
  if (message.type === "dock") return dock.resolve(message.env)
  controller.abort()
  dock.reject(controller.signal.reason)
  child?.kill("SIGKILL")
})

try {
  if (typeof process.resourcesPath !== "string") Object.defineProperty(process, "resourcesPath", { value: input.resourcesPath })
  if (process.resourcesPath !== input.resourcesPath) throw new Error("Owned server worker resource path differs from Desktop")
  const [prepared, dockEnv, port] = await Promise.allSettled([
    prepareMacOwnedLaunch(input, {
      log: (message, meta) => post({ type: "log", level: "log", message, meta }),
      warn: (message, meta) => post({ type: "log", level: "warn", message, meta }),
    }, controller.signal),
    dock.promise,
    freePort(),
  ])
  if (prepared.status === "rejected") throw prepared.reason
  if (dockEnv.status === "rejected") throw dockEnv.reason
  if (port.status === "rejected") throw port.reason
  controller.signal.throwIfAborted()
  const env = { ...prepared.value.env, ...dockEnv.value }
  const password = randomUUID()
  const startedAt = Date.now()
  const command: [string] = [prepared.value.cli.path]
  const url = `http://${HOSTNAME}:${port.value}`
  post({ type: "log", level: "log", message: "owned serve starting", meta: { command, url, workerStartedAt: startedAt } })
  child = spawnOwnedServeChild({ command, port: port.value, cwd: input.cwd,
    env: ownedServeEnv(env, password, prepared.value.cli.expectedVersion), privateActivityApproval: true })
  closed = relayMacWorkerChild(input.port, child)
  const bootstrapSecret = crypto.getRandomValues(new Uint8Array(32))
  try {
    const frame = ActivityPrivateChannel.frame(bootstrapSecret)
    child.stdin.end(frame, () => frame.fill(0))
    post({ type: "launched", launch: { ...prepared.value, env, port: port.value, password, startedAt, bootstrapSecret } })
  } finally {
    bootstrapSecret.fill(0)
  }
  await closed
} catch (error) {
  child?.kill("SIGKILL")
  post({ type: "failure", message: error instanceof Error ? error.message : String(error) })
  input.port.close()
  await closed
} finally {
  input.port.close()
  parent.close()
}
