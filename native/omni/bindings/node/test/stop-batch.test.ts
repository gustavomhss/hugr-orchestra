import { expect, test } from "bun:test"
import { spawn } from "../index.js"

test("batch stop rejects invalid targets without ending the child", async () => {
  await using child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"])
  for (const targets of [[], [{ child, member: "01:2" }], [{ child: {}, member: "1:2" }], Array(65).fill({ child, member: "1:2" })]) {
    await expect(child.stopSelectedBatch(targets as Parameters<typeof child.stopSelectedBatch>[0])).rejects.toThrow()
  }
  expect((await child.processes()).some((process) => process.pid === child.pid)).toBe(true)
})
