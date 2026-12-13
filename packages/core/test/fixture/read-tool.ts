import path from "node:path"
import { expect } from "bun:test"
import { DateTime, Effect, Layer, Schema } from "effect"
import { Config } from "@orchestra/core/config"
import { ConfigToolOutput } from "@orchestra/core/config/tool-output"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { GitCli } from "@orchestra/core/git-cli"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionStore } from "@orchestra/core/session/store"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { FileReads } from "../../src/tool/file-reads"
import { ReadSymbols } from "../../src/tool/read-symbols"
import { ReadFormats } from "../../src/tool/read-formats"
import { ReadReferences } from "../../src/tool/read-references"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { location } from "./location"
import { tmpdir } from "./tmpdir"
import { toolIdentity } from "../lib/tool"

export const sessionID = SessionV2.ID.make("ses_read_format_output")
const FormatPage = Schema.Struct({
  type: Schema.Literal("format-page"),
  representation: Schema.String,
  content: Schema.String,
  encoding: Schema.Literal("json-fragment").pipe(Schema.optional),
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
  choices: Schema.Array(Schema.Struct({ name: Schema.String, ref: Schema.String })).pipe(Schema.optional),
})
export const RetainedPage = Schema.Struct({
  type: Schema.Literal("retained-page"), encoding: Schema.Literal("json-fragment"),
  content: Schema.String, position: Schema.Number, end: Schema.Number, total: Schema.Number,
})
const Receipt = Schema.Struct({
  representation: Schema.String,
  revision: Schema.Struct({ kind: Schema.Literal("sha256"), digest: Schema.String }),
  delivered: Schema.Struct({
    verified: Schema.Boolean, complete: Schema.Boolean,
    ranges: Schema.Array(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  }),
  next: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
  git: Schema.Struct({ revision: Schema.String, object: Schema.String, kind: Schema.String, path: Schema.String }).pipe(Schema.optional),
})
type Limits = { maxLines: number; maxBytes: number }
type Controls = {
  formats?: ReadFormats.Interface
  denyRead?: boolean
  denyResource?: RegExp
  denyExternal?: RegExp
  duringPermission?: (input: PermissionV2.AssertInput) => Effect.Effect<void>
  limits?: Limits
  shrinkAtBound?: { callID: string; limits: Limits }
}
export const call = (input: unknown, id: string) => ({
  sessionID, ...toolIdentity, call: { type: "tool-call" as const, id, name: "read", input },
})

export function format(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(FormatPage)(settled.output?.structured)
}
export function receipt(settled: ToolRegistry.Settlement) {
  return Schema.decodeUnknownSync(Schema.Struct({ read: Receipt }))(settled.output?.structured).read
}
export function nextRef(settled: ToolRegistry.Settlement) {
  const next: ReturnType<typeof receipt>["next"] = receipt(settled).next
  if (!next) throw new Error("Expected a prepared format continuation")
  expect(next.ref).toMatch(/^readref_[a-f0-9]{32}$/)
  expect(nativeText(settled)).toContain(JSON.stringify({ ref: next.ref }))
  return next.ref
}

export function nativeText(settled: ToolRegistry.Settlement) {
  if (settled.result.type !== "text" || typeof settled.result.value !== "string")
    throw new Error("Expected native read text; got " + settled.result.type + ": " + String(settled.result.value))
  return settled.result.value
}

export function withTools<A, E, R>(
  body: (services: {
    root: string
    registry: ToolRegistry.Interface
    reads: FileReads.Interface
    references: ReadReferences.Interface
    sessions: SessionStore.Interface
    location: Location.Interface
    requests: PermissionV2.AssertInput[]
    git: GitCli.Interface
    gitCalls: string[][]
    controls: Controls
  }) => Effect.Effect<A, E, R>,
  controls: Controls = {},
) {
  return Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => {
      const requests: PermissionV2.AssertInput[] = []
      const gitCalls: string[][] = []
      const formatReplacements: LayerNode.Replacements = controls.formats
        ? [[ReadFormats.node, Layer.succeed(ReadFormats.Service, controls.formats)]] : []
      const replacements: LayerNode.Replacements = [
        ...formatReplacements,
        [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
        [Location.node, Layer.succeed(Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
        [Config.node, Layer.succeed(Config.Service, Config.Service.of({
          entries: () => Effect.sync(() => [new Config.Document({
            type: "document",
            info: new Config.Info({
              ...(controls.limits ? { tool_output: new ConfigToolOutput.Info({
                max_lines: controls.limits.maxLines, max_bytes: controls.limits.maxBytes,
              }) } : {}),
            }),
          })]),
        }))],
        [ReadSymbols.node, Layer.succeed(ReadSymbols.Service, ReadSymbols.Service.of({
          inspect: () => Effect.succeed({ candidates: [], complete: true, basis: "tree-sitter" as const }),
        }))],
        [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
          evaluate: () => Effect.die("unused"),
          authorize: () => Effect.die("unused"),
          askExplicit: () => Effect.die("unused"),
          assert: (input) => Effect.gen(function* () {
            requests.push(input)
            const deny = input.action === "read" ? controls.denyResource :
              input.action === "external_directory" ? controls.denyExternal : undefined
            if (input.action === "read" && controls.denyRead ||
              deny && input.resources.some((resource) => deny.test(resource.replaceAll("\\", "/"))))
              return yield* Effect.fail(new PermissionV2.BlockedError({
                rules: [{ action: input.action, resource: "*", effect: "deny" }],
              }))
            if (controls.duringPermission) yield* controls.duringPermission(input)
          }),
          ask: () => Effect.die("unused"),
          reply: () => Effect.die("unused"),
          cancelSession: () => Effect.void,
          get: () => Effect.die("unused"),
          forSession: () => Effect.die("unused"),
          list: () => Effect.die("unused"),
        }))],
      ]
      const countedGit = Layer.effect(GitCli.Service, Effect.gen(function* () {
        const real = yield* GitCli.Service
        return GitCli.Service.of({
          ...real,
          run: (args, options) => {
            gitCalls.push([...args])
            return real.run(args, options)
          },
        })
      })).pipe(Layer.provide(AppNodeBuilder.build(GitCli.node, replacements)))
      const outputs = Layer.effect(ToolOutputStore.Service, Effect.gen(function* () {
        const real = yield* ToolOutputStore.Service
        return ToolOutputStore.Service.of({
          ...real,
          bound: (input) => Effect.gen(function* () {
            if (controls.shrinkAtBound?.callID === input.toolCallID)
              controls.limits = controls.shrinkAtBound.limits
            return yield* real.bound(input)
          }),
        })
      })).pipe(Layer.provide(AppNodeBuilder.build(ToolOutputStore.node, replacements)))
      const sessions = Layer.effect(SessionStore.Service, Effect.gen(function* () {
        const real = yield* SessionStore.Service
        return SessionStore.Service.of({
          ...real,
          get: (id) => id === sessionID || id === SessionV2.ID.make("ses_read_format_recipient")
            ? Effect.succeed({
                id, parentID: id === sessionID ? undefined : sessionID, projectID: Project.ID.global, cost: 0, title: id,
                tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
                time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
                location: { directory: AbsolutePath.make(tmp.path) },
              })
            : real.get(id),
        })
      })).pipe(Layer.provide(AppNodeBuilder.build(SessionStore.node, replacements)))
      return Effect.gen(function* () {
        return yield* body({
          root: tmp.path,
          registry: yield* ToolRegistry.Service,
          reads: yield* FileReads.Service,
          references: yield* ReadReferences.Service,
          sessions: yield* SessionStore.Service,
          location: yield* Location.Service,
          requests,
          git: yield* GitCli.Service,
          gitCalls,
          controls,
        })
      }).pipe(Effect.provide(AppNodeBuilder.build(
        LayerNode.group([
          ToolRegistry.node,
          ToolRegistry.toolsNode,
          ToolOutputStore.node,
          FileReads.node,
          ReadReferences.node,
          SessionStore.node,
          Location.node,
          LocationMutation.node,
          ReadTool.node,
          GitCli.node,
        ]),
        [...replacements, [ToolOutputStore.node, outputs], [GitCli.node, countedGit], [SessionStore.node, sessions]],
      )))
    },
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
}
