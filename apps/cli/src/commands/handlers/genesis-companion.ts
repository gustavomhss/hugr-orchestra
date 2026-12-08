import { lstat } from "node:fs/promises"
import path from "node:path"
import { genesisExecutableName, nativeCliTarget, readCliManifest, verifyGenesisArtifact } from "@orchestra/script/cli-artifact-integrity"

/** Desktop binaries use their manifest-pinned companion, never an unpinned sibling. Standalone CLI keeps its layout. */
export async function resolveGenesisCompanion(cli: string, platform: string, arch: string, version: string) {
  const target = nativeCliTarget(platform, arch)
  const directory = path.dirname(cli)
  const name = genesisExecutableName(target)
  if (path.basename(cli) === `orchestra-${target}${platform === "win32" ? ".exe" : ""}`) {
    const manifest = await readCliManifest(directory)
    if (manifest.artifacts.find((entry) => entry.target === target)?.file !== path.basename(cli))
      throw new Error("Desktop CLI companion manifest does not select this executable")
    return verifyGenesisArtifact(directory, target, version)
  }
  const executable = path.join(directory, name)
  if (!(await lstat(executable)).isFile()) throw new Error("Genesis companion is not a regular file")
  return { path: executable, sha256: undefined }
}
