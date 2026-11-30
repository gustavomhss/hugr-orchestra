// Hosted proof against the actual packaged CLI and the copy installed by desktop's installer.
import { createHash, randomUUID } from "node:crypto"
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { PackagedSkills } from "@orchestra/core/packaged-skills"
import { ConfigMarkdown } from "@orchestra/core/config/markdown"
import { ROOT } from "@orchestra/omni-campaign/lib"
import { packagedSkills } from "../../../cli/script/packaged-skills"
import { nativeCliTarget, omniCompanions, signatureCheck } from "../../src/main/cli-artifacts"
import { installCliArtifact } from "../../src/main/cli-install"
import { logs, provenance } from "./build"

if (!process.env.CI || !process.env.GITHUB_RUN_ID) throw new Error("Lucy packaging proof requires hosted CI")
const manifest = provenance()
const target = nativeCliTarget(process.platform, process.arch)
const directory = path.join(manifest.resources, "cli")
const staged = path.join(directory, `orchestra-${target}${process.platform === "win32" ? ".exe" : ""}`)
const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")
const digest = async (file: string) => hash(await readFile(file))
const expected = [
  ["lucy-audit-compliance", "compliance"],
  ...["cyber", "ai-act", "accessibility-law", "licensing", "evidence", "privacy"].map((leaf) => [`lucy-audit-compliance-${leaf}`, `compliance/${leaf}`]),
  ["lucy-audit-controls", "controls"],
] as const
const source = "packages/lucy-specialist/skills"
const authored = path.join(ROOT, source)
const hidden = `${authored}.lucy-proof-${randomUUID()}`
const stagedOmni = path.join(directory, `omni-${target}`)
const companions = omniCompanions(target)
const checks = {
  signature: async (file: string) => {
    const check = signatureCheck(target, file)
    if (!check) return false
    const child = Bun.spawn([check.command, ...check.args], { stdout: "pipe", stderr: "pipe" })
    const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
    return code === 0 && check.valid(stdout)
  },
}
const sandbox = await realpath(await mkdtemp(path.join(tmpdir(), "orchestra-lucy-proof-")))
const evidence: Record<string, unknown> = {
  sourceSHA: manifest.sourceSHA, sourceTree: manifest.sourceTree, run: process.env.GITHUB_RUN_ID,
  os: process.platform, arch: process.arch, target, staged, status: "running",
}
let moved = false
try {
  const installed = await installCliArtifact(directory, target, path.join(sandbox, "installed"), checks)
  const stagedHash = await digest(staged)
  const installedHash = await digest(installed.path)
  if (stagedHash !== installedHash) throw new Error("Installed CLI differs from packaged CLI")
  evidence.stagedSha256 = stagedHash
  evidence.installedSha256 = installedHash
  evidence.installed = installed.path
  const native = await Promise.all(companions.map(async (name) => {
    const sha256 = await digest(path.join(stagedOmni, name))
    if (await digest(path.join(path.dirname(installed.path), name)) !== sha256)
      throw new Error(`Installed CLI companion differs from packaged file: ${name}`)
    return { name, sha256 }
  }))
  evidence.native = native
  const sources = Object.fromEntries(await Promise.all(expected.map(async ([name, relative]) => {
    const file = `${source}/lucy-audit/${relative}/SKILL.md`
    const bytes = await readFile(path.join(ROOT, file))
    const sha256 = hash(bytes)
    if (manifest.sourceHashes[file] !== sha256) throw new Error(`Source bytes changed after build: ${file}`)
    return [name, { sha256, bodySha256: hash(ConfigMarkdown.parse(bytes.toString("utf8")).content) }] as const
  })))
  evidence.sources = sources
  const packagedDigest = PackagedSkills.digest(await packagedSkills())
  // Eliminate checkout fallback for both runtime probes, including compiled imports with absolute build paths.
  await rename(authored, hidden)
  moved = true
  evidence.authoredSourceHidden = true
  const results = []
  for (const [label, binary] of [["staged", staged], ["installed", installed.path]] as const) {
    const home = path.join(sandbox, label)
    await Promise.all(["data", "state", "config", "cache", "tmp", "project"].map((name) => mkdir(path.join(home, name), { recursive: true })))
    const cacheNamespace = path.join(home, "cache", "orchestra", "packaged-skills")
    const version = installed.version
    const stem = `${version.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 60)}-${hash(version)}-${packagedDigest}`
    const orphan = path.join(cacheNamespace, `${stem}.lock`)
    const partial = path.join(cacheNamespace, `${stem}.stage-interrupted`)
    await mkdir(orphan, { recursive: true })
    await mkdir(partial)
    await writeFile(path.join(partial, "SKILL.md"), "interrupted extraction")
    const env: Record<string, string | undefined> = {
      ...Object.fromEntries(Object.entries(process.env).filter(([name]) =>
        ["systemroot", "windir", "comspec", "pathext", "path", "lang", "lc_all"].includes(name.toLowerCase()),
      )),
      HOME: home, USERPROFILE: home, ORCHESTRA_TEST_HOME: home,
      APPDATA: path.join(home, "config"), LOCALAPPDATA: path.join(home, "data"),
      XDG_DATA_HOME: path.join(home, "data"), XDG_STATE_HOME: path.join(home, "state"),
      XDG_CONFIG_HOME: path.join(home, "config"), XDG_CACHE_HOME: path.join(home, "cache"),
      TMPDIR: path.join(home, "tmp"), TMP: path.join(home, "tmp"), TEMP: path.join(home, "tmp"),
      ORCHESTRA_DB: path.join(home, "proof.sqlite"), ORCHESTRA_INHERIT_CREDENTIALS: "0",
      ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "true", ORCHESTRA_DISABLE_MODELS_FETCH: "1",
      ORCHESTRA_PRINT_LOGS: "1",
      ...(label === "staged" ? {
        HUGR_OMNI_ADDON: path.join(stagedOmni, companions[0]),
        HUGR_OMNI_SUPERVISOR: path.join(stagedOmni, companions[1]),
      } : {}),
    }
    const password = Bun.spawn([binary, "service", "password"], { env, cwd: home, stdout: "pipe", stderr: "pipe", timeout: 60_000 })
    const [code, secret, passwordError] = await Promise.all([password.exited, new Response(password.stdout).text(), new Response(password.stderr).text()])
    if (code !== 0) throw new Error(`service password failed: ${passwordError.slice(-2000)}`)
    const server = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1"], { env, cwd: home, stdout: "pipe", stderr: "pipe" })
    const output = { text: "" }
    const drain = (stream: ReadableStream<Uint8Array>) => stream.pipeTo(new WritableStream({ write: (chunk) => { output.text += new TextDecoder().decode(chunk) } }))
    const drained = Promise.all([drain(server.stdout), drain(server.stderr)]).catch(() => undefined)
    try {
      const deadline = Date.now() + 60_000
      while (!/server listening on (\S+)/.test(output.text) && Date.now() < deadline && server.exitCode === null) await Bun.sleep(200)
      const address = /server listening on (\S+)/.exec(output.text)?.[1]
      if (!address) throw new Error(`Server did not start: ${output.text.slice(-4000)}`)
      if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(address).hostname)) throw new Error(`Server is not bound to loopback: ${address}`)
      const expectedTree = path.join(await realpath(cacheNamespace), stem)
      const entries = []
      for (const [name, relative] of expected) {
        const url = new URL("/api/skill/by-name", address)
        url.searchParams.set("name", name)
        url.searchParams.set("location[directory]", path.join(home, "project"))
        const response = await fetch(url, {
          headers: { Authorization: `Basic ${Buffer.from(`orchestra:${secret.trim()}`).toString("base64")}` },
          signal: AbortSignal.timeout(60_000),
        })
        if (!response.ok) throw new Error(`${name}: HTTP ${response.status}: ${(await response.text()).slice(0, 1000)}`)
        const body = await response.json() as { data: { name: string; location: string; content: string } | null }
        if (!body.data || body.data.name !== name || !body.data.content) throw new Error(`${name}: registry lookup failed`)
        const file = await realpath(body.data.location)
        const relativeToRecovered = path.relative(expectedTree, file)
        if (!relativeToRecovered || relativeToRecovered.startsWith("..") || path.isAbsolute(relativeToRecovered))
          throw new Error(`${name}: runtime did not recover the locked tree: ${file}`)
        const sha256 = await digest(file)
        if (sha256 !== sources[name].sha256) throw new Error(`${name}: runtime bytes differ from ${relative}/SKILL.md`)
        const bodySha256 = hash(body.data.content)
        if (bodySha256 !== sources[name].bodySha256) throw new Error(`${name}: registry body differs from the embedded skill`)
        entries.push({ name, file, sha256, bodySha256 })
      }
      if (!(await lstat(orphan)).isDirectory() || (await readFile(path.join(partial, "SKILL.md"), "utf8")) !== "interrupted extraction")
        throw new Error("Interrupted writer's private stage was modified")
      results.push({ label, entries, recoveredWithLegacyLock: true })
      evidence.results = results
    } finally {
      server.kill()
      await Promise.race([server.exited, Bun.sleep(10_000)])
      if (server.exitCode === null) server.kill("SIGKILL")
      await drained
    }
  }
  evidence.status = "pass"
  console.log(`LUCY_SKILLS ${JSON.stringify(evidence)}`)
} catch (error) {
  evidence.status = "fail"
  evidence.error = error instanceof Error ? error.message : String(error)
  throw error
} finally {
  if (moved) await rename(hidden, authored)
  await mkdir(logs, { recursive: true })
  await writeFile(path.join(logs, "lucy-skills.json"), JSON.stringify(evidence, null, 2))
  await rm(sandbox, { recursive: true, force: true })
}
