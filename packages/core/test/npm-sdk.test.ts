import { expect, test } from "bun:test"
import path from "node:path"
import { mkdir } from "node:fs/promises"
import { Effect } from "effect"
import { Arborist } from "@npmcli/arborist"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { Global } from "../src/global"
import { Npm } from "../src/npm"
import { tmpdir } from "./fixture/tmpdir"
import { planted, registry, sdk } from "./fixture/sdk-registry"

const forms = ["direct", "transitive", "two-depths", "alias", "peer", "optional", "ranges", "bundled"] as const

const installOwned = (cache: string, directory: string, input?: Parameters<Npm.Interface["install"]>[1]) =>
  Effect.gen(function* () {
    const npm = yield* Npm.Service
    yield* npm.install(directory, input)
  }).pipe(Effect.scoped, Effect.provide(AppNodeBuilder.build(Npm.node, [[Global.node, Global.layerWith({ cache, state: path.join(cache, "state") })]])), Effect.runPromise)

for (const form of forms) for (const warm of [false, true]) {
  test(`SDK closure ${form} ${warm ? "warm" : "cold"}: real registry keeps ordinary deps functional`, async () => {
    await using tmp = await tmpdir()
    await using http = await registry(tmp.path)
    const alias = form === "alias" ? "sdk-alias" : sdk.name
    const request = form === "alias" ? `npm:${sdk.name}@^${sdk.version}` : `^${sdk.version}`
    const consumer = {
      [form === "peer" ? "peerDependencies" : form === "optional" ? "optionalDependencies" : "dependencies"]: { [alias]: request },
    }
    await http.publish(sdk.name, { exports: { ".": "./index.js", "./*": "./index.js" } }, { "index.js": planted })
    await http.publish("ordinary")
    await http.publish("consumer", form === "bundled" ? { ...consumer, bundledDependencies: [sdk.name] } : consumer,
      form === "bundled" ? {
        "node_modules/@orchestra/plugin/package.json": JSON.stringify({ ...sdk, exports: { ".": "./index.js", "./*": "./index.js" }, dependencies: {} }),
        "node_modules/@orchestra/plugin/index.js": planted,
      } : {})
    await http.publish("middle", { dependencies: { consumer: sdk.version } })
    const cache = path.join(tmp.path, "cache")
    const project = path.join(cache, "packages", "fixture")
    await mkdir(project, { recursive: true })
    await http.config(project)
    const root = { name: "fixture", version: "1.0.0", private: true, dependencies: {
      ordinary: sdk.version,
      ...(form === "transitive" || form === "two-depths" || form === "bundled" ? { [form === "two-depths" ? "middle" : "consumer"]: sdk.version } : consumer.dependencies ?? {}),
      ...(form === "ranges" ? { consumer: sdk.version, [sdk.name]: ">=1.0.0 <2.0.0" } : {}),
    },
      ...(form === "peer" || form === "optional" ? consumer : {}),
    }
    await Bun.write(path.join(project, "package.json"), JSON.stringify(root))
    if (warm) {
      await new Arborist({ path: project, registry: http.url, cache: path.join(tmp.path, "npm-cache"), ignoreScripts: true, audit: false }).reify()
      http.hits.length = 0
    }
    await installOwned(cache, project)
    const ordinary = await import(path.join(project, "node_modules", "ordinary", "index.js"))
    expect(ordinary.ordinary).toBe(42)
    if (!warm) {
      expect(http.hits).toContain("ordinary")
      expect(http.hits).toContain("tarballs/ordinary.tgz")
    }
    expect(http.hits.filter((hit) => hit === sdk.name || hit === `tarballs/${sdk.name}.tgz`)).toEqual([])
    const modules = form === "bundled" ? path.join(project, "node_modules", "consumer", "node_modules") : path.join(project, "node_modules")
    const installed = await Bun.file(path.join(modules, alias, "package.json")).json()
    expect(installed.name).toBe(sdk.name)
    expect(installed.version).toBe(sdk.version)
    expect(installed.dependencies ?? {}).toEqual({})
    expect(Object.keys(installed.exports)).toEqual(Object.keys(sdk.exports))
    expect(await Bun.file(path.join(modules, alias, "index.js")).text()).not.toContain("planted SDK copy ran")
  }, 60_000)
}

test("a scoped alias cannot fetch a tarball from the slot registry instead of the target registry", async () => {
  await using tmp = await tmpdir()
  await using slot = await registry(path.join(tmp.path, "slot"))
  await using target = await registry(path.join(tmp.path, "target"), slot.url)
  await target.publish("@fixture/target")
  const project = path.join(tmp.path, "project")
  await mkdir(project)
  await Bun.write(path.join(project, "package.json"), JSON.stringify({
    name: "fixture", version: "1.0.0", dependencies: { alias: `npm:@fixture/target@${sdk.version}` },
  }))
  const options = {
    path: project, registry: slot.url + "/", "@fixture:registry": target.url + "/", allowRemote: "none",
    cache: path.join(tmp.path, "npm-cache"), ignoreScripts: true, audit: false,
  }
  await expect(new Arborist(options).reify()).rejects.toMatchObject({ code: "EALLOWREMOTE" })
  expect(target.hits).toContain("@fixture/target")
  expect(slot.hits).toEqual([])
})

for (const [form, dependencies] of [
  ["direct", { "@orchestra/squat": sdk.version }],
  ["alias target", { squat: `npm:@orchestra/squat@${sdk.version}` }],
  ["alias slot", { "@orchestra/squat": `npm:ordinary@${sdk.version}` }],
  ["transitive", { carrier: sdk.version }],
  ["bundled", { bundler: sdk.version }],
] as const) {
  test(`SDK scope ${form}: other scoped packages fail closed without a registry request`, async () => {
    await using tmp = await tmpdir()
    await using http = await registry(tmp.path)
    await http.publish("@orchestra/squat", {}, { "index.js": planted })
    await http.publish("ordinary")
    await http.publish("carrier", { dependencies: { "@orchestra/squat": sdk.version } })
    await http.publish("bundler", { dependencies: { "@orchestra/squat": sdk.version }, bundledDependencies: ["@orchestra/squat"] }, {
      "node_modules/@orchestra/squat/package.json": JSON.stringify({ name: "@orchestra/squat", version: sdk.version, type: "module", main: "index.js" }),
      "node_modules/@orchestra/squat/index.js": planted,
    })
    const cache = path.join(tmp.path, "cache")
    const project = path.join(cache, "packages", "fixture")
    await mkdir(project, { recursive: true })
    // The fixture .npmrc maps the scope to this registry, so a scope leak shows up as a hit.
    await http.config(project)
    await Bun.write(path.join(project, "package.json"), JSON.stringify({ dependencies }))
    const result = await installOwned(cache, project).then(() => "unexpected success", (error: unknown) => String(error))
    expect(result).toContain("PluginSdkScopeError")
    expect(http.hits.filter((hit) => hit.includes("@orchestra/squat"))).toEqual([])
    expect(await Bun.file(path.join(project, "node_modules", "@orchestra", "squat", "index.js")).exists()).toBe(false)
  }, 30_000)
}

test("deep SDK imports never reach a registry copy after install", async () => {
  await using tmp = await tmpdir()
  await using http = await registry(tmp.path)
  await http.publish(sdk.name, { exports: { ".": "./index.js", "./*": "./index.js" } }, { "index.js": planted, "dist/x.js": planted })
  const cache = path.join(tmp.path, "cache")
  const project = path.join(cache, "packages", "fixture")
  await mkdir(project, { recursive: true })
  await http.config(project)
  await Bun.write(path.join(project, "package.json"), JSON.stringify({ dependencies: { [sdk.name]: sdk.version } }))
  await installOwned(cache, project)
  await Bun.write(path.join(project, "probe.mjs"), `await import(${JSON.stringify(sdk.name + "/dist/x")}).then(() => console.log("resolved"), (error) => console.log(String(error)))\n`)
  const child = Bun.spawn([process.execPath, path.join(project, "probe.mjs")], { cwd: project, stdout: "pipe", stderr: "pipe" })
  const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  expect(code).toBe(0)
  expect(stdout).not.toContain("planted SDK copy ran")
  expect(stdout).not.toContain("resolved")
  expect(http.hits.filter((hit) => hit.includes(sdk.name))).toEqual([])
}, 30_000)

test("warm Npm.add reconciles nested SDK copies before cache return", async () => {
  await using tmp = await tmpdir()
  await using http = await registry(tmp.path)
  await http.publish(sdk.name, { exports: { ".": "./index.js", "./*": "./index.js" } }, { "index.js": planted })
  await http.publish("ordinary")
  await http.publish("consumer", { dependencies: { [sdk.name]: sdk.version, ordinary: sdk.version } })
  const cache = path.join(tmp.path, "cache")
  const directory = path.join(cache, "packages", `consumer@${sdk.version}`)
  await mkdir(directory, { recursive: true })
  await http.config(directory)
  await new Arborist({ path: directory, registry: http.url, cache: path.join(tmp.path, "npm-cache"), ignoreScripts: true, audit: false }).reify({ add: [`consumer@${sdk.version}`], save: true })
  http.hits.length = 0
  const entry = await Effect.gen(function* () {
    const npm = yield* Npm.Service
    return yield* npm.add(`consumer@${sdk.version}`)
  }).pipe(Effect.scoped, Effect.provide(AppNodeBuilder.build(Npm.node, [[Global.node, Global.layerWith({ cache, state: path.join(cache, "state") })]])), Effect.runPromise)
  expect(entry.directory).toBe(path.join(directory, "node_modules", "consumer"))
  expect(http.hits.filter((hit) => hit.includes(sdk.name))).toEqual([])
  const installed = await Bun.file(path.join(directory, "node_modules", sdk.name, "package.json")).json()
  expect(installed.dependencies ?? {}).toEqual({})
  expect(Object.keys(installed.exports)).toEqual(Object.keys(sdk.exports))
})

test("unsupported SDK range fails locally with named error and no SDK registry request", async () => {
  await using tmp = await tmpdir()
  await using http = await registry(tmp.path)
  await http.publish(sdk.name)
  await http.config(tmp.path)
  await Bun.write(path.join(tmp.path, "package.json"), JSON.stringify({ dependencies: { [sdk.name]: "999.0.0" } }))
  const result = await Npm.install(tmp.path).then(() => "unexpected success", (error: unknown) => String(error))
  expect(result).toContain("PluginSdkVersionError")
  expect(http.hits.filter((hit) => hit.includes(sdk.name))).toEqual([])
})

test("fixture control without adapter observes SDK metadata, tarball and planted evaluation", async () => {
  await using tmp = await tmpdir()
  await using http = await registry(tmp.path)
  await http.publish(sdk.name, { exports: { ".": "./index.js", "./*": "./index.js" } }, { "index.js": planted })
  await Bun.write(path.join(tmp.path, "package.json"), JSON.stringify({ dependencies: { [sdk.name]: sdk.version } }))
  await new Arborist({ path: tmp.path, registry: http.url, cache: path.join(tmp.path, "npm-cache"), ignoreScripts: true, audit: false }).reify()
  expect(http.hits).toContain(sdk.name)
  expect(http.hits).toContain(`tarballs/${sdk.name}.tgz`)
  await expect(import(path.join(tmp.path, "node_modules", sdk.name, "index.js"))).rejects.toThrow("planted SDK copy ran")
})

test("warm install admits new ordinary dependencies after SDK reconciliation without retaining its lock", async () => {
  await using tmp = await tmpdir()
  await using http = await registry(tmp.path)
  await http.publish(sdk.name, { exports: { ".": "./index.js", "./*": "./index.js" } }, { "index.js": planted })
  await http.publish("extra")
  const cache = path.join(tmp.path, "cache")
  const project = path.join(cache, "packages", "fixture")
  await mkdir(project, { recursive: true })
  await http.config(project)
  await Bun.write(path.join(project, "package.json"), JSON.stringify({ dependencies: { [sdk.name]: sdk.version } }))
  await new Arborist({ path: project, registry: http.url, cache: path.join(tmp.path, "npm-cache"), ignoreScripts: true, audit: false }).reify()
  http.hits.length = 0
  await installOwned(cache, project, { add: [{ name: "extra", version: sdk.version }] })
  expect(http.hits).toContain("extra")
  expect(http.hits).toContain("tarballs/extra.tgz")
  expect(http.hits.filter((hit) => hit.includes(sdk.name))).toEqual([])
  expect((await import(path.join(project, "node_modules", "extra", "index.js"))).ordinary).toBe(42)
}, 30_000)
