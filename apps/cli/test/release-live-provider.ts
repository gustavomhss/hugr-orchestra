import { randomBytes, randomInt } from "node:crypto"
import { lstat, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"

const providerID = "openrouter"
const modelID = "nvidia/nemotron-3-ultra-550b-a55b:free"
const model = `${providerID}/${modelID}`
const agent = "release-provider-smoke"
const timeoutMs = 120_000
const maxTokens = 512

class Outcome extends Error {
  constructor(readonly reason: string, readonly status: "FAIL" | "BLOCKED" = "FAIL") {
    super(reason)
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function parseEvent(line: string) {
  const event = record(JSON.parse(line))
  return { type: event.type, sessionID: event.sessionID, data: record(event.data) }
}

async function prove(binary: string, version: string, evidence: Record<string, unknown>) {
  const executable = Bun.file(binary)
  if (basename(binary) !== "orchestra" || !(await lstat(binary)).isFile()) throw new Outcome("release-binary-required")
  const header = new DataView(await executable.slice(0, 20).arrayBuffer())
  if (header.byteLength !== 20 || header.getUint32(0) !== 0x7f454c46 || header.getUint8(4) !== 2 ||
      header.getUint8(5) !== 1 || header.getUint16(18, true) !== 62)
    throw new Outcome("linux-x64-release-binary-required")
  const sha256 = new Bun.CryptoHasher("sha256")
  await executable.stream().pipeTo(new WritableStream({ write(chunk) { sha256.update(chunk) } }))
  evidence.binarySha256 = sha256.digest("hex")

  const home = await mkdtemp(join(await realpath(tmpdir()), "orchestra-live-provider-"))
  const project = join(home, "project")
  const config = join(home, "config", "orchestra")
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
    await Promise.all([project, config, env.TMPDIR].map((dir) => mkdir(dir, { recursive: true })))
    const probe = Bun.spawn([binary, "--version"], {
      cwd: project, env, stdout: "pipe", stderr: "ignore", timeout: 15_000, killSignal: "SIGKILL",
    })
    const [reported, probeCode] = await Promise.all([new Response(probe.stdout).text(), probe.exited])
    if (probeCode !== 0 || reported.trim() !== version) throw new Outcome("release-version-mismatch")
    const credential = process.env.OPENROUTER_API_KEY
    if (!credential?.trim()) throw new Outcome("provider-credential-unavailable", "BLOCKED")

    await Bun.write(join(config, "orchestra.json"), JSON.stringify({
      model,
      default_agent: agent,
      agents: { [agent]: {
        engine: "orchestra", mode: "primary", steps: 2, model,
        system: "Complete the user's short text task without tools. Follow their requested output format.",
        permissions: [{ action: "*", resource: "*", effect: "deny" }],
      } },
      snapshots: false,
      compaction: { auto: false },
      continuity: { enabled: false },
      providers: { [providerID]: {
        name: "OpenRouter",
        env: ["OPENROUTER_API_KEY"],
        models: { [modelID]: {
          api: { id: modelID, type: "aisdk", package: "@openrouter/ai-sdk-provider",
            url: "https://openrouter.ai/api/v1", settings: { generation: { maxTokens } } },
          capabilities: { tools: false, input: ["text"], output: ["text"] },
          request: { body: { provider: { allow_fallbacks: false } } },
        } },
      } },
    }))

    const password = randomBytes(32).toString("base64url")
    const localEnv = { ...env, ORCHESTRA_SERVER_PASSWORD: password }
    const server = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1", "--port", "0"], {
      cwd: project, env: { ...localEnv, OPENROUTER_API_KEY: credential }, stdout: "pipe", stderr: "ignore",
      timeout: timeoutMs + 75_000, killSignal: "SIGKILL",
    })
    // Consume the private startup stream and retain only its loopback address.
    const startup = { tail: "", endpoint: undefined as string | undefined }
    const drained = server.stdout.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({
      write(chunk) {
        if (startup.endpoint) return
        const text = startup.tail + chunk
        startup.endpoint = /(?:^|\n)server listening on (http:\/\/127\.0\.0\.1:[1-9]\d{0,4})\r?\n/.exec(text)?.[1]
        startup.tail = text.slice(-256)
      },
    })).catch(() => undefined)
    try {
      const deadline = performance.now() + 60_000
      while (!startup.endpoint && server.exitCode === null && performance.now() < deadline) await Bun.sleep(100)
      if (!startup.endpoint || server.exitCode !== null) throw new Outcome("release-server-did-not-start")
      if (await realpath(`/proc/${server.pid}/exe`) !== await realpath(binary)) throw new Outcome("release-server-binary-mismatch")

      const quantities = { Cedar: randomInt(10, 28), Slate: randomInt(40, 58), Quartz: randomInt(70, 88) }
      const expected = `Quartz ${quantities.Slate + quantities.Quartz}`
      const stock = Object.entries(quantities).map(([name, count]) => `${name} has ${count} units`).join(", ")
      const prompt = `Stock count: ${stock}. Which bin has the most units, and what is the combined count of the two largest bins? ` +
        "Reply on one line with the largest bin's name, one space, and the combined count, with no punctuation or explanation."
      evidence.stockCounts = quantities
      // The explicit title suppresses the separate background title-model request.
      const turn = Bun.spawn([binary, "run", "--attach", startup.endpoint, "--dir", project, "--model", model,
        "--agent", agent, "--title", "Release provider check", "--format", "json"], {
        cwd: project, env: localEnv, stdin: Buffer.from(prompt), stdout: "pipe", stderr: "ignore",
        timeout: timeoutMs, killSignal: "SIGKILL",
      })
      evidence.submissions = 1
      const [code, output] = await Promise.all([turn.exited, new Response(turn.stdout).text()])
      evidence.cliExitCode = code
      if (turn.signalCode !== null) throw new Outcome("release-cli-turn-terminated")
      const events = output.trim().split(/\r?\n/).filter(Boolean).map(parseEvent)
      const starts = events.filter((event) => event.type === "step_start")
      const texts = events.filter((event) => event.type === "text")
      const finishes = events.filter((event) => event.type === "step_finish")
      const adverse = events.filter((event) => ["error", "retry", "tool_use"].includes(String(event.type)))
      evidence.events = { starts: starts.length, texts: texts.length, finishes: finishes.length, adverse: adverse.length }
      const httpStatus = adverse.flatMap((event) => {
        const message = record(event.data.error).message
        if (typeof message !== "string") return []
        return /^Provider request failed with HTTP (\d{3})\b/.exec(message)?.[1] ?? []
      })[0]
      if (httpStatus) evidence.providerHttpStatus = Number(httpStatus)
      if (httpStatus && [401, 402, 403, 404, 429, 503, 504].includes(Number(httpStatus)))
        throw new Outcome("provider-rejected-or-unavailable", "BLOCKED")
      if (code !== 0 || adverse.length > 0) throw new Outcome("release-cli-turn-failed")
      const [start] = starts
      const [text] = texts
      const [finish] = finishes
      const sessionID = start?.sessionID
      const messageID = start?.data.assistantMessageID
      if (starts.length !== 1 || texts.length !== 1 || finishes.length !== 1 ||
          !start || !text || !finish || events.indexOf(start) >= events.indexOf(text) || events.indexOf(text) >= events.indexOf(finish) ||
          typeof sessionID !== "string" || !/^ses_[A-Za-z0-9_-]{1,100}$/.test(sessionID) ||
          typeof messageID !== "string" || !/^msg_[A-Za-z0-9_-]{1,100}$/.test(messageID) ||
          [start, text, finish].some((event) => event.sessionID !== sessionID || event.data.sessionID !== sessionID ||
            event.data.assistantMessageID !== messageID))
        throw new Outcome("release-cli-turn-evidence-incomplete")
      const selected = record(start.data.model)
      if (selected.providerID !== providerID || selected.id !== modelID || start.data.agent !== agent)
        throw new Outcome("release-cli-model-mismatch")
      const outputTokens = record(finish.data.tokens).output
      const reasoning = record(finish.data.tokens).reasoning
      if (finish.data.finish !== "stop" || typeof outputTokens !== "number" || !Number.isInteger(outputTokens) || outputTokens <= 0)
        throw new Outcome("provider-did-not-finish-with-usage")
      if (typeof reasoning !== "number" || !Number.isSafeInteger(reasoning) || reasoning < 0 || outputTokens + reasoning > maxTokens)
        throw new Outcome("provider-completion-budget-mismatch")
      if (finish.data.costSource === "provider" && finish.data.cost !== 0)
        throw new Outcome("provider-reported-nonzero-cost")
      if (typeof text.data.text !== "string" || text.data.text.trim() !== expected)
        throw new Outcome("provider-answer-incorrect")
      // The response may be retained only after it matches the generated, synthetic answer.
      evidence.turn = { sessionID, messageID, finish: "stop", outputTokens, answer: expected }
    } finally {
      if (server.exitCode === null) {
        server.kill("SIGTERM")
        await Promise.race([server.exited, Bun.sleep(8_000)])
      }
      if (server.exitCode === null) server.kill("SIGKILL")
      await Promise.all([server.exited, drained])
    }
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

const [binary, version, output] = process.argv.slice(2)
const sourceSHA = process.env.GITHUB_SHA
const cliRun = process.env.CLI_RUN
const cliAttempt = process.env.CLI_ATTEMPT
const archiveSha256 = process.env.CLI_ARCHIVE_SHA256
const runID = process.env.GITHUB_RUN_ID
if (!binary || !version || !/^\d+\.\d+\.\d+$/.test(version) || !output || !output.endsWith(".json") ||
    process.argv.length !== 5 || !sourceSHA || !/^[a-f0-9]{40}$/.test(sourceSHA) || !runID || !/^\d+$/.test(runID) ||
    !cliRun || !/^[1-9]\d*$/.test(cliRun) || !cliAttempt || !/^[1-9]\d*$/.test(cliAttempt) ||
    !archiveSha256 || !/^[a-f0-9]{64}$/.test(archiveSha256) ||
    process.platform !== "linux" || process.arch !== "x64" || process.env.GITHUB_ACTIONS !== "true" ||
    process.env.GITHUB_EVENT_NAME !== "workflow_dispatch" || process.env.GITHUB_RUN_ATTEMPT !== "1" ||
    process.env.ORCHESTRA_LIVE_PROVIDER_AUTHORIZED !== "1") {
  console.error("Live provider proof requires the explicitly authorized first attempt of a Linux x64 hosted dispatch, with binary, version and JSON receipt path.")
  process.exit(1)
}

const receipt = resolve(output)
await mkdir(dirname(receipt), { recursive: true })
if (await Bun.file(receipt).exists()) {
  console.error("Live provider receipt already exists.")
  process.exit(1)
}
const evidence = {
  sourceSHA, runID, cliRun, cliAttempt, archiveSha256, version, model, maxTokens, timeoutMs, submissions: 0,
  status: "FAIL", reason: "unexpected-harness-error",
}
await prove(resolve(binary), version, evidence).then(() => {
  evidence.status = "PASS"
  evidence.reason = "expected-answer-returned-by-packaged-cli"
}, (error: unknown) => {
  if (!(error instanceof Outcome)) return
  evidence.status = error.status
  evidence.reason = error.reason
})
await writeFile(receipt, JSON.stringify(evidence, null, 2) + "\n", { flag: "wx" })
console.log(`Release CLI live provider ${evidence.status} (${evidence.reason})`)
if (evidence.status !== "PASS") process.exitCode = 1
