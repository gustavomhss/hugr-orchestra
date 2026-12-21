import assert from "node:assert/strict"
import { access, mkdir, readdir } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import type { NativeCandidate } from "./package.manifest"
import { recordedCommand } from "./install.command"
import type { Installation } from "./install.command"
import { productName, required } from "./platforms"

export async function installMac(candidate: NativeCandidate, packagePath: string, evidence: string): Promise<Installation> {
  assert.equal(process.platform, "darwin")
  assert.ok(candidate.target.format === "dmg" || candidate.target.format === "zip")
  const applications = path.join(homedir(), "Applications")
  const destination = path.join(applications, `${productName}.app`)
  assert.equal(await access(destination).then(() => true, () => false), false, "Refuse to replace an existing beta installation")
  await mkdir(applications, { recursive: true })
  const staging = path.join(required("RUNNER_TEMP"), `native-install-${candidate.cellId}`)
  await mkdir(staging, { recursive: false })
  const source = path.join(staging, `${productName}.app`)
  if (candidate.target.format === "dmg") {
    await recordedCommand(evidence, "mount-dmg", ["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", staging, packagePath])
    try {
      assert.ok((await readdir(staging)).includes(`${productName}.app`))
      await recordedCommand(evidence, "copy-dmg-app", ["ditto", "--rsrc", "--extattr", "--acl", source, destination])
    } finally {
      await recordedCommand(evidence, "detach-dmg", ["hdiutil", "detach", staging])
    }
  }
  if (candidate.target.format === "zip") {
    await recordedCommand(evidence, "extract-native-zip", ["ditto", "-x", "-k", "--rsrc", "--extattr", packagePath, staging])
    assert.ok((await readdir(staging)).includes(`${productName}.app`))
    await recordedCommand(evidence, "install-zip-app", ["ditto", "--rsrc", "--extattr", "--acl", source, destination])
  }
  return {
    kind: candidate.target.format === "dmg" ? "readonly-dmg-ditto-install" : "native-zip-ditto-install",
    root: destination, executable: path.join(destination, candidate.expectedMain.relativePath), packagePath,
    details: { installationDirectory: applications, freshInstallation: true, nativeMetadataPreserved: true, mountedVolumeDetachedBeforeLaunch: candidate.target.format === "dmg", quarantineRemoved: false },
  }
}
