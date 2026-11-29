import { expect, test } from "bun:test"
import { ChildProcess } from "effect/unstable/process"
import { ActivityIsolationPolicy } from "../src/activity-isolation-policy"

test("the owned sidecar selects only exact direct executable paths for isolation", () => {
  const select = ActivityIsolationPolicy.activityIsolationRequested
  const selected = ChildProcess.make("/bin/cat", [])
  expect(select(selected)).toBe(false)
  const unbind = ActivityIsolationPolicy.bindActivityIsolation('["/bin/cat"]')
  try {
    expect(select(selected)).toBe(true)
    expect(select(ChildProcess.make("/usr/bin/cat", []))).toBe(false)
    expect(select(ChildProcess.make("/bin/cat", [], { shell: true }))).toBe(false)
    expect(select(ChildProcess.make("cat", []))).toBe(false)
    expect(() => ActivityIsolationPolicy.bindActivityIsolation('["/bin/../cat"]')).toThrow()
    expect(() => ActivityIsolationPolicy.bindActivityIsolation('["cat"]')).toThrow()
    expect(select(selected)).toBe(true)
  } finally {
    unbind()
  }
  expect(select(selected)).toBe(false)
})
