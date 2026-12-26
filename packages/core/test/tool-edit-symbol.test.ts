import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { Config } from "@orchestra/core/config"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { EditTool } from "@orchestra/core/tool/edit"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ReadSymbols } from "../src/tool/read-symbols"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolDefinitions, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_symbol_edit")
const absent = { documentSymbolSnapshot: () => Effect.succeed([]) }

type Controls = {
  deny?: string
  lspOnly?: boolean
  afterIndex?: (file: string) => Effect.Effect<void>
}

const call = (name: "read" | "edit", input: unknown, id: string, session = sessionID) => ({
  sessionID: session,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name, input },
})

describe("symbol edits through the existing edit tool", () => {
  it.live("keeps ordinary exact editing usable without a structural read or index", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const file = path.join(root, "plain.txt")
      yield* Effect.promise(() => fs.writeFile(file, "before\n"))
      const edited = yield* settleTool(registry, call("edit", {
        path: "plain.txt", oldString: "before", newString: "after",
      }, "ordinary"))
      expect(edited.result.type).toBe("text")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe("after\n")
      expect(indexCalls).toEqual([])
      expect((yield* toolDefinitions(registry)).map((tool) => tool.name).toSorted()).toEqual(["edit", "read"])
    })),
  )

  it.live("replaces the selected declaration and its documentation while preserving BOM, CRLF and neighbours", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const file = path.join(root, "functions.ts")
      const before = "/** Calculates the value. */\r\nexport function picked(): number {\r\n  // Keep this comment.\r\n  return 1\r\n}"
      const after = "/** Calculates the value. */\nexport function picked(): number {\n  // Keep this comment.\n  return 2\n}"
      const rest = "\r\n\r\nexport function untouched() { return 1 }\r\n"
      yield* Effect.promise(() => fs.writeFile(file, "\uFEFF" + before + rest))
      const read = yield* settleTool(registry, call("read", { path: "functions.ts" }, "read-source"))
      expect(read.result.type).toBe("text")
      const edited = yield* settleTool(registry, call("edit", {
        path: "functions.ts", select: { symbol: "picked" }, newString: after,
      }, "replace-symbol"))
      expect(edited.result.type).toBe("text")
      expect(edited.output?.structured).toMatchObject({ replacements: 1 })
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe("\uFEFF" + after.replaceAll("\n", "\r\n") + rest)
    })),
  )

  it.live("inserts literal code before and after one symbol without resending its body", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const file = path.join(root, "insert.ts")
      const source = "export function target() { return 2 }\n"
      yield* Effect.promise(() => fs.writeFile(file, source))
      expect((yield* settleTool(registry, call("read", { path: "insert.ts" }, "insert-read"))).result.type).toBe("text")
      const before = yield* settleTool(registry, call("edit", {
        path: "insert.ts", select: { symbol: "target" }, placement: "before",
        newString: "export function first() { return 1 }\n",
      }, "insert-before"))
      expect(before.result.type).toBe("text")
      const after = yield* settleTool(registry, call("edit", {
        path: "insert.ts", select: { symbol: "target" }, placement: "after",
        newString: "\nexport function last() { return 3 }",
      }, "insert-after"))
      expect(after.result.type).toBe("text")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(
        "export function first() { return 1 }\n" + source.trimEnd() + "\nexport function last() { return 3 }\n",
      )
    })),
  )

  it.live("refuses a symbol mutation before a successful source read in the same Session", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const file = path.join(root, "unread.ts")
      const source = "function target() { return 1 }\n"
      yield* Effect.promise(() => fs.writeFile(file, source))
      const input = { path: "unread.ts", select: { symbol: "target" }, newString: "function target() { return 2 }" }
      const unread = yield* settleTool(registry, call("edit", input, "unread-edit"))
      expect(unread.result.type).toBe("error")
      expect(String(unread.result.value)).toContain("No verified source observation")
      expect(indexCalls).toEqual([])
      const foreign = yield* settleTool(registry, call("read", { path: "unread.ts" }, "foreign-read",
        SessionV2.ID.make("ses_symbol_foreign")))
      expect(foreign.result.type).toBe("text")
      expect((yield* settleTool(registry, call("edit", input, "foreign-edit"))).result.type).toBe("error")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(source)
    })),
  )

  it.live("refuses a source changed after reading and permits retry only after a fresh read", () =>
    withTools(({ root, registry, indexCalls }) => Effect.gen(function* () {
      const file = path.join(root, "stale.ts")
      yield* Effect.promise(() => fs.writeFile(file, "function target() { return 1 }\n"))
      expect((yield* settleTool(registry, call("read", { path: "stale.ts" }, "stale-read"))).result.type).toBe("text")
      const concurrent = "function target() { return 10 }\n"
      yield* Effect.promise(() => fs.writeFile(file, concurrent))
      const input = { path: "stale.ts", select: { symbol: "target" }, newString: "function target() { return 11 }" }
      const stale = yield* settleTool(registry, call("edit", input, "stale-edit"))
      expect(stale.result.type).toBe("error")
      expect(String(stale.result.value)).toContain("changed since")
      expect(indexCalls).toEqual([])
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(concurrent)
      expect((yield* settleTool(registry, call("read", { path: "stale.ts" }, "fresh-read"))).result.type).toBe("text")
      expect((yield* settleTool(registry, call("edit", input, "fresh-edit"))).result.type).toBe("text")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe("function target() { return 11 }\n")
    })),
  )

  it.live("retains a concurrent writer's bytes when the source changes during symbol discovery", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const file = path.join(root, "race.ts")
      yield* Effect.promise(() => fs.writeFile(file, "function target() { return 1 }\n"))
      expect((yield* settleTool(registry, call("read", { path: "race.ts" }, "race-read"))).result.type).toBe("text")
      const concurrent = "function target() { return 99 }\n"
      controls.afterIndex = (target) => Effect.promise(() => fs.writeFile(target, concurrent))
      const edited = yield* settleTool(registry, call("edit", {
        path: "race.ts", select: { symbol: "target" }, newString: "function target() { return 2 }",
      }, "race-edit"))
      expect(edited.result.type).toBe("error")
      expect(String(edited.result.value)).toContain("File changed")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(concurrent)
    })),
  )

  it.live("requires a unique qualified symbol and leaves other methods alone", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const file = path.join(root, "classes.ts")
      const source = "class A { run() { return 1 } }\nclass B { run() { return 2 } }\n"
      yield* Effect.promise(() => fs.writeFile(file, source))
      expect((yield* settleTool(registry, call("read", { path: "classes.ts" }, "class-read"))).result.type).toBe("text")
      const ambiguous = yield* settleTool(registry, call("edit", {
        path: "classes.ts", select: { symbol: "run" }, newString: "run() { return 3 }",
      }, "ambiguous"))
      expect(ambiguous.result.type).toBe("error")
      expect(String(ambiguous.result.value)).toContain("ambiguous")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(source)
      const qualified = yield* settleTool(registry, call("edit", {
        path: "classes.ts", select: { symbol: "A.run" }, newString: "run() { return 3 }",
      }, "qualified"))
      expect(qualified.result.type).toBe("text")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(
        "class A { run() { return 3 } }\nclass B { run() { return 2 } }\n",
      )
    })),
  )

  it.live("replaces one declarator in a shared statement while retaining the surrounding syntax", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      const file = path.join(root, "bindings.ts")
      const source = "export const left = () => 1, right = () => 2;\n"
      yield* Effect.promise(() => fs.writeFile(file, source))
      expect((yield* settleTool(registry, call("read", {
        path: "bindings.ts", select: { symbol: "left" },
      }, "binding-read"))).result.type).toBe("text")
      const edited = yield* settleTool(registry, call("edit", {
        path: "bindings.ts", select: { symbol: "left" }, newString: "left = () => 3",
      }, "binding-edit"))
      expect(edited.result.type).toBe("text")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(
        "export const left = () => 3, right = () => 2;\n",
      )
    })),
  )

  it.live("refuses incomplete parses and missing symbols without altering the source", () =>
    withTools(({ root, registry }) => Effect.gen(function* () {
      for (const [fileName, source, message] of [
        ["partial.ts", "function target() { return 1 }\nconst broken = {", "incomplete index"],
        ["missing.ts", "function neighbour() { return 1 }\n", "not found"],
      ]) {
        const file = path.join(root, fileName)
        yield* Effect.promise(() => fs.writeFile(file, source))
        expect((yield* settleTool(registry, call("read", { path: fileName }, "read-" + fileName))).result.type).toBe("text")
        const edited = yield* settleTool(registry, call("edit", {
          path: fileName, select: { symbol: "target" }, newString: "function target() { return 2 }",
        }, "edit-" + fileName))
        expect(edited.result.type).toBe("error")
        expect(String(edited.result.value)).toContain(message)
        expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(source)
      }
    })),
  )

  it.live("refuses a synchronized LSP location that cannot prove a complete declaration", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const file = path.join(root, "range.ts")
      const source = "/** Keep docs. */\nfunction target() { return 1 }\n"
      yield* Effect.promise(() => fs.writeFile(file, source))
      expect((yield* settleTool(registry, call("read", { path: "range.ts" }, "range-read"))).result.type).toBe("text")
      controls.lspOnly = true
      const edited = yield* settleTool(registry, call("edit", {
        path: "range.ts", select: { symbol: "target" }, newString: "function target() { return 2 }",
      }, "range-edit"))
      expect(edited.result.type).toBe("error")
      expect(String(edited.result.value)).toContain("LSP locations alone do not prove")
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(source)
    })),
  )

  it.live("reauthorizes reads and edits before discovering a symbol", () =>
    withTools(({ root, registry, controls, indexCalls }) => Effect.gen(function* () {
      const file = path.join(root, "denied.ts")
      const source = "function target() { return 1 }\n"
      yield* Effect.promise(() => fs.writeFile(file, source))
      expect((yield* settleTool(registry, call("read", { path: "denied.ts" }, "denied-read"))).result.type).toBe("text")
      for (const action of ["read", "edit"]) {
        controls.deny = action
        const denied = yield* settleTool(registry, call("edit", {
          path: "denied.ts", select: { symbol: "target" }, newString: "function target() { return 2 }",
        }, "denied-" + action))
        expect(denied.result.type).toBe("error")
        expect(String(denied.result.value)).toContain("permission rules deny")
      }
      expect(indexCalls).toEqual([])
      expect(yield* Effect.promise(() => fs.readFile(file, "utf8"))).toBe(source)
    })),
  )

  it.live("rejects mixed text/symbol inputs and unknown options before authorization", () =>
    withTools(({ registry, requests }) => Effect.gen(function* () {
      for (const [index, input] of [
        { path: "unused.ts", oldString: "old", newString: "new", select: { symbol: "target" } },
        { path: "unused.ts", select: { symbol: "target", heading: "other" }, newString: "new" },
        { path: "unused.ts", select: { symbol: "target" }, newString: "new", replaceAll: true },
        { path: "unused.ts", select: { symbol: "target" }, newString: "new", placement: "inside" },
      ].entries()) {
        const result = yield* settleTool(registry, call("edit", input, "invalid-" + index))
        expect(result.result.type).toBe("error")
        expect(String(result.result.value)).toContain("Invalid tool input")
      }
      expect(requests).toEqual([])
    })),
  )
})

function withTools<A, E, R>(body: (services: {
  root: string
  registry: ToolRegistry.Interface
  controls: Controls
  requests: PermissionV2.AssertInput[]
  indexCalls: string[]
}) => Effect.Effect<A, E, R>) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const controls: Controls = {}
      const requests: PermissionV2.AssertInput[] = []
      const indexCalls: string[] = []
      const replacements: LayerNode.Replacements = [
        [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
        [Location.node, Layer.succeed(Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
        [Config.node, Layer.succeed(Config.Service, Config.Service.of({
          entries: () => Effect.succeed([new Config.Document({ type: "document", info: new Config.Info({ lsp: false }) })]),
        }))],
        [ReadSymbols.node, Layer.succeed(ReadSymbols.Service, ReadSymbols.Service.of({
          inspect: (file, text) => Effect.gen(function* () {
            indexCalls.push(file)
            if (controls.lspOnly) return ReadSymbols.normalize(file, text, [{ text, symbols: [{
              name: "target", kind: 12,
              range: { start: { line: 1, character: 9 }, end: { line: 1, character: 15 } },
              selectionRange: { start: { line: 1, character: 9 }, end: { line: 1, character: 15 } },
            }] }])
            const result = yield* ReadSymbols.inspect(absent, file, text)
            if (controls.afterIndex) yield* controls.afterIndex(file)
            return result
          }),
        }))],
        [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
          evaluate: () => Effect.die("unused"),
          authorize: () => Effect.die("unused"),
          askExplicit: () => Effect.die("unused"),
          assert: (input) => Effect.gen(function* () {
            requests.push(input)
            if (controls.deny === input.action)
              return yield* new PermissionV2.BlockedError({ rules: [{ action: input.action, resource: "*", effect: "deny" }] })
          }),
          ask: () => Effect.die("unused"),
          reply: () => Effect.die("unused"),
          cancelSession: () => Effect.void,
          get: () => Effect.die("unused"),
          forSession: () => Effect.die("unused"),
          list: () => Effect.die("unused"),
        }))],
      ]
      return Effect.gen(function* () {
        return yield* body({ root: tmp.path, registry: yield* ToolRegistry.Service, controls, requests, indexCalls })
      }).pipe(Effect.provide(AppNodeBuilder.build(
        LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, ReadTool.node, EditTool.node]), replacements,
      )))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
