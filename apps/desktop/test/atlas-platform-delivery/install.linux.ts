import assert from "node:assert/strict"
import { access, chmod, copyFile, lstat, mkdir, readFile, readlink, realpath } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import type { NativeCandidate } from "./package.manifest"
import { digest, fileReceipt } from "./package.manifest"
import { recordedCommand } from "./install.command"
import type { Installation } from "./install.command"

export async function installLinux(candidate: NativeCandidate, packagePath: string, evidence: string): Promise<Installation> {
  assert.equal(process.platform, "linux")
  assert.equal(process.arch, "x64")
  assert.notEqual(process.getuid?.(), 0, "The native Linux consumer and app run as an ordinary user")
  const distro = await readFile("/etc/os-release", "utf8")
  await recordedCommand(evidence, "user-namespace-preflight", ["unshare", "-Ur", "true"])
  if (candidate.target.format === "AppImage") {
    await access("/dev/fuse")
    await mkdir(path.join(homedir(), "Applications"), { recursive: true })
    const destination = path.join(homedir(), "Applications", `atlas-${candidate.candidate.runId}-${candidate.cellId}`)
    await mkdir(destination, { recursive: false })
    const installed = path.join(destination, path.basename(packagePath))
    await copyFile(packagePath, installed)
    await chmod(installed, 0o755)
    assert.equal(await digest(installed), candidate.package.sha256)
    return { kind: "native-fuse-appimage", root: null, executable: installed, packagePath: installed,
      details: { distro, originalPackage: packagePath, originalSha256: await digest(packagePath), installedPackage: installed, runtime: "FUSE", metadataExtractionUsedForExecution: false, sandboxBypass: false } }
  }
  assert.ok(candidate.target.format === "deb" || candidate.target.format === "rpm")
  const deb = candidate.target.format === "deb"
  if (deb) assert.match(distro, /^ID=ubuntu$/m, "DEB qualification requires its declared Ubuntu environment")
  if (!deb) {
    assert.match(distro, /^ID=fedora$/m, "RPM qualification requires an actual Fedora RPM database")
    assert.ok(process.env.ATLAS_RPM_IMAGE_DIGEST?.includes("@sha256:"), "RPM container image digest must be retained")
  }
  const name = (await recordedCommand(evidence, "package-name", deb ? ["dpkg-deb", "-f", packagePath, "Package"] : ["rpm", "-qp", "--queryformat", "%{NAME}", packagePath])).stdout.trim()
  assert.match(name, /^[a-z0-9.+-]+$/)
  if (deb) await recordedCommand(evidence, "retain-deb-control", ["dpkg-deb", "--control", packagePath, path.join(evidence, "deb-control")])
  if (!deb) await recordedCommand(evidence, "retain-rpm-scripts", ["rpm", "-qp", "--scripts", packagePath])
  await recordedCommand(evidence, "package-not-installed", deb ? ["dpkg-query", "-W", "-f=${Status}", name] : ["rpm", "-q", name], { required: false }).then((result) => assert.notEqual(result.exitCode, 0, "Refuse an existing beta package"))
  await recordedCommand(evidence, "native-package-install", deb ? ["sudo", "apt-get", "install", "-y", packagePath] : ["sudo", "dnf", "install", "-y", packagePath])
  await recordedCommand(evidence, "dependency-check", deb ? ["sudo", "apt-get", "check"] : ["sudo", "dnf", "check"])
  const registration = await recordedCommand(evidence, "package-registration", deb ? ["dpkg-query", "-W", "-f=${Package}\n${Version}\n${Status}\n${Depends}\n", name] : ["rpm", "-q", "--queryformat", "%{NAME}\n%{VERSION}-%{RELEASE}\n%{ARCH}\n", name])
  const files = (await recordedCommand(evidence, "installed-package-files", deb ? ["dpkg-query", "-L", name] : ["rpm", "-ql", name])).stdout.split(/\r?\n/).filter(Boolean)
  const archives = files.filter((file) => file.endsWith("/resources/app.asar"))
  assert.equal(archives.length, 1)
  const root = path.dirname(path.dirname(archives[0]!))
  assert.ok(root.startsWith("/opt/"))
  const executable = path.join(root, candidate.expectedMain.relativePath)
  const registered = `/usr/bin/${candidate.appId}`
  const registeredStat = await lstat(registered)
  assert.ok(registeredStat.isSymbolicLink(), "Native package must register its executable link")
  assert.equal(await realpath(registered), await realpath(executable), "Registered launcher must resolve to the installed main executable")
  const desktop = files.filter((file) => file.endsWith(`/${candidate.appId}.desktop`))
  assert.equal(desktop.length, 1)
  const retainedDesktop = path.join(evidence, "native-registration.desktop")
  await copyFile(desktop[0]!, retainedDesktop)
  const exec = /^Exec=(.+)$/m.exec(await readFile(retainedDesktop, "utf8"))?.[1]
  assert.ok(exec)
  assert.ok(!/--(?:no-sandbox|disable-sandbox|disable-setuid-sandbox)\b/.test(exec), "Registered launcher must preserve Chromium sandboxing")
  const launcher = exec.startsWith('"') ? /^"([^"\r\n]+)"/.exec(exec)?.[1] : /^(\S+)/.exec(exec)?.[1]
  assert.ok(launcher)
  assert.equal(await realpath(path.isAbsolute(launcher) ? launcher : path.join("/usr/bin", launcher)), await realpath(executable))
  return { kind: deb ? "native-apt-deb" : "native-dnf-rpm", root, executable, packagePath,
    details: { distro, name, registration: registration.stdout, integrationPaths: files.filter((file) => !file.startsWith(root + "/")),
      launcherBinding: { link: registered, target: await readlink(registered), resolved: await realpath(registered), desktop: await fileReceipt(retainedDesktop), exec,
        scope: "Registered command resolves to the executed payload; no desktop-shortcut click is claimed" }, container: !deb,
      containerImageDigest: deb ? null : process.env.ATLAS_RPM_IMAGE_DIGEST, dependencyChecksPassed: true, bypassedDependencies: false, sandboxBypass: false } }
}
