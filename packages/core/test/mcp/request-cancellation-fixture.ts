import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { CallToolRequestSchema, ListToolsRequestSchema, isInitializeRequest } from "@modelcontextprotocol/sdk/types.js"

const bounded = async <T>(promise: Promise<T>, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not close within 2 seconds`)), 2_000)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function requestCancellationServer() {
  const state = {
    slow: true,
    started: 0,
    aborted: 0,
    committed: 0,
    completed: 0,
  }
  const observedAbort = Promise.withResolvers<void>()
  type Connection = {
    server: Server
    transport: WebStandardStreamableHTTPServerTransport
  }
  const connections = new Set<Connection>()
  const sessions = new Map<string, Connection>()

  const openSession = async () => {
    const instance = new Server(
      { name: "request-cancellation-fixture", version: "1" },
      { capabilities: { tools: {} } },
    )
    instance.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [{
        name: "probe",
        description: "request cancellation oracle",
        inputSchema: { type: "object", properties: {} },
      }],
    }))
    instance.setRequestHandler(CallToolRequestSchema, async (_request, extra) => {
      state.started++
      if (!state.slow) {
        state.completed++
        return { content: [{ type: "text", text: "quick result" }] }
      }

      await new Promise<void>((resolve) => {
        let settled = false
        const settle = () => {
          if (settled) return
          settled = true
          resolve()
        }
        const timer = setTimeout(() => {
          state.committed++
          settle()
        }, 1_200)
        const abort = () => {
          clearTimeout(timer)
          state.aborted++
          observedAbort.resolve()
          settle()
        }
        if (extra.signal.aborted) abort()
        else extra.signal.addEventListener("abort", abort, { once: true })
      })
      state.completed++
      return {
        content: [{ type: "text", text: state.committed ? "late result" : "cancelled result" }],
      }
    })

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      keepAliveMs: 0,
      enableJsonResponse: true,
      onsessioninitialized: (id) => { sessions.set(id, connection) },
      onsessionclosed: (id) => { sessions.delete(id) },
    })
    const connection: Connection = { server: instance, transport }
    connections.add(connection)
    instance.onclose = () => {
      if (transport.sessionId) sessions.delete(transport.sessionId)
    }
    await instance.connect(transport)
    return connection
  }

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      // Streamable HTTP explicitly permits a request/response-only server. The SDK client treats 405
      // as the expected signal that no standalone GET/SSE channel exists. Keeping this fixture POST-only
      // isolates request cancellation and prevents an unrelated long-lived listener from owning teardown.
      if (request.method === "GET") return new Response(null, { status: 405, headers: { allow: "POST, DELETE" } })

      const id = request.headers.get("mcp-session-id")
      const known = id ? sessions.get(id) : undefined
      if (request.method === "POST") {
        const message: unknown = await request.clone().json()
        const connection = known ?? (!id && isInitializeRequest(message) ? await openSession() : undefined)
        if (!connection) return new Response("Unknown MCP session", { status: 404 })
        try {
          return await connection.transport.handleRequest(request)
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 })
          throw error
        }
      }
      if (!known) return new Response("Unknown MCP session", { status: 404 })
      try {
        return await known.transport.handleRequest(request)
      } catch (error) {
        if (request.signal.aborted) return new Response(null, { status: 499 })
        throw error
      }
    },
  })
  // A test listener must never own the process lifetime. Bun can keep stop(true)'s promise pending
  // after a client-aborted request even though the request handler and MCP transport are already closed.
  server.unref()

  return {
    url: `${server.url.origin}/mcp`,
    state,
    observedAbort: observedAbort.promise,
    async [Symbol.asyncDispose]() {
      // Server.close owns its attached transport and is the cleanup contract this proof must verify.
      const closed = await Promise.allSettled(Array.from(connections).map((connection, index) =>
        bounded(connection.server.close(), `MCP connection ${index + 1}`),
      ))
      connections.clear()
      sessions.clear()
      const failures = closed.filter((result) => result.status === "rejected")
      if (failures.length)
        throw new AggregateError(failures.map((result) => result.reason), "MCP cancellation fixture cleanup failed")

      // Request a forced listener stop, but do not make a Bun listener bookkeeping promise part of
      // the MCP cancellation oracle. The listener is already unref'ed and cannot keep the suite alive.
      void Promise.resolve(server.stop(true)).catch(() => undefined)
    },
  }
}
