import { describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { existingAppState, hasExistingAppState } from "./install-state"

const file = (name: string) => ({ name, isDirectory: () => false })
const directory = (name: string) => ({ name, isDirectory: () => true })

describe("hasExistingAppState", () => {
  test("ignores files Electron may create on a fresh install", () => {
    expect(hasExistingAppState([])).toBe(false)
    expect(hasExistingAppState([file("Local State"), directory("Crashpad")])).toBe(false)
  })

  test("recognizes state written by an earlier Orchestra launch", () => {
    expect(hasExistingAppState([file("orchestra.settings")])).toBe(true)
    expect(hasExistingAppState([file("orchestra.global.dat")])).toBe(true)
    expect(hasExistingAppState([file("window-state-abc.json")])).toBe(true)
    expect(hasExistingAppState([directory("orchestra")])).toBe(true)
  })
})

test("a lazy settings store cannot change the captured first-launch decision", async () => {
  const directory = await mkdtemp(join(tmpdir(), "desktop-onboarding-"))
  try {
    const previousInstall = existingAppState(directory)
    await writeFile(join(directory, "orchestra.settings"), "{}")
    expect(previousInstall).toBe(false)
    expect(existingAppState(directory)).toBe(true)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
