import assert from "node:assert/strict"
import { lstat, readFile, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { nativeCliTarget, readCliManifest, verifyCliArtifact } from "../../src/main/cli-artifact-integrity"
import { fileReceipt } from "../atlas-platform-delivery/package.manifest"
import { binaryArchitecture } from "./launch.binary"

/** Observe the product's verified cache; the journey never installs or copies its backend. */
export async function bindBackend(input: {
  executable: string; bundled: string; userData: string; evidencePrefix: string; version: string;
  target: { platform: "darwin" | "linux" | "win32"; arch: "x64" | "arm64" };
  cli: { target: string; bytes: number; sha256: string };
}) {
  assert.equal(input.cli.target, nativeCliTarget(input.target.platform, input.target.arch))
  assert.equal((await lstat(input.executable)).isFile(), true, "The live backend must name a regular file, not a symlink")
  const bundledDirectory = path.dirname(await realpath(input.bundled))
  const source = await retainManifest(bundledDirectory, `${input.evidencePrefix}-bundled-manifest.json`)
  assert.equal(source.value.version, input.version)
  const selected = source.value.artifacts.find((entry) => entry.target === input.cli.target)
  assert.ok(selected, "The delivered manifest must contain the native backend")
  const artifact: typeof source.value.artifacts[number] = selected
  assert.equal(artifact.file, path.basename(input.bundled))
  assert.equal(artifact.sha256, input.cli.sha256)
  const pin = { file: artifact.file, sha256: input.cli.sha256, version: input.version }
  const bundled = await verifyCliArtifact(bundledDirectory, input.cli.target, pin)
  assert.equal(bundled.path, await realpath(input.bundled))
  assert.equal((await lstat(bundled.path)).size, input.cli.bytes)
  const actual = await realpath(input.executable)
  const binding = await (async () => {
    if (actual === bundled.path) return { location: "delivered-bundle", cachedManifest: null, cacheDirectory: null }
    assert.ok(input.target.platform === "linux" || input.target.platform === "win32",
      "The packaged macOS owned backend must remain in its delivered bundle")
    assert.equal((await lstat(input.userData)).isDirectory(), true, "The native profile must be a real directory")
    // cli-install.ts publishes this exact manifest/version/target/digest-named directory.
    const cacheRoot = path.join(await realpath(input.userData), "cli")
    const cacheDirectory = path.join(cacheRoot, `${input.version.replace(/[^a-zA-Z0-9._-]/g, "-")}-${input.cli.target}-${input.cli.sha256}`)
    const expected = path.join(cacheDirectory, artifact.file)
    assert.equal(actual, expected, "The backend must be the bundle or its exact product-managed cache")
    for (const directory of [cacheRoot, cacheDirectory]) {
      assert.equal((await lstat(directory)).isDirectory(), true, "The backend cache must not traverse symlinks or junctions")
      assert.equal(await realpath(directory), directory, "The backend cache must stay within its native profile")
    }
    const cached = await retainManifest(cacheDirectory, `${input.evidencePrefix}-cached-manifest.json`)
    assert.deepEqual(cached.value, { ...source.value, artifacts: [artifact] }, "The cache manifest must be the delivered manifest's native entry")
    const verified = await verifyCliArtifact(cacheDirectory, input.cli.target, pin)
    assert.equal(verified.path, expected)
    assert.equal(await realpath(verified.path), actual)
    return { location: "product-managed-cache", cachedManifest: cached.original, cacheDirectory }
  })()
  const liveFile = await fileReceipt(input.executable)
  assert.equal(liveFile.bytes, input.cli.bytes)
  assert.equal(liveFile.sha256, input.cli.sha256)
  const architecture = await binaryArchitecture(input.executable)
  assert.equal(architecture.arch, input.target.arch)
  return { ...binding, executable: actual, liveFile, architecture, target: input.cli.target,
    version: input.version, nativeArtifact: artifact, bundledExecutable: bundled.path, bundledManifest: source.original,
    scope: "Read-only binding of the owned live backend to delivered bytes or the product's exact native-profile cache; the driver creates neither executable nor cache" }
}

async function retainManifest(directory: string, output: string) {
  const bytes = await readFile(path.join(directory, "manifest.json"))
  const value = await readCliManifest(directory)
  assert.deepEqual(JSON.parse(bytes.toString("utf8")), value, "The retained manifest must match the verified manifest")
  await writeFile(output, bytes, { flag: "wx" })
  return { value, original: await fileReceipt(output) }
}
