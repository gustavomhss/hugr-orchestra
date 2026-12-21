// Credential-free stand-in for the pinned ZCode envelope. It cannot run tools or a model.
import { appendFileSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline"

if (process.argv.slice(2).join(" ") !== "app-server") throw new Error("Unexpected fixture command")
const log = process.env.FIXTURE_REQUESTS!
const mode = process.env.FIXTURE_MODE
writeFileSync(process.env.FIXTURE_PID!, String(process.pid))
const write = (value: unknown) => process.stdout.write(JSON.stringify(value) + "\n")
write({ method: "startup/storageState", params: {
  schemaVersion: 1, attemptId: "fixture-attempt", databaseId: "fixture-db", databaseKind: "session",
  sequence: 1, phase: "checking", elapsedMs: 0,
} })
const lines = createInterface({ input: process.stdin })
for await (const line of lines) {
  appendFileSync(log, line + "\n")
  const request = JSON.parse(line)
  if (request.id === 2 && request.method === "v4/commands/query" && mode?.startsWith("query-")) {
    if (Object.keys(request).length !== 3 || !Array.isArray(request.params?.commands)) process.exit(94)
    const commands = request.params.commands as { sessionId: string | null; commandId: string }[]
    const rows = commands.map<{ key: { sessionId: string | null; commandId: string }; result: unknown; turn?: unknown }>((key) => {
      const ack = (status: string, extra: Record<string, unknown> = {}) => ({
        commandId: key.commandId, status, revisionAtDecision: 7, message: "private fixture diagnostic", ...extra,
      })
      switch (key.commandId) {
        case "create":
          return { key, result: ack("accepted", { result: { type: "createSession", sessionId: "fixture-session" } }) }
        case "accepted":
          return { key, result: ack("accepted", { result: { type: "inputAccepted", delivery: "startNow", inputId: "input-1" } }),
            turn: { turnId: "turn-1", state: "running" } }
        case "duplicate":
          return { key, result: ack("duplicate", { result: { type: "inputAccepted", delivery: "queue", inputId: "input-2", messageId: "msg-2" } }),
            turn: { turnId: "turn-2", state: "completedSuccess" } }
        case "unavailable":
          return { key, result: ack("failed", { reasonCode: "fault.command.queryUnavailable" }) }
        case "failed":
          return { key, result: ack("failed"), turn: { turnId: "turn-3", state: "failed" } }
        default:
          return { key, result: "unknown" }
      }
    })
    if (mode === "query-exit") process.exit(17)
    if (mode === "query-reverse") { write({ id: 3, method: "fixture/reverse", params: {} }); continue }
    if (mode === "query-wrong-id") { write({ id: 1, result: { results: rows } }); continue }
    if (mode === "query-wrong-key") rows[0] = { ...rows[0]!, key: { sessionId: "foreign", commandId: commands[0]!.commandId } }
    if (mode === "query-duplicate") rows[1] = rows[0]!
    if (mode === "query-missing") rows.pop()
    if (mode === "query-wrong-ack") rows[0] = { key: commands[0]!, result: { commandId: "foreign", status: "accepted", revisionAtDecision: 0 } }
    if (mode === "query-bad-turn") rows[0] = { key: commands[0]!, result: { commandId: commands[0]!.commandId, status: "accepted", revisionAtDecision: 0 },
      turn: { turnId: "unknown", state: "unknown" } }
    write({ id: 2, result: { results: rows.reverse() } })
    continue
  }
  if (request.id !== 1 || request.method !== "runtime/capabilities" ||
      JSON.stringify(request.params) !== "{}" || Object.keys(request).length !== 3) process.exit(93)
  if (mode === "exit") process.exit(17)
  if (mode === "reverse") { write({ id: 2, method: "fixture/reverse", params: {} }); continue }
  if (mode === "malformed") { process.stdout.write("{broken\n"); continue }
  if (mode === "refusal") { write({ id: 1, error: { code: -32601, message: "private fixture diagnostic" } }); continue }
  if (mode === "wrong-id") { write({ id: 2, result: { sessionLifecycleWorkspace: true } }); continue }
  if (mode === "wrong-type") { write({ id: 1, result: { sessionLifecycleWorkspace: "yes" } }); continue }
  if (mode === "startup-failed") {
    write({ method: "startup/storageState", params: {
      schemaVersion: 1, attemptId: "fixture-attempt", databaseId: "fixture-db", databaseKind: "session",
      sequence: 2, phase: "failed", elapsedMs: 1, errorCode: "fixture",
    } })
    continue
  }
  if (mode === "hang") continue
  write({ method: "startup/storageState", params: {
    schemaVersion: 1, attemptId: "fixture-attempt", databaseId: "fixture-db", databaseKind: "session",
    sequence: 2, phase: "ready", elapsedMs: 1,
  } })
  const response = Buffer.from(JSON.stringify({ id: 1, result: {
    sessionLifecycleWorkspace: true, sessionWorkspaceRouting: true, historyFirst: false,
    unrecognized: "private fixture metadata café ☕",
  } }) + "\n")
  const offset = response.indexOf(Buffer.from("☕")) + 1
  process.stdout.write(response.subarray(0, offset))
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
  process.stdout.write(response.subarray(offset))
}
