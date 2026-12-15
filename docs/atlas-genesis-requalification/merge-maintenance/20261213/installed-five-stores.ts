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

const scratch = path.join(process.env.RUNNER_TEMP!, "atlas-five")
const installed = await installCliArtifact(resources, target, path.join(scratch, "cache"))
const reader = await verifyGenesisArtifact(path.dirname(installed.path), target, version)
if (reader.sha256 !== packaged.sha256) throw new Error("Installed reader differs from package")
await writeFile(path.join(scratch,"desktop.json"),JSON.stringify({ cli:installed.path, version, target, runtimeRevision,
  source: built.sourceSHA, readerSha256: reader.sha256, desktopSha256: built.executableSha256 }))
