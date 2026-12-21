import { expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import {
  childEnvironment,
  protectPrivatePath,
  validateSnapshot,
  type Snapshot,
} from "../src/credential/windows-acl"

const testWindows = process.platform === "win32" ? test : test.skip

const current = "S-1-5-21-100-200-300-1001"
const safe: Snapshot = {
  kind: "file",
  owner: current,
  current,
  protected: true,
  daclPresent: true,
  sddl: `O:${current}G:${current}D:P(A;;FA;;;${current})(A;;FA;;;SY)(A;;FA;;;BA)`,
  rules: [
    { sid: current, type: "Allow", rights: "2032127", inherited: false, inheritOnly: false },
    { sid: "S-1-5-18", type: "Allow", rights: "2032127", inherited: false, inheritOnly: false },
    { sid: "S-1-5-32-544", type: "Allow", rights: "2032127", inherited: false, inheritOnly: false },
  ],
}

test("passes only the operational environment required by the static PowerShell helper", () => {
  expect(childEnvironment({
    SystemRoot: "C:\\Windows",
    Path: "C:\\Windows\\System32",
    PATHEXT: ".EXE;.CMD",
    PSModulePath: "C:\\Users\\attacker\\Documents\\WindowsPowerShell\\Modules",
    TEMP: "C:\\Temp",
    OPENAI_API_KEY: "secret",
    ORCHESTRA_CREDENTIAL_KEY: "secret",
    HTTP_PROXY: "http://credentials@example.invalid",
  })).toEqual({
    SystemRoot: "C:\\Windows",
    TEMP: "C:\\Temp",
  })
})

test("accepts only the current user, LocalSystem, Administrators and owner-rights principals", () => {
  expect(validateSnapshot({
    ...safe,
    rules: [
      ...safe.rules,
      { sid: "S-1-3-4", type: "Allow", rights: "1179785", inherited: false, inheritOnly: false },
      { sid: "S-1-5-32-545", type: "Deny", rights: "1", inherited: true, inheritOnly: false },
      // An inherit-only rule is inert on this file and cannot grant access to it or to a child.
      { sid: "S-1-3-0", type: "Allow", rights: "2032127", inherited: true, inheritOnly: true },
    ],
  }, { kind: "file", requireProtected: true })).toBeDefined()
})

test("rejects an owner mismatch, a null DACL and inherited mutability when protection is required", () => {
  expect(() => validateSnapshot({ ...safe, owner: "S-1-5-21-999-999-999-1001" },
    { kind: "file", requireProtected: true })).toThrow("identity or DACL")
  expect(() => validateSnapshot({ ...safe, daclPresent: false },
    { kind: "file", requireProtected: true })).toThrow("identity or DACL")
  expect(() => validateSnapshot({ ...safe, protected: false },
    { kind: "file", requireProtected: true })).toThrow("protected from parent inheritance")
  expect(validateSnapshot({ ...safe, kind: "directory", protected: false },
    { kind: "directory" })).toBeDefined()
})

test("rejects applicable and inheritable allow rules for an untrusted principal", () => {
  const untrusted = {
    sid: "S-1-5-32-545",
    type: "Allow" as const,
    rights: "1179785",
    inherited: true,
    inheritOnly: false,
  }
  expect(() => validateSnapshot({ ...safe, rules: [...safe.rules, untrusted] },
    { kind: "file", requireProtected: true })).toThrow("grants access outside")
  expect(() => validateSnapshot({
    ...safe,
    kind: "directory",
    rules: [...safe.rules, { ...untrusted, inheritOnly: true }],
  }, { kind: "directory", requireProtected: true })).toThrow("grants access outside")
})

test("rejects malformed snapshots and access rules rather than interpreting them as private", () => {
  expect(() => validateSnapshot({ ...safe, current: "not-a-sid" },
    { kind: "file", requireProtected: true })).toThrow("identity or DACL")
  expect(() => validateSnapshot({
    ...safe,
    rules: [{ sid: current, type: "Allow", rights: "2032127", inherited: false, inheritOnly: undefined as never }],
  }, { kind: "file", requireProtected: true })).toThrow("invalid access rule")
  expect(() => validateSnapshot({ ...safe, kind: "directory" },
    { kind: "file", requireProtected: true })).toThrow("identity or DACL")
})

testWindows("refreshes Bun's Windows spawnSync timeout clock before bounded ACL work", () => {
  const seed = Bun.spawnSync({
    cmd: [process.execPath, "-e", ""],
    stdin: "ignore",
    stdout: "ignore",
    stderr: "pipe",
    windowsHide: true,
  })
  expect(seed.exitCode).toBe(0)

  // Bun 1.3.x keeps a cached clock for the isolated Windows spawnSync loop. Age that clock beyond
  // the production watchdog so this test fails immediately without the preflight refresh.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_250)

  const directory = mkdtempSync(path.join(tmpdir(), "orchestra-acl-timeout-"))
  try {
    expect(protectPrivatePath(directory, "directory").protected).toBe(true)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}, 30_000)
