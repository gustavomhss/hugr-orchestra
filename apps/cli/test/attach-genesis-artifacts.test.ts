import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { genesisExecutableName, verifyGenesisArtifact } from "@orchestra/script/cli-artifact-integrity"
import { attachGenesisArtifacts } from "../script/attach-genesis-artifacts"
import { exportArtifacts } from "../script/export-artifacts"

test("standalone producer remains exact; Desktop extension pins every companion and refuses partial exports", async () => {
  const root = await mkdtemp(join(tmpdir(), "genesis-export-"))
  try {
    const dist = join(root, "dist")
    const out = join(root, "out")
    const version = "1.18.27"
    const targets = ["windows-x64-baseline", "linux-arm64"]
    for (const target of targets) {
      const source = join(dist, `cli-${target}`)
      const bin = join(source, "bin")
      await mkdir(bin, { recursive: true })
      await writeFile(join(source, "package.json"), JSON.stringify({
        version, name: `@humanguardrail/cli-${target}`, os: [target.startsWith("windows-") ? "win32" : "linux"],
        cpu: [target.includes("arm64") ? "arm64" : "x64"], orchestraGenesis: true,
      }))
      await writeFile(join(bin, target.startsWith("windows-") ? "orchestra.exe" : "orchestra"), `CLI ${target}`)
      await writeFile(join(bin, genesisExecutableName(target)), `Genesis ${target}`)
    }
    const original = await exportArtifacts({ dist, out, version, targets })
    expect(original.artifacts.every((entry) => Object.keys(entry).length === 3)).toBe(true)
    const before = await readFile(join(out, "manifest.json"))
    const missing = join(dist, "cli-linux-arm64", "bin", "orchestra-genesis")
    await rm(missing)
    await expect(attachGenesisArtifacts({ dist, out, version })).rejects.toThrow()
    expect(await readFile(join(out, "manifest.json"))).toEqual(before)
    expect((await readdir(out)).sort()).toEqual(["manifest.json", "orchestra-linux-arm64", "orchestra-windows-x64-baseline.exe"])
    await writeFile(missing, "Genesis linux-arm64")
    await attachGenesisArtifacts({ dist, out, version })
    for (const target of targets) {
      const artifact = await verifyGenesisArtifact(out, target, version)
      expect(artifact.sha256).toBe(createHash("sha256").update(`Genesis ${target}`).digest("hex"))
    }
    await expect(attachGenesisArtifacts({ dist, out, version })).rejects.toThrow("fresh CLI export")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 60_000)
