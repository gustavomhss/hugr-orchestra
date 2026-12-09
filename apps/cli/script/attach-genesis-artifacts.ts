#!/usr/bin/env bun
import { createHash } from "node:crypto"
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { genesisExecutableName, readCliManifest, verifyCliArtifact, verifyGenesisArtifact } from "@orchestra/script/cli-artifact-integrity"
import { parseArgs } from "node:util"

// Run only on a fresh, exclusively build-owned export before uploading or exposing it.
// Keep the exact standalone export-artifacts contract intact; attach the Desktop extension separately.
export async function attachGenesisArtifacts(input: { dist: string; out: string; version: string }) {
  const output = await realpath(input.out)
  const dist = await realpath(input.dist)
  const parent = await readCliManifest(output)
  if (parent.version !== input.version || parent.artifacts.some((entry) => entry.genesisSha256 !== undefined))
    throw new Error("Genesis producer requires a fresh CLI export of the exact version")
  const absent = async (path: string) => {
    const exists = await lstat(path).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false
      throw error
    })
    if (exists) throw new Error("Genesis producer output already exists")
  }
  for (const entry of parent.artifacts) await absent(join(output, `genesis-${entry.target}`))
  const stage = await mkdtemp(join(output, ".genesis-export-"))
  const moved: string[] = []
  let published = false
  try {
    const artifacts = []
    for (const entry of parent.artifacts) {
      await verifyCliArtifact(output, entry.target)
      const source = join(dist, `cli-${entry.target}`)
      const binary = join(source, "bin", entry.target.startsWith("windows-") ? "orchestra.exe" : "orchestra")
      const name = genesisExecutableName(entry.target)
      const reader = join(source, "bin", name)
      for (const path of [binary, reader, join(source, "package.json")])
        if (!(await lstat(path)).isFile() || await realpath(path) !== path)
          throw new Error("Genesis producer requires confined regular build outputs")
      const metadata = JSON.parse(await readFile(join(source, "package.json"), "utf8"))
      if (metadata.version !== input.version || metadata.orchestraGenesis !== true ||
          metadata.name !== `@humanguardrail/cli-${entry.target}`)
        throw new Error("Genesis producer build metadata mismatch")
      if (createHash("sha256").update(await readFile(binary)).digest("hex") !== entry.sha256)
        throw new Error("Genesis producer CLI digest mismatch")
      const folder = join(stage, `genesis-${entry.target}`)
      await mkdir(folder)
      const bytes = await readFile(reader)
      const genesisSha256 = createHash("sha256").update(bytes).digest("hex")
      await copyFile(reader, join(folder, name))
      if (!entry.target.startsWith("windows-")) await chmod(join(folder, name), 0o755)
      await writeFile(join(folder, "manifest.json"), JSON.stringify({
        schema: 1, version: input.version,
        artifacts: [{ target: entry.target, file: name, sha256: genesisSha256 }],
      }) + "\n", { flag: "wx" })
      await verifyCliArtifact(folder, entry.target, { version: input.version, file: name, sha256: genesisSha256 })
      artifacts.push({ ...entry, genesisSha256 })
    }
    const manifest = { ...parent, artifacts }
    const next = join(stage, "manifest.json")
    await writeFile(next, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" })
    for (const entry of artifacts) {
      const name = `genesis-${entry.target}`
      const destination = join(output, name)
      await absent(destination)
      await rename(join(stage, name), destination)
      moved.push(destination)
    }
    // The original manifest remains visible until every new reader is in place.
    await rename(next, join(output, "manifest.json"))
    published = true
    for (const entry of artifacts) await verifyGenesisArtifact(output, entry.target, input.version)
    return manifest
  } finally {
    if (!published) for (const path of moved) await rm(path, { recursive: true, force: true })
    await rm(stage, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    dist: { type: "string" }, out: { type: "string" }, version: { type: "string" },
  }, strict: true, allowPositionals: false })
  if (!values.dist || !values.out || !values.version) throw new Error("Expected --dist, --out and --version")
  await attachGenesisArtifacts({ dist: resolve(values.dist), out: resolve(values.out), version: values.version })
}
