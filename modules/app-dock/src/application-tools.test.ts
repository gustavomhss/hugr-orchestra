import { describe, expect, test } from "bun:test"
import { DateTime, Effect, Layer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { EventV2 } from "@orchestra/core/event"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { PermissionV2 } from "@orchestra/core/permission"
import { ApplicationTools } from "@orchestra/core/tool/application-tools"
import { Tool } from "@orchestra/core/tool/tool"
import { Session } from "@orchestra/schema/session"
import { SessionEvent } from "@orchestra/schema/session-event"
import { AppDockTools } from "./application-tools"
import { fakePort, turn, type Envelope } from "./app-dock.fixture"

const context = {
  sessionID: "ses_dock",
  agent: "build",
  assistantMessageID: "msg_dock",
  toolCallID: "call_dock",
} as unknown as Tool.Context

describe("AppDockTools", () => {
  test("registers the Dock and Linux workspace tools and runs a call through the transport", async () => {
    const f = fakePort()
    const asked: unknown[] = []
    f.port.postMessage = (message: unknown) => {
      f.sent.push(message)
      const envelope = message as Envelope
      if (envelope.type === "dock.rpc")
        queueMicrotask(() => f.deliver({ type: "dock.rpc.result", id: envelope.id, ok: true, value: { waited: envelope.args.milliseconds } }))
    }
    const tools = AppDockTools.applicationTools(f.port, () =>
      Effect.succeed({ directory: "/repo", ask: async (input) => void asked.push(input) }),
    )

    const entries = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const registry = yield* ApplicationTools.Service
          yield* registry.register(tools)
          return registry.entries()
        }),
      ).pipe(Effect.provide(AppNodeBuilder.build(LayerNode.group([ApplicationTools.node])) as Layer.Layer<ApplicationTools.Service>)),
    )
    expect([...entries.keys()]).toEqual(expect.arrayContaining(["dock_read", "dock_wait", "ui_look", "linux_exec"]))
    const wait = entries.get("dock_wait")!.tool
    expect(wait).toBe(tools.dock_wait!)
    const invalid = await Effect.runPromise(
      Tool.settle(wait, { type: "tool-call", id: "call_dock", name: "dock_wait", input: { milliseconds: "5" } }, context)
        .pipe(Effect.result),
    )
    expect(invalid._tag).toBe("Failure")
    expect(asked).toEqual([])
    expect(f.sent).toEqual([])
    expect(Tool.definition("dock_wait", wait).inputSchema).toMatchObject({
      type: "object",
      properties: { milliseconds: { type: "number" } },
    })

    const output = await Effect.runPromise(
      Tool.settle(wait, { type: "tool-call", id: "call_dock", name: "dock_wait", input: { milliseconds: 5 } }, context),
    )
    expect(asked).toEqual([expect.objectContaining({ permission: "dock", patterns: ["wait"] })])
    expect(f.sent).toEqual([expect.objectContaining({ type: "dock.rpc", op: "wait", args: expect.objectContaining({ milliseconds: 5 }) })])
    expect(JSON.stringify(output.content)).toContain("waited")
    expect(Tool.definition("dock_wait", wait).outputSchema).toEqual({ type: "string" })
    expect(output).toEqual({
      structured: '{\n  "waited": 5\n}',
      content: [{ type: "text", text: '{\n  "waited": 5\n}' }],
    })
  })

  test.each([
    ["a PNG", "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="],
    // The opaque payload exercises large-image parsing and delivery beyond the legacy text-output cap.
    ["a 5 MiB attachment", Buffer.alloc(5 * 1024 * 1024, 7).toString("base64")],
  ])("delivers %s through canonical settlement while keeping its public output textual", async (_name, data) => {
    const f = fakePort()
    const asked: unknown[] = []
    const tools = AppDockTools.applicationTools(f.port, () =>
      Effect.succeed({ directory: "/repo", ask: async (input) => void asked.push(input) }),
    )
    const screenshot = tools.dock_screenshot!
    const pending = Effect.runPromise(
      Tool.settle(screenshot, { type: "tool-call", id: context.toolCallID, name: "dock_screenshot", input: {} }, context),
    )
    await turn()
    expect(asked).toEqual([{ permission: "dock", patterns: ["screenshot"], always: ["screenshot"], metadata: { operation: "screenshot" } }])
    expect(f.sent).toEqual([expect.objectContaining({ type: "dock.rpc", op: "screenshot", args: { world: "browser" } })])
    f.deliver({ type: "dock.rpc.result", id: (f.sent[0] as Envelope).id, ok: true, value: { mime: "image/png", data } })

    const output = await pending
    const text = "Screenshot of the active tab attached as a PNG image."
    expect(Tool.definition("dock_screenshot", screenshot).outputSchema).toEqual({ type: "string" })
    expect(output.structured).toBe(text)
    expect(output.content).toEqual([
      { type: "text", text },
      { type: "file", mime: "image/png", uri: `data:image/png;base64,${data}`, name: undefined },
    ])
    expect(JSON.stringify(output.structured)).not.toContain(data.slice(0, 64))
    expect(output.content.filter((part) => part.type === "text").map((part) => part.text).join("\n")).not.toContain(data.slice(0, 64))
  })

  test("keeps concurrent screenshot deliveries bound to their own call and Session", async () => {
    const f = fakePort()
    const observed: Tool.Context[] = []
    const tools = AppDockTools.applicationTools(f.port, (placement) => {
      observed.push(placement)
      return Effect.succeed({ directory: "/repo", ask: async () => {} })
    })
    const first = { ...context, sessionID: Session.ID.create(), toolCallID: "call_first" }
    const second = { ...context, sessionID: Session.ID.create(), toolCallID: "call_second" }
    const calls = [first, second].map((placement) => Effect.runPromise(
      Tool.settle(tools.dock_screenshot!, { type: "tool-call", id: placement.toolCallID, name: "dock_screenshot", input: {} }, placement),
    ))
    await turn()
    expect(observed).toEqual([first, second])
    expect(f.sent).toHaveLength(2)
    expect((f.sent[0] as Envelope).id).not.toBe((f.sent[1] as Envelope).id)
    const data = [Buffer.from("first PNG bytes").toString("base64"), Buffer.from("second PNG bytes").toString("base64")]
    // Replies arrive in the opposite order; the adapter must not retain a last-image slot.
    f.deliver({ type: "dock.rpc.result", id: (f.sent[1] as Envelope).id, ok: true, value: { mime: "image/png", data: data[1] } })
    f.deliver({ type: "dock.rpc.result", id: (f.sent[0] as Envelope).id, ok: true, value: { mime: "image/png", data: data[0] } })
    const outputs = await Promise.all(calls)
    expect(outputs.map((output) => output.content.find((part) => part.type === "file")?.uri)).toEqual(
      data.map((value) => `data:image/png;base64,${value}`),
    )
  })

  test("keeps screenshot failures textual without an attachment", async () => {
    const f = fakePort()
    const tools = AppDockTools.applicationTools(f.port, () =>
      Effect.succeed({ directory: "/repo", ask: async () => {} }),
    )
    const pending = Effect.runPromise(
      Tool.settle(tools.dock_screenshot!, { type: "tool-call", id: context.toolCallID, name: "dock_screenshot", input: {} }, context),
    )
    await turn()
    f.deliver({ type: "dock.rpc.result", id: (f.sent[0] as Envelope).id, ok: false,
      error: { message: "MCP Dock screenshot unavailable: capture returned empty PNG" } })
    expect(await pending).toEqual({
      structured: "MCP Dock screenshot unavailable: capture returned empty PNG",
      content: [{ type: "text", text: "MCP Dock screenshot unavailable: capture returned empty PNG" }],
    })
  })

  test("does not send a screenshot request after permission refusal", async () => {
    const f = fakePort()
    const tools = AppDockTools.applicationTools(f.port, () =>
      Effect.succeed({ directory: "/repo", ask: async () => { throw new Error("Permission denied") } }),
    )
    const output = await Effect.runPromise(
      Tool.settle(tools.dock_screenshot!, { type: "tool-call", id: context.toolCallID, name: "dock_screenshot", input: {} }, context),
    )
    expect(f.sent).toEqual([])
    expect(output).toEqual({ structured: "Permission denied", content: [{ type: "text", text: "Permission denied" }] })
  })

  test.each(["", "not_base64", "abcde", "Y=J=", "Y===", "YWJ\n"])("refuses an unprojectable screenshot attachment (%j)", async (data) => {
    const f = fakePort()
    const tools = AppDockTools.applicationTools(f.port, () =>
      Effect.succeed({ directory: "/repo", ask: async () => {} }),
    )
    const pending = Effect.runPromise(
      Tool.settle(tools.dock_screenshot!, { type: "tool-call", id: context.toolCallID, name: "dock_screenshot", input: {} }, context).pipe(Effect.result),
    )
    await turn()
    f.deliver({ type: "dock.rpc.result", id: (f.sent[0] as Envelope).id, ok: true, value: { mime: "image/png", data } })
    const result = await pending
    expect(result._tag).toBe("Failure")
    if (result._tag !== "Failure") throw new Error("Expected an attachment delivery failure")
    expect(result.failure.message).toBe("MCP Dock attachment is not a supported inline base64 file.")
  })

  test("scopes the Linux workspace tools to the linux subagent", () => {
    const agents = new Map([["build", { ...AgentV2.Info.empty(AgentV2.ID.make("build")), permissions: [] }]]) as Map<
      string,
      Parameters<Parameters<AgentV2.Draft["update"]>[1]>[0]
    >
    AppDockTools.scope({
      list: () => [...agents.values()],
      get: (id) => agents.get(id),
      default: () => undefined,
      seatInstructions: () => { throw new Error("App Dock scope does not register seat instructions") },
      remove: (id) => void agents.delete(id),
      update: (id, fn) => {
        const agent = agents.get(id) ?? { ...AgentV2.Info.empty(id), permissions: [], skills: undefined }
        agents.set(id, agent)
        fn(agent)
      },
    })
    // A tool is hidden from an agent when its last rule for the tool name denies every resource.
    const visible = (agent: string, tool: string) => PermissionV2.evaluate(tool, "*", agents.get(agent)!.permissions).effect !== "deny"
    expect(["ui_look", "linux_exec", "dock_find", "dock_action"].map((tool) => visible("build", tool))).toEqual([false, false, false, false])
    expect(visible("build", "dock_read")).toBe(true)
    expect(["ui_look", "linux_exec", "todowrite"].map((tool) => visible("linux", tool))).toEqual([true, true, true])
    expect(visible("linux", "dock_read")).toBe(false)
    expect(agents.get("linux")?.mode).toBe("subagent")
  })

  test("the linux agent keeps the owner's dock rule as configured, and allows dock when none is set", () => {
    // config-agent pushes the owner's global permissions onto every agent before the scope runs.
    const cases = [
      { global: [{ action: "dock", resource: "*", effect: "ask" }], effect: "ask" },
      { global: [], effect: "allow" },
    ] as const
    for (const { global, effect } of cases) {
      const agents = new Map([["linux", { ...AgentV2.Info.empty(AgentV2.ID.make("linux")), permissions: [...global] }]]) as Map<
        string,
        Parameters<Parameters<AgentV2.Draft["update"]>[1]>[0]
      >
      AppDockTools.scope({
        list: () => [...agents.values()],
        get: (id) => agents.get(id),
        default: () => undefined,
        seatInstructions: () => { throw new Error("App Dock scope does not register seat instructions") },
        remove: (id) => void agents.delete(id),
        update: (id, fn) => {
          const agent = agents.get(id) ?? { ...AgentV2.Info.empty(id), permissions: [], skills: undefined }
          agents.set(id, agent)
          fn(agent)
        },
      })
      expect(PermissionV2.evaluate("dock", "wait", agents.get("linux")!.permissions).effect).toBe(effect)
      expect(PermissionV2.evaluate("linux", "exec", agents.get("linux")!.permissions).effect).toBe("allow")
    }
  })

  test("asks the desktop to close a deleted Session's Linux workspace", async () => {
    const f = fakePort()
    const posted = Promise.withResolvers<void>()
    f.port.postMessage = (message: unknown) => {
      f.sent.push(message)
      posted.resolve()
    }
    const sessionID = Session.ID.create()
    const contribution = AppDockTools.contribution(f.port)
    const reaper = contribution.nodes!.find((node) => node.name === "app-dock/linux-reaper")!
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const events = yield* EventV2.Service
          yield* events.publish(SessionEvent.Deleted, {
            sessionID,
            timestamp: yield* DateTime.now,
          })
          yield* Effect.promise(() => posted.promise).pipe(Effect.timeout("5 seconds"))
        }),
      ).pipe(
        Effect.provide(
          AppNodeBuilder.build(LayerNode.group([reaper, EventV2.node]), [
            [Database.node, Database.layerFromPath(":memory:")],
          ]) as Layer.Layer<EventV2.Service>,
        ),
      ),
    )
    expect(f.sent).toEqual([{ type: "linux.session.close", sessionID }])
  })
})
