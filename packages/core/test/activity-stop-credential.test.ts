import { expect, test } from "bun:test"
import { ActivityStopCredential } from "../src/activity-stop-credential"

const scope = {
  sidecarSessionID: "a9c05bc7-4253-4590-a82f-9843c2cff35f",
  pid: 42,
  startTicks: "1234",
  previewDigest: "a".repeat(64),
}
const caller = { pid: scope.pid, startTicks: scope.startTicks }

test("consumes a matching approval once, including under concurrent calls", async () => {
  const credential = ActivityStopCredential.make({ now: () => 1000, live: async () => true })
  const token = credential.issue({ ...scope, expiresAt: 2000 })!
  expect(token).toMatch(/^[0-9a-f]{64}$/)
  const results = await Promise.all([
    credential.consume({ ...scope, token }, caller),
    credential.consume({ ...scope, token }, caller),
  ])
  expect(results).toEqual([true, false])
  expect(await credential.consume({ ...scope, token }, caller)).toBe(false)
})

test("rejects a changed session, process, preview, caller or expiry", async () => {
  let current = 1000
  const credential = ActivityStopCredential.make({ now: () => current, live: async () => true })
  const token = () => credential.issue({ ...scope, expiresAt: 2000 })!
  expect(await credential.consume({ ...scope, sidecarSessionID: "b9c05bc7-4253-4590-a82f-9843c2cff35f", token: token() }, caller)).toBe(false)
  expect(await credential.consume({ ...scope, pid: 43, token: token() }, caller)).toBe(false)
  expect(await credential.consume({ ...scope, startTicks: "1235", token: token() }, caller)).toBe(false)
  expect(await credential.consume({ ...scope, previewDigest: "b".repeat(64), token: token() }, caller)).toBe(false)
  expect(await credential.consume({ ...scope, token: token() }, { ...caller, pid: 43 })).toBe(false)
  expect(await credential.consume({ ...scope, token: token() }, { ...caller, startTicks: "1235" })).toBe(false)
  const expired = token()
  current = 2000
  expect(await credential.consume({ ...scope, token: expired }, caller)).toBe(false)
  current = 1000
  expect(await credential.consume({ ...scope, token: expired }, caller)).toBe(false)
  expect(credential.issue({ ...scope, expiresAt: 2000 })).toBeUndefined()
  expect(credential.issue({ ...scope, expiresAt: 62001 })).toBeUndefined()
})

test("consumes before awaiting process observation and refuses expired or unavailable observations", async () => {
  let current = 1000
  let release: ((value: boolean) => void) | undefined
  const credential = ActivityStopCredential.make({ now: () => current,
    live: () => new Promise<boolean>((resolve) => { release = resolve }) })
  const token = credential.issue({ ...scope, expiresAt: 2000 })!
  const first = credential.consume({ ...scope, token }, caller)
  expect(await credential.consume({ ...scope, token }, caller)).toBe(false)
  current = 2000
  release!(true)
  expect(await first).toBe(false)
  const failed = ActivityStopCredential.make({ now: () => 1000, live: async () => { throw new Error("unavailable") } })
  const failedToken = failed.issue({ ...scope, expiresAt: 2000 })!
  expect(await failed.consume({ ...scope, token: failedToken }, caller)).toBe(false)
  expect(await failed.consume({ ...scope, token: failedToken }, caller)).toBe(false)
})

test.skipIf(process.platform !== "linux")("checks real Linux process birth and rejects a reused or absent identity", async () => {
  const stat = await Bun.file(`/proc/${process.pid}/stat`).text()
  const startTicks = stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/)[19]!
  const identity = { pid: process.pid, startTicks }
  const credential = ActivityStopCredential.make()
  const actual = { ...scope, ...identity }
  const token = credential.issue({ ...actual, expiresAt: Date.now() + 30_000 })!
  expect(await credential.consume({ ...actual, token }, identity)).toBe(true)
  const stale = { ...actual, startTicks: (BigInt(startTicks) + 1n).toString() }
  const staleToken = credential.issue({ ...stale, expiresAt: Date.now() + 30_000 })!
  expect(await credential.consume({ ...stale, token: staleToken }, stale)).toBe(false)
  const absent = { ...actual, pid: 2_147_483_647 }
  const absentToken = credential.issue({ ...absent, expiresAt: Date.now() + 30_000 })!
  expect(await credential.consume({ ...absent, token: absentToken }, absent)).toBe(false)
})
