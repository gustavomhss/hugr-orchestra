import { expect, test } from "bun:test"
import { desktopOwnedServePort, needsOmni } from "../src/omni-preflight"

test("invocations that cannot spawn skip the omni preflight", () => {
  expect(needsOmni(["--version"])).toBe(false)
  expect(needsOmni(["run", "--help"])).toBe(false)
  expect(needsOmni(["help"])).toBe(false)
  expect(needsOmni(["db", "path"])).toBe(false)
  expect(needsOmni(["db", "verify-backup", "orchestra.db.backup-fixture"])).toBe(false)
})

test("commands that may spawn keep the omni preflight", () => {
  expect(needsOmni([])).toBe(true)
  expect(needsOmni(["run", "fix the build"])).toBe(true)
  expect(needsOmni(["serve"])).toBe(true)
  expect(needsOmni(["db", "query", "select 1"])).toBe(true)
})

test("the owned launch recognizes the Desktop argv and a canonical port", () => {
  const desktopArgs = (port: string) => ["serve", "--hostname", "127.0.0.1", "--port", port, "--activity-approval-stdin"]
  expect(desktopOwnedServePort(desktopArgs("1"))).toBe(1)
  expect(desktopOwnedServePort(desktopArgs("65535"))).toBe(65_535)
  expect(needsOmni(desktopArgs("4096"))).toBe(true)
  for (const port of ["0", "65536", "-1", "01", "+1", "1.0", "1e1", "1 ", "1\n"]) {
    expect(desktopOwnedServePort(desktopArgs(port))).toBeUndefined()
  }
  expect(desktopOwnedServePort(["serve", "--port", "4096"])).toBeUndefined()
  expect(desktopOwnedServePort(["serve", "--hostname", "::1", "--port", "4096", "--activity-approval-stdin"])).toBeUndefined()
  expect(desktopOwnedServePort([...desktopArgs("4096"), "--register"])).toBeUndefined()
})
