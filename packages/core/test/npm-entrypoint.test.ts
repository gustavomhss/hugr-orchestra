import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Global } from "@orchestra/core/global"
import { Npm } from "@orchestra/core/npm"
import { tmpdir } from "./fixture/tmpdir"

const name = "@fixture/pinned-indexer"
const version = "1.2.3"
const spec = `${name}@${version}`
const shim = '#!/bin/sh\nbasedir=$(dirname "$0")\nexec node "$basedir/../@fixture/pinned-indexer/dist/cli.js" "$@"\n'

async function fixture(directory: string, bin: unknown = { "pinned-indexer": "dist/cli.js", other: "dist/other.js" }) {
  const cache = path.join(directory, "cache")
  const modules = path.join(cache, "packages", Npm.sanitize(spec), "node_modules")
  const root = path.join(modules, name)
  await fs.mkdir(path.join(root, "dist"), { recursive: true })
  await fs.mkdir(path.join(modules, ".bin"), { recursive: true })
  await fs.writeFile(path.join(root, "package.json"), JSON.stringify({ name, version, main: "library.js", bin }))
  await fs.writeFile(path.join(root, "library.js"), "export const library = true\n")
  await fs.writeFile(path.join(root, "dist", "cli.js"), "console.log('declared CLI')\n")
  await fs.writeFile(path.join(root, "dist", "other.js"), "console.log('other CLI')\n")
  await fs.writeFile(path.join(modules, ".bin", "pinned-indexer"), shim)
  await fs.writeFile(path.join(modules, ".bin", "other"), shim)
  const layer = AppNodeBuilder.build(Npm.node, [[Global.node, Global.layerWith({ cache, state: path.join(cache, "state") })]])
  return {
    root,
    wrapper: path.join(modules, ".bin", "pinned-indexer"),
    resolve: (bin: string | undefined, options?: { readonly entrypoint?: boolean }) =>
      Effect.gen(function* () {
        const npm = yield* Npm.Service
        return yield* npm.which(spec, bin, options)
      }).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise),
  }
}

describe("Npm.which explicit package entrypoint", () => {
  test("selects the requested scoped, pinned bin file while the default keeps the shell shim", async () => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path)
    expect(await installed.resolve("pinned-indexer")).toBe(installed.wrapper)
    expect(await fs.readFile(installed.wrapper, "utf8")).toBe(shim)
    expect(await installed.resolve("pinned-indexer", { entrypoint: true }))
      .toBe(await fs.realpath(path.join(installed.root, "dist", "cli.js")))
    expect(await installed.resolve("other", { entrypoint: true }))
      .toBe(await fs.realpath(path.join(installed.root, "dist", "other.js")))
    expect(await fs.readFile(installed.wrapper, "utf8")).toBe(shim)
  })

  test("requires an explicit command for entrypoint selection", async () => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path)
    expect(await installed.resolve(undefined, { entrypoint: true })).toBeUndefined()
  })

  test("accepts a string bin only under the package's unscoped command name", async () => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path, "dist/cli.js")
    expect(await installed.resolve("pinned-indexer", { entrypoint: true }))
      .toBe(await fs.realpath(path.join(installed.root, "dist", "cli.js")))
    expect(await installed.resolve("other", { entrypoint: true })).toBeUndefined()
  })

  test.each([
    ["undeclared command", { other: "dist/other.js" }],
    ["missing target", { "pinned-indexer": "dist/missing.js" }],
    ["directory target", { "pinned-indexer": "dist" }],
    ["malformed declaration", { "pinned-indexer": 123 }],
  ])("refuses %s without falling back to another bin or the package main", async (_, bin) => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path, bin)
    expect(await installed.resolve("pinned-indexer", { entrypoint: true })).toBeUndefined()
    expect(await installed.resolve("pinned-indexer")).toBe(installed.wrapper)
  })

  test.each(["name", "version"])("refuses a manifest whose %s differs from the requested package", async (field) => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path)
    await fs.writeFile(path.join(installed.root, "package.json"), JSON.stringify({
      name, version, bin: { "pinned-indexer": "dist/cli.js" }, [field]: "different",
    }))
    expect(await installed.resolve("pinned-indexer", { entrypoint: true })).toBeUndefined()
  })

  test.each(["relative", "absolute"])("refuses a %s escape even when the file exists", async (kind) => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path)
    const outside = path.join(path.dirname(installed.root), "pinned-indexer-other", "cli.js")
    await fs.mkdir(path.dirname(outside), { recursive: true })
    await fs.writeFile(outside, "console.log('outside package')\n")
    await fs.writeFile(path.join(installed.root, "package.json"), JSON.stringify({
      name, version, bin: { "pinned-indexer": kind === "absolute" ? outside : path.relative(installed.root, outside) },
    }))
    expect(await installed.resolve("pinned-indexer", { entrypoint: true })).toBeUndefined()
  })

  test("refuses a directory link that escapes the package after realpath", async () => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path, { "pinned-indexer": "linked/cli.js" })
    const outside = path.join(tmp.path, "outside")
    await fs.mkdir(outside)
    await fs.writeFile(path.join(outside, "cli.js"), "console.log('outside package')\n")
    await fs.symlink(outside, path.join(installed.root, "linked"), "junction")
    expect(await installed.resolve("pinned-indexer", { entrypoint: true })).toBeUndefined()
  })

  test("returns a real file for a directory link that stays inside the package", async () => {
    await using tmp = await tmpdir()
    const installed = await fixture(tmp.path, { "pinned-indexer": "linked/cli.js" })
    await fs.symlink(path.join(installed.root, "dist"), path.join(installed.root, "linked"), "junction")
    expect(await installed.resolve("pinned-indexer", { entrypoint: true }))
      .toBe(await fs.realpath(path.join(installed.root, "dist", "cli.js")))
  })
})
