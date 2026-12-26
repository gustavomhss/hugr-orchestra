import fs from "fs/promises"
import path from "path"
import { describe, expect } from "bun:test"
import { Effect, Equal, Hash, Schema } from "effect"
import { Tool } from "@orchestra/core/tool/tool"
import { define } from "@orchestra/plugin/v2/effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Catalog } from "@orchestra/core/catalog"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { LocationServiceMap } from "@orchestra/core/location-services"
import { Location } from "@orchestra/core/location"
import { PluginV2 } from "@orchestra/core/plugin"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionExecutionLocal } from "@orchestra/core/session/execution/local"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { toolDefinitions } from "./lib/tool"
import { FSUtil } from "../src/fs-util"
import { Credential } from "../src/credential"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { Global } from "../src/global"
import { ModelsDev } from "../src/models-dev"
import { Npm } from "../src/npm"
import { Project } from "../src/project"
import { Reference } from "../src/reference"
import { ToolRegistry } from "../src/tool/registry"
import { ApplicationTools } from "../src/tool/application-tools"

const nodes = LayerNode.group([
  ApplicationTools.node,
  Database.node,
  EventV2.node,
  LocationServiceMap.node,
  SessionV2.node,
  SessionExecution.node,
])
const it = testEffect(AppNodeBuilder.build(nodes, [[SessionExecution.node, SessionExecutionLocal.node]]))

describe("LocationServiceMap", () => {
  it.live("reuses cached services for constructed and decoded location refs", () =>
    Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
    ).pipe(
      Effect.flatMap((dir) =>
        Effect.scoped(
          Effect.gen(function* () {
            const locations = yield* LocationServiceMap.Service
            const directory = AbsolutePath.make(dir.path)
            const constructed = Location.Ref.make({ directory })
            const decoded = Schema.decodeUnknownSync(Location.Ref)({ directory })

            expect(constructed).toEqual({ directory, workspaceID: undefined })
            expect(decoded).toEqual(constructed)
            expect(Equal.equals(constructed, decoded)).toBe(true)
            expect(Hash.hash(constructed)).toBe(Hash.hash(decoded))
            expect(yield* locations.contextEffect(constructed)).toBe(yield* locations.contextEffect(decoded))
          }),
        ),
      ),
    ),
  )

  it.live("isolates location state while sharing location policy with catalog", () =>
    Effect.acquireRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      (dirs) => Effect.promise(() => Promise.all(dirs.map((dir) => dir[Symbol.asyncDispose]())).then(() => undefined)),
    ).pipe(
      Effect.flatMap(([blocked, allowed]) =>
        Effect.gen(function* () {
          yield* (yield* ApplicationTools.Service).register({
            application_context: Tool.make({
              description: "Read application context",
              input: Schema.Struct({}),
              output: Schema.Struct({ ok: Schema.Boolean }),
              execute: () => Effect.succeed({ ok: true }),
            }),
          })
          yield* Effect.promise(() =>
            fs.writeFile(
              path.join(blocked.path, "orchestra.json"),
              JSON.stringify({
                experimental: { policies: [{ effect: "deny", action: "provider.use", resource: "test" }] },
              }),
            ),
          )

          const update = (directory: string) =>
            Effect.gen(function* () {
              yield* Reference.Service
              const catalog = yield* Catalog.Service
              yield* catalog.transform((editor) => editor.provider.update(ProviderV2.ID.make("test"), () => {}))
              return {
                providers: yield* catalog.provider.all(),
                tools: yield* toolDefinitions(yield* ToolRegistry.Service),
              }
            }).pipe(
              Effect.scoped,
              Effect.provide(
                LocationServiceMap.Service.get(Location.Ref.make({ directory: AbsolutePath.make(directory) })),
              ),
            )

          const blockedState = yield* update(blocked.path)
          expect(blockedState.providers.some((provider) => provider.id === ProviderV2.ID.make("test"))).toBe(false)
          expect(blockedState.tools.map((tool) => tool.name).sort()).toEqual([
            "application_context",
            "apply_patch",
            "bash",
            "channel_read",
            "channel_send",
            "channel_update",
            "document_edit",
            "document_read",
            "edit",
            "glob",
            "grep",
            "image_create",
            "lean_recall",
            "live_look",
            "lsp",
            "meeting_commitments",
            "meeting_recall",
            "process_cancel",
            "process_control",
            "process_get",
            "process_wait",
            "question",
            "read",
            "schedule_manage",
            "service_call",
            "service_describe",
            "service_find",
            "session_diagnostics",
            "sheet_edit",
            "sheet_read",
            "skill",
            "task",
            "team_message",
            "todowrite",
            "video_create",
            "webfetch",
            "websearch",
            "write",
          ])
          const allowedState = yield* update(allowed.path)
          expect(allowedState.providers.some((provider) => provider.id === ProviderV2.ID.make("test"))).toBe(true)
          expect(allowedState.tools.map((tool) => tool.name).sort()).toEqual([
            "application_context",
            "apply_patch",
            "bash",
            "channel_read",
            "channel_send",
            "channel_update",
            "document_edit",
            "document_read",
            "edit",
            "glob",
            "grep",
            "image_create",
            "lean_recall",
            "live_look",
            "lsp",
            "meeting_commitments",
            "meeting_recall",
            "process_cancel",
            "process_control",
            "process_get",
            "process_wait",
            "question",
            "read",
            "schedule_manage",
            "service_call",
            "service_describe",
            "service_find",
            "session_diagnostics",
            "sheet_edit",
            "sheet_read",
            "skill",
            "task",
            "team_message",
            "todowrite",
            "video_create",
            "webfetch",
            "websearch",
            "write",

          ])
        }),
      ),
    ),
  )

  it.live("rejects an unavailable selected model during location model resolution", () =>
    Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
    ).pipe(
      Effect.flatMap((dir) =>
        Effect.gen(function* () {
          const location = Location.Ref.make({ directory: AbsolutePath.make(dir.path) })
          yield* Effect.promise(() =>
            fs.writeFile(
              path.join(dir.path, "orchestra.json"),
              JSON.stringify({
                providers: {
                  unavailable: {
                    name: "Unavailable",
                    api: { type: "native", settings: {} },
                    models: { chat: { disabled: true } },
                  },
                },
              }),
            ),
          )
          const config = path.join(dir.path, ".user-config")
          const global: Global.Interface = {
            home: dir.path,
            config,
            data: path.join(dir.path, ".runtime", "data"),
            cache: path.join(dir.path, ".runtime", "cache"),
            state: path.join(dir.path, ".runtime", "state"),
            tmp: path.join(dir.path, ".runtime", "tmp"),
            bin: path.join(dir.path, ".runtime", "bin"),
            log: path.join(dir.path, ".runtime", "log"),
            repos: path.join(dir.path, ".runtime", "repos"),
          }
          yield* Effect.promise(async () => {
            await Promise.all(Object.values(global).map((directory) => fs.mkdir(directory, { recursive: true })))
            await fs.writeFile(path.join(config, "orchestra.json"), JSON.stringify({ trusted_projects: [dir.path] }))
          })
          // Approval belongs to this fixture's isolated user document, never the ambient user's config.
          yield* Effect.gen(function* () {
            const sessions = yield* SessionV2.Service
            const session = yield* sessions.create({
              id: SessionV2.ID.make("ses_unavailable_model"),
              model: {
                id: ModelV2.ID.make("chat"),
                providerID: ProviderV2.ID.make("unavailable"),
              },
              location,
            })
            const failure = yield* Effect.gen(function* () {
              const catalog = yield* Catalog.Service
              expect(
                (yield* catalog.model.get(ProviderV2.ID.make("unavailable"), ModelV2.ID.make("chat")))?.enabled,
              ).toBe(false)
              const models = yield* SessionRunnerModel.Service
              return yield* models.resolve(session)
            }).pipe(Effect.provide(LocationServiceMap.Service.get(location)), Effect.flip)

            expect(failure).toMatchObject({
              _tag: "SessionRunnerModel.ModelUnavailableError",
              providerID: "unavailable",
              modelID: "chat",
            })
          }).pipe(
            Effect.provide(
              AppNodeBuilder.build(nodes, [
                [SessionExecution.node, SessionExecutionLocal.node],
                [Global.node, Global.layerWith(global)],
                [Database.node, Database.layerFromPath(":memory:")],
              ]),
            ),
            Effect.scoped,
          )
        }),
      ),
    ),
  )

  it.live("opens a location with the built-in agents already registered", () =>
    Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
    ).pipe(
      Effect.flatMap((dir) =>
        Effect.gen(function* () {
          const agents = yield* AgentV2.Service
          // Read before anything else yields: the first request on a new location must not see the roster empty.
          expect((yield* agents.all()).map((agent) => agent.id)).toEqual(
            expect.arrayContaining([AgentV2.ID.make("maestro"), AgentV2.ID.make("general")]),
          )
        }).pipe(
          Effect.scoped,
          Effect.provide(LocationServiceMap.Service.get(Location.Ref.make({ directory: AbsolutePath.make(dir.path) }))),
        ),
      ),
    ),
  )

  it.live("installs public plugins into a location", () =>
    Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
    ).pipe(
      Effect.flatMap((dir) =>
        Effect.gen(function* () {
          const plugins = yield* PluginV2.Service
          const reviewer = define({
            id: "reviewer",
            effect: (ctx) =>
              ctx.agent
                .transform((agent) => {
                  agent.update("reviewer", (item) => {
                    item.description = "Reviews code"
                    item.mode = "subagent"
                  })
                })
                .pipe(Effect.asVoid),
          })
          yield* plugins.add(PluginV2.ID.make(reviewer.id), reviewer.effect)

          expect(yield* (yield* AgentV2.Service).get(AgentV2.ID.make("reviewer"))).toMatchObject({
            description: "Reviews code",
            mode: "subagent",
          })
        }).pipe(
          Effect.scoped,
          Effect.provide(LocationServiceMap.Service.get(Location.Ref.make({ directory: AbsolutePath.make(dir.path) }))),
        ),
      ),
    ),
  )
})
