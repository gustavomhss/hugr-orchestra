import { expect } from "bun:test"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { it } from "./lib/effect"
import { fails, fixture, result, selected, tool } from "./fixture/capability-mcp"

it.live("bounds pending session acquisition before remote initialization and releases admission on interrupt", () => Effect.gen(function* () {
  const f = yield* fixture()
  const transport = f.transport({ maxConcurrentSessions: 1, maxPendingSessions: 1 })
  const entered = yield* Deferred.make<void>()
  f.override = (r) => {
    if (r.body.method === "initialize") return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"jsonrpc":"2.0","id":"admission-ping","method":"ping"}\n\n'))
    } }), { headers: { "content-type": "text/event-stream", "mcp-session-id": "pending-session" } })
    if (r.body.id === "admission-ping") {
      Effect.runSync(Deferred.succeed(entered, undefined))
      return new Response(null, { status: 202 })
    }
    return undefined
  }
  const first = yield* transport.open(selected).pipe(Effect.forkChild)
  yield* Deferred.await(entered)
  yield* fails(transport.open(selected), "quota_exceeded", "pending acquisitions")
  expect(f.requests.filter(r => r.body.method === "initialize")).toHaveLength(1)
  yield* Fiber.interrupt(first)
  expect(Exit.hasInterrupts(yield* Fiber.join(first).pipe(Effect.exit))).toBe(true)
  f.override = undefined
  expect((yield* transport.listTools(selected)).tools[0]?.name).toBe(tool.name)
  expect(f.requests.filter(r => r.body.method === "initialize")).toHaveLength(2)
  expect(f.closed).toBe(2)
}))

it.live("bounds operations before snapshot or send without poisoning a healthy session", () => Effect.gen(function* () {
  const f = yield* fixture()
  const transport = f.transport({ maxPendingOperations: 1 })
  const session = yield* transport.open(selected)
  const entered = yield* Deferred.make<void>()
  const release = Promise.withResolvers<void>()
  yield* Effect.addFinalizer(() => Effect.sync(() => release.resolve()))
  f.override = async (r) => {
    if (r.body.method !== "tools/call") return undefined
    Effect.runSync(Deferred.succeed(entered, undefined))
    await release.promise
    return f.send({ jsonrpc: "2.0", id: r.body.id, result })
  }
  const first = yield* session.callTool("mutate", {}).pipe(Effect.forkChild)
  yield* Deferred.await(entered)
  const neverRead = new Proxy({}, { ownKeys() { throw new Error("admission did not precede snapshot") } })
  yield* fails(session.callTool("mutate", neverRead), "quota_exceeded", "pending operations")
  yield* fails(session.listTools, "quota_exceeded", "pending operations")
  expect(f.requests.filter(r => r.body.method === "tools/call")).toHaveLength(1)
  expect(f.requests.filter(r => r.body.method === "tools/list")).toHaveLength(0)
  expect(f.closed).toBe(0)
  release.resolve()
  yield* Fiber.join(first)
  f.override = undefined
  expect((yield* session.listTools).tools[0]?.name).toBe(tool.name)
  yield* session.callTool("mutate", {})
  expect(f.requests.filter(r => r.body.method === "tools/call")).toHaveLength(2)
  expect(f.closed).toBe(0)
}))
