import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { identity, isolated, matches, table } from "@orchestra/omni-campaign/lib"
import { parseDesktopFeed } from "@orchestra/script/desktop-feed"
import { connect, packagedRenderer, waitFor } from "../activity-packaged-ui.hosted"
import { logs } from "./build"
import type { Report } from "./fixtures"
import { emergency, owned } from "./inventory"
import { keychain } from "./keychain"

assert.equal(process.platform, "darwin")
assert.equal(process.arch, "arm64")
assert.ok(process.env.CI === "true" && process.env.GITHUB_RUN_ID, "Apple Silicon update proof requires hosted CI")

function input(name: string) {
  const value = process.env[name]
  assert.ok(value, `Missing ${name}`)
  return value
}

const version = input("RELEASE_UPGRADE_VERSION")
const baselineVersion = "0.3.9"
assert.match(version, /^0\.3\.(?:[1-9]\d+)$/)
const repository = "gustavomhss/hugr-orchestra"
const releasePrefix = `https://github.com/${repository}/releases/download/`
const feedPath = new URL(`${releasePrefix}desktop-latest/latest-mac.yml`).pathname
const zipURL = new URL(`${releasePrefix}desktop-v${version}/orchestra-desktop-mac-arm64.zip`)
const dmg = input("RELEASE_UPGRADE_BASELINE_DMG")
const zip = input("RELEASE_UPGRADE_CANDIDATE_ZIP")
const feedText = readFileSync(input("RELEASE_UPGRADE_FEED"), "utf8")
const feed = parseDesktopFeed(feedText)
assert.equal(feed.version, version)
const target = feed.files.find((file) => file.url === zipURL.href)
assert.ok(target, "The original release feed must include the candidate Apple Silicon ZIP")

async function digest(file: string, algorithm: "sha256" | "sha512", encoding: "hex" | "base64") {
  const hash = createHash(algorithm)
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest(encoding)
}

const dmgSha256 = await digest(dmg, "sha256", "hex")
const zipSha512 = await digest(zip, "sha512", "base64")
assert.equal(dmgSha256, input("RELEASE_UPGRADE_BASELINE_SHA256"), "Baseline must match the published DMG")
assert.equal(zipSha512, target.sha512)
assert.equal(Bun.file(zip).size, target.size)

const scratch = isolated("signed-update", {})
const temporary = path.join(scratch.home, "tmp")
const profile = path.join(scratch.home, "profile")
const report = path.join(scratch.home, "desktop.json")
const bundleName = "HuGR Orchestra.app"
const app = path.join(scratch.home, "Applications", bundleName)
const reference = path.join(scratch.home, "reference", bundleName)
const executable = path.join(app, "Contents/MacOS/HuGR Orchestra")
const resources = path.join(app, "Contents/Resources")
const env: Record<string, string> = { ...scratch.env, TMPDIR: temporary, CFFIXED_USER_HOME: scratch.home,
  ORCHESTRA_TEST_ONBOARDING: "1", ORCHESTRA_DESKTOP_OMNI_SMOKE: report }
delete env.ORCHESTRA_DISABLE_AUTOUPDATE
delete env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER
for (const name of Object.keys(env)) if (/_proxy$/i.test(name) || /^DYLD_/i.test(name)) delete env[name]

function run(command: string, ...args: string[]) {
  const proc = Bun.spawnSync([command, ...args], { env, cwd: scratch.home, stdout: "pipe", stderr: "pipe", timeout: 180_000 })
  assert.equal(proc.exitCode, 0, `${command} failed: ${proc.stderr.toString()}`)
  return `${proc.stdout.toString()}${proc.stderr.toString()}`.trim()
}

function verifySignedApp(bundle: string, version: string) {
  const contents = path.join(bundle, "Contents")
  const plist = path.join(contents, "Info.plist")
  assert.equal(run("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleShortVersionString", plist), version)
  assert.equal(run("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleExecutable", plist), "HuGR Orchestra")
  const bundleID = run("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleIdentifier", plist)
  run("lipo", path.join(contents, "MacOS/HuGR Orchestra"), "-verify_arch", "arm64")
  run("codesign", "--verify", "--deep", "--strict", bundle)
  assert.match(run("spctl", "-a", "-t", "exec", "-vv", bundle), /^source=Notarized Developer ID/m)
  const signing = run("codesign", "-dv", "--verbose=4", bundle)
  assert.match(signing, /^Authority=Developer ID Application:/m)
  const teamID = /^TeamIdentifier=([A-Z0-9]+)$/m.exec(signing)?.[1]
  assert.ok(teamID, "Expected a Developer ID team for the update")
  return { bundleID, teamID }
}

const evidence: Record<string, unknown> = {
  status: "fail", run: process.env.GITHUB_RUN_ID, source: process.env.SIGNED_LEAN_SHA,
  desktopProducerRun: process.env.SIGNED_LEAN_RUN, baselineVersion, version, dmgSha256, zipSha512,
  zipBytes: target.size, scope: "Clean signed DMG to exact release ZIP through the native updater",
}
const counts = { feed: 0, zip: 0 }
const roots: ReturnType<typeof identity>[] = []
let server: ReturnType<typeof Bun.serve> | undefined
let original: ReturnType<typeof spawn> | undefined
let renderer: Awaited<ReturnType<typeof connect>> | undefined
let store: ReturnType<typeof keychain> | undefined
let stage = "verify original artifacts"

function isInstalledApp(row: ReturnType<typeof table>[number]) {
  return !row.state.startsWith("Z") && (row.args === executable || row.args?.startsWith(`${executable} `))
}

try {
  for (const dir of [temporary, profile, path.dirname(app), path.dirname(reference)]) mkdirSync(dir, { recursive: true })
  const mount = path.join(scratch.home, "mount")
  mkdirSync(mount)
  run("codesign", "--verify", dmg)
  run("xcrun", "stapler", "validate", dmg)
  run("hdiutil", "attach", dmg, "-readonly", "-nobrowse", "-mountpoint", mount)
  try {
    run("ditto", path.join(mount, bundleName), app)
  } finally {
    run("hdiutil", "detach", mount)
  }
  run("ditto", "-x", "-k", zip, path.dirname(reference))
  const signing = verifySignedApp(app, baselineVersion)
  assert.deepEqual(verifySignedApp(reference, version), signing, "Update must have the same bundle and signing identities")
  const expectedHashes = await Promise.all(["MacOS/HuGR Orchestra", "Resources/app.asar"].map((file) =>
    digest(path.join(reference, "Contents", file), "sha256", "hex")))

  // Only this process receives the host mapping and one ephemeral public-key pin. The URLs and release bytes remain intact.
  stage = "start isolated release feed"
  const key = path.join(scratch.home, "feed.key")
  const cert = path.join(scratch.home, "feed.pem")
  const config = path.join(scratch.home, "feed-openssl.cnf")
  writeFileSync(config, "[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN=github.com\n[ext]\nsubjectAltName=DNS:github.com\n", { mode: 0o600 })
  run("openssl", "req", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1", "-keyout", key, "-out", cert, "-config", config)
  const publicKey = new X509Certificate(readFileSync(cert)).publicKey.export({ format: "der", type: "spki" })
  const fingerprint = createHash("sha256").update(publicKey).digest("base64")
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, tls: { cert: Bun.file(cert), key: Bun.file(key) },
    fetch(request) {
      const url = new URL(request.url)
      if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 })
      if (url.pathname === feedPath) {
        if (request.method === "GET") counts.feed++
        return new Response(request.method === "GET" ? feedText : null, { headers: { "content-type": "application/yaml" } })
      }
      if (url.pathname === zipURL.pathname) {
        if (request.method === "GET") counts.zip++
        return new Response(request.method === "GET" ? Bun.file(zip) : null,
          { headers: { "content-type": "application/zip", "content-length": String(target.size) } })
      }
      return new Response(null, { status: 404 })
    },
  })

  stage = "connect to the stock signed baseline renderer"
  store = keychain(scratch.home, env)
  original = spawn(executable, ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1", `--user-data-dir=${profile}`,
    "--no-proxy-server", `--host-resolver-rules=MAP github.com 127.0.0.1:${server.port}`,
    `--ignore-certificate-errors-spki-list=${fingerprint}`], { cwd: scratch.project, env, stdio: ["ignore", "ignore", "pipe"] })
  const baseline = original
  let launchError: Error | undefined
  baseline.once("error", (error) => { launchError = error })
  assert.ok(baseline.pid)
  const oldPID = identity(baseline.pid)
  roots.push(oldPID)
  let debuggerOutput = ""
  baseline.stderr?.on("data", (chunk) => { debuggerOutput = (debuggerOutput + String(chunk)).slice(-32_000) })
  const endpoint = await waitFor("baseline debugger", async () => {
    if (launchError || baseline.exitCode !== null || baseline.signalCode !== null) throw launchError ?? new Error("Baseline exited before updater rehearsal")
    return /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(debuggerOutput)?.[1]
  }, 45_000)
  const socket = await waitFor("baseline packaged renderer", async () => {
    const response = await fetch(`http://127.0.0.1:${endpoint}/json/list`, { signal: AbortSignal.timeout(2000), redirect: "error" }).catch(() => undefined)
    if (!response?.ok) return undefined
    const pages = await response.json() as { type: string; url: string; webSocketDebuggerUrl?: string }[]
    evidence.rendererTargets = pages.flatMap((page) => {
      const url = URL.parse(page.url)
      return url ? [{ type: page.type, protocol: url.protocol, host: url.hostname, pathname: url.pathname,
        splash: url.searchParams.has("splash") }] : []
    })
    return pages.find((page) => page.type === "page" && packagedRenderer(page.url))?.webSocketDebuggerUrl
  }, 120_000)
  const socketURL = new URL(socket)
  assert.equal(socketURL.origin, `ws://127.0.0.1:${endpoint}`)
  const cdp = await connect(socketURL)
  renderer = cdp
  const started = await waitFor("isolated baseline profile", async () =>
    existsSync(report) ? JSON.parse(readFileSync(report, "utf8")) as Report : undefined, 120_000)
  assert.ok(started.packaged && started.versions.electron)
  assert.equal(started.pid, oldPID.pid)
  assert.equal(started.home, scratch.home)
  assert.equal(started.resources, resources)
  assert.ok(started.userData.startsWith(`${scratch.home}/`))
  async function evaluate<T>(expression: string) {
    const reply = await cdp.send<{ result: { value?: T }; exceptionDetails?: { text: string } }>("Runtime.evaluate", { expression, returnByValue: true })
    assert.ok(!reply.exceptionDetails, reply.exceptionDetails?.text)
    return reply.result.value
  }

  stage = "download the exact candidate through the native updater"
  await waitFor("updater preload", () => evaluate<boolean>("window.api?.updater?.check && window.api?.updater?.install ? true : undefined"), 30_000)
  assert.equal(await evaluate("(() => { window.api.updater.check().then((state) => { globalThis.__releaseUpgradeState = state }, (error) => { globalThis.__releaseUpgradeState = { status: 'error', message: String(error) } }); return true })()"), true)
  const state = await waitFor("candidate ZIP ready", () => evaluate<{ status: string; version?: string; message?: string }>("globalThis.__releaseUpgradeState"), 180_000)
  assert.equal(state.status, "ready", state.message ?? "Expected a downloaded signed update")
  assert.equal(state.version, version)
  assert.ok(counts.feed > 0 && counts.zip > 0, "Update must download from the isolated feed and original ZIP")
  const rows = table()
  roots.push(...owned(rows, roots).map((row) => identity(row.pid, rows)))

  stage = "replace the baseline and observe the updater relaunch"
  // A closed renderer socket is not success. The owned process must exit, and Squirrel must replace and relaunch the bundle.
  assert.equal(await evaluate("(() => { setTimeout(() => window.api.updater.install().catch((error) => { globalThis.__releaseUpgradeError = String(error) }), 50); return true })()"), true)
  await waitFor("original app exit after native install", async () => {
    if (baseline.exitCode !== null || baseline.signalCode !== null) return true
    const error = await evaluate<string>("globalThis.__releaseUpgradeError").catch(() => undefined)
    if (error) throw new Error(error)
  }, 180_000)
  assert.equal(baseline.exitCode, 0, `Baseline updater quit with signal ${baseline.signalCode}`)
  const updated = await waitFor("updated bundle relaunched by Squirrel", async () => {
    const current = table()
    const row = current.find((item) => !matches(item, oldPID) && isInstalledApp(item))
    return row ? identity(row.pid, current) : undefined
  }, 180_000)
  roots.push(updated)
  assert.deepEqual(verifySignedApp(app, version), signing)
  const installedHashes = await Promise.all([executable, path.join(resources, "app.asar")].map((file) => digest(file, "sha256", "hex")))
  assert.deepEqual(installedHashes, expectedHashes, "Relaunched app must match the downloaded release ZIP")
  Object.assign(evidence, { status: "pass", signing, counts, beforePID: oldPID.pid, afterPID: updated.pid,
    executableSha256: installedHashes[0], archiveSha256: installedHashes[1] })
} catch (error) {
  evidence.stage = stage
  evidence.counts = counts
  throw error
} finally {
  renderer?.close()
  await server?.stop(true)
  try {
    try {
      if (original?.pid) {
        const current = table()
        const stillRunning = current.filter(isInstalledApp).map((row) => identity(row.pid, current))
        if (roots.length || stillRunning.length) await emergency(original, roots, stillRunning, [])
        else if (original.exitCode === null && original.signalCode === null) original.kill("SIGKILL")
      }
    } finally {
      store?.dispose()
    }
    evidence.cleanup = "pass"
  } catch (error) {
    evidence.cleanup = "fail"
    evidence.status = "fail"
    throw error
  } finally {
    mkdirSync(logs, { recursive: true })
    writeFileSync(path.join(logs, "lean-release-upgrade.json"), JSON.stringify(evidence, null, 2) + "\n")
    rmSync(scratch.home, { recursive: true, force: true })
  }
}
console.log(`LEAN_RELEASE_UPGRADE ${JSON.stringify(evidence)}`)
