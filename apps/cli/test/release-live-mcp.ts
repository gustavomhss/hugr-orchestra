import { randomBytes } from "node:crypto"
import { lstat, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"

const endpoint = "https://developers.openai.com/mcp"
const serverName = "release-public-docs"
const documentedTool = "search_openai_docs"
const timeoutMs = 15_000

class ProofFailure extends Error {}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

async function prove(binary: string, version: string, evidence: Record<string, unknown>) {
  if (basename(binary) !== "orchestra" || !(await lstat(binary)).isFile()) throw new ProofFailure("release-binary-required")
  const sha256 = new Bun.CryptoHasher("sha256")
  await Bun.file(binary).stream().pipeTo(new WritableStream({ write(chunk) { sha256.update(chunk) } }))
  evidence.binarySha256 = sha256.digest("hex")

  const home = await mkdtemp(join(await realpath(tmpdir()), "orchestra-live-mcp-"))
  const project = join(home, "fixture")
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_STATE_HOME: join(home, "state"),
    XDG_CACHE_HOME: join(home, "cache"),
    TMPDIR: join(home, "tmp"),
    ORCHESTRA_DB: join(home, "orchestra.sqlite"),
    ORCHESTRA_INHERIT_CREDENTIALS: "0",
    ORCHESTRA_DISABLE_MODELS_FETCH: "1",
    ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD: "1",
    NO_COLOR: "1",
  }
  try {
    await Promise.all([project, env.TMPDIR].map((dir) => mkdir(dir)))
    const probe = Bun.spawn([binary, "--version"], {
      cwd: project, env, stdout: "pipe", stderr: "ignore", timeout: timeoutMs, killSignal: "SIGKILL",
    })
    const [reported, code] = await Promise.all([new Response(probe.stdout).text(), probe.exited])
    if (code !== 0 || reported.trim() !== version) throw new ProofFailure("release-version-mismatch")

    const password = randomBytes(32).toString("base64url")
    const server = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1", "--port", "0"], {
      cwd: project, env: { ...env, ORCHESTRA_SERVER_PASSWORD: password }, stdout: "pipe", stderr: "ignore",
      timeout: 240_000, killSignal: "SIGKILL",
    })
    const startup = { tail: "", address: undefined as string | undefined }
    const drained = server.stdout.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({
      write(chunk) {
        if (startup.address) return
        const text = startup.tail + chunk
        startup.address = /(?:^|\n)server listening on (http:\/\/127\.0\.0\.1:[1-9]\d{0,4})\r?\n/.exec(text)?.[1]
        startup.tail = text.slice(-256)
      },
    })).catch(() => undefined)
    try {
      const deadline = performance.now() + 60_000
      while (!startup.address && server.exitCode === null && server.signalCode === null && performance.now() < deadline)
        await Bun.sleep(100)
      if (!startup.address || server.exitCode !== null || server.signalCode !== null)
        throw new ProofFailure("release-server-did-not-start")
      if (await realpath(`/proc/${server.pid}/exe`) !== await realpath(binary))
        throw new ProofFailure("release-server-binary-mismatch")

      const address = startup.address
      const authorization = `Basic ${Buffer.from(`orchestra:${password}`).toString("base64")}`
      const call = async (route: string, method: "GET" | "PUT" | "DELETE", payload?: unknown) => {
        const url = new URL(route, address)
        url.searchParams.set("location[directory]", project)
        const response = await fetch(url, {
          method,
          headers: { authorization, ...(payload === undefined ? {} : { "content-type": "application/json" }) },
          body: payload === undefined ? undefined : JSON.stringify(payload),
          redirect: "error",
          // Remote startup may try both supported transports before tools/list.
          signal: AbortSignal.timeout(method === "PUT" ? 55_000 : timeoutMs),
        }).catch(() => { throw new ProofFailure("packaged-mcp-api-request-failed") })
        if (response.status !== (method === "GET" ? 200 : 204)) {
          await response.body?.cancel()
          throw new ProofFailure(`packaged-mcp-api-http-${response.status}`)
        }
        return method === "GET" ? record(await response.json()).data : undefined
      }
      const list = async () => {
        const data = await call("/api/mcp", "GET")
        if (!Array.isArray(data)) throw new ProofFailure("packaged-mcp-status-response-invalid")
        return data.map(record).find((item) => item.name === serverName)
      }
      const route = `/api/mcp/${serverName}`
      if (await list()) throw new ProofFailure("fixture-mcp-server-already-configured")
      evidence.initiallyAbsent = true

      // The service handles the normal initialize and tools/list protocol. Its only root is this empty fixture.
      await call(route, "PUT", { config: { type: "remote", url: endpoint, oauth: false, timeout: {
        startup: timeoutMs, request: timeoutMs,
      } } })
      const connected = record((await list())?.status).status
      if (connected === "failed" || connected === "needs_auth" || connected === "needs_client_registration")
        evidence.connectionState = connected
      if (connected !== "connected") throw new ProofFailure("public-mcp-server-did-not-connect")
      evidence.connectionState = connected

      const tools = record(await call("/api/mcp/tools", "GET"))[serverName]
      if (!Array.isArray(tools) || !tools.every((item) => typeof item === "string") || !tools.includes(documentedTool))
        throw new ProofFailure("documented-search-tool-missing-from-live-catalog")
      evidence.catalog = { toolCount: tools.length, found: documentedTool }

      await call(route, "DELETE")
      if (await list() || Object.hasOwn(record(await call("/api/mcp/tools", "GET")), serverName))
        throw new ProofFailure("remote-mcp-server-or-tools-remained-after-removal")
      evidence.removedWithTools = true
    } finally {
      if (server.exitCode === null && server.signalCode === null) {
        server.kill("SIGTERM")
        await Promise.race([server.exited, Bun.sleep(8_000)])
      }
      if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL")
      await Promise.all([server.exited, drained])
    }
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

const [binary, version, output] = process.argv.slice(2)
const sourceSHA = process.env.GITHUB_SHA
const runID = process.env.GITHUB_RUN_ID
const cliRun = process.env.CLI_RUN
const cliAttempt = process.env.CLI_ATTEMPT
const archiveSha256 = process.env.CLI_ARCHIVE_SHA256
if (process.argv.length !== 5 || !binary || !version || !/^\d+\.\d+\.\d+$/.test(version) || !output?.endsWith(".json") ||
    !sourceSHA || !/^[a-f0-9]{40}$/.test(sourceSHA) || !runID || !/^[1-9]\d*$/.test(runID) ||
    !cliRun || !/^[1-9]\d*$/.test(cliRun) || !cliAttempt || !/^[1-9]\d*$/.test(cliAttempt) ||
    !archiveSha256 || !/^[a-f0-9]{64}$/.test(archiveSha256) || process.platform !== "linux" || process.arch !== "x64" ||
    process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
    process.env.GITHUB_RUN_ATTEMPT !== "1" || process.env.ORCHESTRA_LIVE_MCP_AUTHORIZED !== "1") {
  console.error("Live MCP proof requires an authorized first Linux x64 hosted dispatch with release provenance, binary, version and JSON receipt path.")
  process.exit(1)
}

const receipt = resolve(output)
await mkdir(dirname(receipt), { recursive: true })
if (await Bun.file(receipt).exists()) {
  console.error("Live MCP receipt already exists.")
  process.exit(1)
}
const evidence = {
  sourceSHA, runID, cliRun, cliAttempt, archiveSha256, version, endpoint, serverName, toolCalls: 0,
  status: "FAIL", reason: "unexpected-harness-error",
}
await prove(resolve(binary), version, evidence).then(() => {
  evidence.status = "PASS"
  evidence.reason = "public-mcp-connected-catalog-listed-and-removed"
}, (error: unknown) => {
  if (error instanceof ProofFailure) evidence.reason = error.message
})
await writeFile(receipt, JSON.stringify(evidence, null, 2) + "\n", { flag: "wx" })
console.log(`Release CLI live MCP ${evidence.status} (${evidence.reason})`)
if (evidence.status !== "PASS") process.exitCode = 1
