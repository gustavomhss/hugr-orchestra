import { expect, test } from "bun:test"
import { spawn } from "../index.js"

test.skipIf(process.platform !== "linux" || process.env.ORCHESTRA_ACTIVITY_SIDECAR_CI !== "1")(
  "batch stop admits two protected leaves through the native Node bridge",
  async () => {
    const options = { memberIsolation: true, cwd: "/tmp", inheritEnv: false, stdin: "pipe" } as const
    const first = spawn("/usr/bin/cat", [], options)
    const second = spawn("/usr/bin/cat", [], options)
    try {
      const [one] = await first.controlMembers()
      const [two] = await second.controlMembers()
      expect(one).toBeDefined()
      expect(two).toBeDefined()
      const [pid, birth] = two!.split(":")
      await expect(first.stopSelectedBatch([
        { child: first, member: one! },
        { child: second, member: `${pid}:${BigInt(birth!) + 1n}` },
      ])).rejects.toThrow()
      expect(await first.controlMembers()).toEqual([one])
      expect(await second.controlMembers()).toEqual([two])
      expect(await first.stopSelectedBatch([
        { child: first, member: one! },
        { child: second, member: two! },
      ])).toEqual(["exited", "exited"])
    } finally {
      await first.stop().catch(() => {})
      await second.stop().catch(() => {})
    }
  },
  30_000,
)
