import { join } from "node:path"
import { readCliManifest, verifyCliArtifact } from "./cli-artifact-integrity"

export function genesisExecutableName(target: string) {
  return target.startsWith("windows-") ? "orchestra-genesis.exe" : "orchestra-genesis"
}

/** The parent CLI manifest pins the companion's signed bytes and the nested manifest pins its placement. */
export async function verifyGenesisArtifact(directory: string, target: string, version: string) {
  const parent = await readCliManifest(directory)
  const artifact = parent.artifacts.find((entry) => entry.target === target)
  if (parent.version !== version || !artifact?.genesisSha256)
    throw new Error(`Genesis companion missing or version mismatch: ${target}`)
  const root = join(directory, `genesis-${target}`)
  const manifest = await readCliManifest(root)
  if (manifest.artifacts.length !== 1) throw new Error(`Genesis companion manifest must select one target: ${target}`)
  return verifyCliArtifact(root, target, {
    file: genesisExecutableName(target),
    sha256: artifact.genesisSha256,
    version,
  })
}
