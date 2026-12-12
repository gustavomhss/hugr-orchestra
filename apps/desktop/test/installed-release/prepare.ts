import assert from "node:assert/strict"
import { constants, lstatSync } from "node:fs"
import { appendFile, copyFile, mkdir, mkdtemp, realpath } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import { recordedCommand } from "../atlas-platform-delivery/install.command"
import { fileReceipt, writeJSON } from "../atlas-platform-delivery/package.manifest"
import { requireCI, required } from "../atlas-platform-delivery/platforms"

const productName = "HuGR Orchestra"
const appId = "ai.hugr.orchestra"

async function main() {
  requireCI()
  const platform = process.platform
  assert.ok(platform === "darwin" || platform === "win32", "Expected a macOS or Windows runner")
  const arch = required("ORCHESTRA_RELEASE_ARCH")
  assert.ok(arch === "arm64" || arch === "x64")
  assert.equal(process.arch, arch, "Runner architecture differs from the release target")

  const source = required("ORCHESTRA_RELEASE_SOURCE")
  const tree = required("ORCHESTRA_RELEASE_TREE")
  const version = required("ORCHESTRA_RELEASE_VERSION")
  const producerRun = required("ORCHESTRA_RELEASE_RUN")
  const producerAttempt = required("ORCHESTRA_RELEASE_ATTEMPT")
  const proofRun = required("GITHUB_RUN_ID")
  const proofAttempt = required("GITHUB_RUN_ATTEMPT")
  for (const hash of [source, tree]) assert.match(hash, /^[0-9a-f]{40}$/)
  for (const id of [producerRun, producerAttempt, proofRun, proofAttempt]) assert.match(id, /^[1-9]\d*$/)
  assert.match(version, /^\d+\.\d+\.\d+$/)

  const runnerTemp = await realpath(required("RUNNER_TEMP"))
  const [evidence, packageDir, feedDir] = await Promise.all([
    runnerDirectory(runnerTemp, "ORCHESTRA_DELIVERY_EVIDENCE"),
    runnerDirectory(runnerTemp, "ORCHESTRA_RELEASE_PACKAGE_DIR"),
    runnerDirectory(runnerTemp, "ORCHESTRA_RELEASE_FEED_DIR"),
  ])
  const [commit, checkoutTree, status] = await Promise.all([
    recordedCommand(evidence, "source-commit", ["git", "rev-parse", "HEAD"]),
    recordedCommand(evidence, "source-tree", ["git", "rev-parse", "HEAD^{tree}"]),
    recordedCommand(evidence, "source-status", ["git", "status", "--porcelain", "--untracked-files=no"]),
  ])
  assert.equal(commit.stdout.trim(), source)
  assert.equal(checkoutTree.stdout.trim(), tree)
  assert.equal(status.stdout.trim(), "", "Preparation requires the exact unmodified tracked source")

  const target = `${platform === "darwin" ? "mac" : "win"}-${arch}`
  const name = `orchestra-desktop-${target}.${platform === "darwin" ? "dmg" : "exe"}`
  const installer = await fileReceipt(path.join(packageDir, name))
  const checksumFile = path.join(evidence, "producer-SHA256SUMS")
  await copyFile(path.join(feedDir, "SHA256SUMS"), checksumFile, constants.COPYFILE_EXCL)
  const expectedHashes = (await Bun.file(checksumFile).text()).split(/\r?\n/).flatMap((line) => {
    const entry = /^([0-9a-f]{64}) [ *]([^/\\]+)$/.exec(line)
    return entry?.[2] === name ? [entry[1]] : []
  })
  assert.equal(expectedHashes.length, 1, `The producer checksum list must identify exactly one ${name}`)
  assert.equal(installer.sha256, expectedHashes[0], "Installer bytes differ from the release-desktop producer feed")

  const installed = platform === "darwin"
    ? await installMac(installer.path, runnerTemp, evidence, arch, version)
    : await installWindows(installer.path, runnerTemp, evidence, arch, version)
  const receipt = await writeJSON(path.join(evidence, "install.json"), {
    schemaVersion: 1, source, tree, platform, arch, version, appId, producerRun, producerAttempt, proofRun, proofAttempt,
    producerArtifacts: { installer: `desktop-${target}`, feed: "release-desktop-feed", checksumFile: await fileReceipt(checksumFile) },
    installedRoot: installed.root, resources: installed.resources,
    installer,
    executable: await fileReceipt(installed.executable),
    archive: await fileReceipt(path.join(installed.resources, "app.asar")),
    trust: installed.trust, installation: installed.details,
  })
  await appendFile(required("GITHUB_ENV"), [
    `ORCHESTRA_INSTALLED_EXECUTABLE=${installed.executable}`,
    `ORCHESTRA_INSTALLED_RESOURCES=${installed.resources}`,
    `ORCHESTRA_INSTALL_RECEIPT=${receipt.path}`,
    "",
  ].join("\n"))
  console.log(`Installed ${name} from release-desktop run ${producerRun}, attempt ${producerAttempt}. Receipt ${receipt.path}`)
}

async function runnerDirectory(runnerTemp: string, name: string) {
  const supplied = required(name)
  assert.ok(path.isAbsolute(supplied), `${name} must be absolute`)
  const resolved = await realpath(supplied)
  const relative = path.relative(runnerTemp, resolved)
  assert.ok(relative && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative), `${name} must be under RUNNER_TEMP`)
  return resolved
}

async function installMac(installer: string, runnerTemp: string, evidence: string, arch: "x64" | "arm64", version: string) {
  const applications = path.join(homedir(), "Applications")
  const root = path.join(applications, `${productName}.app`)
  for (const existing of [root, path.join("/Applications", `${productName}.app`)]) {
    const info = lstatSync(existing, { throwIfNoEntry: false })
    assert.equal(info, undefined, `Expected a clean runner, found ${existing}`)
  }
  await recordedCommand(evidence, "dmg-signature", ["/usr/bin/codesign", "--verify", "--verbose=2", installer])
  await recordedCommand(evidence, "dmg-notarization", ["/usr/bin/xcrun", "stapler", "validate", installer])
  await mkdir(applications, { recursive: true })
  const mount = await mkdtemp(path.join(runnerTemp, "orchestra-release-dmg-"))
  await recordedCommand(evidence, "mount-dmg", ["/usr/bin/hdiutil", "attach", installer, "-readonly", "-nobrowse", "-mountpoint", mount])
  try {
    await recordedCommand(evidence, "install-dmg-app", ["/usr/bin/ditto", "--rsrc", "--extattr", "--acl", path.join(mount, path.basename(root)), root])
  } finally {
    await recordedCommand(evidence, "detach-dmg", ["/usr/bin/hdiutil", "detach", mount])
  }

  const bundle = path.join(root, "Contents")
  const plist = path.join(bundle, "Info.plist")
  for (const [key, expected] of [["CFBundleIdentifier", appId], ["CFBundleShortVersionString", version], ["CFBundleExecutable", productName]] as const) {
    const result = await recordedCommand(evidence, `plist-${key.toLowerCase()}`, ["/usr/libexec/PlistBuddy", "-c", `Print :${key}`, plist])
    assert.equal(result.stdout.trim(), expected)
  }
  const executable = path.join(bundle, "MacOS", productName)
  await recordedCommand(evidence, "app-architecture", ["/usr/bin/lipo", executable, "-verify_arch", arch === "x64" ? "x86_64" : "arm64"])
  await recordedCommand(evidence, "app-signature", ["/usr/bin/codesign", "--verify", "--deep", "--strict", "--verbose=2", root])
  const identity = await recordedCommand(evidence, "app-signing-identity", ["/usr/bin/codesign", "-dv", "--verbose=4", root])
  const signature = `${identity.stdout}\n${identity.stderr}`
  const developerId = /^Authority=(Developer ID Application: .+)$/m.exec(signature)?.[1]
  const teamId = /^TeamIdentifier=(.+)$/m.exec(signature)?.[1]
  assert.ok(developerId && teamId && teamId !== "not set", "Installed app lacks an Apple Developer ID identity")
  const gatekeeper = await recordedCommand(evidence, "app-gatekeeper", ["/usr/sbin/spctl", "-a", "-t", "exec", "-vv", root])
  assert.match(`${gatekeeper.stdout}\n${gatekeeper.stderr}`, /^source=Notarized Developer ID/m)
  return { root, executable, resources: path.join(bundle, "Resources"),
    trust: { qualification: "signed-notarized", developerId, teamId, dmgSignature: "verified", dmgStaple: "validated",
      appSignature: "verified", appGatekeeper: "Notarized Developer ID" },
    details: { method: "readonly-dmg-ditto-install", volumeDetached: true, metadataPreserved: true },
  }
}

async function installWindows(installer: string, runnerTemp: string, evidence: string, arch: "x64" | "arm64", version: string) {
  const script = path.join(import.meta.dir, "prepare-windows.ps1")
  const root = path.join(runnerTemp, "orchestra-release-install")
  const result = await recordedCommand(evidence, "nsis-install", ["pwsh", "-NoLogo", "-NoProfile", "-NonInteractive", "-File", script,
    "-Installer", installer, "-InstallRoot", root, "-ExpectedVersion", version, "-ExpectedArch", arch])
  const observed: { installedRoot: string; installerSignature: string; executableSignature: string; [key: string]: unknown } = JSON.parse(result.stdout)
  for (const status of [observed.installerSignature, observed.executableSignature]) {
    assert.ok(status === "NotSigned" || status === "Valid", `Unexpected Windows Authenticode status ${status}`)
  }
  return { root: observed.installedRoot, executable: path.join(observed.installedRoot, `${productName}.exe`),
    resources: path.join(observed.installedRoot, "resources"),
    trust: { qualification: observed.installerSignature === "NotSigned" ? "unsigned-functional" : "signed-functional",
      installerAuthenticode: observed.installerSignature, executableAuthenticode: observed.executableSignature },
    details: { method: "native-nsis-silent-per-user", ...observed },
  }
}

if (import.meta.main) await main()
