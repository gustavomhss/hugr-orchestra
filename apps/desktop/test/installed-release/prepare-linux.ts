import assert from "node:assert/strict"
import { constants } from "node:fs"
import { copyFile, mkdir, readFile, realpath } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { recordedCommand } from "../atlas-platform-delivery/install.command"
import { fileReceipt, writeJSON } from "../atlas-platform-delivery/package.manifest"
import { requireCI, required } from "../atlas-platform-delivery/platforms"

requireCI()
assert.equal(`${process.platform}-${process.arch}`, "linux-x64")
assert.notEqual(process.getuid?.(), 0)
const distro = await readFile("/etc/os-release", "utf8")
assert.match(distro, /^ID=ubuntu$/m)
assert.match(distro, /^VERSION_ID="22\.04"$/m)

const temp = await realpath(required("RUNNER_TEMP"))
const evidence = join(temp, "evidence")
assert.equal(evidence, required("ORCHESTRA_DELIVERY_EVIDENCE"))
await mkdir(evidence)
const source = required("ORCHESTRA_RELEASE_SOURCE")
const tree = required("ORCHESTRA_RELEASE_TREE")
const version = required("ORCHESTRA_RELEASE_VERSION")
const producerRun = required("ORCHESTRA_RELEASE_RUN")
const producerAttempt = required("ORCHESTRA_RELEASE_ATTEMPT")
assert.equal(source, required("GITHUB_SHA"))
for (const hash of [source, tree]) assert.match(hash, /^[0-9a-f]{40}$/)
assert.match(version, /^\d+\.\d+\.\d+$/)
assert.match(producerRun, /^[1-9]\d*$/)
assert.equal(producerAttempt, "1")

const [commit, checkoutTree, status] = await Promise.all([
  recordedCommand(evidence, "source-commit", ["git", "rev-parse", "HEAD"]),
  recordedCommand(evidence, "source-tree", ["git", "rev-parse", "HEAD^{tree}"]),
  recordedCommand(evidence, "source-status", ["git", "status", "--porcelain", "--untracked-files=no"]),
])
assert.equal(commit.stdout.trim(), source)
assert.equal(checkoutTree.stdout.trim(), tree)
assert.equal(status.stdout.trim(), "", "The consumer must use the unmodified release checkout")

const name = "orchestra-desktop-linux-amd64.deb"
const installer = await fileReceipt(join(temp, "installer", name))
const manifest = join(evidence, "producer-SHA256SUMS")
await copyFile(join(temp, "feed", "SHA256SUMS"), manifest, constants.COPYFILE_EXCL)
const entries = (await readFile(manifest, "utf8")).split(/\r?\n/).flatMap((line) => {
  const entry = /^([0-9a-f]{64}) [ *]([^/\\]+)$/.exec(line)
  return entry?.[2] === name ? [entry[1]] : []
})
assert.deepEqual(entries, [installer.sha256], "The frozen release-desktop feed must identify exactly these DEB bytes")

const readField = async (field: string) => (await recordedCommand(evidence, `deb-${field.toLowerCase()}`,
  ["dpkg-deb", "--field", installer.path, field])).stdout.trim()
const packageName = await readField("Package")
assert.match(packageName, /^[a-z0-9.+-]+$/)
assert.equal(await readField("Architecture"), "amd64")
assert.equal(await readField("Version"), version)
const previous = await recordedCommand(evidence, "package-before-install", ["dpkg-query", "-W", packageName], { required: false })
assert.notEqual(previous.exitCode, 0, "The release package must start absent")
await recordedCommand(evidence, "native-install", ["sudo", "apt-get", "install", "-y", installer.path])
const registered = await recordedCommand(evidence, "package-after-install",
  ["dpkg-query", "-W", "-f=${Version}\n${Architecture}\n${Status}\n", packageName])
assert.deepEqual(registered.stdout.trim().split("\n"), [version, "amd64", "install ok installed"])

const files = (await recordedCommand(evidence, "installed-files", ["dpkg-query", "-L", packageName])).stdout.trim().split("\n")
const archives = files.filter((file) => file.startsWith("/opt/") && file.endsWith("/resources/app.asar"))
assert.equal(archives.length, 1, "The registered package must own one installed renderer archive")
const archive = await fileReceipt(archives[0]!)
const installedRoot = dirname(dirname(archive.path))
const appId = "ai.hugr.orchestra"
const main = files.filter((file) => dirname(file) === installedRoot && basename(file) === appId)
assert.equal(main.length, 1, "The registered package must own the stable Electron executable")
const executable = await fileReceipt(main[0]!)
const launcher = `/usr/bin/${appId}`
assert.equal(await realpath(launcher), executable.path, "The registered launcher must resolve to the packaged executable")
await writeJSON(join(evidence, "install.json"), {
  schemaVersion: 1, source, tree, version, appId, platform: process.platform, arch: process.arch,
  producerRun, producerAttempt, proofRun: required("GITHUB_RUN_ID"), proofAttempt: required("GITHUB_RUN_ATTEMPT"),
  distro, packageName, installer, executable, archive, installedRoot, launcher,
  producerArtifacts: { installer: "desktop-linux-x64", feed: "release-desktop-feed", checksumFile: await fileReceipt(manifest) },
  trust: { qualification: "producer-checksum-verified" },
})
