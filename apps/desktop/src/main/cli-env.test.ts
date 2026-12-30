import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { mockElectron } from "./electron-mock.fixture"

mockElectron()

const { cliEnv } = await import("./cli-env")

const keys = ["ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER", "HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR", "HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR"] as const
const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
let directory: string | undefined

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "orchestra-cli-env-"))
  const addon = join(directory, "hugr_fabric.node")
  const supervisor = join(directory, `hugr-fabric-supervisor${process.platform === "win32" ? ".exe" : ""}`)
  process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER = "1"
  delete process.env.HUGR_OMNI_ADDON
  delete process.env.HUGR_OMNI_SUPERVISOR
  process.env.HUGR_FABRIC_ADDON = addon
  process.env.HUGR_FABRIC_SUPERVISOR = supervisor
  await Promise.all([writeFile(addon, ""), writeFile(supervisor, "")])
})

afterEach(async () => {
  for (const key of keys) {
    const value = saved[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  if (directory) await rm(directory, { recursive: true, force: true })
})

test("the owned CLI child gets the desktop's resolved omni pair", () => {
  const env = cliEnv({ PATH: "/bin", XDG_STATE_HOME: "/stale" }, "/state")
  expect(env.HUGR_FABRIC_ADDON).toBe(process.env.HUGR_FABRIC_ADDON)
  expect(env.HUGR_FABRIC_SUPERVISOR).toBe(process.env.HUGR_FABRIC_SUPERVISOR)
  expect(env.XDG_STATE_HOME).toBe("/state")
  expect(env.PATH).toBe("/bin")
})

test("an absent state home removes the inherited XDG_STATE_HOME", () => {
  const env = cliEnv({ XDG_STATE_HOME: "/stale" }, undefined)
  expect(env.XDG_STATE_HOME).toBeUndefined()
  expect(env.HUGR_FABRIC_ADDON).toBe(process.env.HUGR_FABRIC_ADDON)
  expect(env.HUGR_FABRIC_SUPERVISOR).toBe(process.env.HUGR_FABRIC_SUPERVISOR)
})

test("legacy override names still resolve the new matching pair for the owned CLI", () => {
  const addon = process.env.HUGR_FABRIC_ADDON!
  const supervisor = process.env.HUGR_FABRIC_SUPERVISOR!
  delete process.env.HUGR_FABRIC_ADDON
  delete process.env.HUGR_FABRIC_SUPERVISOR
  process.env.HUGR_OMNI_ADDON = addon
  process.env.HUGR_OMNI_SUPERVISOR = supervisor
  const env = cliEnv({
    PATH: "/bin", HUGR_OMNI_ADDON: "/stale/legacy-addon", HUGR_OMNI_SUPERVISOR: "/stale/legacy-supervisor",
    HUGR_FABRIC_STATE_DIR: "/private", hUgR_oMnI_Private: "/legacy-private",
  }, undefined)
  expect(env.HUGR_FABRIC_ADDON).toBe(addon)
  expect(env.HUGR_FABRIC_SUPERVISOR).toBe(supervisor)
  expect(env.HUGR_OMNI_ADDON).toBe(addon)
  expect(env.HUGR_OMNI_SUPERVISOR).toBe(supervisor)
  expect(Object.keys(env).filter((key) => /^HUGR_(FABRIC|OMNI)_/i.test(key)).sort()).toEqual([
    "HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR", "HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR",
  ])
})
