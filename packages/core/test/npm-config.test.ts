import path from "path"
import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { NpmConfig } from "@orchestra/core/npm-config"
import { tmpdir } from "./fixture/tmpdir"

test("npm workspace discovery resolves the Core glob release", async () => {
  const direct = await Bun.file(Bun.resolveSync("glob/package.json", import.meta.dir)).json()
  for (const entry of ["@npmcli/arborist", "@npmcli/config"]) {
    const owner = path.dirname(Bun.resolveSync(entry, import.meta.dir))
    const workspaces = path.dirname(Bun.resolveSync("@npmcli/map-workspaces", owner))
    const nested = await Bun.file(Bun.resolveSync("glob/package.json", workspaces)).json()
    expect(nested).toMatchObject({ name: "glob", version: direct.version })
  }
})

describe("NpmConfig.load", () => {
  test("reads registry from project .npmrc", async () => {
    await using tmp = await tmpdir()
    await Bun.write(path.join(tmp.path, ".npmrc"), "registry=https://registry.example.test/\n")

    const config = await Effect.runPromise(NpmConfig.load(tmp.path))

    expect(config.registry).toBe("https://registry.example.test/")
  })

  test("reads scoped registries from project .npmrc", async () => {
    await using tmp = await tmpdir()
    await Bun.write(path.join(tmp.path, ".npmrc"), "@acme:registry=https://npm.acme.test/\n")

    const config = await Effect.runPromise(NpmConfig.load(tmp.path))

    expect(config["@acme:registry"]).toBe("https://npm.acme.test/")
  })

  test("flattens boolean and list options", async () => {
    await using tmp = await tmpdir()
    await Bun.write(path.join(tmp.path, ".npmrc"), "ignore-scripts=true\nomit[]=dev\nomit[]=optional\n")

    const config = await Effect.runPromise(NpmConfig.load(tmp.path))

    expect(config.ignoreScripts).toBe(true)
    expect(config.omit).toEqual(["dev", "optional"])
  })
})

describe("NpmConfig.registry", () => {
  test("normalizes configured registry without trailing slash", async () => {
    await using tmp = await tmpdir()
    await Bun.write(path.join(tmp.path, ".npmrc"), "registry=https://registry.example.test/\n")

    expect(await Effect.runPromise(NpmConfig.registry(tmp.path))).toBe("https://registry.example.test")
  })

  test("leaves configured registry without trailing slash unchanged", async () => {
    await using tmp = await tmpdir()
    await Bun.write(path.join(tmp.path, ".npmrc"), "registry=https://registry.example.test\n")

    expect(await Effect.runPromise(NpmConfig.registry(tmp.path))).toBe("https://registry.example.test")
  })
})
