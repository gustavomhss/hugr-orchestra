// Real, unsigned Linux packaged Desktop proof. No production corpus or approvals are installed.
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile, lstat } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { ROOT } from "@orchestra/omni-campaign/lib"
import { installCliArtifact } from "../../src/main/cli-install"
import { nativeCliTarget, readCliManifest } from "../../src/main/cli-artifacts"
import { verifyGenesisArtifact } from "../../src/main/genesis-artifact"
import { verifyPackagedCli } from "../../scripts/cli-packaging"
import { logs, provenance } from "./build"
import { proveGovernedFixture } from "./genesis-fixture"

if (!process.env.CI || process.platform !== "linux") throw new Error("Genesis package smoke requires Linux CI")
const built = provenance()
// Read the producer-owned metadata as a pinned build input, not a cross-module source import.
const runtimeMetadataPath = "apps/cli/script/genesis/runtime.json"
const runtimeMetadata = await readFile(path.join(ROOT, runtimeMetadataPath))
if (createHash("sha256").update(runtimeMetadata).digest("hex") !== built.sourceHashes[runtimeMetadataPath])
  throw new Error("Genesis runtime metadata differs from the packaged build input")
const { revision: runtimeRevision } = JSON.parse(runtimeMetadata.toString("utf8")) as { revision: unknown }
if (typeof runtimeRevision !== "string" || !/^[a-f0-9]{40}$/.test(runtimeRevision))
  throw new Error("Invalid Genesis runtime revision in packaged build input")
const resources = path.join(built.resources, "cli")
const target = nativeCliTarget(process.platform, process.arch)
const { version } = await readCliManifest(resources)
await verifyPackagedCli(resources, process.platform, process.arch, version)
const packaged = await verifyGenesisArtifact(resources, target, version)
if (((await lstat(packaged.path)).mode & 0o111) !== 0o111) throw new Error("Genesis companion lost executable bits")
const home = await mkdtemp(path.join(tmpdir(), "genesis-packaged-"))
try {
  const cache = path.join(home, "cache")
  const carrier = path.join(home, "carrier")
  const userData = path.join(home, "desktop")
  const project = path.join(home, "project")
  const bundle = path.join(home, "invalid-bundle")
  const query = path.join(carrier, "status.json")
  await Promise.all([cache, userData, project, bundle, path.join(carrier, ".atlas", "cas")].map((dir) => mkdir(dir, { recursive: true })))
  await writeFile(path.join(carrier, ".atlas", "genesis-generation"), "orchestra-atlas-genesis-generation/v1\n")
  await writeFile(query, "{}")
  const installed = await installCliArtifact(resources, target, cache)
  const reader = await verifyGenesisArtifact(path.dirname(installed.path), target, version)
  const env = {
    PATH: "/usr/bin:/bin", HOME: home, USER: "orchestra-ci",
    XDG_CONFIG_HOME: path.join(home, "config"),
    XDG_DATA_HOME: path.join(home, "data"),
    XDG_STATE_HOME: path.join(home, "state"),
    XDG_CACHE_HOME: path.join(home, "xdg-cache"),
    ORCHESTRA_DISABLE_MODELS_FETCH: "1",
  }
  async function run(args: string[], extraEnv: Record<string, string> = {}) {
    const child = Bun.spawn([installed.path, "genesis", ...args], {
      cwd: home, env: { ...env, ...extraEnv }, stdout: "pipe", stderr: "pipe", timeout: 60_000,
    })
    const [stdout, stderr, exit] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    return { stdout, stderr, exit }
  }
  const status = () => run(["generation-status", carrier, query])
  const healthy = async () => {
    const result = await status()
    if (result.exit !== 0 || JSON.parse(result.stdout).kind !== "status" || JSON.parse(result.stdout).generation !== null)
      throw new Error("Packaged CLI could not run its Genesis companion: " + JSON.stringify(result))
    return JSON.parse(result.stdout)
  }
  const before = await healthy()
  const refusal = await run(["install-bundle", project, bundle, userData])
  if (refusal.exit === 0 || await Bun.file(path.join(userData, "atlas-genesis", "registry.json")).exists())
    throw new Error("Invalid bundle was accepted")
  await writeFile(reader.path, "invalid companion fixture")
  const tampered = await status()
  if (tampered.exit === 0 || !tampered.stderr.includes("Genesis companion missing or failed integrity verification"))
    throw new Error("Tampered cache companion was not refused: " + JSON.stringify(tampered))
  await installCliArtifact(resources, target, cache)
  const repaired = await verifyGenesisArtifact(path.dirname(installed.path), target, version)
  const after = await healthy()
  if (repaired.sha256 !== packaged.sha256 || reader.sha256 !== packaged.sha256)
    throw new Error("Repaired reader differs from packaged reader")
  const governed = await proveGovernedFixture({ home, userData, project, binary: installed.path, cacheReader: repaired.path, packagedDigest: packaged.sha256, runtimeRevision, env, run })
  const receipt = { sourceSHA: built.sourceSHA, target, version, packagedSha256: packaged.sha256, governed,
    statusBefore: before, statusAfterRepair: after, invalidBundleExit: refusal.exit, tamperedReaderExit: tampered.exit,
    scope: "actual unsigned packaged Desktop CLI; empty carrier controls and synthetic five-scope fixture; no production documents activated" }
  await writeFile(path.join(logs, "genesis-companion.json"), JSON.stringify(receipt, null, 2) + "\n")
  console.log("GENESIS_PACKAGED_SMOKE " + JSON.stringify(receipt))
} finally {
  await rm(home, { recursive: true, force: true })
}
