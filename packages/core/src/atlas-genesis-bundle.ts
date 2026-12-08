import { constants } from "node:fs"
import { randomUUID } from "node:crypto"
import { chmod, copyFile, lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm, writeFile } from "node:fs/promises"
import { basename, isAbsolute, join, relative, sep } from "node:path"
import { readGenesisJSON } from "@orchestra/atlas-boundary/genesis-knowledge"
import { AtlasGenesisDigest, AtlasGenesisScope } from "@orchestra/schema/atlas-screen"
import { Effect, Schema } from "effect"
import type { GenesisConfiguration } from "./atlas-genesis"
import { verifyGenesisReaderDigest } from "./atlas-genesis-reader"

const scopes = ["orchestra.s1", "orchestra.interfaces", "orchestra.s3.agents", "atlas-continuity-rag-genesis", "s5-isolated-20261129"] as const
const Manifest = Schema.Struct({
  schema: Schema.Literal("orchestra-atlas-genesis-bundle/v1"),
  generation: AtlasGenesisDigest,
  mounts: Schema.Array(Schema.Struct({
    scope: AtlasGenesisScope,
    manifest: AtlasGenesisDigest,
    candidate: AtlasGenesisDigest,
  })).check(Schema.isMinLength(5), Schema.isMaxLength(5)),
})
const registrySchema = "orchestra-atlas-genesis-registry/v1"
const maxEntries = 100_000
const maxFileBytes = 128 * 1024 * 1024
const maxBundleBytes = 2 * 1024 * 1024 * 1024

export type GenesisBundleInstall = {
  project: string
  bundle: string
  userData: string
  executable: string
  executableSha256?: string
}
type Registry = { readonly schema: typeof registrySchema; readonly projects: ReadonlyArray<GenesisConfiguration> }

function within(root: string, path: string) {
  const rel = relative(root, path)
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel))
}

async function directory(path: string) {
  if (!isAbsolute(path)) throw new Error("Genesis bundle paths must be absolute")
  const canonical = await realpath(path)
  if (!(await lstat(canonical)).isDirectory()) throw new Error("Genesis bundle path must be a directory")
  return canonical
}

async function privateDirectory(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 })
  if (!(await lstat(path)).isDirectory() || await realpath(path) !== path)
    throw new Error("Genesis managed directory must be confined")
}

async function exactEntries(root: string, expected: readonly string[]) {
  const actual = await readdir(root)
  if (actual.length !== expected.length || expected.some((name) => !actual.includes(name)))
    throw new Error("Unexpected Genesis bundle entries")
}

async function copyData(source: string, target: string, budget: { entries: number; bytes: number }, depth = 0) {
  if (++budget.entries > maxEntries || depth > 64) throw new Error("Genesis bundle entry limit")
  const before = await lstat(source)
  if (await realpath(source) !== source) throw new Error("Unconfined Genesis bundle entry")
  if (before.isDirectory()) {
    await mkdir(target, { mode: 0o700 })
    for (const name of await readdir(source)) await copyData(join(source, name), join(target, name), budget, depth + 1)
    return
  }
  if (!before.isFile()) throw new Error("Genesis bundle requires regular files and directories")
  if (before.size > maxFileBytes || (budget.bytes += before.size) > maxBundleBytes)
    throw new Error("Genesis bundle byte limit")
  const handle = await open(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size)
      throw new Error("Genesis bundle changed while copying")
    const bytes = Buffer.alloc(opened.size)
    let offset = 0
    while (offset < bytes.length) {
      const chunk = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!chunk.bytesRead) throw new Error("Genesis bundle changed while copying")
      offset += chunk.bytesRead
    }
    const after = await handle.stat()
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs)
      throw new Error("Genesis bundle changed while copying")
    await writeFile(target, bytes, { mode: 0o600, flag: "wx" })
    await chmod(target, 0o600)
  } finally {
    await handle.close()
  }
}

async function readManifest(root: string) {
  const manifest = await Effect.runPromise(Schema.decodeUnknownEffect(Manifest)(await readGenesisJSON(join(root, "bundle.json"), 64 * 1024)))
  if (new Set(manifest.mounts.map((mount) => mount.scope)).size !== scopes.length)
    throw new Error("Genesis bundle must contain each scope exactly once")
  return manifest
}

async function optionalRegistry(path: string, decode: (raw: unknown) => Promise<Registry>) {
  const exists = await lstat(path).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false
    throw error
  })
  return exists ? decode(await readGenesisJSON(path, 64 * 1024)) : { schema: registrySchema, projects: [] } satisfies Registry
}

/** Internal filesystem transaction. The caller supplies the existing governed reader, not a bundle-provided executable. */
export async function installGenesisBundle(
  input: GenesisBundleInstall,
  verify: (configuration: GenesisConfiguration) => Promise<void>,
  decodeRegistry: (raw: unknown) => Promise<Registry>,
) {
  const [project, source, userData] = await Promise.all([directory(input.project), directory(input.bundle), directory(input.userData)])
  if (!isAbsolute(input.executable) || !["orchestra-genesis", "orchestra-genesis.exe"].includes(basename(input.executable)) ||
      !(await lstat(input.executable)).isFile())
    throw new Error("Genesis bundle requires the installed reader")
  const executable = await realpath(input.executable)
  if (!["orchestra-genesis", "orchestra-genesis.exe"].includes(basename(executable)) || within(source, executable))
    throw new Error("Genesis bundle cannot provide its reader")
  const managed = join(userData, "atlas-genesis")
  if (within(source, managed) || within(managed, source)) throw new Error("Genesis bundle overlaps its destination")
  await exactEntries(source, ["bundle.json", "carrier", "stores"])
  for (const name of ["carrier", "stores"]) {
    const path = join(source, name)
    if (!(await lstat(path)).isDirectory() || await realpath(path) !== path)
      throw new Error("Invalid Genesis bundle directory")
  }
  await exactEntries(join(source, "stores"), scopes)
  const manifest = await readManifest(source)
  await privateDirectory(managed)
  const lock = join(managed, ".install-lock")
  await mkdir(lock, { mode: 0o700 })
  let candidate: string | undefined
  let published = false
  const registry = join(managed, "registry.json")
  const temporary = join(managed, ".registry-" + randomUUID())
  try {
    const previous = await optionalRegistry(registry, decodeRegistry)
    const matches = await Promise.all(previous.projects.map(async (entry) =>
      entry.project === project || await realpath(entry.project).then((path) => path === project, () => false)))
    if (matches.filter(Boolean).length > 1) throw new Error("Duplicate Genesis registry project")
    const retained = previous.projects.filter((_, index) => !matches[index])
    if (retained.length >= 64) throw new Error("Genesis registry project limit")
    const bundles = join(managed, "bundles")
    await privateDirectory(bundles)
    // The directory is never reachable from the registry until verification succeeds. Keep preceding generations
    // on disk so a failed update cannot destroy the currently served store.
    candidate = await mkdtemp(join(bundles, manifest.generation + "-"))
    const budget = { entries: 0, bytes: 0 }
    for (const name of ["bundle.json", "carrier", "stores"])
      await copyData(join(source, name), join(candidate, name), budget)
    const copied = await readManifest(candidate)
    if (JSON.stringify(copied) !== JSON.stringify(manifest)) throw new Error("Genesis bundle manifest changed")
    for (const scope of scopes) {
      if (!(await lstat(join(candidate, "stores", scope))).isDirectory())
        throw new Error("Invalid Genesis scope store")
    }
    const request = join(candidate, "generation-read.json")
    await writeFile(request, JSON.stringify({ mounts: copied.mounts.map((mount) => ({
      ...mount, root: join(candidate!, "stores", mount.scope),
    })) }), { flag: "wx", mode: 0o600 })
    // A Desktop-origin reader belongs to this private generation, not a prunable CLI cache
    // or a relocatable AppImage mount. Copy only the manifest-pinned installed reader, never bundle bytes.
    let reader = executable
    if (input.executableSha256 !== undefined) {
      await mkdir(join(candidate, "reader"), { mode: 0o700 })
      reader = join(candidate, "reader", basename(executable))
      await copyFile(executable, reader, constants.COPYFILE_EXCL)
      if (process.platform !== "win32") await chmod(reader, 0o700)
      await verifyGenesisReaderDigest(reader, input.executableSha256)
    }
    const configuration: GenesisConfiguration = {
      project, generation: copied.generation, carrier: join(candidate, "carrier"), executable: reader, request,
      ...(input.executableSha256 === undefined ? {} : { executableSha256: input.executableSha256 }),
    }
    await verify(configuration)
    const encoded = JSON.stringify({ schema: registrySchema, projects: [...retained, configuration] }) + "\n"
    if (Buffer.byteLength(encoded) > 64 * 1024) throw new Error("Genesis registry byte limit")
    await writeFile(temporary, encoded, { mode: 0o600, flag: "wx" })
    await rename(temporary, registry)
    published = true
    return { generation: copied.generation, project, registry }
  } finally {
    await rm(temporary, { force: true })
    if (candidate && !published) await rm(candidate, { recursive: true, force: true })
    await rm(lock, { recursive: true, force: true })
  }
}
