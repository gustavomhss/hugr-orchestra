import { ActivityStopBootstrap } from "@orchestra/core/activity-stop-bootstrap"
import { ActivityStopLocalTrust } from "@orchestra/core/activity-stop-local-trust"
import type { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import { createConnection } from "node:net"
import type { Readable } from "node:stream"

export async function readActivityBootstrap(input: Readable, signal: AbortSignal) {
  const chunks: Buffer[] = []
  let bytes = 0
  const abort = () => input.destroy(new Error("Activity bootstrap is unavailable"))
  const timer = setTimeout(abort, 5_000)
  signal.addEventListener("abort", abort, { once: true })
  try {
    if (signal.aborted) throw new Error("Activity bootstrap is unavailable")
    for await (const chunk of input) {
      if (!Buffer.isBuffer(chunk)) throw new Error("Invalid Activity bootstrap")
      chunks.push(chunk)
      bytes += chunk.length
      if (bytes > ActivityStopBootstrap.maxBytes) throw new Error("Invalid Activity bootstrap")
    }
    return Buffer.concat(chunks, bytes)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener("abort", abort)
    chunks.forEach((chunk) => chunk.fill(0))
  }
}

export async function authenticateStopBootstrap(
  bootstrap: NonNullable<ReturnType<typeof ActivityStopBootstrap.decode>>,
  signal: AbortSignal,
) {
  const socketPath = ActivityStopBootstrap.consumeSocketPath(bootstrap.socketPath)
  const socket = await ActivityStopLocalTrust.socketIdentity(socketPath)
  const pid = process.pid
  const startTicks = await ActivityStopLocalTrust.processBirth(pid)
  console.error("[stop-trace] client pins", !!socket, !!startTicks, !signal.aborted)
  if (!socket || !startTicks || signal.aborted) return undefined
  const sidecarSessionID = bootstrap.sidecarSessionID
  const humanID = bootstrap.humanID
  const consume = async (token: string, previewDigest: string, deadline: AbortSignal) => {
    if (deadline.aborted || await ActivityStopLocalTrust.socketIdentity(socketPath) !== socket) return false
    const body = JSON.stringify({ token, sidecarSessionID, pid, startTicks, previewDigest }) + "\n"
    const accepted = await new Promise<boolean>((resolve) => {
      if (deadline.aborted) return resolve(false)
      const outgoing = createConnection(socketPath)
      let acceptance: boolean | undefined
      const abort = () => outgoing.destroy()
      deadline.addEventListener("abort", abort, { once: true })
      outgoing.once("connect", () => outgoing.end(body))
      outgoing.once("end", () => console.error("[stop-trace] client EOF"))
      outgoing.on("data", (bytes: Buffer) => {
        console.error("[stop-trace] client data", bytes.length === 1, bytes[0] === 0x31)
        if (acceptance !== undefined || bytes.length !== 1 || bytes[0] !== 0x31) {
          acceptance = false
          outgoing.destroy()
          return
        }
        acceptance = true
      })
      outgoing.once("error", () => { console.error("[stop-trace] client error"); acceptance = false })
      outgoing.once("close", () => {
        console.error("[stop-trace] client closed", acceptance === true, deadline.aborted)
        deadline.removeEventListener("abort", abort)
        resolve(acceptance === true)
      })
    })
    return accepted && !deadline.aborted &&
      await ActivityStopLocalTrust.socketIdentity(socketPath) === socket &&
      await ActivityStopLocalTrust.processBirth(pid) === startTicks
  }
  if (!await consume(bootstrap.token, ActivityStopBootstrap.bootstrapDigest({ sidecarSessionID, humanID }),
    AbortSignal.any([signal, AbortSignal.timeout(3_000)]))) return undefined
  const authorizeHuman: Parameters<typeof ActivityStopQueryAuthority.make>[0]["authorizeHuman"] = async (input) => {
    if (input.humanID !== humanID || !input.proof || typeof input.proof !== "object" ||
      Array.isArray(input.proof) || input.preview.instanceID !== sidecarSessionID) return false
    const token = Reflect.get(input.proof, "credential")
    if (!ActivityStopBootstrap.validToken(token)) return false
    return consume(token, ActivityStopBootstrap.approvalDigest({ sidecarSessionID, humanID, preview: input.preview }),
      AbortSignal.timeout(3_000))
  }
  return { authorizeHuman, sidecarSessionID, humanID }
}
