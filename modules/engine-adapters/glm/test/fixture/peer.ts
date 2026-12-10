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
