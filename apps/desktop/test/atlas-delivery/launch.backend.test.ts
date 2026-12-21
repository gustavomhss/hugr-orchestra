import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bindBackend } from "./launch.backend"

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

async function fixture(machine = 62) {
  const root = await mkdtemp(join(tmpdir(), "atlas-backend-binding-"))
  roots.push(root)
  // Minimal header bytes exercise file identity and architecture checks; no fixture is ever spawned.
  const bytes = Buffer.alloc(64)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1])
  bytes.writeUInt16LE(machine, 18)
  const sha256 = createHash("sha256").update(bytes).digest("hex")
  const artifact = { target: "linux-x64-baseline", file: "orchestra-linux-x64-baseline", sha256 }
  const manifest = { schema: 1, version: "1.18.27", artifacts: [artifact,
    { target: "windows-x64-baseline", file: "orchestra-windows-x64-baseline.exe", sha256 }] }
  const source = join(root, "bundle")
  const userData = join(root, "native-profile")
  const cached = join(userData, "cli", `${manifest.version}-${artifact.target}-${sha256}`)
  await mkdir(source, { recursive: true })
  await mkdir(cached, { recursive: true })
  await mkdir(join(root, "evidence"))
  for (const entry of manifest.artifacts) await writeFile(join(source, entry.file), bytes)
  await writeFile(join(source, "manifest.json"), JSON.stringify(manifest))
  await writeFile(join(cached, artifact.file), bytes)
  const cachedManifest = JSON.stringify({ ...manifest, artifacts: [artifact] })
  await writeFile(join(cached, "manifest.json"), cachedManifest)
  return { root, cached, artifact, manifest, cachedManifest,
    input: { executable: join(cached, artifact.file), bundled: join(source, artifact.file), userData,
      evidencePrefix: join(root, "evidence", "binding"), version: manifest.version,
      target: { platform: "linux" as const, arch: "x64" as const },
      cli: { target: artifact.target, bytes: bytes.length, sha256 } } }
}

test("binds the delivered file or exact native cache and retains original manifests", async () => {
  const data = await fixture()
  const cache = await bindBackend(data.input)
  expect(cache.location).toBe("product-managed-cache")
  expect(cache.liveFile.sha256).toBe(data.artifact.sha256)
  expect(await readFile(cache.cachedManifest!.path, "utf8")).toBe(data.cachedManifest)
  expect(JSON.parse(await readFile(cache.bundledManifest.path, "utf8"))).toEqual(data.manifest)
  const direct = await bindBackend({ ...data.input, executable: data.input.bundled,
    evidencePrefix: join(data.root, "evidence", "direct") })
  expect(direct.location).toBe("delivered-bundle")
  expect(direct.cachedManifest).toBeNull()
})

test("rejects an identical executable and manifest outside the exact product cache", async () => {
  const data = await fixture()
  const elsewhere = join(data.root, "unrelated-cache")
  await rename(data.cached, elsewhere)
  await expect(bindBackend({ ...data.input, executable: join(elsewhere, data.artifact.file) })).rejects.toThrow("exact product-managed cache")
})

test("rejects a mismatched cache manifest even when the executable bytes match", async () => {
  for (const change of ["version", "target", "digest"] as const) {
    const data = await fixture()
    const manifest = { ...data.manifest, artifacts: [{ ...data.artifact }] }
    if (change === "version") manifest.version = "0.0.0"
    if (change === "target") manifest.artifacts[0]!.target = "linux-arm64"
    if (change === "digest") manifest.artifacts[0]!.sha256 = "0".repeat(64)
    await writeFile(join(data.cached, "manifest.json"), JSON.stringify(manifest))
    await expect(bindBackend(data.input)).rejects.toThrow("delivered manifest's native entry")
  }
})

test("rejects cache directory and executable symlinks with matching payload bytes", async () => {
  const directory = await fixture()
  const outside = join(directory.root, "redirected")
  await rename(directory.cached, outside)
  await symlink(outside, directory.cached, "dir")
  await expect(bindBackend(directory.input)).rejects.toThrow("exact product-managed cache")
  const file = await fixture()
  await rm(file.input.executable)
  await symlink(file.input.bundled, file.input.executable)
  await expect(bindBackend(file.input)).rejects.toThrow("regular file")
})

test("requires the delivered byte count and native architecture", async () => {
  const wrongSize = await fixture()
  await expect(bindBackend({ ...wrongSize.input, cli: { ...wrongSize.input.cli, bytes: wrongSize.input.cli.bytes + 1 } })).rejects.toThrow()
  const wrongArchitecture = await fixture(183)
  await expect(bindBackend(wrongArchitecture.input)).rejects.toThrow()
})
