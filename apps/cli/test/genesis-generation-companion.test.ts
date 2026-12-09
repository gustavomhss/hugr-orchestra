import { expect, test } from "bun:test"
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildGenesis } from "../script/genesis/build"
import { genesisExecutableName, nativeCliTarget } from "@orchestra/script/cli-artifact-integrity"
import { resolveGenesisCompanion } from "../src/commands/handlers/genesis-companion"

test("the compiled Genesis selector accepts only an opted-in healthy carrier", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "orchestra-generation-")))
  try {
    const os = process.platform === "win32" ? "windows" : process.platform
    const target = `bun-${os}-${process.arch}` as Bun.Build.CompileTarget
    const cli = join(root, process.platform === "win32" ? "orchestra-genesis.exe" : "orchestra-genesis")
    const query = join(root, "status.json")
    const sidecar = join(root, ".atlas")
    await mkdir(join(sidecar, "cas"), { recursive: true })
    await Bun.write(query, "{}")
    await buildGenesis(target, cli)
    const run = () => Bun.spawnSync([cli, "generation-status", root, query], { cwd: root, stderr: "pipe" })
    expect(run().exitCode).toBe(1)

    await Bun.write(join(sidecar, "genesis-generation"), "orchestra-atlas-genesis-generation/v1\n")
    const empty = run()
    expect(empty.exitCode).toBe(0)
    expect(JSON.parse(empty.stdout.toString())).toEqual({ kind: "status", generation: null })

    await Bun.write(join(sidecar, "projection.json"), "{")
    const broken = run()
    expect(broken.exitCode).toBe(1)
    expect(JSON.parse(broken.stderr.toString()).error).toBe("Genesis carrier projection refused")
    expect(await Bun.file(join(sidecar, "projection.json")).text()).toBe("{")

    // The actual compiled companion runs from the Desktop's target-specific, manifest-pinned layout.
    await rm(join(sidecar, "projection.json"))
    const desktop = join(root, "desktop")
    const desktopTarget = nativeCliTarget(process.platform, process.arch)
    const name = genesisExecutableName(desktopTarget)
    const companionDirectory = join(desktop, `genesis-${desktopTarget}`)
    const namedCli = `orchestra-${desktopTarget}${process.platform === "win32" ? ".exe" : ""}`
    await mkdir(companionDirectory, { recursive: true })
    await writeFile(join(desktop, namedCli), "CLI identity fixture")
    await copyFile(cli, join(companionDirectory, name))
    const digest = createHash("sha256").update(await readFile(cli)).digest("hex")
    const version = "desktop-smoke"
    await Bun.write(join(desktop, "manifest.json"), JSON.stringify({ schema: 1, version, artifacts: [{ target: desktopTarget, file: namedCli, sha256: createHash("sha256").update("CLI identity fixture").digest("hex"), genesisSha256: digest }] }))
    await Bun.write(join(companionDirectory, "manifest.json"), JSON.stringify({ schema: 1, version, artifacts: [{ target: desktopTarget, file: name, sha256: digest }] }))
    const resolved = await resolveGenesisCompanion(join(desktop, namedCli), process.platform, process.arch, version)
    expect(resolved.sha256).toBe(digest)
    const status = Bun.spawnSync([resolved.path, "generation-status", root, query], { cwd: root, stderr: "pipe" })
    expect(status.exitCode).toBe(0)
    expect(JSON.parse(status.stdout.toString())).toEqual({ kind: "status", generation: null })
    await writeFile(resolved.path, "tampered")
    await expect(resolveGenesisCompanion(join(desktop, namedCli), process.platform, process.arch, version)).rejects.toThrow("digest")
  } finally {
    // Windows can briefly retain the compiled executable after the child has exited.
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}, 60_000)
