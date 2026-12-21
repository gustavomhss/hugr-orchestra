import { expect } from "bun:test"
import { Config } from "@orchestra/core/config"
import { Effect, Layer, Schema } from "effect"
import { testEffect } from "../lib/effect"
import { graph, names, text, workspace } from "./identity-fixture"
import { requestCancellationServer } from "./request-cancellation-fixture"

const it = testEffect(Layer.empty)

it.live("remote MCP deadline aborts the server, prevents late mutation, and preserves the session", () =>
  Effect.gen(function* () {
    const f = yield* workspace
    const server = yield* Effect.acquireRelease(
      Effect.sync(requestCancellationServer),
      (server) => Effect.promise(() => server[Symbol.asyncDispose]()),
    )
    const info = Schema.decodeUnknownSync(Config.Info)({
      mcp: {
        timeout: { request: 300 },
        servers: {
          deadline: { type: "remote", url: server.url, oauth: false },
        },
      },
    })
    const g = yield* graph(f, {
      documents: () => [new Config.Document({ type: "document", info })],
    })
    yield* g.mcp.ready()
    const catalog = yield* names(g)
    expect(catalog).toHaveLength(1)

    const result = yield* text(g, catalog[0]!)
    expect(result.type).toBe("error")
    expect(JSON.stringify(result)).toMatch(/timed out|timeout/i)
    expect(JSON.stringify(result)).not.toContain("late result")
    expect(server.state.started).toBe(1)

    yield* Effect.promise(() => Promise.race([
      server.observedAbort,
      Bun.sleep(1_500).then(() => { throw new Error("remote MCP request never observed cancellation") }),
    ]))
    yield* Effect.promise(() => Bun.sleep(1_300))
    expect(server.state.aborted).toBe(1)
    expect(server.state.committed).toBe(0)
    expect(server.state.completed).toBe(1)

    server.state.slow = false
    expect(yield* text(g, catalog[0]!)).toMatchObject({ type: "text", value: "quick result" })
    expect(server.state.started).toBe(2)
    expect(server.state.completed).toBe(2)
    expect(server.state.committed).toBe(0)
  }),
  20_000,
)
