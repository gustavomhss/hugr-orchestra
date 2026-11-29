import { ActivityStopBootstrap } from "@orchestra/core/activity-stop-bootstrap"
import { ActivityStopLocalTrust } from "@orchestra/core/activity-stop-local-trust"
import type { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import { request } from "node:http"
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
  const socket = await ActivityStopLocalTrust.socketIdentity(bootstrap.socketPath)
  const pid = process.pid
  const startTicks = await ActivityStopLocalTrust.processBirth(pid)
  if (!socket || !startTicks || signal.aborted) return undefined
  const sidecarSessionID = bootstrap.sidecarSessionID
  const humanID = bootstrap.humanID
  const consume = async (token: string, previewDigest: string, deadline: AbortSignal) => {
    if (deadline.aborted || await ActivityStopLocalTrust.socketIdentity(bootstrap.socketPath) !== socket) return false
    const body = JSON.stringify({ token, sidecarSessionID, pid, startTicks, previewDigest })
    const accepted = await new Promise<boolean>((resolve) => {
      const outgoing = request({ socketPath: bootstrap.socketPath, path: ActivityStopBootstrap.consumePath, method: "POST", agent: false,
        signal: deadline, headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, (response) => {
        resolve(response.statusCode === 204)
        response.destroy()
      })
      outgoing.once("error", () => resolve(false))
      outgoing.end(body)
    })
    return accepted && !deadline.aborted &&
      await ActivityStopLocalTrust.socketIdentity(bootstrap.socketPath) === socket &&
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
