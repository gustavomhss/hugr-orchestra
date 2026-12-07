import { expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildGenesis } from "../script/genesis/build"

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
  } finally {
    // Windows can briefly retain the compiled executable after the child has exited.
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}, 60_000)
