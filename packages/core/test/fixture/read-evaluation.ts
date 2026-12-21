import path from "node:path"
import { Effect, Layer } from "effect"
import { Config } from "../../src/config"
import { ConfigToolOutput } from "../../src/config/tool-output"
import { AppNodeBuilder } from "../../src/effect/app-node-builder"
import { LayerNode } from "../../src/effect/layer-node"
import { Global } from "../../src/global"
import { Location } from "../../src/location"
import { PermissionV2 } from "../../src/permission"
import { AbsolutePath } from "../../src/schema"
import { SessionV2 } from "../../src/session"
import { ReadTool } from "../../src/tool/read"
import { ReadSymbols } from "../../src/tool/read-symbols"
import { GrepTool } from "../../src/tool/grep"
import { ToolRegistry } from "../../src/tool/registry"
import { location } from "./location"
import { tmpdir } from "./tmpdir"
import { toolIdentity } from "../lib/tool"

export type Controls = { denied: boolean; permissions: { action: string; resources: readonly string[]; blocked: boolean }[]; parser: { path: string; milliseconds: number; basis: string; complete: boolean }[] }
export const sessionID = SessionV2.ID.make("ses_read_evaluation")

/** Each episode owns its filesystem, permissions, retention and Session state. No user credentials/database are inherited. */
export function withFixture<A, E, R>(
  files: Readonly<Record<string, string | Uint8Array>>,
  body: (input: {
    root: string
    registry: ToolRegistry.Interface
    controls: Controls
    call: (name: string, input: unknown, id: string) => Effect.Effect<ToolRegistry.Settlement, import("../../src/tool-output-store").ToolOutputStore.Error>
  }) => Effect.Effect<A, E, R>,
  limits = { maxLines: 40, maxBytes: 4096 },
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const controls: Controls = { denied: false, parser: [], permissions: [] }
      const replacements: LayerNode.Replacements = [
        [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
        [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({
          directory: AbsolutePath.make(tmp.path),
        })))],
        [Config.node, Layer.succeed(Config.Service, Config.Service.of({
          entries: () => Effect.succeed([new Config.Document({
            type: "document", info: new Config.Info({ tool_output: new ConfigToolOutput.Info({
              max_lines: limits.maxLines, max_bytes: limits.maxBytes,
            }) }),
          })]),
        }))],
        [ReadSymbols.node, Layer.succeed(ReadSymbols.Service, ReadSymbols.Service.of({
          inspect: (file, text) => Effect.gen(function* () {
            const started = performance.now()
            const result = yield* ReadSymbols.inspect({ documentSymbolSnapshot: () => Effect.succeed([]) }, file, text)
            controls.parser.push({ path: file, milliseconds: performance.now() - started, basis: result.basis, complete: result.complete })
            return result
          }),
        }))],
        [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
          evaluate: () => Effect.die("unused"),
          authorize: () => Effect.die("unused"),
          askExplicit: () => Effect.die("unused"),
          assert: (input) => Effect.suspend(() => {
            const blocked = controls.denied || input.action === "external_directory"
            controls.permissions.push({ action: input.action, resources: input.resources, blocked })
            return blocked
              ? Effect.fail(new PermissionV2.BlockedError({ rules: [{ action: "*", resource: "*", effect: "deny" }] }))
              : Effect.void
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
        for (const [name, text] of Object.entries(files))
          yield* Effect.promise(() => Bun.write(path.join(tmp.path, name), text))
        const registry = yield* ToolRegistry.Service
        const materialized = yield* registry.materialize()
        return yield* body({
          root: tmp.path, registry, controls,
          call: (name, input, id) => materialized.settle({
            sessionID, ...toolIdentity, call: { type: "tool-call", name, id, input },
          }),
        })
      }).pipe(Effect.provide(AppNodeBuilder.build(
        LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, ReadTool.node, GrepTool.node]), replacements,
      )))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}

export * as ReadEvaluationFixture from "./read-evaluation"
