import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { NativeConfiguration } from "../src/native-configuration"

const inspect = (options: NativeConfiguration.Options) => Effect.runPromise(NativeConfiguration.check(options))
const disabled = { fixture: { enabled: false, SessionStart: [{ type: "command", command: "fixture-command-not-executed" }] } }
const enabled = { fixture: { SessionStart: [{ type: "command", command: "fixture-command-not-executed" }] } }

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "orchestra-native-configuration-"))
  const options = {
    home: path.join(root, "home"),
    workspace: path.join(root, "native-workspace"),
    additionalDirectories: [path.join(root, "profile")],
  }
  await Promise.all([options.home, options.workspace, ...options.additionalDirectories].map((directory) => mkdir(directory)))
  return {
    root, options,
    global: path.join(options.home, ".gemini", "config"),
    workspace: path.join(options.workspace, ".agents"),
    profile: path.join(options.additionalDirectories[0]!, ".agents"),
    async json(file: string, content: unknown) {
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(content))
    },
    async [Symbol.asyncDispose]() { await rm(root, { recursive: true, force: true }) },
  }
}

test("native configuration admits owned empty workspaces without changing native HOME", async () => {
  await using f = await fixture()
  const captured = { ...f.options, additionalDirectories: [...f.options.additionalDirectories] }
  expect(await inspect(f.options)).toEqual({ status: "ready" })
  expect(f.options).toEqual(captured)
})

test("native configuration admits explicit disabled hooks and owned agent files without writes", async () => {
  await using f = await fixture()
  const files = [f.global, f.workspace, f.profile].map((directory) => path.join(directory, "hooks.json"))
  for (const file of files) await f.json(file, disabled)
  await mkdir(path.join(f.profile, "agents"))
  await writeFile(path.join(f.profile, "agents", "orchestra-fixture.md"),
    "---\nname: orchestra-fixture\ndescription: Owned fixture\nmainAgent: true\nsubagent: false\ntools: []\n---\nOwned instructions.\n")
  const before = await Promise.all(files.map((file) => readFile(file, "utf8")))
  expect(await inspect(f.options)).toEqual({ status: "ready" })
  expect(await Promise.all(files.map((file) => readFile(file, "utf8")))).toEqual(before)
})

test.each(["global", "workspace", "profile"] as const)("native configuration refuses enabled %s hooks before invocation", async (scope) => {
  await using f = await fixture()
  await f.json(path.join(f[scope], "hooks.json"), enabled)
  const result = await inspect(f.options)
  expect(result.status).toBe("unavailable")
  if (result.status === "unavailable") expect(result.reason).toBe("native-hooks-configured")
})

test.each([".agent", "_agents", "_agent"])("native configuration includes documented workspace alias %s", async (alias) => {
  await using f = await fixture()
  await f.json(path.join(f.options.workspace, alias, "hooks.json"), enabled)
  const result = await inspect(f.options)
  expect(result.status).toBe("unavailable")
  if (result.status === "unavailable") expect(result.reason).toBe("native-hooks-configured")
})

test("native configuration rechecks source changes on every handoff", async () => {
  await using f = await fixture()
  const file = path.join(f.global, "hooks.json")
  const check = NativeConfiguration.check(f.options)
  expect(await Effect.runPromise(check)).toEqual({ status: "ready" })
  await f.json(file, enabled)
  expect(await Effect.runPromise(check)).toMatchObject({ status: "unavailable", reason: "native-hooks-configured" })
  await f.json(file, disabled)
  expect(await Effect.runPromise(check)).toEqual({ status: "ready" })
})

test("native configuration admits empty hook groups and empty plugin discovery", async () => {
  await using f = await fixture()
  await f.json(path.join(f.global, "hooks.json"), { empty: { PreInvocation: [], Stop: [] } })
  await mkdir(path.join(f.global, "plugins"))
  await f.json(path.join(f.global, "plugins.json"), { entries: [], inherits: [], exclude: ["unused-plugin"] })
  expect(await inspect(f.options)).toEqual({ status: "ready" })
})

test.each(["global", "workspace", "profile"] as const)("native configuration refuses installed %s plugins without resolving their contents", async (scope) => {
  await using f = await fixture()
  await f.json(path.join(f[scope], "plugins", "fixture", "plugin.json"), { name: "fixture", disabled: true })
  expect(await inspect(f.options)).toMatchObject({ status: "unavailable", reason: "native-discovery-unsupported" })
})

test.each(["entries", "inherits"] as const)("native configuration refuses indirect plugin %s without following the target", async (field) => {
  await using f = await fixture()
  await f.json(path.join(f.global, "plugins.json"), { [field]: [{ path: path.join(f.root, "unused-plugin-source") }] })
  expect(await inspect(f.options)).toMatchObject({ status: "unavailable", reason: "native-discovery-unsupported" })
})

test("native configuration refuses repository inheritance instead of scanning the canonical project", async () => {
  await using f = await fixture()
  const repository = path.join(f.root, "repository")
  const workspace = path.join(repository, "owned-native-workspace")
  await mkdir(path.join(repository, ".git"), { recursive: true })
  await mkdir(workspace)
  expect(await inspect({ ...f.options, workspace })).toMatchObject({
    status: "unavailable", reason: "native-discovery-unsupported",
  })
})

test("native configuration does not load parent customizations outside a repository", async () => {
  await using f = await fixture()
  await f.json(path.join(f.root, ".agents", "hooks.json"), enabled)
  expect(await inspect(f.options)).toEqual({ status: "ready" })
})

test("native configuration checks additional-directory repository ancestry too", async () => {
  await using f = await fixture()
  const repository = path.join(f.root, "worktree")
  const profile = path.join(repository, "owned-profile")
  await mkdir(profile, { recursive: true })
  await writeFile(path.join(repository, ".git"), "gitdir: unused-metadata\n")
  expect(await inspect({ ...f.options, additionalDirectories: [profile] })).toMatchObject({
    status: "unavailable", reason: "native-discovery-unsupported",
  })
})

test.skipIf(process.platform === "win32")("native configuration refuses linked customization roots", async () => {
  await using f = await fixture()
  const external = path.join(f.root, "linked-customizations")
  await mkdir(external)
  await symlink(external, f.workspace, "dir")
  expect(await inspect(f.options)).toMatchObject({ status: "unavailable", reason: "native-discovery-unsupported" })
})

test.each([
  ["malformed", "{"],
  ["non-object", "[]"],
  ["invalid-enabled", JSON.stringify({ fixture: { enabled: "false", SessionStart: [] } })],
  ["unknown-event", JSON.stringify({ fixture: { FutureEvent: [] } })],
  ["oversized", " ".repeat(65 * 1024) + "{}"],
] as const)("native configuration refuses %s configuration without guessing", async (_name, content) => {
  await using f = await fixture()
  const file = path.join(f.global, "hooks.json")
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
  expect(await inspect(f.options)).toMatchObject({ status: "unavailable", reason: "native-configuration-unavailable" })
})

test("native configuration refuses invalid UTF-8 rather than changing its interpretation", async () => {
  await using f = await fixture()
  const file = path.join(f.global, "hooks.json")
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x7b, 0x7d, 0x7d]))
  expect(await inspect(f.options)).toMatchObject({ status: "unavailable", reason: "native-configuration-unavailable" })
})

test("native configuration requires explicit existing owned native paths", async () => {
  await using f = await fixture()
  expect(await inspect({ ...f.options, home: "relative-home" })).toMatchObject({ status: "unavailable" })
  expect(await inspect({ ...f.options, workspace: path.join(f.root, "missing") })).toMatchObject({ status: "unavailable" })
})
