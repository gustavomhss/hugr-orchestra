export * as ActivityStopLocalTrust from "./activity-stop-local-trust"

import { constants } from "node:fs"
import { lstat, open } from "node:fs/promises"
import path from "node:path"

/** Pin a broker socket whose path cannot be changed by the Desktop UID. */
export async function socketIdentity(socketPath: string) {
  if (process.platform !== "linux" || !socketPath.startsWith("/run/") || path.dirname(socketPath) === "/run" ||
    path.normalize(socketPath) !== socketPath || socketPath.includes("\0") || Buffer.byteLength(socketPath) > 107) return undefined
  try {
    for (let directory = path.dirname(socketPath);; directory = path.dirname(directory)) {
      const info = await lstat(directory)
      if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022) !== 0) return undefined
      if (directory === "/") break
    }
    const socket = await lstat(socketPath, { bigint: true })
    return socket.isSocket() && socket.uid === 0n ? `${socket.dev}:${socket.ino}:${socket.ctimeNs}` : undefined
  } catch {
    return undefined
  }
}

/** Read the kernel's start timestamp for exactly this PID on the local Linux host. */
export async function processBirth(pid: number) {
  if (process.platform !== "linux" || !Number.isInteger(pid) || pid < 1 || pid > 0x7fffffff) return undefined
  try {
    const handle = await open(`/proc/${pid}/stat`, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const data = Buffer.alloc(4096)
      const { bytesRead } = await handle.read(data)
      if (bytesRead === data.length) return undefined
      const stat = data.toString("utf8", 0, bytesRead)
      const end = stat.lastIndexOf(")")
      if (end < 0 || !stat.startsWith(`${pid} (`) || stat[end + 1] !== " ") return undefined
      const fields = stat.slice(end + 2).split(" ")
      const birth = fields[19]
      return fields[0] !== "Z" && fields[0] !== "X" && birth && /^[1-9][0-9]{0,19}$/.test(birth) ? birth : undefined
    } finally {
      await handle.close()
    }
  } catch {
    return undefined
  }
}
