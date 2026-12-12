export * as GeminiMcp from "./mcp"

import { createHash, randomBytes, randomUUID } from "node:crypto"
import type { McpServer } from "@agentclientprotocol/sdk"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js"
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
    let phase: Phase = "setup"
    let failure: Error | undefined
    let listener: Bun.Server<undefined> | undefined
    let closing: Promise<void> | undefined
    const server = new Server({ name: "orchestra", version: "0.0.0" }, { capabilities: { tools: {} } })
    const transport = new WebStandardStreamableHTTPServerTransport({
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
        await listener?.stop(true)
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
      // MCP request IDs are local to this transport, never ACP toolCallIds. Store only fixed-size hashes.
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
    const bound = yield* Effect.try({
      try: () => {
        const value = Bun.serve({
          hostname: "127.0.0.1",
          port: 0,
          development: false,
          idleTimeout: 0,
          maxRequestBodySize: BODY_BYTES,
          fetch(request, local) {
            if (request.headers.get("authorization") !== bearer) return new Response("Unauthorized", { status: 401 })
            if (request.headers.get("origin") || request.headers.get("host") !== `127.0.0.1:${local.port}`)
              return new Response("Forbidden", { status: 403 })
            if (new URL(request.url).pathname !== "/mcp") return new Response("Not found", { status: 404 })
            if (phase === "closed") return new Response("Closed", { status: 503 })
            // This turn answers POST requests; it does not offer the optional server-initiated SSE channel.
            if (request.method === "GET") return new Response(null, { status: 405, headers: { Allow: "POST, DELETE" } })
            return transport.handleRequest(request)
          },
          error: () => new Response("MCP transport failed", { status: 500 }),
        })
        listener = value
        return value
      },
      catch: () => new Error("Could not start the local Orchestra MCP endpoint."),
    })
    if (!bound.port) return yield* Effect.fail(new Error("The Orchestra MCP endpoint has no bound port."))
    const descriptor: Extract<McpServer, { type: "http" }> = {
      type: "http",
      name: "orchestra",
      url: `http://127.0.0.1:${bound.port}/mcp`,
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
