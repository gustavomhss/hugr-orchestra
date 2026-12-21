import { appendFile, chmod, copyFile, cp, mkdir, readFile, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { provenance } from "../omni-smoke/build"
import { modelsManifest, verifyModelsManifest } from "@orchestra/script/models-snapshot"
import { digest, inventory, verifyDirectory } from "./package.manifest"
import type { Candidate } from "./package.manifest"

async function command(argv: string[]) {
  const child = Bun.spawn(argv, { stdout: "inherit", stderr: "inherit" })
  if (await child.exited !== 0) throw new Error(`CANDIDATE_ARCHIVE_COMMAND_FAILED: ${argv[0]}`)
}

function required(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`CANDIDATE_INPUT_MISSING: ${name}`)
  return value
}

async function main() {
  if (process.env.CI !== "true" || process.platform !== "linux" || process.arch !== "x64")
    throw new Error("CANDIDATE_REQUIRES_LINUX_X64_CI")
  const root = path.resolve(import.meta.dirname, "../../../..")
  const source = required("ATLAS_DELIVERY_SOURCE")
  const run = required("GITHUB_RUN_ID")
  const attempt = required("GITHUB_RUN_ATTEMPT")
  const version = required("ORCHESTRA_VERSION")
  const evidence = path.resolve(required("ATLAS_DELIVERY_EVIDENCE"))
  const output = path.resolve(required("ATLAS_DELIVERY_OUT"))
  const extracted = path.resolve(required("ATLAS_DELIVERY_EXTRACTED"))
  if (source !== process.env.GITHUB_SHA || !/^[a-f0-9]{40}$/.test(source) || !/^\d+$/.test(run) || !/^\d+$/.test(attempt) ||
    !/^\d+\.\d+\.\d+$/.test(version)) throw new Error("CANDIDATE_SOURCE_OR_VERSION_INVALID")
  if ([output, extracted].some((directory) => directory === root || directory.startsWith(root + path.sep)))
    throw new Error("CANDIDATE_MUST_LEAVE_BUILD_CHECKOUT")
  const build = provenance()
  if (build.sourceSHA !== source || build.os !== "linux" || build.arch !== "x64") throw new Error("CANDIDATE_BUILD_IDENTITY_MISMATCH")
  const original = path.dirname(build.executable)
  if (original !== path.join(root, "apps/desktop/dist/linux-unpacked")) throw new Error("CANDIDATE_UNEXPECTED_BUILD_ROOT")
  const bytes = await Bun.file(required("MODELS_DEV_API_JSON")).bytes()
  const models = modelsManifest({ sourceSha: source, version, lockfileSha256: await digest(path.join(root, "bun.lock")), bunVersion: process.versions.bun }, bytes)
  const modelsInputs = path.join(path.dirname(required("MODELS_DEV_API_JSON")), "models-inputs.json")
  verifyModelsManifest(JSON.parse(await readFile(modelsInputs, "utf8")), models)
  if (models.modelsSnapshotSha256 !== process.env.MODELS_DEV_API_SHA256) throw new Error("CANDIDATE_MODELS_DIGEST_MISMATCH")

  const candidateId = `atlas-linux-x64-${version}-beta-${source.slice(0, 12)}-${run}.${attempt}`
  const staging = path.join(required("RUNNER_TEMP"), `atlas-delivery-stage-${run}.${attempt}`)
  const candidate = path.join(staging, candidateId)
  await mkdir(staging, { recursive: false })
  await mkdir(candidate)
  await mkdir(output, { recursive: true })
  await mkdir(evidence, { recursive: true })
  await cp(original, path.join(candidate, "app"), { recursive: true, preserveTimestamps: true, verbatimSymlinks: true, force: false, errorOnExist: true })
  await mkdir(path.join(candidate, "provenance"))
  for (const name of ["launch.sh", "launch.shell"]) {
    await copyFile(path.join(import.meta.dirname, name), path.join(candidate, name))
    await chmod(path.join(candidate, name), 0o755)
  }
  await copyFile(path.join(root, "docs/guides/atlas-evaluation.md"), path.join(candidate, "README.md"))
  for (const name of ["build.json", "inputs.json"])
    await copyFile(path.join(root, "apps/desktop/.omni-desktop-evidence", name), path.join(candidate, "provenance", name))
  await writeFile(path.join(candidate, "provenance/models-api.json"), bytes)
  await copyFile(modelsInputs, path.join(candidate, "provenance/models-inputs.json"))
  const payload = await inventory(candidate)
  const sums = payload.flatMap((entry) => entry.kind === "file" ? [`${entry.sha256}  ${entry.path}\n`] : []).join("")
  await writeFile(path.join(candidate, "SHA256SUMS"), sums)
  const manifest: Candidate = {
    schemaVersion: 1, candidateId, source, tree: build.sourceTree, run, attempt, version, channel: "beta", platform: "linux", arch: "x64",
    executable: "app/ai.hugr.orchestra.beta", modelsSnapshotSha256: models.modelsSnapshotSha256,
    qualification: "pending-independent-review", files: await inventory(candidate),
  }
  const serialized = JSON.stringify(manifest, null, 2) + "\n"
  await writeFile(path.join(candidate, "CANDIDATE.json"), serialized)
  await verifyDirectory(candidate, serialized)
  const archive = path.join(output, `${candidateId}.tar.gz`)
  await command(["tar", "--format=posix", "-czf", archive, "-C", staging, candidateId])
  const archiveSha256 = await digest(archive)
  const archiveBytes = (await stat(archive)).size
  // A distinct, initially absent extraction root prevents the qualification from using build-output files.
  await mkdir(extracted, { recursive: false })
  if (await digest(archive) !== archiveSha256) throw new Error("CANDIDATE_ARCHIVE_CHANGED_BEFORE_EXTRACTION")
  await command(["tar", "--no-same-owner", "--same-permissions", "-xzf", archive, "-C", extracted])
  const delivered = path.join(extracted, candidateId)
  await verifyDirectory(delivered, serialized)
  const receipt = {
    schemaVersion: 1, candidateId, source, tree: build.sourceTree, version, channel: "beta", platform: "linux", arch: "x64", run, attempt,
    archive: path.basename(archive), archiveBytes, archiveSha256, manifestSha256: await digest(path.join(candidate, "CANDIDATE.json")),
    original, extracted: delivered, executable: path.join(delivered, manifest.executable),
    modelsSnapshotSha256: models.modelsSnapshotSha256, payloadEntries: manifest.files.length,
    verification: "exact inventory, byte hashes, modes and symlink targets matched after separate extraction",
    qualification: "pending-independent-review", createdAt: new Date().toISOString(),
  }
  await writeFile(path.join(output, "CANDIDATE.json"), serialized)
  await writeFile(path.join(output, "SHA256SUMS"), `${archiveSha256}  ${path.basename(archive)}\n${receipt.manifestSha256}  CANDIDATE.json\n`)
  await writeFile(path.join(output, "ARCHIVE-RECEIPT.json"), JSON.stringify(receipt, null, 2) + "\n")
  await copyFile(path.join(output, "ARCHIVE-RECEIPT.json"), path.join(evidence, "archive-receipt.json"))
  await writeFile(path.join(evidence, "candidate-manifest.json"), serialized)
  await appendFile(required("GITHUB_ENV"), `ATLAS_DELIVERY_EXECUTABLE=${receipt.executable}\nATLAS_DELIVERY_CANDIDATE=${delivered}\n`)
  console.log(JSON.stringify({ candidateId, source, archiveBytes, archiveSha256, extractedVerified: true, qualification: receipt.qualification }))
}

await main()
