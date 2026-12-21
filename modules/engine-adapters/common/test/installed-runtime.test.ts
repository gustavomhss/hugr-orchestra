import { expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { InstalledRuntime } from "../src/installed-runtime"

const it = test.skipIf(process.platform !== "linux")

async function withDirectory(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(tmpdir(), "orchestra-installed-runtime-"))
  try { await run(directory) }
  finally { await rm(directory, { recursive: true, force: true }) }
}

it("resolves a real executable from absolute owner PATH entries without consulting relative entries", async () => {
  await withDirectory(async (directory) => {
    const relative = path.join(directory, "relative")
    const invalid = path.join(directory, "invalid")
    const installed = path.join(directory, "installed")
    await Promise.all([relative, invalid, installed].map((item) => mkdir(item)))
    await writeFile(path.join(relative, "fixture-runtime"), "#!/bin/sh\nexit 0\n", { mode: 0o700 })
    await writeFile(path.join(invalid, "fixture-runtime"), "not executable", { mode: 0o600 })
    await symlink(process.execPath, path.join(installed, "fixture-runtime"))
    const environment = { PATH: ["", path.relative(process.cwd(), relative), ".", invalid, installed].join(path.delimiter) }
    expect(await Effect.runPromise(InstalledRuntime.resolve({ name: "fixture-runtime", environment }))).toEqual({
      status: "installed", executable: await realpath(process.execPath), env: environment,
    })
    expect(await Effect.runPromise(InstalledRuntime.resolve({
      name: "fixture-runtime", environment: { PATH: ["", path.relative(process.cwd(), relative), "."].join(path.delimiter) },
    }))).toEqual({ status: "unavailable", reason: "not-installed" })
  })
})

it("accepts an explicit executable wrapper without PATH discovery", async () => {
  await withDirectory(async (directory) => {
    const wrapper = path.join(directory, "native resource wrapper")
    await writeFile(wrapper, "#!/bin/sh\nexit 0\n", { mode: 0o700 })
    const alias = path.join(directory, "wrapper-link")
    await symlink(wrapper, alias)
    expect(await Effect.runPromise(InstalledRuntime.resolve({
      name: "fixture-runtime", executable: alias, environment: {},
    }))).toEqual({ status: "installed", executable: await realpath(wrapper), env: {} })
  })
})

it("distinguishes missing discovery from invalid executable overrides and unusable files", async () => {
  await withDirectory(async (directory) => {
    const executable = path.join(directory, "fixture-runtime")
    await symlink(process.execPath, executable)
    const environment = { PATH: directory }
    expect(await Effect.runPromise(InstalledRuntime.resolve({
      name: "missing-runtime", environment,
    }))).toEqual({ status: "unavailable", reason: "not-installed" })
    for (const override of ["fixture-runtime", path.join(directory, "missing-runtime"), directory]) {
      expect(await Effect.runPromise(InstalledRuntime.resolve({
        name: "fixture-runtime", executable: override, environment,
      }))).toEqual({ status: "unavailable", reason: "invalid-executable" })
    }
    expect(await Effect.runPromise(InstalledRuntime.resolve({
      name: "../fixture-runtime", environment,
    }))).toEqual({ status: "unavailable", reason: "invalid-executable" })
    const unavailable = path.join(directory, "non-executable")
    await writeFile(unavailable, "not executable")
    await chmod(unavailable, 0o600)
    expect(await Effect.runPromise(InstalledRuntime.resolve({
      name: "non-executable", environment,
    }))).toEqual({ status: "unavailable", reason: "invalid-executable" })
    expect(await Effect.runPromise(InstalledRuntime.resolve({
      name: "fixture-runtime", executable: unavailable, environment,
    }))).toEqual({ status: "unavailable", reason: "invalid-executable" })
  })
})

it("snapshots invocation and freezes the explicit environment while preserving native-owned authentication values", async () => {
  await withDirectory(async (directory) => {
    const executable = path.join(directory, "fixture-runtime")
    await symlink(process.execPath, executable)
    const environment: Record<string, string | undefined> = {
      PATH: directory, HOME: "/native-owned-home", NATIVE_AUTH: "fixture-native-owned-value", EMPTY: "", UNSET: undefined,
    }
    const options = { name: "fixture-runtime", executable, environment }
    const resolving = InstalledRuntime.resolve(options)
    options.name = "../changed"
    options.executable = path.join(directory, "missing")
    environment.PATH = "."
    environment.NATIVE_AUTH = "changed"
    const result = await Effect.runPromise(resolving)
    expect(result.status).toBe("installed")
    if (result.status !== "installed") throw new Error("The owned executable was not resolved")
    expect(result.executable).toBe(await realpath(process.execPath))
    expect(result.env).toEqual({
      PATH: directory, HOME: "/native-owned-home", NATIVE_AUTH: "fixture-native-owned-value", EMPTY: "",
    })
    expect(Object.isFrozen(result.env)).toBe(true)
    expect(Reflect.set(result.env, "NATIVE_AUTH", "rewritten")).toBe(false)
    expect(result.env.NATIVE_AUTH).toBe("fixture-native-owned-value")
  })
})
