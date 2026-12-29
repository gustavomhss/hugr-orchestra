import fs from "fs/promises"
import path from "path"
import { pathToFileURL } from "url"
import { describe, expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { Location } from "../src/location"
import { LSP } from "../src/lsp"
import { PermissionV2 } from "../src/permission"
import { AbsolutePath } from "../src/schema"
import { SessionV2 } from "../src/session"
import { ToolOutputStore } from "../src/tool-output-store"
import { ToolSafety } from "../src/tool-safety"
import { LspTool } from "../src/tool/lsp"
import { ToolRegistry } from "../src/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { executeTool, settleTool, toolDefinitions, toolIdentity } from "./lib/tool"

const sessionID = SessionV2.ID.make("ses_lsp_tool_test")
const call = (input: LspTool.Input) => ({
  sessionID, ...toolIdentity,
  call: { type: "tool-call" as const, id: "lsp-call", name: "lsp", input },
})
const request: LspTool.Input = { operation: "definition", path: "sample.ts", line: 1, character: 1 }
const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }
const hit = (file: string) => ({ uri: pathToFileURL(file).href, range })
const unused = () => Effect.die(new Error("unexpected service operation"))

function withTool<A, E>(directory: string, options: {
  responses?: readonly LSP.NavigationResult[]
  deny?: string
  evaluate?: (input: PermissionV2.AssertInput) => "allow" | "ask" | "deny"
  profile?: ToolSafety.Profile
  unbound?: boolean
}, body: (input: {
  registry: ToolRegistry.Interface
  requests: LSP.NavigationRequest[]
  assertions: PermissionV2.AssertInput[]
  opens: string[]
}) => Effect.Effect<A, E>) {
  const assertions: PermissionV2.AssertInput[] = []
  const opens: string[] = []
  const requests: LSP.NavigationRequest[] = []
  const permission = Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
    evaluate: (input) => Effect.succeed(options.evaluate?.(input) ?? "allow"),
    assert: (input) => Effect.sync(() => assertions.push(input)).pipe(Effect.andThen(
      input.action === options.deny ? Effect.fail(new PermissionV2.BlockedError({ rules: [] })) : Effect.void,
    )),
    authorize: unused, askExplicit: unused, ask: unused, reply: unused,
    cancelSession: () => Effect.void, get: unused, forSession: unused, list: unused,
  }))
  const lsp = Layer.succeed(LSP.Service, LSP.Service.of({
    init: unused, status: unused, hasClients: unused, touchFile: unused, diagnostics: unused, hover: unused,
    definition: unused, references: unused, implementation: unused, documentSymbol: unused,
    documentSymbolSnapshot: unused, workspaceSymbol: unused, prepareCallHierarchy: unused,
    incomingCalls: unused, outgoingCalls: unused,
    navigate: (input) => Effect.sync(() => {
      requests.push(input)
      return options.responses ?? [{ status: "ok" as const, result: [hit(input.path)], truncated: false }]
    }),
  }))
  const filesystem = Layer.effect(FSUtil.Service, Effect.gen(function* () {
    const actual = yield* FSUtil.Service
    return FSUtil.Service.of({
      ...actual,
      open: (file, input) => Effect.sync(() => opens.push(file)).pipe(Effect.andThen(actual.open(file, input))),
    })
  })).pipe(Layer.provide(LayerNode.compile(FSUtil.node)))
  return Effect.gen(function* () {
    return yield* body({ registry: yield* ToolRegistry.Service, requests, assertions, opens })
  }).pipe(
    Effect.provide(AppNodeBuilder.build(LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, LspTool.node]), [
      ...(options.unbound ? [] : [
        [ToolRegistry.node, ToolRegistry.nativeNode] as const,
        [ToolRegistry.toolsNode, ToolRegistry.nativeToolsNode] as const,
      ]),
      [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(directory) })))],
      [FSUtil.node, filesystem], [LSP.node, lsp], [PermissionV2.node, permission],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ])),
    Effect.provideService(ToolSafety.RuntimeProfile, options.profile),
  )
}

describe("native LSP navigation tool", () => {
  test("advertises a reachable tool, authorizes before acquisition and uses 1-based UTF-16 coordinates", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "sample.ts")
    const text = '// 😀\r\nexport function sample() {}\r\n'
    await fs.writeFile(file, text)
    await Effect.runPromise(withTool(tmp.path, {}, ({ registry, requests, assertions, opens }) => Effect.gen(function* () {
      expect((yield* toolDefinitions(registry)).map((item) => item.name)).toEqual(["lsp"])
      expect(yield* toolDefinitions(registry, [{ action: "lsp", resource: "*", effect: "deny" }])).toEqual([])
      const settled = yield* settleTool(registry, call({ ...request, line: 2, character: 17 }))
      const output = Schema.decodeUnknownSync(LspTool.Output)(settled.output?.structured)
      expect(output).toMatchObject({ status: "ok", locations: [{ path: "sample.ts", start: { line: 1, character: 1 } }] })
      expect(output.source.revision).toMatch(/^[a-f0-9]{64}$/)
      expect(requests).toEqual([{ path: yield* Effect.promise(() => fs.realpath(file)), text, operation: "definition", line: 1, character: 16 }])
      expect(assertions.map((item) => item.action)).toEqual(["lsp", "read"])
      expect(opens).toHaveLength(1)
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(text)
    })))
  })

  for (const deny of ["lsp", "read"]) {
    test("permission denial prevents source acquisition and language-server startup: " + deny, async () => {
      await using tmp = await tmpdir()
      await fs.writeFile(path.join(tmp.path, "sample.ts"), "x")
      await Effect.runPromise(withTool(tmp.path, { deny }, ({ registry, requests, opens }) => Effect.gen(function* () {
        const result = yield* executeTool(registry, call(request))
        expect(result).toMatchObject({ type: "error", value: expect.stringContaining("permission rules deny") })
        expect(opens).toEqual([])
        expect(requests).toEqual([])
      })))
    })
  }

  test("filters denied, ask-only, external and arbitrary-URI targets without returning their metadata", async () => {
    await using tmp = await tmpdir()
    await using outside = await tmpdir()
    const file = path.join(tmp.path, "sample.ts")
    await fs.writeFile(file, "x")
    const responses: LSP.NavigationResult[] = [{ status: "ok", truncated: false, result: [
      hit(file), hit(path.join(tmp.path, "forbidden.ts")), hit(path.join(tmp.path, "ask-first.ts")),
      hit(path.join(outside.path, "external-private.ts")), { uri: "https://private.invalid/source.ts", range },
    ] }]
    await Effect.runPromise(withTool(tmp.path, {
      responses,
      evaluate: (input) => input.action === "external_directory" ? "ask"
        : input.resources.includes("forbidden.ts") ? "deny" : input.resources.includes("ask-first.ts") ? "ask" : "allow",
    }, ({ registry, assertions }) => Effect.gen(function* () {
      const settled = yield* settleTool(registry, call(request))
      expect(Schema.decodeUnknownSync(LspTool.Output)(settled.output?.structured)).toMatchObject({
        status: "partial", filtered: true, locations: [{ path: "sample.ts" }],
      })
      expect(JSON.stringify(settled)).not.toContain("forbidden.ts")
      expect(JSON.stringify(settled)).not.toContain("ask-first.ts")
      expect(JSON.stringify(settled)).not.toContain("external-private.ts")
      expect(JSON.stringify(settled)).not.toContain("private.invalid")
      expect(assertions).toHaveLength(2)
    })))
  })

  test("enforces native neverTouch and corpus policy on result paths even when read permission allows them", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "sample.ts")
    const corpus = path.join(tmp.path, "corpus.ts")
    const blocked = path.join(tmp.path, "blocked.ts")
    await Promise.all([fs.writeFile(file, "x"), fs.writeFile(corpus, "x"), fs.writeFile(blocked, "x")])
    await Effect.runPromise(withTool(tmp.path, {
      profile: { neverTouch: ["blocked.ts"], corpusFiles: ["corpus.ts"] },
      responses: [{ status: "ok", truncated: false, result: [hit(file), hit(blocked), hit(corpus)] }],
    }, ({ registry }) => Effect.gen(function* () {
      const settled = yield* settleTool(registry, call(request))
      expect(settled.result).toMatchObject({ type: "text" })
      expect(Schema.decodeUnknownSync(LspTool.Output)(settled.output?.structured)).toMatchObject({
        status: "partial", filtered: true, locations: [{ path: "sample.ts" }],
      })
      expect(JSON.stringify(settled)).not.toContain("blocked.ts")
      expect(JSON.stringify(settled)).not.toContain("corpus.ts")
    })))
  })

  test("a profile without native registry placement fails before source acquisition", async () => {
    await using tmp = await tmpdir()
    await fs.writeFile(path.join(tmp.path, "sample.ts"), "x")
    await Effect.runPromise(withTool(tmp.path, {
      unbound: true, profile: { neverTouch: ["blocked.ts"] },
    }, ({ registry, requests, opens }) => Effect.gen(function* () {
      expect(yield* executeTool(registry, call(request))).toEqual({
        type: "error", value: "Tool safety HOLD: native-placement-or-events-missing",
      })
      expect(requests).toEqual([])
      expect(opens).toEqual([])
    })))
  })

  test("rejects binary, malformed UTF-8, credential-bearing and invalid-position sources before navigation", async () => {
    await using tmp = await tmpdir()
    for (const [text, character] of [
      [Buffer.from([0xff, 0xfe, 0xfd]), 1],
      [Buffer.from("x\0y"), 1],
      [Buffer.from("ghp_" + "a".repeat(36)), 1],
      [Buffer.from("😀"), 2],
      [Buffer.from("x"), 3],
    ] as const) {
      await fs.writeFile(path.join(tmp.path, "sample.ts"), text)
      await Effect.runPromise(withTool(tmp.path, {}, ({ registry, requests }) => Effect.gen(function* () {
        expect((yield* executeTool(registry, call({ ...request, character }))).type).toBe("error")
        expect(requests).toEqual([])
      })))
    }
  })

  test("successful empty, missing service, unsupported, timeout and partial responses stay distinct", async () => {
    await using tmp = await tmpdir()
    await fs.writeFile(path.join(tmp.path, "sample.ts"), "x")
    const cases: { responses: LSP.NavigationResult[]; status: LspTool.Output["status"] }[] = [
      { responses: [{ status: "ok", result: [], truncated: false }], status: "ok" },
      { responses: [], status: "unavailable" },
      { responses: [{ status: "unsupported", reason: "server-capability" }], status: "unsupported" },
      { responses: [{ status: "timeout", reason: "request-deadline" }], status: "timeout" },
      { responses: [{ status: "ok", result: [], truncated: false }, { status: "unavailable", reason: "request-failed" }], status: "partial" },
      { responses: [{ status: "ok", result: [{ arbitrary: "private payload" }], truncated: false }], status: "partial" },
    ]
    for (const item of cases) await Effect.runPromise(withTool(tmp.path, item, ({ registry }) => Effect.gen(function* () {
      const settled = yield* settleTool(registry, call(request))
      expect(Schema.decodeUnknownSync(LspTool.Output)(settled.output?.structured).status).toBe(item.status)
      expect(JSON.stringify(settled)).not.toContain("private payload")
    })))
  })

  test("projects LocationLinks and caller/callee items without copying untrusted server details", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "sample.ts")
    await fs.writeFile(file, "x")
    for (const operation of ["definition", "references", "implementation", "callers", "callees"] as const) {
      const item = { ...hit(file), selectionRange: range, name: "private server description" }
      const result = operation === "definition" ? { targetUri: item.uri, targetSelectionRange: range, targetRange: range }
        : operation === "callers" ? { from: item, fromRanges: [range] }
          : operation === "callees" ? { to: item, fromRanges: [range] } : item
      await Effect.runPromise(withTool(tmp.path, { responses: [{ status: "ok", result: [result], truncated: false }] }, ({ registry }) => Effect.gen(function* () {
        const settled = yield* settleTool(registry, call({ ...request, operation }))
        expect(Schema.decodeUnknownSync(LspTool.Output)(settled.output?.structured)).toMatchObject({ status: "ok", locations: [{ path: "sample.ts" }] })
        expect(JSON.stringify(settled)).not.toContain("private server description")
      })))
    }
  })

  test("reports producer limits explicitly and deduplicates locations", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "sample.ts")
    await fs.writeFile(file, "x")
    const responses: LSP.NavigationResult[] = [{ status: "ok", truncated: false, result: [
      hit(file), hit(file), { ...hit(file), range: { start: { line: 0, character: 1 }, end: { line: 0, character: 1 } } },
    ] }]
    await Effect.runPromise(withTool(tmp.path, { responses }, ({ registry }) => Effect.gen(function* () {
      const all = yield* settleTool(registry, call(request))
      expect(Schema.decodeUnknownSync(LspTool.Output)(all.output?.structured).locations).toHaveLength(2)
      const limited = yield* settleTool(registry, call({ ...request, limit: 1 }))
      expect(Schema.decodeUnknownSync(LspTool.Output)(limited.output?.structured)).toMatchObject({
        status: "partial", truncated: true, locations: [{ path: "sample.ts" }],
      })
    })))
  })
})
