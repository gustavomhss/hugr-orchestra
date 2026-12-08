import { constants, type Stats } from "node:fs"
import { chmod, copyFile, lstat, mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises"
import { basename, join, resolve } from "node:path"
import { genesisExecutableName, verifyGenesisArtifact } from "./genesis-artifact"
import { RipgrepBundle } from "@orchestra/core/installation/ripgrep"
import { requireTreeSitterBundle } from "@orchestra/script/tree-sitter-prebuilds"
import {
  cliRipgrepKey,
  cliTreeSitterTarget,
  copyCliRipgrep,
  copyCliTreeSitter,
  omniCompanions,
  readCliManifest,
  requireOmniPair,
  verifyCliArtifact,
} from "./cli-artifacts"

/**
 * Copies the bundled CLI for `target` into `cache` with what it loads from beside itself: its omni pair, its
 * tree-sitter and the rg it runs instead of downloading one (ripgrep-<target>/, absent only where the packager puts rg
 * on PATH, as Nix does). That rg must be the pinned executable or, signed, pass `signature` (cli-artifacts.ts
 * signatureCheck).
 */
export async function installCliArtifact(
  source: string,
  target: string,
  cache: string,
  options: { signature?: (file: string) => Promise<boolean>; deferPrune?: boolean } = {},
) {
  const ripgrep = (await lstat(join(source, `ripgrep-${target}`)).catch(() => undefined))?.isDirectory()
    ? join(source, `ripgrep-${target}`)
    : undefined
  const manifest = await readCliManifest(source)
  const artifact = manifest.artifacts.find((entry) => entry.target === target)
  if (!artifact) throw new Error(`CLI artifact missing for target: ${target}`)
  const genesisSha256 = artifact.genesisSha256
  const pin = { file: artifact.file, sha256: artifact.sha256, version: manifest.version }
  const directory = join(cache, `${manifest.version.replace(/[^a-zA-Z0-9._-]/g, "-")}-${target}-${artifact.sha256}`)
  const atomic = process.platform === "darwin" && target.startsWith("darwin-") && options.deferPrune
    && await lstat(directory).then(() => false, (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return true
      throw error
    })
  const readInstalled = () => readCliManifest(directory)
    .then(async (installed) => {
      if (
        installed.version !== manifest.version ||
        installed.artifacts.length !== 1 ||
        installed.artifacts[0]?.sha256 !== artifact.sha256 ||
        installed.artifacts[0]?.genesisSha256 !== artifact.genesisSha256 ||
        installed.artifacts[0]?.file !== artifact.file
      )
        return
      requireTreeSitterBundle(join(directory, "tree-sitter"), cliTreeSitterTarget(target))
      if (ripgrep !== undefined)
        await RipgrepBundle.verify(join(directory, "ripgrep"), cliRipgrepKey(target)!, { signature: options.signature })
      // A cache without the pair (an install from before the pair shipped) is rebuilt, not returned.
      await requireOmniPair(directory, target)
      if (artifact.genesisSha256) await verifyGenesisArtifact(directory, target, manifest.version)
      return verifyCliArtifact(directory, target, pin)
    })
    .catch(() => undefined)
  const existing = atomic ? undefined : await readInstalled()
  // A valid installed copy is checked against the digest its directory is named for, so the bundle's own copy is hashed
  // only when it is installed: hashing both on every launch cost about a second.
  if (existing) {
    if (!options.deferPrune) await pruneStaleCliInstalls(cache, directory)
    return existing
  }
  // readCliManifest confined the source path. On Mac, verify the cloned bytes against that same pin before publishing.
  const bundled = process.platform === "darwin"
    ? join(source, artifact.file)
    : (await verifyCliArtifact(source, target, pin)).path
  const companions = await requireOmniPair(join(source, `omni-${target}`), target)
  const stagingParent = atomic ? cache : directory
  await mkdir(stagingParent, { recursive: true })
  const parent = await lstat(stagingParent)
  if (!parent.isDirectory()) throw new Error("CLI cache root must be a real directory")
  const staging = await mkdtemp(join(stagingParent, ".install-"))
  const stagedPath = join(staging, artifact.file)
  return (async () => {
    const stagedDirectory = atomic ? await lstat(staging) : undefined
    async function copyExecutable() {
      // APFS can clone the bundled binary without copying its contents.
      await copyFile(bundled, stagedPath, process.platform === "darwin" ? constants.COPYFILE_FICLONE : 0)
      if (!target.startsWith("windows-")) await chmod(stagedPath, 0o755)
    }
    async function copyCompanions() {
      // A legacy cache without a companion is still valid for a legacy source.
      // Current Desktop distributions pin it in the source manifest.
      if (genesisSha256) {
        const companion = await verifyGenesisArtifact(source, target, manifest.version)
        const readerDirectory = join(staging, `genesis-${target}`)
        const readerName = genesisExecutableName(target)
        await mkdir(readerDirectory)
        await copyFile(companion.path, join(readerDirectory, readerName))
        if (!target.startsWith("windows-")) await chmod(join(readerDirectory, readerName), 0o755)
        await writeFile(join(readerDirectory, "manifest.json"), JSON.stringify({
          schema: 1, version: manifest.version,
          artifacts: [{ target, file: readerName, sha256: genesisSha256 }],
        }))
      }
      const copies = await Promise.allSettled(companions.map((file) => copyFile(file, join(staging, basename(file)))))
      const failed = copies.find((copy) => copy.status === "rejected")
      if (failed) throw failed.reason
      if (!target.startsWith("windows-")) await chmod(join(staging, omniCompanions(target)[1]), 0o755)
      copyCliTreeSitter(join(source, `tree-sitter-${target}`), join(staging, "tree-sitter"), target)
      if (ripgrep !== undefined)
        await copyCliRipgrep(ripgrep, join(staging, "ripgrep"), target, { signature: options.signature, privateStaging: atomic })
    }
    async function verifyStagedExecutable() {
      await writeFile(join(staging, "manifest.json"), JSON.stringify({ ...manifest, artifacts: [artifact] }))
      return verifyCliArtifact(staging, target, pin)
    }
    if (stagedDirectory) {
      const [executable, assets] = await Promise.allSettled([
        copyExecutable().then(async () => {
          const identity = await lstat(stagedPath)
          const verified = await verifyStagedExecutable()
          return { identity, version: verified.version }
        }),
        copyCompanions(),
      ])
      if (executable.status === "rejected") throw executable.reason
      if (assets.status === "rejected") throw assets.reason
      await requireOmniPair(staging, target)
      if (artifact.genesisSha256) await verifyGenesisArtifact(staging, target, manifest.version)
      if (!sameInode(parent, await lstat(cache)) || !sameInode(stagedDirectory, await lstat(staging)))
        throw new Error("CLI cache directory changed before publication")
      const published = await rename(staging, directory).then(() => true, (error: NodeJS.ErrnoException) => {
        if (error.code === "EEXIST" || error.code === "ENOTEMPTY") return false
        throw error
      })
      if (!published) {
        const winner = await readInstalled()
        if (winner && sameInode(parent, await lstat(cache))) return winner
        throw new Error("Concurrent CLI cache publication failed verification")
      }
      // The same private, verified directory moved as a unit. Confirm it still names the hashed executable.
      const path = resolve(directory, artifact.file)
      const [publishedDirectory, publishedExecutable, publishedParent] = await Promise.all([
        lstat(directory), lstat(path), lstat(cache),
      ])
      const stagedExecutable = executable.value.identity
      if (
        !sameInode(parent, publishedParent) || !sameInode(stagedDirectory, publishedDirectory) ||
        !sameInode(stagedExecutable, publishedExecutable) || stagedExecutable.size !== publishedExecutable.size ||
        stagedExecutable.mtimeMs !== publishedExecutable.mtimeMs || stagedExecutable.ctimeMs !== publishedExecutable.ctimeMs
      ) throw new Error("CLI cache changed during publication")
      return { path, version: executable.value.version }
    }
    await copyExecutable()
    await copyCompanions()
    await verifyStagedExecutable()
    await requireOmniPair(staging, target)
    if (artifact.genesisSha256) await verifyGenesisArtifact(staging, target, manifest.version)
    for (const name of omniCompanions(target)) {
      await rm(join(directory, name), { recursive: true, force: true })
      await rename(join(staging, name), join(directory, name))
    }
    await rm(join(directory, "tree-sitter"), { recursive: true, force: true })
    await rename(join(staging, "tree-sitter"), join(directory, "tree-sitter"))
    await rm(join(directory, "ripgrep"), { recursive: true, force: true })
    if (ripgrep !== undefined) await rename(join(staging, "ripgrep"), join(directory, "ripgrep"))
    if (artifact.genesisSha256) {
      const reader = `genesis-${target}`
      await rm(join(directory, reader), { recursive: true, force: true })
      await rename(join(staging, reader), join(directory, reader))
    }
    await rename(join(staging, artifact.file), join(directory, artifact.file))
    await rename(join(staging, "manifest.json"), join(directory, "manifest.json"))
    await requireOmniPair(directory, target)
    if (artifact.genesisSha256) await verifyGenesisArtifact(directory, target, manifest.version)
    const verified = await verifyCliArtifact(directory, target, pin)
    if (!options.deferPrune) await pruneStaleCliInstalls(cache, directory)
    return verified
  })().finally(() => rm(staging, { recursive: true, force: true }))
}

function sameInode(expected: Stats, current: Stats) {
  return expected.dev === current.dev && expected.ino === current.ino && expected.mode === current.mode
}

// Old version directories stay forever unless something removes them. Only a sibling whose name ends in a 64-hex digest
// is an install. The directory just verified is kept. A failed install never reaches this.
export function isStaleCliInstallName(name: string) {
  return /-[0-9a-f]{64}$/.test(name)
}

export async function pruneStaleCliInstalls(cache: string, keep: string) {
  const entries = await readdir(cache).catch(() => [])
  await Promise.all(
    entries.map(async (name) => {
      const path = join(cache, name)
      if (path === keep || !isStaleCliInstallName(name)) return
      const stat = await lstat(path).catch(() => undefined)
      // lstat reports a junction as a symbolic link. Skip it so rm does not follow the link.
      if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) return
      await rm(path, { recursive: true, force: true })
    }),
  )
}
