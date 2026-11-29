import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { createServer, createConnection } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { ActivityStopPeer } from "../src/activity-stop-peer"

test.skipIf(process.platform !== "linux" || process.getuid?.() === 0)(
  "reads a real Bun Unix socket peer and rejects an invalid descriptor",
  async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "activity-peer-"))
    const socket = path.join(directory, "peer.sock")
    const readPeer = await ActivityStopPeer.reader()
    expect(readPeer).toBeDefined()
    const server = createServer()
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject)
        server.listen(socket, () => resolve())
      })
      const accepted = new Promise<import("node:net").Socket>((resolve) => server.once("connection", resolve))
      const client = createConnection(socket)
      const peer = await accepted
      try {
        const handle: unknown = Reflect.get(peer, "_handle")
        const handleFD: unknown = handle && typeof handle === "object" ? Reflect.get(handle, "fd") : undefined
        const fd: unknown = handleFD ?? Reflect.get(peer, "fd")
        expect(typeof fd).toBe("number")
        const stat = await Bun.file(`/proc/${process.pid}/stat`).text()
        const startTicks = stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/)[19]!
        expect(readPeer!(fd as number)).toEqual({ pid: process.pid, startTicks })
        expect(readPeer!(-1)).toBeUndefined()
      } finally {
        client.destroy()
        peer.destroy()
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
      await rm(directory, { recursive: true, force: true })
    }
  },
)
