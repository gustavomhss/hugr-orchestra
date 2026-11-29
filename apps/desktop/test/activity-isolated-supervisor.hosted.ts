import { expect, test } from "bun:test"
import { ActivityMonitor } from "@orchestra/core/activity-monitor"
import { Omni } from "@orchestra/core/omni"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"

test.skipIf(process.platform !== "linux" || process.env.ORCHESTRA_ACTIVITY_SIDECAR_CI !== "1")(
  "the root Omni supervisor rejects an unlisted program and substitutes an administrator-controlled environment",
  async () => {
    expectSpawn(import.meta.path)
    const omni = await Omni.load()
    const options = { memberIsolation: true, cwd: "/tmp", inheritEnv: false, env: { CALLER_VARIABLE: "discard" } } as const
    expect(() => omni.spawn("/usr/bin/true", [], options)).toThrow(/(?:authorized|allowlist|allowed|admitted)/i)
    const result = await omni.run("/usr/bin/cat", ["/proc/self/environ"], options)
    Omni.count("spawns")
    expect(result.exitCode).toBe(0)
    expect(result.stdout.split("\0").filter(Boolean).sort()).toEqual(["LANG=C", "PATH=/usr/bin:/bin"])
  },
  30_000,
)

test.skipIf(process.platform !== "linux" || process.env.ORCHESTRA_ACTIVITY_SIDECAR_CI !== "1")(
  "selective stop is confined to the identified isolated tree member",
  async () => {
    expectSpawn(import.meta.path)
    const omni = await Omni.load()
    const options = { memberIsolation: true, cwd: "/tmp", inheritEnv: false, stdin: "pipe" } as const
    const first = omni.spawn("/usr/bin/cat", [], options)
    const second = omni.spawn("/usr/bin/cat", [], options)
    const ordinary = omni.spawn("/usr/bin/cat", [], { stdin: "pipe" })
    Omni.count("spawns")
    try {
      const members = await first.controlMembers()
      const other = await second.controlMembers()
      expect(members).toHaveLength(1)
      expect(other).toHaveLength(1)
      const monitor = ActivityMonitor.make()
      const isolatedRecord = monitor.observe(first, "/usr/bin/cat", "Activity fixture")
      const ordinaryRecord = monitor.observe(ordinary, "/usr/bin/cat", "Activity fixture")
      const inventory = await monitor.inventory(isolatedRecord)
      expect(inventory).toMatchObject({ complete: true, proof: "stable-control-membership", treeID: first.treeId })
      expect(inventory?.observations.map((member) => member.id)).toEqual(members)
      expect(inventory?.observations[0]?.name?.trim()).toBeTruthy()
      expect(await monitor.inventory(ordinaryRecord)).toMatchObject({ complete: false, proof: "unavailable" })
      const token = members[0]!
      const [pid, birth] = token.split(":")
      await expect(first.stopSelected([`${pid}:${BigInt(birth!) + 1n}`])).rejects.toThrow()
      await expect(first.stopSelected(other)).rejects.toThrow()
      await expect(ordinary.stopSelected(members)).rejects.toThrow()
      await ordinary.write("still alive\n")
      expect(await first.controlMembers()).toEqual(members)
      expect(await second.controlMembers()).toEqual(other)
      expect(await first.freezeMember(token, "suspend")).toBe("changed")
      const outcomes = await first.stopSelected(members)
      expect(outcomes).toEqual(["exited"])
      await Promise.race([first.wait(), new Promise((_, reject) => setTimeout(() => reject(new Error("stopped member did not exit")), 5000))])
      expect(await second.controlMembers()).toEqual(other)
    } finally {
      await first.stop().catch(() => {})
      await second.stop().catch(() => {})
      await ordinary.stop().catch(() => {})
    }
  },
  30_000,
)
