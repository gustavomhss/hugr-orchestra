import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import path from "node:path"

assert.equal(process.platform, "darwin")
const target = process.env.SIGNED_LEAN_TARGET ?? "arm64"
assert.ok(target === "arm64" || target === "x64")
assert.equal(process.arch, target)
assert.ok(process.env.CI === "true" && process.env.GITHUB_RUN_ID && process.env.RUNNER_TEMP)
const version = process.env.SIGNED_LEAN_VERSION ?? ""
const sourceSHA = process.env.SIGNED_LEAN_SHA ?? ""
const producerRun = process.env.SIGNED_LEAN_RUN ?? ""
const producerAttempt = process.env.SIGNED_LEAN_PRODUCER_ATTEMPT ?? ""
assert.match(version, /^\d+\.\d+\.\d+$/)
assert.match(sourceSHA, /^[0-9a-f]{40}$/)
assert.match(producerRun, /^[1-9]\d*$/)
assert.match(producerAttempt, /^[1-9]\d*$/)

function run(command: string, ...args: string[]) {
  const result = Bun.spawnSync([command, ...args], { stdout: "pipe", stderr: "pipe", timeout: 120_000 })
  const output = result.stdout.toString() + result.stderr.toString()
  assert.equal(result.exitCode, 0, `${command} failed: ${output}`)
  return output.trim()
}

async function sha256(file: string) {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest("hex")
}

assert.equal(run("git", "rev-parse", "HEAD"), sourceSHA)
assert.equal(run("git", "status", "--porcelain", "--untracked-files=no"), "", "signed proof needs the original candidate checkout")
const sourceTree = run("git", "rev-parse", "HEAD^{tree}")
const file = `orchestra-desktop-mac-${target}.dmg`
const dmg = path.join(process.env.RUNNER_TEMP, "lean-signed-desktop", file)
const installerSha256 = await sha256(dmg)
if (target === "arm64") {
  const checksums = await Bun.file(path.join(process.env.RUNNER_TEMP, "lean-signed-feed", "SHA256SUMS")).text()
  const expected = checksums.split("\n").flatMap((line) => {
    const match = /^([0-9a-f]{64}) [ *]([^/]+)$/.exec(line)
    return match?.[2] === file && match[1] ? [match[1]] : []
  })
  assert.equal(expected.length, 1, "candidate feed must identify exactly one Apple Silicon DMG")
  assert.equal(installerSha256, expected[0], "DMG differs from the producer's final feed receipt")
} else {
  assert.match(process.env.SIGNED_LEAN_INTEL_ARTIFACT_ID ?? "", /^[1-9]\d*$/)
  assert.match(process.env.SIGNED_LEAN_INTEL_ARTIFACT_DIGEST ?? "", /^sha256:[0-9a-f]{64}$/)
}
run("codesign", "--verify", "--verbose=2", dmg)
run("xcrun", "stapler", "validate", dmg)

const root = await mkdtemp(path.join(process.env.RUNNER_TEMP, "orchestra-signed-lean-"))
const mount = path.join(root, "mount")
const appName = "HuGR Orchestra.app"
const app = path.join(root, appName)
await mkdir(mount)
run("hdiutil", "attach", dmg, "-readonly", "-nobrowse", "-mountpoint", mount)
try {
  run("ditto", path.join(mount, appName), app)
} finally {
  run("hdiutil", "detach", mount)
}
const bundle = path.join(app, "Contents")
const plist = path.join(bundle, "Info.plist")
assert.equal(run("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleShortVersionString", plist), version)
assert.equal(run("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleExecutable", plist), "HuGR Orchestra")
const executable = path.join(bundle, "MacOS", "HuGR Orchestra")
const resources = path.join(bundle, "Resources")
run("lipo", "-verify_arch", target === "x64" ? "x86_64" : "arm64", executable)
run("codesign", "--verify", "--deep", "--strict", "--verbose=2", app)
const signingIdentity = run("codesign", "-dv", "--verbose=4", app)
assert.match(signingIdentity, /^Authority=Developer ID Application:/m)
const gatekeeper = run("spctl", "-a", "-t", "exec", "-vv", app)
assert.match(gatekeeper, /^source=Notarized Developer ID/m)
const [executableSha256, archiveSha256, addonSha256, supervisorSha256] = await Promise.all([
  sha256(executable),
  sha256(path.join(resources, "app.asar")),
  sha256(path.join(resources, "omni", "hugr_omni.node")),
  sha256(path.join(resources, "omni", "hugr-omni-supervisor")),
])
const manifest = {
  sourceSHA, sourceTree, version, producerRun, producerAttempt, proofRun: process.env.GITHUB_RUN_ID, proofSHA: process.env.GITHUB_SHA,
  os: process.platform, arch: process.arch, executable, resources,
  scope: target === "arm64" ? "original signed and notarized Apple Silicon release DMG" : "original signed Intel build preflight",
  intelArtifact: target === "x64" ? { id: process.env.SIGNED_LEAN_INTEL_ARTIFACT_ID, digest: process.env.SIGNED_LEAN_INTEL_ARTIFACT_DIGEST } : undefined,
  installer: file, installerSha256, installerBytes: Bun.file(dmg).size,
  executableSha256, archiveSha256, addonSha256, supervisorSha256,
  developerID: /^Authority=(Developer ID Application: .+)$/m.exec(signingIdentity)?.[1],
  teamID: /^TeamIdentifier=(.+)$/m.exec(signingIdentity)?.[1],
  checks: { notarization: "pass", installerSignature: "pass", signature: "pass", gatekeeper: "pass", bundleVersion: "pass", architecture: "pass" },
}
const evidence = path.join("apps", "desktop", ".omni-desktop-evidence")
await mkdir(evidence, { recursive: true })
await writeFile(path.join(evidence, "build.json"), JSON.stringify(manifest, null, 2) + "\n")
console.log(`SIGNED_LEAN_DESKTOP ${JSON.stringify(manifest)}`)
