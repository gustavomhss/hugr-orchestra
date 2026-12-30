import assert from "node:assert/strict"
import { access, chmod, copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { nativeCliTarget, readCliManifest } from "../../src/main/cli-artifacts"
import { git, payloadPaths, unpackedRoot } from "./build"
import { recordedCommand } from "./install.command"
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
    const files = format === "AppImage" ? await appImageInventory(artifact, payload, evidence) : await inventory(payload)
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
      omni: await Promise.all(["hugr_fabric.node", target.platform === "win32" ? "hugr-fabric-supervisor.exe" : "hugr-fabric-supervisor"].map((name) => fileReceipt(path.join(payload, paths.resources, "omni", name)))),
      signingFinishedBeforeHash: true, packageCollectedAt: new Date().toISOString(),
      appImageMetadataOnlyExtraction: format === "AppImage", qualification: "pending-independent-review",
      appImageFilesystemMetadata: format === "AppImage" ? await fileReceipt(path.join(evidence, "appimage-filesystem-metadata.json")) : null,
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

async function appImageInventory(artifact: string, payload: string, evidence: string) {
  await chmod(artifact, 0o755)
  await mkdir(path.dirname(payload), { recursive: false })
  // Runtime 12 extraction creates directories as 0700 without restoring their SquashFS inode modes.
  // Retain that extraction for bytes/links; the original filesystem listing is the mode authority.
  const commands = path.join(evidence, "appimage-metadata")
  await recordedCommand(commands, "runtime-extract", [artifact, "--appimage-extract"], { cwd: path.dirname(payload) })
  const extracted = await inventory(payload)
  const offset = (await recordedCommand(commands, "filesystem-offset", [artifact, "--appimage-offset"])).stdout.trim()
  assert.match(offset, /^[0-9]+$/)
  const original = await fileReceipt(artifact)
  assert.ok(Number.isSafeInteger(Number(offset)) && Number(offset) > 0 && Number(offset) < original.bytes)
  await recordedCommand(commands, "filesystem-version-and-stat", ["unsquashfs", "-version", "-offset", offset, "-stat", artifact])
  const listing = await recordedCommand(commands, "filesystem-listing", ["unsquashfs", "-offset", offset, "-lln", "-dest", "squashfs-root", artifact])
  const rows = listing.stdout.split("\n").filter((line) => /^[bcdlps-][rwxstST-]{9}\s/.test(line)).map((line) => {
    // unsquashfs 4.6.1 print_filename: mode, numeric uid/gid, size, date/time, exact pathname/link.
    const match = /^([bcdlps-][r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-])\s+[0-9]+\/[0-9]+\s+([0-9]+)\s+[0-9]{4}-[0-9]{2}-[0-9]{2}\s+[0-9]{2}:[0-9]{2}\s+(.+)$/.exec(line)
    assert.ok(match, `Unsupported SquashFS metadata row: ${line}`)
    const permissions = match[1]!
    const mode = [...permissions.slice(1)].reduce((mode, bit, index) => mode | (bit === "-" || bit === "S" || bit === "T" ? 0 : 1 << (8 - index)), 0)
      | (/[sS]/.test(permissions[3]!) ? 0o4000 : 0) | (/[sS]/.test(permissions[6]!) ? 0o2000 : 0) | (/[tT]/.test(permissions[9]!) ? 0o1000 : 0)
    return { displayPath: match[3]!, kind: permissions[0], mode, bytes: Number(match[2]) }
  })
  const byPath = new Map(rows.map((row) => [row.displayPath, row]))
  assert.equal(byPath.size, rows.length, "Duplicate SquashFS metadata path")
  assert.equal(rows.length, extracted.length + 1, "SquashFS listing and extracted inventory differ")
  assert.equal(byPath.get("squashfs-root")?.kind, "d", "SquashFS root metadata missing")
  const files = extracted.map((entry) => {
    const displayPath = `squashfs-root/${entry.path}${entry.kind === "symlink" ? ` -> ${entry.target}` : ""}`
    const row = byPath.get(displayPath)
    assert.ok(row, `SquashFS entry missing: ${entry.path}`)
    assert.equal(row.kind, entry.kind === "directory" ? "d" : entry.kind === "file" ? "-" : "l", `SquashFS entry type changed: ${entry.path}`)
    if (entry.kind === "file") assert.equal(row.bytes, entry.bytes, `SquashFS file length changed: ${entry.path}`)
    return { ...entry, mode: row.mode }
  })
  assert.equal(await digest(artifact), original.sha256, "AppImage changed during metadata inspection")
  await writeJSON(path.join(evidence, "appimage-filesystem-metadata.json"), {
    schemaVersion: 1, source: required("ATLAS_DELIVERY_SOURCE"), tree: git("rev-parse", "HEAD^{tree}"),
    artifact: original, offset: Number(offset), modeAuthority: "Final SquashFS inode modes from unsquashfs -lln; no mode normalization",
    listing: await fileReceipt(path.join(commands, "installation-commands", "filesystem-listing.stdout.txt")),
    extractedInventory: extracted, filesystemInventory: files,
  })
  return files
}

if (import.meta.main) await main()
