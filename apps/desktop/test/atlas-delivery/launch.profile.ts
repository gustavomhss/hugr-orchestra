import assert from "node:assert/strict"
import { chmod, lstat, mkdir, readFile, readdir, readlink, realpath, writeFile } from "node:fs/promises"
import { homedir, userInfo } from "node:os"
import path from "node:path"
import { digest } from "./package.manifest"
import { systemEnvironment } from "./launch.command"

export async function prepareProfile(input: { profile: string; appId: string; cellId: string; packageSha256: string; generation: number }) {
  const profile = input.profile
  assert.ok(path.isAbsolute(profile) && profile !== path.parse(profile).root)
  const appData = process.platform === "darwin" ? path.join(homedir(), "Library/Application Support")
    : process.platform === "win32" ? process.env.APPDATA : path.join(profile, "config")
  assert.ok(appData && path.isAbsolute(appData), "The native Electron appData root must be explicit")
  if (process.platform !== "win32") {
    assert.equal(process.getuid?.() === 0, false, "The installed GUI must run as an ordinary native user")
    assert.equal(await realpath(homedir()), await realpath(userInfo().homedir), "Do not repurpose HOME for native isolation")
  }
  const userData = path.join(appData, input.appId)
  const marker = path.join(profile, ".atlas-native-delivery")
  const markerBytes = JSON.stringify({ cellId: input.cellId, packageSha256: input.packageSha256, userData }) + "\n"
  if (input.generation === 1) {
    assert.equal(await present(userData), false, "Every format must start without an Electron profile")
    await mkdir(profile, { recursive: true, mode: 0o700 })
    assert.deepEqual(await readdir(profile), [], "Every format must start with an empty Core profile")
    await writeFile(marker, markerBytes, { flag: "wx", mode: 0o600 })
  } else {
    assert.equal(await readFile(marker, "utf8"), markerBytes, "Reopening must use this format's original profile")
    assert.equal((await lstat(userData)).isDirectory(), true)
  }
  for (const name of ["data", "config", "cache", "state", "runtime", "temporary", "home"])
    await mkdir(path.join(profile, name), { recursive: true, mode: 0o700 })
  await mkdir(path.join(profile, "data/orchestra"), { recursive: true, mode: 0o700 })
  await mkdir(path.join(profile, "config/orchestra"), { recursive: true, mode: 0o700 })
  const environment: NodeJS.ProcessEnv = {
    ...systemEnvironment(),
    ...Object.fromEntries(["DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS"].flatMap((key) =>
      process.env[key] === undefined ? [] : [[key, process.env[key]!]])),
    LANG: process.platform === "linux" ? "C.UTF-8" : "en_US.UTF-8",
    LC_ALL: process.platform === "linux" ? "C.UTF-8" : "en_US.UTF-8",
    XDG_DATA_HOME: path.join(profile, "data"), XDG_CONFIG_HOME: path.join(profile, "config"),
    XDG_CACHE_HOME: path.join(profile, "cache"), XDG_STATE_HOME: path.join(profile, "state"),
    XDG_RUNTIME_DIR: path.join(profile, "runtime"), TMPDIR: path.join(profile, "temporary"),
    TMP: path.join(profile, "temporary"), TEMP: path.join(profile, "temporary"),
    ORCHESTRA_TEST_HOME: path.join(profile, "home"), ORCHESTRA_CONFIG_DIR: path.join(profile, "config/orchestra"),
    ORCHESTRA_DB: path.join(profile, "data/orchestra/atlas-delivery.sqlite"),
    ORCHESTRA_INHERIT_CREDENTIALS: "0", ORCHESTRA_DISABLE_AUTOUPDATE: "true",
  }
  if (process.platform !== "win32") {
    const shell = path.join(profile, "launch.shell")
    const source = await readFile(path.join(import.meta.dirname, "launch.shell"))
    if (input.generation === 1) {
      await writeFile(shell, source, { flag: "wx", mode: 0o700 })
      await chmod(shell, 0o700)
    } else assert.deepEqual(await readFile(shell), source)
    Object.assign(environment, { SHELL: shell, ENV: "/dev/null", BASH_ENV: "/dev/null" })
  }
  assert.equal(environment.HOME, undefined)
  assert.equal(environment.CODEX_HOME, undefined)
  assert.equal(environment.ORCHESTRA_TEST_ONBOARDING, undefined)
  assert.equal(environment.ORCHESTRA_DESKTOP_OMNI_SMOKE, undefined)
  assert.equal(environment.NODE_OPTIONS, undefined)
  return { profile, userData, appData, database: environment.ORCHESTRA_DB!, environment,
    paths: { coreData: path.join(profile, "data/orchestra"), coreConfig: path.join(profile, "config/orchestra"),
      coreCache: path.join(profile, "cache/orchestra"), coreState: path.join(profile, "state/orchestra"),
      coreHome: path.join(profile, "home"), temporary: path.join(profile, "temporary") },
    scope: "Fresh native Electron profile in the disposable CI user; isolated Core roots and disk DB; no HOME rewrite or inherited build credentials" }
}

async function present(file: string) {
  return lstat(file).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false
    throw error
  })
}

// Only the isolated XDG association locations are observed. This does not infer that Electron skipped its
// production setAsDefaultProtocolClient call, and does not inspect an owner's application or configuration.
export async function protocolFiles(profile: string) {
  const rows: { path: string; kind: string; bytes?: number; sha256?: string; target?: string }[] = []
  async function visit(relative: string) {
    const file = path.join(profile, relative)
    const stat = await lstat(file).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined
      throw error
    })
    if (!stat) return
    if (stat.isSymbolicLink()) {
      rows.push({ path: relative, kind: "symlink", target: await readlink(file) })
      return
    }
    if (stat.isDirectory()) {
      for (const name of (await readdir(file)).sort()) await visit(`${relative}/${name}`)
      return
    }
    if (!stat.isFile()) throw new Error("PROFILE_PROTOCOL_SPECIAL_FILE")
    rows.push({ path: relative, kind: "file", bytes: stat.size, sha256: await digest(file) })
  }
  for (const relative of ["config/mimeapps.list", "config/defaults.list", "data/applications"]) await visit(relative)
  return rows
}
