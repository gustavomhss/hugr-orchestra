import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { genesisExecutableName, verifyGenesisArtifact } from "@orchestra/script/cli-artifact-integrity"
import { exportWindowsClis } from "./package.inputs"

test("Atlas Windows producer binds both native and both WSL Genesis companions before upload", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "atlas-windows-cli-")))
  const dist = join(root, "dist")
  const output = join(root, "output")
  const version = "1.2.3"
  const targets = ["windows-x64-baseline", "windows-arm64", "linux-arm64", "linux-x64-baseline"]
  try {
    for (const target of targets) {
      const source = join(dist, `cli-${target}`)
      const bin = join(source, "bin")
      const windows = target.startsWith("windows-")
      await mkdir(bin, { recursive: true })
      await writeFile(join(source, "package.json"), JSON.stringify({
        name: `@humanguardrail/cli-${target}`,
        version,
        os: [windows ? "win32" : "linux"],
        cpu: [target.includes("arm64") ? "arm64" : "x64"],
        orchestraGenesis: true,
      }))
      await writeFile(join(bin, windows ? "orchestra.exe" : "orchestra"), `CLI ${target}`)
      await writeFile(join(bin, genesisExecutableName(target)), `Genesis ${target}`)
    }
    await exportWindowsClis(dist, output, version)
    for (const target of targets) {
      const reader = await verifyGenesisArtifact(output, target, version)
      expect(await readFile(reader.path, "utf8")).toBe(`Genesis ${target}`)
    }
    const target = "windows-arm64"
    await writeFile(join(output, `genesis-${target}`, genesisExecutableName(target)), "modified")
    await expect(verifyGenesisArtifact(output, target, version)).rejects.toThrow("digest mismatch")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 60_000)
