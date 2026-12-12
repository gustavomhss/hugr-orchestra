import assert from "node:assert/strict"
import { lstatSync } from "node:fs"
import { lstat, realpath } from "node:fs/promises"
import { isAbsolute, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { command } from "../atlas-delivery/launch.command"

export async function prepareWindowsFallbackAcl(profile: string, environment: NodeJS.ProcessEnv) {
  assert.equal(process.platform, "win32")
  assert.equal(process.env.CI, "true")
  assert.equal(process.env.GITHUB_ACTIONS, "true")
  assert.equal(environment.ORCHESTRA_INHERIT_CREDENTIALS, "0")
  assert.equal(environment.ORCHESTRA_CREDENTIAL_KEY_FILE, undefined)
  const runnerTemp = process.env.RUNNER_TEMP
  assert.ok(runnerTemp && isAbsolute(runnerTemp) && isAbsolute(profile))
  const root = await realpath(profile)
  const location = relative(await realpath(runnerTemp), root)
  assert.ok(location && location !== ".." && !location.startsWith(`..${sep}`) && !isAbsolute(location),
    "The ACL observation requires a disposable runner profile")
  assert.equal(await realpath(environment.XDG_DATA_HOME ?? ""), await realpath(join(root, "data")))
  assert.equal(relative(root, environment.ORCHESTRA_DB ?? ""), join("data", "orchestra", "atlas-delivery.sqlite"))

  const directory = join(root, "fallback-acl")
  const key = join(directory, "credential.key")
  assert.equal(lstatSync(directory, { throwIfNoEntry: false }), undefined, "Expected the installed backend to create the fallback paths")
  environment.ORCHESTRA_CREDENTIAL_KEY_FILE = key

  return async () => {
    const info = await lstat(key)
    assert.ok(info.isFile() && info.nlink === 1, "The generated fallback key must be a regular file with one link")
    const script = fileURLToPath(new URL("../installed-release/windows-acl.ps1", import.meta.url))
    const observed = await command("pwsh.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", script,
      "-Directory", directory], { timeout: 15_000, maxBytes: 16_384 })
    return {
      scope: "Installed backend initialization with an explicit fallback file in a fresh Windows CI profile",
      observedNewDirectory: true,
      keyLinkCount: info.nlink,
      accessRules: JSON.parse(observed.stdout) as unknown,
    }
  }
}
