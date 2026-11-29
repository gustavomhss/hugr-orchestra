export * as ActivityStopPeer from "./activity-stop-peer"

import { Omni } from "./omni"

/** Kernel-authenticated identity for a connected Linux Unix socket; no process is spawned. */
export async function reader() {
  if (process.platform !== "linux") return undefined
  const binding = await Omni.load()
  if (!("socketPeerAvailable" in binding) || typeof binding.socketPeerAvailable !== "function" ||
    binding.socketPeerAvailable() !== true || !("socketPeerIdentity" in binding) || typeof binding.socketPeerIdentity !== "function") return undefined
  const read = binding.socketPeerIdentity
  return (fd: number) => {
    if (!Number.isSafeInteger(fd) || fd < 0) return undefined
    const identity: unknown = read(fd)
    if (typeof identity !== "string") return undefined
    const match = /^([1-9][0-9]{0,9}):([1-9][0-9]{0,19})$/.exec(identity)
    if (!match) return undefined
    return { pid: Number(match[1]), startTicks: match[2]! }
  }
}
