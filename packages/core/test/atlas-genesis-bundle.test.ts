import { expect, test } from "bun:test"
import { mkdir, readFile, realpath, readdir, rm, stat, symlink, writeFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { Effect } from "effect"
import { installGenesisBundle } from "../src/atlas-genesis-bundle"
import { resolveAtlasGenesisConfiguration, type GenesisConfiguration } from "../src/atlas-genesis"
import { tmpdir } from "./fixture/tmpdir"
import { verifyGenesisReaderDigest } from "../src/atlas-genesis-reader"

const scopes = ["orchestra.s1", "orchestra.interfaces", "orchestra.s3.agents", "atlas-continuity-rag-genesis", "s5-isolated-20261129"]
const schema = "orchestra-atlas-genesis-registry/v1" as const
type Registry = { schema: typeof schema; projects: GenesisConfiguration[] }
const decode = async (raw: unknown) => {
  const registry = raw as Registry
  if (registry.schema !== schema || !Array.isArray(registry.projects)) throw new Error("invalid registry")
  return registry
}

async function fixture(root: string, digit = "1") {
  const bundle = join(root, "bundle-" + digit)
  const project = join(root, "project")
  const userData = join(root, "desktop")
  const executable = join(root, "orchestra-genesis")
  await Promise.all([mkdir(project, { recursive: true }), mkdir(userData, { recursive: true }), mkdir(join(bundle, "carrier"), { recursive: true })])
  await writeFile(executable, "reader fixture, never executed")
  for (const scope of scopes) {
    const store = join(bundle, "stores", scope)
    await mkdir(store, { recursive: true })
    await writeFile(join(store, "body"), scope)
  }
  await writeFile(join(bundle, "bundle.json"), JSON.stringify({
    schema: "orchestra-atlas-genesis-bundle/v1",
    generation: digit.repeat(64),
    mounts: scopes.map((scope) => ({ scope, manifest: "a".repeat(64), candidate: "b".repeat(64) })),
  }))
  return { bundle, project, userData, executable }
}

test("installs a private copy and registers only its selected project after verification", async () => {
  await using temporary = await tmpdir()
  const root = await realpath(temporary.path)
  const input = await fixture(root)
  const unrelated = join(root, "unrelated")
  await mkdir(unrelated)
  const registry = join(input.userData, "atlas-genesis", "registry.json")
  const result = await installGenesisBundle(input, async (configuration) => {
    expect(await Effect.runPromise(resolveAtlasGenesisConfiguration(input.project, registry))).toBeUndefined()
    const request = JSON.parse(await readFile(configuration.request, "utf8"))
    expect(request.mounts).toHaveLength(5)
    for (const mount of request.mounts) {
      expect(mount.root.startsWith(input.userData)).toBe(true)
      expect(await readFile(join(mount.root, "body"), "utf8")).toBe(mount.scope)
    }
    expect(configuration.executable).toBe(input.executable)
  }, decode)
  expect(result.registry).toBe(registry)
  expect((await Effect.runPromise(resolveAtlasGenesisConfiguration(input.project, registry)))?.generation).toBe("1".repeat(64))
  expect(await Effect.runPromise(resolveAtlasGenesisConfiguration(unrelated, registry))).toBeUndefined()
})

test("failed verification retains previous registry and removes the failed private copy", async () => {
  await using temporary = await tmpdir()
  const root = await realpath(temporary.path)
  const first = await fixture(root)
  const second = await fixture(root, "2")
  const { registry } = await installGenesisBundle(first, async () => {}, decode)
  const before = await readFile(registry, "utf8")
  await expect(installGenesisBundle(second, async () => { throw new Error("native reader refused") }, decode)).rejects.toThrow("native reader refused")
  expect(await readFile(registry, "utf8")).toBe(before)
  expect(await readdir(join(first.userData, "atlas-genesis", "bundles"))).toHaveLength(1)
  await installGenesisBundle(second, async () => {}, decode)
  expect((await Effect.runPromise(resolveAtlasGenesisConfiguration(first.project, registry)))?.generation).toBe("2".repeat(64))
  expect(await readdir(join(first.userData, "atlas-genesis", "bundles"))).toHaveLength(2)
})

test("refuses a symlink in a store without publishing a registry", async () => {
  await using temporary = await tmpdir()
  const input = await fixture(await realpath(temporary.path))
  if (process.platform === "win32") return
  await symlink(input.executable, join(input.bundle, "stores", scopes[0]!, "link"))
  await expect(installGenesisBundle(input, async () => { throw new Error("must not verify") }, decode)).rejects.toThrow("Unconfined Genesis bundle entry")
  expect(await Effect.runPromise(resolveAtlasGenesisConfiguration(input.project, join(input.userData, "atlas-genesis", "registry.json")))).toBeUndefined()
})

test("a corrupt registry is unavailable rather than not-configured", async () => {
  await using temporary = await tmpdir()
  const root = await realpath(temporary.path)
  const input = await fixture(root)
  const registry = join(root, "invalid.json")
  await writeFile(registry, "{")
  await expect(Effect.runPromise(resolveAtlasGenesisConfiguration(input.project, registry))).rejects.toMatchObject({ message: "Invalid Genesis reader configuration" })
})

test("Desktop-origin bundle retains the verified reader independently of its CLI cache", async () => {
  await using temporary = await tmpdir()
  const root = await realpath(temporary.path)
  const input = await fixture(root)
  const executableSha256 = createHash("sha256").update(await readFile(input.executable)).digest("hex")
  const { registry } = await installGenesisBundle({ ...input, executableSha256 }, async (configuration) => {
    expect(configuration.executable).not.toBe(input.executable)
    expect(configuration.executable.startsWith(join(input.userData, "atlas-genesis", "bundles"))).toBe(true)
    expect(configuration.executableSha256).toBe(executableSha256)
    await verifyGenesisReaderDigest(configuration.executable, executableSha256)
  }, decode)
  const configuration = (await Effect.runPromise(resolveAtlasGenesisConfiguration(input.project, registry)))!
  await rm(input.executable)
  await verifyGenesisReaderDigest(configuration.executable, executableSha256)
  if (process.platform !== "win32") expect((await stat(configuration.executable)).mode & 0o777).toBe(0o700)
  const before = await readFile(registry, "utf8")
  const second = await fixture(root, "2")
  await expect(installGenesisBundle({ ...second, executableSha256: "f".repeat(64) }, async () => {
    throw new Error("must not call reader")
  }, decode)).rejects.toThrow("digest mismatch")
  expect(await readFile(registry, "utf8")).toBe(before)
  await writeFile(configuration.executable, "tampered")
  await expect(verifyGenesisReaderDigest(configuration.executable, executableSha256)).rejects.toThrow("digest mismatch")
}, 10_000)
