import { describe, expect, test } from "bun:test"
import { spawn } from "node:child_process"
import { mkdir, mkdtemp, realpath, rm, symlink, unlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Flag, omniSpawner } from "@orchestra/core/flag/flag"
import { Omni } from "@orchestra/core/omni"
import { Shell } from "@orchestra/core/shell"
import { alive, gone, reap, sweep, tree } from "./fixture/process-tree"

describe("ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER parser", () => {
  test("unset and 1 are on; empty and 0 select legacy rollback; strict is strict", () => {
    expect(omniSpawner(undefined)).toBe("on")
    expect(omniSpawner("")).toBe("off")
    expect(omniSpawner("0")).toBe("off")
    expect(omniSpawner("1")).toBe("on")
    expect(omniSpawner("strict")).toBe("strict")
  })

  test("anything else is off, not truthy()", () => {
    for (const value of ["true", "TRUE", "yes", "on", "Strict", "2", " 1"]) expect(omniSpawner(value)).toBe("off")
  })

  test("the flag reads the variable at access time and ignores ORCHESTRA_EXPERIMENTAL", () => {
    const saved = { omni: process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER, all: process.env.ORCHESTRA_EXPERIMENTAL }
    try {
      delete process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER
      process.env.ORCHESTRA_EXPERIMENTAL = "true"
      expect(Flag.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER).toBe("on")
      process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER = "strict"
      expect(Flag.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER).toBe("strict")
    } finally {
      restore("ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER", saved.omni)
      restore("ORCHESTRA_EXPERIMENTAL", saved.all)
    }
  })
})

describe("Omni counters and the positive control", () => {
  test("count() adds to the snapshot, which is a copy", () => {
    const before = Omni.snapshot()
    Omni.count("spawns")
    Omni.count("spawns")
    Omni.count("delegations")
    const after = Omni.snapshot()
    expect(after).toEqual({ spawns: before.spawns + 2, delegations: before.delegations + 1 })
    after.spawns = -1
    expect(Omni.snapshot().spawns).toBe(before.spawns + 2)
    Omni.count("spawns", -2)
    Omni.count("delegations", -1)
    expect(Omni.snapshot()).toEqual(before)
  })

  test("verdict: off never fails; on needs a spawn; strict needs a spawn and no delegation", () => {
    expect(Omni.verdict("off", { spawns: 0, delegations: 9 })).toBeUndefined()
    expect(Omni.verdict("on", { spawns: 0, delegations: 0 })).toContain("no omni spawn")
    expect(Omni.verdict("on", { spawns: 1, delegations: 5 })).toBeUndefined()
    expect(Omni.verdict("strict", { spawns: 0, delegations: 0 })).toContain("no omni spawn")
    expect(Omni.verdict("strict", { spawns: 3, delegations: 1 })).toContain("delegated 1")
    expect(Omni.verdict("strict", { spawns: 3, delegations: 0 })).toBeUndefined()
  })

  test("verdict without an expected spawn: nothing spawned passes, a delegation without an omni spawn still fails", () => {
    expect(Omni.verdict("on", { spawns: 0, delegations: 0 }, false)).toBeUndefined()
    expect(Omni.verdict("strict", { spawns: 0, delegations: 0 }, false)).toBeUndefined()
    expect(Omni.verdict("on", { spawns: 0, delegations: 2 }, false)).toContain("no omni spawn and delegated 2")
    expect(Omni.verdict("strict", { spawns: 0, delegations: 1 }, false)).toContain("no omni spawn and delegated 1")
    expect(Omni.verdict("strict", { spawns: 2, delegations: 1 }, false)).toContain("delegated 1")
    expect(Omni.verdict("on", { spawns: 1, delegations: 0 }, false)).toBeUndefined()
    expect(Omni.verdict("off", { spawns: 0, delegations: 3 }, false)).toBeUndefined()
  })
})

describe("Omni.childEnv", () => {
  test("merges process.env and extra, drops undefined, strips HUGR_FABRIC_* and HUGR_OMNI_* from the result", () => {
    const saved = { addon: process.env.HUGR_OMNI_ADDON, fabric: process.env.HUGR_FABRIC_ADDON, keep: process.env.OMNI_TEST_KEEP }
    try {
      process.env.HUGR_OMNI_ADDON = "/somewhere/addon.node"
      process.env.HUGR_FABRIC_ADDON = "/somewhere/fabric.node"
      process.env.OMNI_TEST_KEEP = "base"
      const env = Omni.childEnv({
        OMNI_TEST_KEEP: "extra",
        OMNI_TEST_NEW: "new",
        OMNI_TEST_GONE: undefined,
        HUGR_OMNI_X: "1",
        HUGR_FABRIC_X: "1",
        HuGr_OmNi_lower: "1",
        HuGr_FaBrIc_lower: "1",
      })
      expect(env.OMNI_TEST_KEEP).toBe("extra")
      expect(env.OMNI_TEST_NEW).toBe("new")
      expect("OMNI_TEST_GONE" in env).toBe(false)
      expect(Object.keys(env).filter((key) => /^HUGR_(?:OMNI|FABRIC)_/i.test(key))).toEqual([])
      expect(Object.values(env).every((value) => typeof value === "string")).toBe(true)
      expect(Omni.childEnv({ OMNI_TEST_KEEP: undefined }).OMNI_TEST_KEEP).toBeUndefined()
    } finally {
      restore("HUGR_OMNI_ADDON", saved.addon)
      restore("HUGR_FABRIC_ADDON", saved.fabric)
      restore("OMNI_TEST_KEEP", saved.keep)
    }
  })

  test.if(process.platform === "win32")("on Windows a later Path replaces PATH and only one key survives", () => {
    const env = Omni.childEnv({ Path: "C:\\later", hugr_omni_lower: "x", hugr_fabric_lower: "x" })
    expect(Object.keys(env).filter((key) => key.toUpperCase() === "PATH")).toEqual(["Path"])
    expect(env.Path).toBe("C:\\later")
    expect(Object.keys(env).some((key) => /^HUGR_(?:OMNI|FABRIC)_/i.test(key))).toBe(false)
  })

  test.if(process.platform !== "win32")("elsewhere names are case-sensitive", () => {
    const env = Omni.childEnv({ Path: "/later" })
    expect(env.Path).toBe("/later")
    expect(env.PATH).toBe(process.env.PATH ?? "")
  })
})

describe("Omni.locate", () => {
  test("configured paths win, and a configured file that does not exist fails loudly", async () => {
    await using fixture = await locateFixture()
    // locate() takes the paths configure() would hold, so this test never configures the loader other tests use
    // (configure() is refused once anything in this process has loaded omni).
    expect(() => Omni.locate({ addon: path.join(fixture.dir, "missing.node"), supervisor: fixture.shipped.supervisor }))
      .toThrow("missing.node does not exist")
    expect(Omni.locate(fixture.shipped)).toEqual(fixture.shipped)
  })

  test("explicit addon with a missing sibling never borrows another candidate's supervisor", async () => {
    await using fixture = await locateFixture()
    expect(Omni.locate({})).toEqual(fixture.shipped)
    const addon = path.join(fixture.dir, "orphan", "hugr_fabric.node")
    const supervisor = path.join(path.dirname(addon), fixture.name)
    await mkdir(path.dirname(addon))
    await writeFile(addon, "")
    expect(() => Omni.locate({ addon })).toThrow(`configured supervisor ${supervisor} does not exist`)
    expect(() => Omni.locate({ addon, supervisor: fixture.shipped.supervisor })).toThrow("same build directory")
    await writeFile(supervisor, "")
    expect(Omni.locate({ addon })).toEqual({ addon, supervisor })
    expect(Omni.locate({ addon, supervisor })).toEqual({ addon, supervisor })
  })

  test("missing shipped supervisor is diagnosed as supervisor, not addon", async () => {
    await using fixture = await locateFixture()
    await unlink(fixture.shipped.supervisor)
    expect(() => Omni.locate(fixture.shipped)).toThrow(
      `configured supervisor ${fixture.shipped.supervisor} does not exist`,
    )
  })

  test("missing explicitly configured addon never falls back to an intact candidate", async () => {
    await using fixture = await locateFixture()
    expect(Omni.locate({})).toEqual(fixture.shipped)
    const missing = { addon: path.join(fixture.dir, "missing.node"), supervisor: fixture.shipped.supervisor }
    expect(() => Omni.locate(missing)).toThrow(`configured addon ${missing.addon} does not exist`)
  })

  test("configured supervisor alone requires a sibling Fabric addon, never one from another candidate", async () => {
    await using fixture = await locateFixture()
    expect(Omni.locate({ supervisor: fixture.shipped.supervisor })).toEqual(fixture.shipped)
    const directory = path.join(fixture.dir, "orphan")
    await mkdir(directory)
    const supervisor = path.join(directory, fixture.name)
    const addon = path.join(directory, fixture.builtName)
    await writeFile(supervisor, "")
    expect(() => Omni.locate({ supervisor })).toThrow("requires exactly one sibling addon")
    await writeFile(addon, "")
    expect(Omni.locate({ supervisor })).toEqual({ addon, supervisor })
    await writeFile(path.join(directory, "hugr_fabric.node"), "")
    expect(() => Omni.locate({ supervisor })).toThrow("requires exactly one sibling addon")
    expect(Omni.locate({ supervisor, addon })).toEqual({ addon, supervisor })
  })

  test("standalone Fabric's dash-named addon is accepted when explicitly selected beside its supervisor", async () => {
    await using fixture = await locateFixture()
    const directory = path.join(fixture.dir, "standalone")
    await mkdir(directory)
    const addon = path.join(directory, "hugr-fabric.node")
    const supervisor = path.join(directory, fixture.name)
    await Promise.all([addon, supervisor].map((file) => writeFile(file, "")))
    expect(Omni.locate({ addon })).toEqual({ addon, supervisor })
    expect(Omni.locate({ supervisor })).toEqual({ addon, supervisor })
    expect(Omni.locate({ addon, supervisor })).toEqual({ addon, supervisor })
    expect(Omni.locate({})).toEqual(fixture.shipped)
  })

  test("given paths override same-namespace environment without borrowing an unrelated supervisor", async () => {
    await using fixture = await locateFixture()
    const addon = path.join(fixture.dir, "env", "hugr_fabric.node")
    const supervisor = path.join(path.dirname(addon), fixture.name)
    await mkdir(path.dirname(addon))
    await writeFile(addon, "")
    process.env.HUGR_FABRIC_ADDON = addon
    expect(Omni.locate(fixture.shipped)).toEqual(fixture.shipped)
    expect(() => Omni.locate({})).toThrow("configured supervisor")
    process.env.HUGR_FABRIC_SUPERVISOR = fixture.shipped.supervisor
    expect(() => Omni.locate({})).toThrow("same build directory")
    await writeFile(supervisor, "")
    process.env.HUGR_FABRIC_SUPERVISOR = supervisor
    expect(Omni.locate({})).toEqual({ addon, supervisor })
  })

  test("legacy host path variables alias Fabric binaries, not legacy Omni binaries", async () => {
    await using fixture = await locateFixture()
    process.env.HUGR_OMNI_ADDON = fixture.shipped.addon
    process.env.HUGR_OMNI_SUPERVISOR = fixture.shipped.supervisor
    expect(Omni.locate({})).toEqual(fixture.shipped)
    // A complete, identical canonical pair may accompany the legacy keys during the migration.
    process.env.HUGR_FABRIC_ADDON = fixture.shipped.addon
    process.env.HUGR_FABRIC_SUPERVISOR = fixture.shipped.supervisor
    expect(Omni.locate({})).toEqual(fixture.shipped)
    delete process.env.HUGR_FABRIC_ADDON
    delete process.env.HUGR_FABRIC_SUPERVISOR
    const old = { addon: path.join(fixture.dir, "hugr_omni.node"), supervisor: path.join(fixture.dir, fixture.oldName) }
    await Promise.all(Object.values(old).map((file) => writeFile(file, "")))
    process.env.HUGR_OMNI_ADDON = old.addon
    process.env.HUGR_OMNI_SUPERVISOR = old.supervisor
    expect(() => Omni.locate({})).toThrow("legacy Omni files are not supported")
    expect(() => Omni.locate({ addon: fixture.shipped.addon, supervisor: old.supervisor })).toThrow("legacy Omni files are not supported")
  })

  test("different or split environment namespaces fail closed instead of borrowing", async () => {
    await using fixture = await locateFixture()
    process.env.HUGR_OMNI_ADDON = fixture.shipped.addon
    process.env.HUGR_FABRIC_ADDON = fixture.shipped.addon
    expect(() => Omni.locate({})).toThrow("conflicting HUGR_FABRIC_* and HUGR_OMNI_* paths")
    delete process.env.HUGR_FABRIC_ADDON
    process.env.HUGR_FABRIC_SUPERVISOR = fixture.shipped.supervisor
    expect(() => Omni.locate({})).toThrow("conflicting HUGR_FABRIC_* and HUGR_OMNI_* paths")
    process.env.HUGR_OMNI_SUPERVISOR = fixture.shipped.supervisor
    process.env.HUGR_FABRIC_ADDON = path.join(fixture.dir, "other", "hugr_fabric.node")
    expect(() => Omni.locate({})).toThrow("conflicting HUGR_FABRIC_* and HUGR_OMNI_* paths")
    expect(Omni.locate(fixture.shipped)).toEqual(fixture.shipped)
    expect(() => Omni.locate({ addon: fixture.shipped.addon })).toThrow("conflicting HUGR_FABRIC_* and HUGR_OMNI_* paths")
  })

  test("explicit non-files are not accepted, and a legacy sibling cannot satisfy a missing Fabric companion", async () => {
    await using fixture = await locateFixture()
    await unlink(fixture.shipped.supervisor)
    await writeFile(path.join(fixture.dir, fixture.oldName), "")
    expect(() => Omni.locate({ addon: fixture.shipped.addon })).toThrow("configured supervisor")
    await mkdir(fixture.shipped.supervisor)
    expect(() => Omni.locate(fixture.shipped)).toThrow("is not a file")
  })

  test.if(process.platform !== "win32")("a renamed symlink cannot combine different resolved build directories", async () => {
    await using fixture = await locateFixture()
    const staged = path.join(fixture.dir, "staged")
    await mkdir(staged)
    const addon = path.join(staged, "hugr_fabric.node")
    const supervisor = path.join(staged, fixture.name)
    await writeFile(supervisor, "")
    await symlink(fixture.shipped.addon, addon)
    expect(() => Omni.locate({ addon, supervisor })).toThrow("same build directory")
    await unlink(addon)
    const old = path.join(staged, "hugr_omni.node")
    await writeFile(old, "")
    await symlink(old, addon)
    expect(() => Omni.locate({ addon, supervisor })).toThrow("legacy Omni files are not supported")
  })

  test("a binary in cli/ finds the pair in ../omni, not the old Omni files, after its own Fabric pair", async () => {
    await using fixture = await locateFixture()
    const cli = path.join(fixture.dir, "cli")
    const omni = path.join(fixture.dir, "omni")
    const sibling = { addon: path.join(cli, "hugr_fabric.node"), supervisor: path.join(cli, fixture.name) }
    const shared = { addon: path.join(omni, "hugr_fabric.node"), supervisor: path.join(omni, fixture.name) }
    await Promise.all([cli, omni].map((dir) => mkdir(dir)))
    await Promise.all([
      path.join(cli, "orchestra"), path.join(cli, "hugr_omni.node"), path.join(cli, fixture.oldName), ...Object.values(shared),
    ].map((file) => writeFile(file, "")))
    process.execPath = path.join(cli, "orchestra")
    expect(Omni.locate({})).toEqual(shared)
    await Promise.all(Object.values(sibling).map((file) => writeFile(file, "")))
    expect(Omni.locate({})).toEqual(sibling)
  })
})

// No native load or spawn: provide a real on-disk alternate candidate to expose silent fallback.
async function locateFixture() {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "omni-locate-candidate-")))
  const name = `hugr-fabric-supervisor${process.platform === "win32" ? ".exe" : ""}`
  const oldName = `hugr-omni-supervisor${process.platform === "win32" ? ".exe" : ""}`
  const builtName = ({ darwin: "libhugr_fabric_node.dylib", win32: "hugr_fabric_node.dll" } as Record<string, string>)[process.platform] ??
    "libhugr_fabric_node.so"
  const shipped = { addon: path.join(dir, "hugr_fabric.node"), supervisor: path.join(dir, name) }
  const executable = path.join(dir, "orchestra")
  await Promise.all([executable, ...Object.values(shipped)].map((file) => writeFile(file, "")))
  const keys = ["HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR", "HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR"]
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  const savedExecutable = process.execPath
  process.execPath = executable
  for (const key of keys) delete process.env[key]
  return {
    dir,
    name,
    oldName,
    builtName,
    shipped,
    async [Symbol.asyncDispose]() {
      process.execPath = savedExecutable
      for (const key of keys) restore(key, saved[key])
      await rm(dir, { recursive: true, force: true })
    },
  }
}

describe("Shell.invocation", () => {
  test.if(process.platform !== "win32")("true is /bin/sh -c with the command and args joined like Node", () => {
    expect(Shell.invocation(true, "echo", ["a b", "$HOME"])).toEqual({
      file: "/bin/sh",
      args: ["-c", "echo a b $HOME"],
    })
  })

  test.if(process.platform === "win32")("true on Windows is cmd.exe, so the caller delegates", () => {
    expect(Shell.invocation(true, "echo", ["hi"])).toBeUndefined()
  })

  test("a shell path gets -c, PowerShell gets -NoProfile -Command, never Shell.args' wrapping", () => {
    const bash = process.platform === "win32" ? "C:\\Program Files\\Git\\bin\\bash.exe" : "/bin/bash"
    expect(Shell.invocation(bash, "ls", ["-la"])).toEqual({ file: bash, args: ["-c", "ls -la"] })
    const pwsh = process.platform === "win32" ? "C:\\Program Files\\PowerShell\\7\\pwsh.exe" : "/usr/bin/pwsh"
    expect(Shell.invocation(pwsh, "Get-Item", ["."])).toEqual({
      file: pwsh,
      args: ["-NoProfile", "-Command", "Get-Item ."],
    })
    expect(Shell.invocation("/bin/zsh", "x", [])).toEqual({ file: "/bin/zsh", args: ["-c", "x"] })
  })

  test.if(process.platform === "win32")("cmd.exe gives undefined", () => {
    expect(Shell.invocation("C:\\Windows\\System32\\cmd.exe", "dir", [])).toBeUndefined()
    expect(Shell.invocation("cmd", "dir", [])).toBeUndefined()
  })
})

// The oracle's own positive control: it must see a live tree, then see it gone.
describe("process-tree fixture", () => {
  test("the nonce oracle sees every process of a live tree and none after the tree is killed", async () => {
    const fixture = tree(2)
    const child = spawn(fixture.command, fixture.args, {
      stdio: ["ignore", "pipe", "inherit"],
      detached: process.platform !== "win32",
      windowsHide: true,
    })
    try {
      await new Promise<void>((resolve, reject) => {
        let text = ""
        child.stdout.on("data", (data) => {
          text += String(data)
          if (text.includes(fixture.ready)) resolve()
        })
        child.once("exit", (code) => reject(new Error(`the tree root exited (${code}) before ready`)))
      })
      expect(await alive(fixture.nonce)).toBe(fixture.size)
      expect((await sweep(fixture.nonce)).length).toBe(fixture.size)
      await Shell.killTree(child)
      expect(await gone(fixture.nonce)).toBe(0)
      expect(await sweep(fixture.nonce)).toEqual([])
    } finally {
      await reap(fixture.nonce)
    }
  }, 60_000)
})

function restore(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}
