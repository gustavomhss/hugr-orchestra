import { createHash, randomUUID } from "node:crypto"
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const root = process.cwd()
const required = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}`)
  return value
}
const validation = required("VALIDATION_DIR")
const sourceSHA = required("SOURCE_SHA")
const sourceTree = required("SOURCE_TREE")
const version = required("VERSION")
const target = required("TARGET")
const cliRun = required("CLI_RUN_ID")
const product = required("PROOF_PRODUCT")
const desktopRun = product === "desktop" ? required("DESKTOP_RUN_ID") : undefined
const result: Record<string, unknown> = { status: "running", sourceSHA, sourceTree, version, target, product, cliRun, desktopRun, host: { platform: process.platform, arch: process.arch }, run: process.env.GITHUB_RUN_ID }
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")
const digest = async (file: string) => sha(await readFile(file))
const authored = path.join(root, "packages/lucy-specialist/skills")
const hidden = `${authored}.lucy-proof-${randomUUID()}`
const sandbox = await mkdtemp(path.join(tmpdir(), "lucy-release-proof-"))
let moved = false
try {
  if (!process.env.CI || !process.env.GITHUB_RUN_ID) throw new Error("Hosted CI required")
  if (version !== "0.3.8" || !["cli", "desktop"].includes(product)) throw new Error("Unexpected version or product")
  const { nativeCliTarget, omniCompanions, readCliManifest, signatureCheck } = await import(path.join(root, "apps/desktop/src/main/cli-artifacts.ts"))
  const { installCliArtifact } = await import(path.join(root, "apps/desktop/src/main/cli-install.ts"))
  const { ConfigMarkdown } = await import(path.join(root, "packages/core/src/config/markdown.ts"))
  if (target !== nativeCliTarget(process.platform, process.arch)) throw new Error("Target does not match host")
  const layout = await Bun.file(path.join(validation, "layout.json")).json() as Record<string, string>
  const fields = product === "desktop"
    ? ["archivePath", "standaloneCli", "desktopInstaller", "desktopExecutable", "resourcesDir"]
    : ["archivePath", "standaloneCli"]
  for (const key of fields) {
    if (typeof layout[key] !== "string" || !path.isAbsolute(layout[key])) throw new Error(`Invalid layout field: ${key}`)
  }
  result.archiveSha256 = await digest(layout.archivePath)
  result.standaloneSha256 = await digest(layout.standaloneCli)
  let binary = layout.standaloneCli
  if (product === "desktop") {
    result.installerSha256 = await digest(layout.desktopInstaller)
    const directory = path.join(layout.resourcesDir, "cli")
    const manifest = await readCliManifest(directory)
    if (manifest.version !== version) throw new Error("Desktop CLI manifest version mismatch")
    const entry = manifest.artifacts.find((item) => item.target === target)
    if (!entry) throw new Error("Desktop CLI missing host target")
    const staged = path.join(directory, entry.file)
    const installed = await installCliArtifact(directory, target, path.join(sandbox, "installed"), {
      signature: async (file) => {
        const check = signatureCheck(target, file)
        if (!check) return false
        const child = Bun.spawn([check.command, ...check.args], { stdout: "pipe", stderr: "ignore" })
        const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
        return code === 0 && check.valid(stdout)
      },
    })
    const stagedSha256 = await digest(staged)
    const installedSha256 = await digest(installed.path)
    if (stagedSha256 !== installedSha256 || stagedSha256 !== entry.sha256) throw new Error("Desktop installed CLI bytes differ")
    result.desktopCli = { stagedSha256, installedSha256, companions: await Promise.all(omniCompanions(target).map(async (name) => {
      const sourceHash = await digest(path.join(directory, `omni-${target}`, name))
      if (sourceHash !== await digest(path.join(path.dirname(installed.path), name))) throw new Error(`Installed companion differs: ${name}`)
      return { name, sha256: sourceHash }
    })) }
    binary = installed.path
  }
  const expected = [
    ["lucy-audit-compliance", "compliance"],
    ...["cyber", "ai-act", "accessibility-law", "licensing", "evidence", "privacy"].map((leaf) => [`lucy-audit-compliance-${leaf}`, `compliance/${leaf}`]),
    ["lucy-audit-controls", "controls"],
  ]
  const sources = Object.fromEntries(await Promise.all(expected.map(async ([name, relative]) => {
    const bytes = await readFile(path.join(authored, "lucy-audit", relative!, "SKILL.md"))
    return [name!, { sha256: sha(bytes), bodySha256: sha(ConfigMarkdown.parse(bytes.toString("utf8")).content) }]
  })))
  result.sources = sources
  await rename(authored, hidden)
  moved = true
  result.authoredSourceHidden = true
  const label = product === "cli" ? "standalone" : "desktop-installed"
  const home = path.join(sandbox, label)
  await Promise.all(["data", "state", "config", "cache", "tmp", "project"].map((name) => mkdir(path.join(home, name), { recursive: true })))
  const env: Record<string, string | undefined> = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => ["systemroot", "windir", "comspec", "pathext", "path", "lang", "lc_all"].includes(name.toLowerCase()))),
    HOME: home, USERPROFILE: home, ORCHESTRA_TEST_HOME: home,
    APPDATA: path.join(home, "config"), LOCALAPPDATA: path.join(home, "data"), XDG_DATA_HOME: path.join(home, "data"),
    XDG_STATE_HOME: path.join(home, "state"), XDG_CONFIG_HOME: path.join(home, "config"), XDG_CACHE_HOME: path.join(home, "cache"),
    TMPDIR: path.join(home, "tmp"), TMP: path.join(home, "tmp"), TEMP: path.join(home, "tmp"), ORCHESTRA_DB: path.join(home, "proof.sqlite"),
    ORCHESTRA_INHERIT_CREDENTIALS: "0", ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "true", ORCHESTRA_DISABLE_MODELS_FETCH: "1", ORCHESTRA_PRINT_LOGS: "1",
  }
  if (product === "cli") {
    const carrier = await realpath(path.join(home, "project"))
    const atlas = path.join(carrier, ".atlas")
    await mkdir(path.join(atlas, "cas"), { recursive: true })
    const query = path.join(carrier, "query.json")
    await Bun.write(query, "{}")
    const status = async () => {
      const child = Bun.spawn([binary, "genesis", "generation-status", carrier, query], {
        env, cwd: carrier, stdout: "pipe", stderr: "pipe", timeout: 30_000,
      })
      const [code, out, error] = await Promise.all([
        child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
      ])
      return { code, out, error }
    }
    if ((await status()).code !== 1) throw new Error("The installed Genesis selector accepted an unmarked carrier")
    await Bun.write(path.join(atlas, "genesis-generation"), "orchestra-atlas-genesis-generation/v1\n")
    const empty = await status()
    if (empty.code !== 0) throw new Error(`The installed Genesis selector did not read its carrier: ${empty.error}`)
    const receipt = JSON.parse(empty.out)
    if (receipt.kind !== "status" || receipt.generation !== null) throw new Error("Unexpected installed Genesis status")
    result.genesisSelector = { missingMarker: "refused", optedInEmptyCarrier: "pass" }
  }
  const versionProcess = Bun.spawn([binary, "--version"], { env, cwd: home, stdout: "pipe", stderr: "ignore", timeout: 60_000 })
  const [versionCode, versionOutput] = await Promise.all([versionProcess.exited, new Response(versionProcess.stdout).text()])
  if (versionCode !== 0 || versionOutput.trim() !== version) throw new Error(`${label}: version check failed`)
  const password = Bun.spawn([binary, "service", "password"], { env, cwd: home, stdout: "pipe", stderr: "ignore", timeout: 60_000 })
  const [passwordCode, secret] = await Promise.all([password.exited, new Response(password.stdout).text()])
  if (passwordCode !== 0 || !secret.trim()) throw new Error(`${label}: password command failed`)
  const server = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1", "--port", "0"], { env, cwd: home, stdout: "pipe", stderr: "pipe" })
  const output = { text: "" }
  const drain = (stream: ReadableStream<Uint8Array>) => stream.pipeTo(new WritableStream({ write: (chunk) => { output.text += new TextDecoder().decode(chunk) } }))
  const drained = Promise.all([drain(server.stdout), drain(server.stderr)]).catch(() => undefined)
  try {
    const deadline = Date.now() + 60_000
    while (!/server listening on (\S+)/.test(output.text) && Date.now() < deadline && server.exitCode === null) await Bun.sleep(200)
    const address = /server listening on (\S+)/.exec(output.text)?.[1]
    if (!address || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(address).hostname)) throw new Error(`${label}: loopback service failed`)
    const headers = { Authorization: `Basic ${Buffer.from(`orchestra:${secret.trim()}`).toString("base64")}` }
    const health = await fetch(new URL("/api/health", address), { headers, signal: AbortSignal.timeout(10_000) })
    const healthBody = await health.json() as { healthy: boolean; pid: number; version: string }
    if (!health.ok || !healthBody.healthy || healthBody.pid !== server.pid || healthBody.version !== version) {
      throw new Error(`${label}: authenticated server health or identity check failed`)
    }
    const agentUrl = new URL("/api/agent", address)
    agentUrl.searchParams.set("location[directory]", path.join(home, "project"))
    const agents = await fetch(agentUrl, { headers, signal: AbortSignal.timeout(30_000) })
    const roster = await agents.json() as { data: { id: string }[] }
    if (!agents.ok || !roster.data?.some((agent) => agent.id === "backend")) {
      throw new Error(`${label}: packaged native agent roster unavailable`)
    }
    const entries = []
    for (const [name] of expected) {
      const url = new URL("/api/skill/by-name", address)
      url.searchParams.set("name", name!)
      url.searchParams.set("location[directory]", path.join(home, "project"))
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) })
      if (!response.ok) throw new Error(`${label}: ${name} registry HTTP ${response.status}`)
      const body = await response.json() as { data: { name: string; location: string; content: string } | null }
      if (!body.data || body.data.name !== name || !body.data.content) throw new Error(`${label}: ${name} registry response invalid`)
      const file = await realpath(body.data.location)
      const cache = await realpath(path.join(home, "cache"))
      const relative = path.relative(cache, file)
      if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`${label}: ${name} outside isolated cache`)
      const fileHash = await digest(file)
      const bodyHash = sha(body.data.content)
      if (fileHash !== sources[name!].sha256 || bodyHash !== sources[name!].bodySha256) throw new Error(`${label}: ${name} skill bytes differ`)
      entries.push({ name, sha256: fileHash, bodySha256: bodyHash })
    }
    result.results = [{ label, version: versionOutput.trim(), health: "pass", nativeRoster: "pass", entries }]
  } finally {
    server.kill()
    await Promise.race([server.exited, Bun.sleep(10_000)])
    if (server.exitCode === null) { server.kill("SIGKILL"); await server.exited }
    await drained
  }
  result.status = "pass"
} catch (error) {
  result.status = "fail"
  result.error = error instanceof Error ? error.message : "Unknown error"
  process.exitCode = 1
} finally {
  if (moved) {
    try { await rename(hidden, authored) } catch { result.status = "fail"; result.error = "Failed to restore authored skills directory"; process.exitCode = 1 }
  }
  await mkdir(validation, { recursive: true })
  await writeFile(path.join(validation, "lucy-cli-proof.json"), JSON.stringify(result, null, 2) + "\n")
  await rm(sandbox, { recursive: true, force: true })
}
