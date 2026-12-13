// Standalone Node process under a separate UID. The key arrives on stdin once.
// Only a phase number and the previous validated tool result can enter the relay.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { liveSession } from "./live-contract.ts"

assert.equal(process.getuid?.(), 65534)
assert.equal(process.argv.length, 2)
const session = liveSession()
const route = "/" + randomUUID()
const key = readFileSync(0, "utf8")
assert.ok(key.trim() && key === key.trim() && !/\s/.test(key))
let attempts = 0
let busy = false

const server = createServer({ requestTimeout: 5_000, maxHeaderSize: 1024 }, async (req, res) => {
  if (req.url === route && req.method === "DELETE") {
    res.writeHead(204).end(() => process.exit(0))
    return
  }
  if (req.url !== route || req.method !== "POST" || busy || attempts >= 3) return res.writeHead(403).end()
  busy = true
  let status = 0
  try {
    let raw = ""
    req.setEncoding("utf8")
    for await (const chunk of req) {
      raw += chunk
      assert.ok(raw.length < 128)
    }
    const input = JSON.parse(raw) as { phase: number; result: string }
    assert.equal(input.phase, attempts)
    assert.equal(typeof input.result, "string")
    const request = session.request(input.phase, input.result)
    attempts++
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify(request),
    })
    status = response.status
    assert.equal(status, 200)
    const decision = session.accept(await response.json() as Parameters<typeof session.accept>[0])
    res.writeHead(200, { "Content-Type": "application/json", Connection: "close" })
      .end(JSON.stringify(decision))
    if (attempts === 3) server.close()
    busy = false
  } catch {
    // Never echo request data, upstream response bodies or exceptions.
    res.writeHead(400, { "Content-Type": "application/json", Connection: "close" })
      .end(JSON.stringify({ attempts, status }))
    server.close()
  }
})
server.listen(0, "127.0.0.1", () => {
  const address = server.address()
  assert.ok(address && typeof address === "object")
  console.log(`http://127.0.0.1:${address.port}${route}`)
})
