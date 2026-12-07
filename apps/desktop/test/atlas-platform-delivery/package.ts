import assert from "node:assert/strict"
import { access, chmod, copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { nativeCliTarget, readCliManifest } from "../../src/main/cli-artifacts"
import { command, git, payloadPaths, unpackedRoot } from "./build"
import { digest, fileReceipt, inventory, validateCandidate, writeJSON } from "./package.manifest"
import type { CandidateIdentity, NativeCandidate } from "./package.manifest"
import { appId, requireCI, required, targetById } from "./platforms"

async function main() {
  requireCI()
  const target = targetById(required("ATLAS_NATIVE_TARGET"))
  assert.equal(process.platform, target.platform)
  assert.equal(process.arch, target.arch)
  const desktop = path.resolve(import.meta.dirname, "../..")
  const root = path.resolve(desktop, "../..")
  const evidence = required("ATLAS_DELIVERY_EVIDENCE")
  const out = required("ATLAS_DELIVERY_OUT")
  if (process.argv[2] === "diagnostics") {
    const files = await readdir(path.join(desktop, "dist")).catch(() => [])
    for (const format of target.formats) {
      const extension = format === "nsis" ? "exe" : format
      const matches = files.filter((name) => name.startsWith("orchestra-desktop-") && name.endsWith(`.${extension}`))
      if (matches.length !== 1) continue
      const output = path.join(out, `${target.id}-${format}`)
      if (await access(path.join(output, "NATIVE-CANDIDATE.json")).then(() => true, () => false)) continue
      await mkdir(output, { recursive: true })
      const original = path.join(desktop, "dist", matches[0]!)
      await copyFile(original, path.join(output, matches[0]!))
      await writeJSON(path.join(output, "DIAGNOSTIC-ONLY.json"), { source: required("ATLAS_DELIVERY_SOURCE"), target: target.id,
        format, original: await fileReceipt(original), qualification: "NOT_QUALIFIED", reason: "Producer did not finish final signing, provenance or packaging; original earlier bytes retained for diagnosis" })
    }
    return
  }
  const prepared = JSON.parse(await readFile(path.join(evidence, "build-prepared.json"), "utf8"))
  assert.equal(prepared.source, required("ATLAS_DELIVERY_SOURCE"))
  assert.equal(prepared.tree, git("rev-parse", "HEAD^{tree}"))
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "")
  const identity: CandidateIdentity = {
    source: prepared.source, tree: prepared.tree, version: required("ORCHESTRA_VERSION"), channel: "beta",
    modelsSnapshotSha256: required("MODELS_DEV_API_SHA256"), runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT"),
    signingMode: required("ATLAS_NATIVE_SIGNING_MODE") === "signed" ? "signed" : "functional",
  }
  const paths = payloadPaths(target.platform)
  const native = nativeCliTarget(target.platform, target.arch)
  for (const format of target.formats) {
    const extension = format === "nsis" ? "exe" : format
    const matches = (await readdir(path.join(desktop, "dist"))).filter((name) => name.startsWith("orchestra-desktop-") && name.endsWith(`.${extension}`))
    assert.equal(matches.length, 1, `Expected exactly one ${format} artifact`)
    const original = path.join(desktop, "dist", matches[0]!)
    const cellId = `${target.id}-${format}`
    const output = path.join(out, cellId)
    await mkdir(output, { recursive: true })
    const artifact = path.join(output, matches[0]!)
    await copyFile(original, artifact)
    assert.equal(await digest(original), await digest(artifact), "Installer changed while copying")
    const payload = format === "AppImage" ? path.join(required("RUNNER_TEMP"), "atlas-appimage-inventory", "squashfs-root") : unpackedRoot(target.platform, target.arch, desktop)
    if (format === "AppImage") {
      await chmod(artifact, 0o755)
      await mkdir(path.dirname(payload), { recursive: false })
      // Metadata only. The consumer must execute the original FUSE AppImage, never this extracted tree.
      await command([artifact, "--appimage-extract"], path.dirname(payload))
    }
    const files = await inventory(payload)
    const cliManifest = await readCliManifest(path.join(payload, paths.resources, "cli"))
    assert.equal(cliManifest.version, identity.version)
    const cli = cliManifest.artifacts.find((entry) => entry.target === native)
    assert.ok(cli)
    const cliRelative = `${paths.resources}/cli/${cli.file}`
    const mainReceipt = await fileReceipt(path.join(payload, paths.main))
    const cliReceipt = await fileReceipt(path.join(payload, cliRelative))
    assert.equal(cliReceipt.sha256, cli.sha256)
    if (format === "AppImage") {
      const canonical = unpackedRoot(target.platform, target.arch, desktop)
      for (const file of [paths.main, cliRelative, `${paths.resources}/app.asar`])
        assert.equal(await digest(path.join(payload, file)), await digest(path.join(canonical, file)), `Final AppImage differs from canonical payload: ${file}`)
    }
    const finalBuild = await writeJSON(path.join(output, "BUILD-RECEIPT.json"), {
      ...prepared, cellId, candidate: identity, finalPayloadRoot: payload, finalPayloadEntries: files.length,
      main: mainReceipt, cli: cliReceipt, appAsar: await fileReceipt(path.join(payload, paths.resources, "app.asar")),
      omni: await Promise.all(["hugr_omni.node", target.platform === "win32" ? "hugr-omni-supervisor.exe" : "hugr-omni-supervisor"].map((name) => fileReceipt(path.join(payload, paths.resources, "omni", name)))),
      signingFinishedBeforeHash: true, packageCollectedAt: new Date().toISOString(),
      appImageMetadataOnlyExtraction: format === "AppImage", qualification: "pending-independent-review",
    })
    const packaged = await fileReceipt(artifact)
    const candidate: NativeCandidate = {
      schemaVersion: 1, cellId, candidate: identity, target: { platform: target.platform, arch: target.arch, format }, appId,
      package: { ...packaged, path: path.basename(packaged.path) },
      expectedMain: { relativePath: paths.main, bytes: mainReceipt.bytes, sha256: mainReceipt.sha256 },
      resourcesRelativePath: paths.resources,
      cli: { target: native, relativePath: cliRelative, bytes: cliReceipt.bytes, sha256: cliReceipt.sha256 },
      payload: files, provenance: { ...finalBuild, path: "BUILD-RECEIPT.json" }, qualification: "pending-independent-review",
    }
    validateCandidate(candidate)
    const manifest = await writeJSON(path.join(output, "NATIVE-CANDIDATE.json"), candidate)
    await copyFile(path.join(root, "docs/guides/atlas-native-evaluation.md"), path.join(output, "README.md"))
    await writeFile(path.join(output, "SHA256SUMS"), `${packaged.sha256}  ${candidate.package.path}\n${manifest.sha256}  NATIVE-CANDIDATE.json\n${finalBuild.sha256}  BUILD-RECEIPT.json\n${await digest(path.join(output, "README.md"))}  README.md\n`, { flag: "wx" })
    const publicFiles = await Promise.all((await readdir(output)).map((name) => fileReceipt(path.join(output, name))))
    assert.ok(publicFiles.reduce((bytes, file) => bytes + file.bytes, 0) < 511 * 1024 * 1024, "Each original payload and metadata must fit one 512 MiB delivery file with ZIP overhead")
    await copyFile(manifest.path, path.join(evidence, `${cellId}-NATIVE-CANDIDATE.json`))
    console.log(JSON.stringify({ cellId, package: candidate.package, source: identity.source, tree: identity.tree, qualification: candidate.qualification }))
  }
}

if (import.meta.main) await main()
