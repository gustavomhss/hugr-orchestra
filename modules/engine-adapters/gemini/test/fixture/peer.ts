// A standalone, deliberately credential-free JSON-RPC peer. It only answers the qualification protocol.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { createInterface } from "node:readline"
import { PROTOCOL_VERSION, type SessionConfigOption } from "@agentclientprotocol/sdk"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"

const args = process.argv.slice(2)
if (process.env.FIXTURE_COMMANDS) appendFileSync(process.env.FIXTURE_COMMANDS, JSON.stringify(args) + "\n")
if (args.length === 1 && args[0] === "--version") {
  console.log("1.5.29")
  process.exit(0)
}
const instructionDirectory = args.length === 3 && args[0] === "acp" && args[1] === "--add-dir" && path.isAbsolute(args[2]!)
  ? args[2] : undefined
if (args.join(" ") !== "acp" && instructionDirectory === undefined) throw new Error("Expected the fixed ACP command")
if (instructionDirectory && !existsSync(path.join(instructionDirectory, "AGENTS.md")))
  throw new Error("The instruction source must exist before the managed peer starts")
const mode = process.env.FIXTURE_MODE
const usesMcp = mode === "mcp" || mode === "mcp-terminal"
let model = mode === "select" || mode === "missing-model" || mode === "ignore-model" ? "fixture-flash" : "fixture-pro"
let thoughtLevel = mode === "select" || mode === "missing-model" || mode === "ignore-model" || mode === "missing-thought" || mode === "ignore-thought" ? "low" : "high"
const configOptions = (): SessionConfigOption[] => [
  {
    id: "model-selector", category: "model", name: "Model", type: "select", currentValue: model,
    options: [{ value: "fixture-flash", name: "Flash" }, ...(mode === "missing-model" ? [] : [{ value: "fixture-pro", name: "Pro" }])],
  },
  {
    id: "thinking-selector", category: "thought_level", name: "Thinking", type: "select", currentValue: thoughtLevel,
    options: [{ group: "levels", name: "Levels", options: [
      { value: "low", name: "Low" },
      ...(model === "fixture-pro" && mode !== "missing-thought" ? [{ value: "high", name: "High" }] : []),
    ] }],
  },
]
writeFileSync(process.env.FIXTURE_PID_FILE!, String(process.pid))
if (process.env.FIXTURE_PIDS) appendFileSync(process.env.FIXTURE_PIDS, `${process.pid}\n`)
const reply = (id: number, result: unknown) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n")
const update = (sessionId: string, text: string) => process.stdout.write(JSON.stringify({
  jsonrpc: "2.0",
  method: "session/update",
  params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } },
}) + "\n")
let pending: number | undefined
let mcp: Client | undefined
const lines = createInterface({ input: process.stdin })
for await (const line of lines) {
  const request = JSON.parse(line)
  const log = process.env.FIXTURE_REQUESTS
  if (log) appendFileSync(log, JSON.stringify(request) + "\n")
  switch (request.method) {
    case "initialize":
      // Exceed an ordinary pipe buffer to prove stderr drains independently.
      if (!process.stderr.write("fixture diagnostic\n".repeat(8192)))
        await new Promise<void>((resolve) => process.stderr.once("drain", resolve))
      reply(request.id, {
        protocolVersion: mode === "incompatible" ? PROTOCOL_VERSION + 1 : PROTOCOL_VERSION,
        agentCapabilities: { sessionCapabilities: { resume: {} }, ...(usesMcp ? { mcpCapabilities: { http: true } } : {}) },
        authMethods: [],
      })
      break
    case "session/new":
      if (mode === "auth-required" || mode === "setup-failure") {
        process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, error: {
          code: mode === "auth-required" ? -32000 : -32603,
          message: mode === "auth-required" ? "Authentication required" : "Fixture setup unavailable",
        } }) + "\n")
        break
      }
      if (usesMcp) mcp = await connectMcp(request.params.mcpServers)
      reply(request.id, { sessionId: "fixture-process-conversation", configOptions: configOptions() })
      break
    case "session/resume":
      if (usesMcp) mcp = await connectMcp(request.params.mcpServers)
      reply(request.id, { configOptions: configOptions() })
      break
    case "session/set_config_option":
      if (request.params.configId === "model-selector" && mode !== "ignore-model") model = request.params.value
      if (request.params.configId === "thinking-selector" && mode !== "ignore-thought") thoughtLevel = request.params.value
      reply(request.id, { configOptions: configOptions() })
      break
    case "session/prompt":
      if (instructionDirectory) {
        // Record the actual file supplied by Orchestra at dispatch. This deliberate fixture read
        // verifies composition only; it is not a vendor discovery, request, or instruction receipt.
        const file = path.join(instructionDirectory, "AGENTS.md")
        appendFileSync(process.env.FIXTURE_PROFILES!, JSON.stringify({
          pid: process.pid, sessionId: request.params.sessionId, directory: instructionDirectory, file,
          text: readFileSync(file, "utf8"), cwd: process.cwd(), args,
        }) + "\n")
      }
      if (mode === "exit") process.exit(17)
      if (mode === "foreign-stall") {
        update("foreign-conversation", "must not publish")
        break
      }
      if (usesMcp) {
        if (!mcp) throw new Error("Fixture MCP client was not connected during session setup")
        // These ACP observations deliberately use an unrelated ID. Only the Core MCP settlement
        // owns the persisted tool call; the adapter cannot infer a correlation from these updates.
        process.stdout.write(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: {
          sessionId: request.params.sessionId,
          update: { sessionUpdate: "tool_call", toolCallId: "fixture-acp-observation", title: "Fixture echo", kind: "other", status: "in_progress" },
        } }) + "\n")
        const called = mcp.callTool({ name: "echo", arguments: { text: "fixture mcp echo" } })
        if (mode === "mcp-terminal") {
          // The test releases ACP only after the Core effect has entered its independent barrier.
          const settled = called.catch(() => undefined)
          while (!existsSync(process.env.FIXTURE_RELEASE!))
            await new Promise<void>((resolve) => setTimeout(resolve, 5))
          update(request.params.sessionId, "Tool request admitted")
          reply(request.id, { stopReason: "end_turn" })
          // An empty list proves the adapter reached MCP receipt and sealed admission, not merely
          // that this process wrote a terminal frame. This marker is fixture control, not ACP.
          while ((await mcp.listTools()).tools.length !== 0)
            await new Promise<void>((resolve) => setTimeout(resolve, 5))
          writeFileSync(`${process.env.FIXTURE_RELEASE}.sealed`, "sealed")
          await settled
          break
        }
        const result = CallToolResultSchema.parse(await called)
        if (result.isError) throw new Error("Fixture MCP call was refused")
        const text = result.content.filter((part) => part.type === "text").map((part) => part.text).join("")
        if (text !== "fixture mcp echo") throw new Error("Fixture MCP result was not the Core tool output")
        process.stdout.write(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: {
          sessionId: request.params.sessionId,
          update: { sessionUpdate: "tool_call_update", toolCallId: "fixture-acp-observation", status: "completed" },
        } }) + "\n")
        update(request.params.sessionId, `MCP reply: ${text}`)
      } else update(request.params.sessionId, "fixture answer")
      if (mode === "hold" || mode === "full-events" || mode === "flood-events" || mode === "flood-bytes") {
        // The test controls this fixture-only barrier; no extra protocol request releases it.
        while (!existsSync(process.env.FIXTURE_RELEASE!))
          await new Promise<void>((resolve) => setTimeout(resolve, 5))
        if (mode === "hold") update(request.params.sessionId, " continued")
        // 127 deltas plus textEnd fill the normal queue; the acknowledged terminal needs its reserved slot.
        if (mode === "full-events" || mode === "flood-events")
          for (let index = 0; index < (mode === "full-events" ? 127 : 256); index++) update(request.params.sessionId, " extra")
        if (mode === "flood-bytes")
          // Each UTF-8 frame fits the transport's limit; two pending chunks exceed the stream budget.
          for (let index = 0; index < 2; index++) update(request.params.sessionId, "é".repeat(1536 * 1024))
      }
      if (mode === "refusal") {
        reply(request.id, { stopReason: "refusal" })
        break
      }
      if (mode === "cancel") pending = request.id
      else reply(request.id, { stopReason: "end_turn" })
      break
    case "session/cancel":
      if (pending !== undefined) {
        reply(pending, { stopReason: "cancelled" })
        pending = undefined
      }
      break
    default:
      if (request.id !== undefined) process.stdout.write(JSON.stringify({
        jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Unexpected method" },
      }) + "\n")
  }
}

await mcp?.close()

async function connectMcp(servers: Array<{ type?: string; name: string; url?: string; headers?: Array<{ name: string; value: string }> }>) {
  const server = servers[0]
  if (servers.length !== 1 || server?.type !== "http" || server.name !== "orchestra" || !server.url)
    throw new Error("Expected exactly the scoped Orchestra MCP server")
  const client = new Client({ name: "gemini-acp-mcp-peer", version: "1.0.0" }, { capabilities: {} })
  await client.connect(new StreamableHTTPClientTransport(new URL(server.url), {
    requestInit: { headers: Object.fromEntries((server.headers ?? []).map((header) => [header.name, header.value])) },
  }))
  if ((await client.listTools()).tools.map((tool) => tool.name).join(",") !== "echo")
    throw new Error("The fixture expected exactly the Core echo tool")
  return client
}

