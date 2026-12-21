// Local scripted ZCode peer. It invokes only the fixture's offered MCP tool, never a model or vendor CLI.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline"
import path from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"

type Command = {
  commandId: string
  clientId: string
  sessionId: string | null
  workspace: { workspacePath: string; workspaceKey: string }
  type: string
  payload: { text?: string; modelSelection?: unknown }
}
type Mcp = { name: string; type: string; url: string; headers?: { name: string; value: string }[] }
type Saved = { sessionId: string; workspace: Command["workspace"]; rows: Record<string, unknown>[]; seq: number; revision: number }
type Change = { op: "row.appended" | "row.upserted"; row: Record<string, unknown> }
  | { op: "state.updated"; patch: { revision: number; control: Record<string, unknown>; inputRouting: { mode: string } } }

if (process.argv.slice(2).join(" ") !== "app-server") throw new Error("Expected the fixed app-server command")
const mode = process.env.FIXTURE_MODE
const savedPath = process.env.FIXTURE_NATIVE_STATE!
const releasePath = process.env.FIXTURE_RELEASE!
const offered: string[] = JSON.parse(readFileSync(process.env.FIXTURE_TOOLS!, "utf8"))
const subscriptionId = `fixture-subscription-${process.pid}`
const logEpoch = "fixture-epoch"
const attributed = process.env.FIXTURE_ATTRIBUTION_MODE !== undefined
appendFileSync(process.env.FIXTURE_PID_FILE!, String(process.pid) + "\n")
const profileMode = readFileSync(process.env.FIXTURE_PROFILE_MODE!, "utf8")
if (profileMode === "enabled" || profileMode === "standalone") {
  // Inspect only owned instruction/configuration sources and declared paths, never native account contents.
  const expected = JSON.parse(readFileSync(process.env.FIXTURE_PROFILE_EXPECTED!, "utf8"))
  const home = process.env.HOME
  if (!home || !path.isAbsolute(home) || process.env.USERPROFILE !== home ||
      path.dirname(home) !== expected.root ||
      process.cwd() !== (profileMode === "standalone" ? expected.workspace : path.dirname(expected.root)))
    throw new Error("The profile must isolate instruction HOME while retaining the fixture workspace")
  const expectedEnvironment = {
    ZCODE_STORAGE_DIR: expected.storageRoot,
    ZCODE_SESSION_DB_PATH: expected.sessionDatabase,
    ...(profileMode === "standalone" ? { ZCODE_DATA_BASE_DIR: expected.nativeDataRoot } : {
      ZCODE_CREDENTIALS_FILE: expected.credentialsFile,
      ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: expected.builtinProviderConfig,
    }),
    ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: expected.personalProviderConfig,
  }
  const environment = Object.fromEntries(Object.keys(expectedEnvironment).map((key) => [key, process.env[key]]))
  if (Object.entries(expectedEnvironment).some(([key, value]) => environment[key] !== value) ||
      process.env.ZCODE_SESSION_DB !== undefined ||
      (profileMode === "standalone" ? process.env.ZCODE_CREDENTIALS_FILE !== undefined ||
        process.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE !== undefined : process.env.ZCODE_DATA_BASE_DIR !== undefined))
    throw new Error("The profile must retain the explicitly bound native paths")
  const file = path.join(home, ".zcode", "AGENTS.md")
  const text = readFileSync(file, "utf8")
  const configFile = path.join(home, ".zcode", "cli", "config.json")
  appendFileSync(process.env.FIXTURE_PROFILE_WITNESS!, JSON.stringify({ pid: process.pid, home, file, text,
    cwd: process.cwd(), environment, ...(profileMode === "standalone"
      ? { configFile, config: JSON.parse(readFileSync(configFile, "utf8")) } : {}) }) + "\n")
}
const write = (value: unknown) => process.stdout.write(JSON.stringify(value) + "\n")
const reply = (id: number | string, result: unknown) => write({ id, result })
let saved: Saved | undefined
let mcp: Client | undefined
let subscribed = false
let ordinal = 0
let current: Command | undefined
let completed = false
let task: Promise<void> | undefined

write({ method: "startup/storageState", params: {
  schemaVersion: 1, attemptId: "fixture-attempt", databaseId: "fixture-db", databaseKind: "session",
  sequence: 1, phase: "ready", elapsedMs: 0,
} })

const lines = createInterface({ input: process.stdin })
for await (const line of lines) {
  const request = JSON.parse(line)
  appendFileSync(process.env.FIXTURE_REQUESTS!, JSON.stringify({ pid: process.pid, request }) + "\n")
  if (request.method === "runtime/capabilities") {
    if (request.params?.hostCapabilities?.sessionWorkspaceRouting !== true)
      throw new Error("Expected host workspace routing capability")
    reply(request.id, { sessionLifecycleWorkspace: true, sessionWorkspaceRouting: true, historyFirst: true })
    continue
  }
  if (request.method === "session/create") {
    if (saved || subscribed || existsSync(savedPath) || typeof request.id !== "string" || !request.id ||
        typeof request.params.sessionId !== "string" || !request.params.sessionId ||
        request.params.persistence !== "deferred" ||
        request.params.workspace?.workspacePath !== request.params.workspace?.workspaceKey ||
        typeof request.params.workspace?.workspacePath !== "string")
      throw new Error("Invalid fixture session bootstrap")
    saved = { sessionId: request.params.sessionId, workspace: request.params.workspace, rows: [], seq: 0, revision: 0 }
    mcp = await connectMcp(request.params.mcpServers, request.params.toolAllowlist)
    writeFileSync(savedPath, JSON.stringify(saved))
    reply(request.id, { protocol: { name: "ZCode Protocol", version: 1 },
      session: { sessionId: mode === "bootstrap-refused" ? "foreign-session" : saved.sessionId,
        workspace: saved.workspace, sessionKind: "interactive" },
    })
    continue
  }
  if (request.method === "session/resume") {
    if (saved || subscribed || !existsSync(savedPath)) throw new Error("Expected a cold exact resume")
    const restored: Saved = JSON.parse(readFileSync(savedPath, "utf8"))
    if (request.params.sessionId !== restored.sessionId ||
        JSON.stringify(request.params.workspace) !== JSON.stringify(restored.workspace))
      throw new Error("Resume identity changed")
    saved = restored
    mcp = await connectMcp(request.params.mcpServers, request.params.toolAllowlist)
    reply(request.id, { protocol: { name: "ZCode Protocol", version: 1 },
      session: { sessionId: saved.sessionId, workspace: saved.workspace, sessionKind: "interactive" },
    })
    continue
  }
  if (request.method === "v4/conversation/subscribe") {
    if (!saved || subscribed || request.params.topic !== `conversation/${saved.sessionId}` ||
        request.params.clientMode !== "desktop-continuous" ||
        JSON.stringify(request.params.workspace) !== JSON.stringify(saved.workspace))
      throw new Error("Subscription must follow exact setup with fresh MCP")
    subscribed = true
    reply(request.id, { ack: { subscriptionId, mode: "snapshot", logEpoch } })
    frame({ kind: "snapshot", snapshot: {
      protocolVersion: 1, sessionId: saved.sessionId, logEpoch, seq: saved.seq, revision: saved.revision,
      control: { activeWorks: [], sessionEnded: saved.rows.length > 0 }, pendingInteractions: [],
      rows: { totalCount: saved.rows.length, firstRowId: saved.rows[0]?.rowId ?? null, window: saved.rows },
    } }, "initial", 0, saved.seq)
    continue
  }
  if (request.method === "v4/command") {
    const command = request.params as Command
    if (command.type !== "sendText" || !saved || !subscribed || current || command.sessionId !== saved.sessionId ||
        typeof command.payload.text !== "string" || !command.payload.modelSelection)
      throw new Error("Invalid fixture text command")
    current = command
    reply(request.id, acknowledgement(command))
    task = turn(command).catch((error) => {
      process.stderr.write(String(error) + "\n")
      process.exitCode = 93
      lines.close()
      process.stdin.destroy()
    })
    continue
  }
  if (request.method === "v4/commands/query") {
    if (!current || !completed || request.params.commands?.length !== 1 ||
        request.params.commands[0].commandId !== current.commandId ||
        request.params.commands[0].sessionId !== current.sessionId)
      throw new Error("Query must identify the observed completed turn")
    reply(request.id, { results: [{ key: request.params.commands[0],
      result: mode === "unknown" ? "unknown" : acknowledgement(current),
      ...(mode === "unknown" ? {} : { turn: { turnId: productTurnId(current), state: "completedSuccess" } }),
    }] })
    continue
  }
  if (request.method === "v4/conversation/unsubscribe") {
    reply(request.id, {})
    continue
  }
  throw new Error(`Unexpected fixture method ${request.method}`)
}
await task
await mcp?.close()

function acknowledgement(command: Command) {
  return { commandId: command.commandId, status: "accepted", revisionAtDecision: 1,
    result: { type: "inputAccepted", delivery: "startNow", inputId: attributed ? command.commandId : `input-${command.commandId}` } }
}

function productTurnId(command: Command) {
  return attributed ? `msg_${command.commandId}` : `turn-${command.commandId}`
}

// Scripted native facts only. They exercise the product host's mandatory attribution, not a real account/model.
function modelFact(command: Command, status: "model_request_started" | "model_request_completed") {
  if (!attributed || readFileSync(process.env.FIXTURE_ATTRIBUTION_MODE!, "utf8") !== "enabled") return
  const selection = command.payload.modelSelection as { providerId: string; modelId: string }
  const fact = {
    version: 1, kind: "model.request.status", eventId: `${status}-${command.commandId}`,
    eventSeq: status === "model_request_started" ? 1 : 2, occurredAt: 123,
    sessionId: command.sessionId, sourceCommandId: command.commandId, turnId: `turn_runtime_${command.commandId}`,
    requestId: `request-${command.commandId}`, querySource: "main_turn", status,
    providerId: selection.providerId, modelId: selection.modelId,
    transport: "anthropic-messages", attempt: 0, maxAttempts: 1,
    ...(status === "model_request_completed" ? { durationMs: 1 } : {}),
  }
  appendFileSync(process.env.FIXTURE_ATTRIBUTION_WITNESS!, JSON.stringify(fact) + "\n")
  write({ method: "v4/telemetry/event", params: fact })
}

function frame(payload: unknown, deliveryKind: string, fromSeq: number, toSeq: number) {
  if (!saved) throw new Error("Missing fixture native state")
  const topic = `conversation/${saved.sessionId}`
  ordinal++
  write({ method: "v4/conversation/frame", params: {
    wireVersion: 3, kind: "complete", deliveryKind, logicalFrameId: `frame-${ordinal}`, logicalFrameOrdinal: ordinal,
    topic, subscriptionId, frame: { topic, subscriptionId, fromSeq, toSeq, sentAt: 123, payload },
  } })
}

function delta(changes: Change[]) {
  if (!saved) throw new Error("Missing fixture native state")
  const previous = saved.seq
  for (const change of changes) {
    if (change.op === "state.updated") {
      saved.revision = change.patch.revision
      continue
    }
    const index = saved.rows.findIndex((row) => row.rowId === change.row.rowId)
    if (change.op === "row.appended") {
      if (index >= 0) throw new Error("Fixture row already exists")
      saved.rows.push(change.row)
    } else {
      if (index < 0) throw new Error("Fixture update has no row")
      saved.rows[index] = change.row
    }
  }
  saved.seq += changes.length
  frame({ kind: "deltas", deltas: changes }, "online", previous, saved.seq)
}

async function turn(command: Command) {
  if (!saved) throw new Error("Missing fixture session")
  const offset = Number(saved.rows.at(-1)?.rowId ?? 0)
  const startSeq = saved.seq
  const startRevision = saved.revision
  const turnId = productTurnId(command)
  modelFact(command, "model_request_started")
  // This legacy notification family also carries ordinary text-turn lifecycle observations.
  if (mode === "text-only") write({ method: "computer-use/operation-event", params: {
    kind: "turn-started", eventId: `fixture-turn-started-${command.commandId}`, sequenceNumber: 1,
    sessionId: command.sessionId, timestamp: 123, turnId,
  } })
  const base = (rowId: number) => ({ rowId: offset + rowId, turnId, createdAt: 123, createdAtSeq: startSeq + (rowId === 3 ? 4 : rowId) })
  const header = (state: string) => ({ ...base(1), kind: "turnHeader", origin: "userInput", executionKind: "agent",
    sourceCommandId: command.commandId, state, startedAt: 123 })
  const tool = (status: string) => ({ ...base(3), kind: "toolCall", toolCallId: `native-observation-${command.commandId}`,
    toolName: "mcp__orchestra__echo", status, inputText: '{"text":"fixture mcp echo"}', input: { text: "fixture mcp echo" } })
  const text = (value: string, state: string) => ({ ...base(4), createdAtSeq: startSeq + (offered.length === 0 ? 4 : mode === "cancel" ? 5 : 6),
    kind: "assistantText", text: value, state })
  const control = (finished: boolean): Change => ({ op: "state.updated", patch: {
    revision: startRevision + (finished ? 2 : 1),
    control: {
      phase: finished ? "completedSuccess" : "running", sessionEnded: finished, canStop: !finished,
      stopState: finished ? "idle" : "stoppable", stopTargetKind: finished ? "unknown" : "assistant",
      activeWorks: finished ? [] : [{ kind: "primaryTurn", sourceCommandId: command.commandId, startedAt: 123 }],
      lastError: null, apiRetry: null,
    },
    inputRouting: { mode: finished ? "startNow" : "enqueue" },
  } })
  const started: Change[] = [
    { op: "row.appended", row: header("running") },
    { op: "row.appended", row: { ...base(2), kind: "userInput", origin: "realUser",
      sourceCommandId: command.commandId, text: command.payload.text, modelSelection: command.payload.modelSelection } },
    control(false),
  ]
  if (offered.length) started.push({ op: "row.appended", row: tool("running") })
  delta(started)
  if (offered.length === 0) {
    modelFact(command, "model_request_completed")
    delta([
      { op: "row.appended", row: text("Fixture text without tools", "complete") },
      { op: "row.upserted", row: header("completedSuccess") },
      control(true),
    ])
    completed = true
    writeFileSync(savedPath, JSON.stringify(saved))
    if (mode === "text-only") write({ method: "computer-use/operation-event", params: {
      kind: "turn-completed", eventId: `fixture-turn-completed-${command.commandId}`, sequenceNumber: 2,
      sessionId: command.sessionId, timestamp: 124, turnId,
    } })
    return
  }
  if (!mcp) throw new Error("Missing fixture MCP client")
  const called = mcp.callTool({ name: "echo", arguments: { text: "fixture mcp echo" } })
  if (mode === "early-terminal") {
    const retained = called.catch(() => undefined)
    while (!existsSync(releasePath)) await new Promise<void>((resolve) => setTimeout(resolve, 5))
    // Deliberately premature native observations must never settle the actual Core tool.
    delta([
      { op: "row.upserted", row: tool("success") },
      { op: "row.appended", row: text("Tool request admitted", "complete") },
      { op: "row.upserted", row: header("completedSuccess") },
      control(true),
    ])
    completed = true
    while ((await mcp.listTools()).tools.length !== 0) await new Promise<void>((resolve) => setTimeout(resolve, 5))
    writeFileSync(`${releasePath}.sealed`, "sealed")
    await retained
    return
  }
  if (mode === "cancel") {
    delta([{ op: "row.appended", row: text("Tool is still running", "streaming") }])
    await called.catch(() => undefined)
    return
  }
  const result = CallToolResultSchema.parse(await called)
  if (result.isError) throw new Error("The fixture MCP call was refused")
  const answer = result.content.filter((part) => part.type === "text").map((part) => part.text).join("")
  if (answer !== "fixture mcp echo") throw new Error("The peer did not receive the actual Core output")
  delta([
    { op: "row.upserted", row: tool("success") },
    { op: "row.appended", row: text(`MCP reply: ${answer}`, mode === "hold" ? "streaming" : "complete") },
  ])
  if (mode === "hold") {
    while (!existsSync(releasePath)) await new Promise<void>((resolve) => setTimeout(resolve, 5))
    delta([{ op: "row.upserted", row: text(`MCP reply: ${answer}`, "complete") }])
  }
  modelFact(command, "model_request_completed")
  delta([{ op: "row.upserted", row: header("completedSuccess") }, control(true)])
  completed = true
  writeFileSync(savedPath, JSON.stringify(saved))
}

async function connectMcp(servers: Mcp[], toolAllowlist: unknown) {
  if (!Array.isArray(servers) || JSON.stringify(toolAllowlist) !== JSON.stringify(offered.map((name) => `mcp__orchestra__${name}`)))
    throw new Error("Bootstrap must carry exactly the current explicit tool allowlist")
  if (servers.length === 0 && offered.length === 0) return undefined
  const server = servers[0]
  if (servers.length !== 1 || server?.type !== "http" || server.name !== "orchestra" || !server.url)
    throw new Error("Expected the fresh Orchestra MCP descriptor")
  const client = new Client({ name: "zcode-mcp-fixture", version: "1.0.0" }, { capabilities: {} })
  await client.connect(new StreamableHTTPClientTransport(new URL(server.url), {
    requestInit: { headers: Object.fromEntries((server.headers ?? []).map((header) => [header.name, header.value])) },
  }))
  if (JSON.stringify((await client.listTools()).tools.map((tool) => tool.name)) !== JSON.stringify(offered))
    throw new Error("The MCP inventory must equal the current Core tool offer")
  return client
}

