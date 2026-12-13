export * as HostedMcp from "./hosted-mcp"

import { createHash, randomBytes, randomUUID } from "node:crypto"
import { createServer, type ServerResponse } from "node:http"
import type { Socket } from "node:net"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { ExecutionHost } from "@orchestra/core/session/runner"
import type { ToolContent } from "@orchestra/llm"
import { Effect } from "effect"

type Turn = Pick<ExecutionHost.Turn, "session" | "tools" | "execute" | "terminal">
type Phase = "setup" | "active" | "sealed" | "closed"
const REQUEST_LIMIT = 1024
const ACTIVE_LIMIT = 16
const BODY_BYTES = 4 * 1024 * 1024

/** Private MCP transport only: the runner remains the sole tool execution and settlement authority. */
export function open(turn: Turn, options: { readonly governed: ReturnType<typeof ExecutionHost.governedPlaybookGate> }) {
  return Effect.gen(function* () {
    const { Server } = yield* Effect.promise(() => import("@modelcontextprotocol/sdk/server/index.js"))
    const { StreamableHTTPServerTransport } = yield* Effect.promise(() => import("@modelcontextprotocol/sdk/server/streamableHttp.js"))
    const { CallToolRequestSchema, ListToolsRequestSchema } = yield* Effect.promise(() => import("@modelcontextprotocol/sdk/types.js"))
    const tools = turn.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: { ...tool.inputSchema, type: "object" as const },
    }))
    const terminal = turn.terminal === true
    const sessionID = turn.session.id
    const namespace = randomUUID()
    const bearer = `Bearer ${randomBytes(32).toString("base64url")}`
    const owner = new AbortController()
    const seen = new Set<string>()
    const active = new Map<string, Promise<CallToolResult>>()
    const requests = new Set<Promise<void>>()
    const responses = new Set<ServerResponse>()
    const sockets = new Set<Socket>()
    let phase: Phase = "setup"
    let failure: Error | undefined
    let listener: ReturnType<typeof createServer> | undefined
    let authority = ""
    let closing: Promise<void> | undefined
    const server = new Server({ name: "orchestra", version: "0.0.0" }, { capabilities: { tools: {} } })
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      maxRequestBodySize: BODY_BYTES,
    })

    // SDK close aborts its controllers but does not join handler promises. Join our work explicitly.
    const close = Effect.promise(() => closing ??= (async () => {
      phase = "closed"
      owner.abort()
      await Promise.allSettled(active.values())
      try {
        await server.close()
      } finally {
        const current = listener
        const stopped = current?.listening
          ? new Promise<void>((resolve, reject) => current.close((error) => error ? reject(error) : resolve()))
          : Promise.resolve()
        // Stop admission before destroying connections; do not wait for an unanswered POST to finish itself.
        responses.forEach((response) => response.destroy())
        sockets.forEach((socket) => socket.destroy())
        try {
          await stopped
        } finally {
          // The SDK's HTTP adapter owns its response pump. Join it after its response/socket has closed.
          while (requests.size > 0) await Promise.allSettled(requests)
        }
      }
    })()).pipe(Effect.uninterruptible)
    yield* Effect.addFinalizer(() => close)
    server.onclose = () => {
      phase = "closed"
      owner.abort()
    }

    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: terminal || phase === "sealed" || phase === "closed" ? [] : tools,
    }))
    server.setRequestHandler(CallToolRequestSchema, (request, extra) => {
      if (!extra.sessionId || extra.sessionId !== transport.sessionId)
        return refused("The Orchestra MCP session is unavailable.")
      // MCP request IDs are local to this transport, never vendor tool call IDs. Store only fixed-size hashes.
      const id = `orchestra_mcp_${createHash("sha256")
        .update(JSON.stringify([namespace, extra.sessionId, typeof extra.requestId, extra.requestId]))
        .digest("hex")}`
      if (seen.has(id)) return refused("This Orchestra MCP request ID has already been used.")
      if (seen.size >= REQUEST_LIMIT) return refused("The Orchestra MCP request limit for this turn has been reached.")
      seen.add(id)
      if (terminal) return refused(ExecutionHost.TERMINAL_TOOLS)
      if (phase !== "active") return refused("Orchestra tools are not accepting calls for this turn.")
      const tool = tools.find((item) => item.name === request.params.name)
      if (!tool) return refused(`Orchestra tool ${request.params.name} is not available.`)
      if (!options.governed.allows(sessionID, tool.name))
        return refused(`Load ${ExecutionHost.GOVERNED_PLAYBOOK} with the Orchestra skill tool before calling ${tool.name}.`)
      if (active.size >= ACTIVE_LIMIT) return refused("Too many Orchestra tools are running in this turn.")

      // Register before starting execution so receipt/close see every admitted call, including synchronous effects.
      const pending = Promise.resolve().then(async () => {
        const settlement = await Effect.runPromise(turn.execute({
          id,
          name: tool.name,
          input: request.params.arguments ?? {},
        }), { signal: AbortSignal.any([owner.signal, extra.signal]) })
        if (tool.name === "skill" && request.params.arguments?.name === ExecutionHost.GOVERNED_PLAYBOOK && settlement.result.type !== "error")
          options.governed.markLoaded(sessionID)
        try {
          return output(settlement)
        } catch {
          return refused("This Orchestra MCP bridge cannot deliver the tool's result format. Request a text or JSON result.")
        }
      }).catch(() => {
        failure ??= new Error("An Orchestra MCP call ended without a Core settlement; refusing the turn receipt.")
        if (phase === "active") phase = "sealed"
        owner.abort()
        return refused("The Orchestra tool call was interrupted or failed before settlement.")
      }).finally(() => active.delete(id))
      active.set(id, pending)
      return pending
    })

    yield* Effect.tryPromise({
      try: () => server.connect(transport),
      catch: () => new Error("Could not initialize the Orchestra MCP transport."),
    })
    yield* Effect.tryPromise({
      try: () => new Promise<void>((resolve, reject) => {
        const value = createServer((request, response) => {
          responses.add(response)
          response.once("close", () => responses.delete(response))
          const reply = (status: number, message: string) => {
            response.writeHead(status)
            response.end(message)
          }
          const pending = Promise.resolve().then(async () => {
            if (request.headers.authorization !== bearer) return reply(401, "Unauthorized")
            if (request.headers.origin || request.headers.host !== authority) return reply(403, "Forbidden")
            if (new URL(request.url ?? "/", `http://${authority}`).pathname !== "/mcp") return reply(404, "Not found")
            if (phase === "closed") return reply(503, "Closed")
            // This turn answers POST requests; it does not offer the optional server-initiated SSE channel.
            if (request.method === "GET") {
              response.setHeader("Allow", "POST, DELETE")
              return reply(405, "Method not allowed")
            }
            await transport.handleRequest(request, response)
          }).catch(() => {
            response.destroy()
          }).finally(() => requests.delete(pending))
          requests.add(pending)
        })
        listener = value
        value.setTimeout(0)
        value.on("connection", (socket) => {
          sockets.add(socket)
          socket.once("close", () => sockets.delete(socket))
          if (phase === "closed") socket.destroy()
        })
        value.on("error", reject)
        value.listen(0, "127.0.0.1", () => {
          const address = value.address()
          if (!address || typeof address === "string") return reject(new Error("The Orchestra MCP endpoint has no bound port."))
          authority = `127.0.0.1:${address.port}`
          resolve()
        })
      }),
      catch: () => new Error("Could not start the local Orchestra MCP endpoint."),
      // Own the entire bind interval: interruption must not close a not-yet-listening server and then leak its bind.
    }).pipe(Effect.uninterruptible)
    const descriptor = {
      type: "http" as const,
      name: "orchestra",
      url: `http://${authority}/mcp`,
      headers: [{ name: "Authorization", value: bearer }],
    }
    return {
      descriptor,
      activate: Effect.try({
        try: () => {
          if (phase !== "setup") throw new Error("The Orchestra MCP turn cannot be activated again.")
          phase = "active"
        },
        catch: (error) => error instanceof Error ? error : new Error("Could not activate the Orchestra MCP turn."),
      }),
      receipt: Effect.tryPromise({
        try: async () => {
          if (phase !== "active" && phase !== "sealed") throw new Error("The Orchestra MCP turn is not ready for a receipt.")
          // No await precedes sealing: a terminal prompt can never admit another tool during this barrier.
          phase = "sealed"
          await Promise.all(active.values())
          if (failure) throw failure
          if (owner.signal.aborted) throw new Error("The Orchestra MCP session closed before its receipt.")
        },
        catch: (error) => error instanceof Error ? error : new Error("Could not settle the Orchestra MCP turn."),
      }),
      close,
    }
  })
}

function refused(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true }
}

function output(settlement: Effect.Success<ReturnType<Turn["execute"]>>): CallToolResult {
  const result = settlement.result
  const content: CallToolResult["content"] = result.type === "content"
    ? result.value.map((part: ToolContent) => {
      if (part.type !== "text") throw new Error("Tool media delivery is not qualified for this bridge.")
      return { type: "text", text: part.text }
    })
    : [{ type: "text", text: typeof result.value === "string" ? result.value : JSON.stringify(result.value) }]
  const structured = settlement.output?.structured
  return {
    content,
    ...(result.type === "error" ? { isError: true } : {}),
    ...(typeof structured === "object" && structured !== null && !Array.isArray(structured)
      ? { structuredContent: structured as Record<string, unknown> }
      : {}),
  }
}

