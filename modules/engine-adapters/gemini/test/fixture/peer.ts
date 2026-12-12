// A standalone, deliberately credential-free JSON-RPC peer. It only answers the qualification protocol.
import { appendFileSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline"
import { PROTOCOL_VERSION, type SessionConfigOption } from "@agentclientprotocol/sdk"

if (process.argv.slice(2).join(" ") !== "acp") throw new Error("Expected the fixed ACP command")
const mode = process.env.FIXTURE_MODE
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
const reply = (id: number, result: unknown) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n")
const update = (sessionId: string, text: string) => process.stdout.write(JSON.stringify({
  jsonrpc: "2.0",
  method: "session/update",
  params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } },
}) + "\n")
let pending: number | undefined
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
        agentCapabilities: { sessionCapabilities: { resume: {} } },
        authMethods: [],
      })
      break
    case "session/new":
      reply(request.id, { sessionId: "fixture-process-conversation", configOptions: configOptions() })
      break
    case "session/resume":
      reply(request.id, { configOptions: configOptions() })
      break
    case "session/set_config_option":
      if (request.params.configId === "model-selector" && mode !== "ignore-model") model = request.params.value
      if (request.params.configId === "thinking-selector" && mode !== "ignore-thought") thoughtLevel = request.params.value
      reply(request.id, { configOptions: configOptions() })
      break
    case "session/prompt":
      if (mode === "exit") process.exit(17)
      if (mode === "foreign-stall") {
        update("foreign-conversation", "must not publish")
        break
      }
      update(request.params.sessionId, "fixture answer")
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
