// A standalone, deliberately credential-free JSON-RPC peer. It only answers the qualification protocol.
import { writeFileSync } from "node:fs"
import { createInterface } from "node:readline"
import { PROTOCOL_VERSION } from "@agentclientprotocol/sdk"

if (process.argv.slice(2).join(" ") !== "fixture-acp --stdio") throw new Error("Expected the fixed ACP command")
const mode = process.env.FIXTURE_MODE
writeFileSync(process.env.FIXTURE_PID_FILE!, String(process.pid))
const reply = (id: number, result: unknown) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n")
const updateFrame = (sessionId: string, text: string) => JSON.stringify({
  jsonrpc: "2.0",
  method: "session/update",
  params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } },
}) + "\n"
const update = (sessionId: string, text: string) => process.stdout.write(updateFrame(sessionId, text))
let pending: number | undefined
const lines = createInterface({ input: process.stdin })
for await (const line of lines) {
  const request = JSON.parse(line)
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
      reply(request.id, { sessionId: "fixture-process-conversation" })
      break
    case "session/resume":
      reply(request.id, {})
      break
    case "session/prompt":
      if (mode === "exit") process.exit(17)
      if (mode === "foreign-stall") {
        update("foreign-conversation", "must not publish")
        break
      }
      if (mode === "callback-stall" || mode === "cancel-stall") {
        update(request.params.sessionId, "fixture answer")
        break
      }
      if (mode === "oversized") {
        // Synthetic finite data, never a real provider response. Cross the line budget before sending LF.
        for (let index = 0; index < 65; index++)
          if (!process.stdout.write("x".repeat(65536)))
            await new Promise<void>((resolve) => process.stdout.once("drain", resolve))
        break
      }
      if (mode === "split") {
        const bytes = Buffer.from(updateFrame(request.params.sessionId, "fixture café ☕"))
        const offset = bytes.indexOf(Buffer.from("☕")) + 1
        process.stdout.write(bytes.subarray(0, offset))
        await new Promise<void>((resolve) => setTimeout(resolve, 20))
        process.stdout.write(bytes.subarray(offset))
      } else update(request.params.sessionId, "fixture answer")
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
