import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { GitCli } from "@orchestra/core/git-cli"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { ProjectTable } from "@orchestra/core/project/sql"
import { RivetAtlas } from "@orchestra/core/rivet-atlas"
import { sql } from "drizzle-orm"
import { SessionV2 } from "@orchestra/core/session"
import { Atlas, AtlasWorkspace, AtlasQuery, AtlasHost, AtlasImpact } from "@orchestra/core/atlas"
import { Global } from "@orchestra/core/global"
import { readAtlasGenesisKnowledge } from "@orchestra/core/atlas-genesis"
import { SessionRunnerModel } from "@orchestra/core/session/runner"
import { Catalog } from "@orchestra/core/catalog"
import { Config } from "@orchestra/core/config"
import { SessionCompaction } from "@orchestra/core/session"
import { Integration } from "@orchestra/core/integration"
import { Location } from "@orchestra/core/location"
import { Npm } from "@orchestra/core/npm"
import { AppProcess } from "@orchestra/core/process"
import { LLM, LLMClient, LLMEvent, SystemPart } from "@orchestra/llm"
import { ServiceUnavailableError } from "@orchestra/protocol/errors"
import { SessionID } from "@orchestra/schema/session-id"
import { Cause, Effect, Stream } from "effect"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { makeAtlasSnapshotResponse } from "../atlas-snapshot-response"
import { response } from "../location"

// The Atlas screen over the requested Location's store, through the same surface the legacy instance routes open
// (@orchestra/core/atlas). The store root is the Location's project worktree, or its directory when the project has no
// worktree. Delegation and mining resolve the chosen model from the Location's catalog, outside any Session.
export const AtlasHandler = HttpApiBuilder.group(Api, "server.atlas", (handlers) =>
  Effect.gen(function* () {
    const dependencies = { npm: yield* Npm.Service, processes: yield* AppProcess.Service }
    const client = yield* LLMClient.Service
    const global = yield* Global.Service
    // Capture the global service here so embedded HTTP transports need no per-request Session context.
    const sessions = yield* SessionV2.Service
    const database = yield* Database.Service
    const git = yield* GitCli.Service
    const locations = yield* LocationServiceMap.Service
    const unavailable = (error: Atlas.Unavailable) =>
      new ServiceUnavailableError({ service: "atlas", message: error.message })
    const at = <A, R>(call: (atlas: Atlas.Interface) => Effect.Effect<A, Atlas.Unavailable, R>) =>
      response(
        Effect.gen(function* () {
          const location = yield* Location.Service
          return yield* call(
            Atlas.open(
              dependencies,
              Atlas.storeRoot(location.project.directory, location.directory),
              location.project.id,
            ),
          )
        }).pipe(Effect.mapError(unavailable)),
      )
    const snapshot = makeAtlasSnapshotResponse(() => at((atlas) => atlas.snapshot()), (location) => ({
      root: Atlas.storeRoot(location.project.directory, location.directory),
      accessContextId: `project:${location.project.id}:local-project-read`,
    }))
    const workspaceAt = <A>(call: (workspace: ReturnType<typeof AtlasWorkspace.open>) => Effect.Effect<A, AtlasWorkspace.Unavailable>) =>
      response(Effect.gen(function* () {
        const location = yield* Location.Service
        return yield* call(AtlasWorkspace.open({
          data: global.data,
          projectId: location.project.id,
          accessContextId: `project:${location.project.id}:local-project-read`,
        }))
      }).pipe(Effect.mapError((error) => new ServiceUnavailableError({ service: "atlas-workspace", message: error.message }))))
    const hostAt = <A>(call: (host: ReturnType<typeof AtlasHost.open>) => Effect.Effect<A, AtlasWorkspace.Unavailable>) =>
      response(Effect.gen(function* () {
        const location = yield* Location.Service
        const root = Atlas.storeRoot(location.project.directory, location.directory)
        return yield* call(AtlasHost.open({
          atlas: Atlas.open(dependencies, root, location.project.id),
          agents: yield* AgentV2.Service, sessions,
          originBudget: (ref) => Effect.gen(function* () {
            const catalog = yield* Catalog.Service
            const config = yield* Config.Service
            const model = (yield* catalog.model.available()).find((item) => item.providerID === ref.providerID && item.id === ref.id)
            return model ? yield* AtlasHost.originModelBudget(model, ref, SessionCompaction.settings(yield* config.entries()).buffer) : undefined
          }).pipe(Effect.provide(locations.get({ directory: location.directory, ...(location.workspaceID ? { workspaceID: location.workspaceID } : {}) }))),
          origin: {
            current: (grant, expected) => RivetAtlas.originCurrent(database.db, grant, expected),
            checkpoint: (grant, message, call) => RivetAtlas.checkpointCurrent(database.db, grant, message, call),
            history: (grant) => RivetAtlas.checkpointHistory(database.db, grant),
            committed: (grant, files, checkpoint) => RivetAtlas.verifyLandedFiles(database.db, git, root, grant, files, checkpoint),
            source: (grant) => Effect.gen(function* () {
              // The landed archive is read only at the current canonical
              // project Git root. The historical producer receipt is checked
              // separately against the prior Board Session worktree; never
              // reopen that potentially removed directory.
              const project = yield* database.db.select({ worktree: ProjectTable.worktree, vcs: ProjectTable.vcs })
                .from(ProjectTable).where(sql`${ProjectTable.id} = ${grant.projectId}`).get()
              if (!project || project.vcs !== "git" || project.worktree !== root) return undefined
              return yield* Effect.gen(function* () {
                const source = yield* Location.Service
                const agents = yield* AgentV2.Service
                if (source.vcs?.type !== "git" || source.project.id !== grant.projectId ||
                  source.project.directory !== project.worktree || source.directory !== project.worktree) return undefined
                const agent = yield* agents.get(AgentV2.ID.make(grant.member))
                return agent ? { root: project.worktree, agent } : undefined
              }).pipe(Effect.provide(locations.get({ directory: project.worktree })))
            }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined))),
          },
        }, { data: global.data, root, projectId: location.project.id,
          accessContextId: `project:${location.project.id}:local-project-read`,
          location: { directory: location.directory, ...(location.workspaceID ? { workspaceID: location.workspaceID } : {}) },
        }))
      }).pipe(Effect.mapError((error) => new ServiceUnavailableError({ service: "atlas-host", message: error.message }))))
    // One plain call to the chosen model; `system` keeps the model off its general coding prompt. The Location's catalog
    // and integrations are read per request, so the returned Effect needs nothing more.
    const model = Effect.fn(function* (providerID: string, modelID: string, system: string) {
      const catalog = yield* Catalog.Service
      const integrations = yield* Integration.Service
      return Effect.gen(function* () {
        const selected = (yield* catalog.model.available()).find(
          (item) => item.providerID === providerID && item.id === modelID,
        )
        if (!selected) return yield* Effect.fail(new Error(`Model unavailable: ${providerID}/${modelID}`))
        const resolved = yield* SessionRunnerModel.fromCatalogModel(
          selected,
          yield* SessionRunnerModel.credential(catalog, integrations, selected),
        )
        return (prompt: string) => {
          // Gateways such as OpenCode Go refuse a request without a session to route it by; each call is its own.
          const sessionID = SessionID.descending()
          return client
            .stream(
              LLM.request({
                model: resolved,
                http: { headers: SessionRunnerModel.sessionHeaders(resolved, sessionID) },
                system: [SystemPart.make(system)],
                prompt,
              }),
            )
            .pipe(
              Stream.filter(LLMEvent.is.textDelta),
              Stream.map((event) => event.text),
              Stream.mkString,
            )
        }
      })
    })
    return handlers
      .handle("atlas.workspaceImpact", (ctx) => response(Effect.gen(function* () {
        const location = yield* Location.Service
        return yield* AtlasImpact.run(dependencies, Atlas.storeRoot(location.project.directory, location.directory), {
          data: global.data, projectId: location.project.id,
          accessContextId: `project:${location.project.id}:local-project-read`,
        }, ctx.payload)
      }).pipe(Effect.mapError(unavailable))))
      .handle("atlas.workspacePrepare", (ctx) => hostAt((host) => host.prepare(ctx.payload.request)))
      .handle("atlas.workspaceExecute", (ctx) => hostAt((host) => host.execute(ctx.payload)))
      .handle("atlas.workspaceOperation", (ctx) => hostAt((host) => host.operation(ctx.params.id)))
      .handle("atlas.workspaceActivity", () => hostAt((host) => host.activity()))
      .handle("atlas.workspaceQuery", (ctx) => at((atlas) => AtlasQuery.run(atlas, ctx.payload)))
      .handle("atlas.workspaceQueryPlan", (ctx) => Effect.gen(function* () {
        const ask = yield* model(ctx.payload.providerID, ctx.payload.modelID, AtlasQuery.SYSTEM)
        return yield* at((atlas) => AtlasQuery.plan({ atlas, model: ask }, ctx.payload))
      }))
      .handle("atlas.workspaceList", () => workspaceAt((workspace) => workspace.list()))
      .handle("atlas.workspaceRead", (ctx) => workspaceAt((workspace) => workspace.read(ctx.params.id)))
      .handle("atlas.workspaceSave", (ctx) => workspaceAt((workspace) => workspace.save(ctx.payload)))
      .handle("atlas.workspaceLabel", (ctx) => workspaceAt((workspace) => workspace.label(ctx.params.id, ctx.payload)))
      .handle("atlas.snapshot", snapshot)
      .handle("atlas.genesisKnowledge", () =>
        response(
          Effect.gen(function* () {
            const location = yield* Location.Service
            return yield* readAtlasGenesisKnowledge(
              Atlas.storeRoot(location.project.directory, location.directory),
              dependencies.processes,
            )
          }).pipe(Effect.mapError(unavailable)),
        ),
      )
      .handle("atlas.reasoning", (ctx) => at((atlas) => atlas.reasoning(ctx.params.id)))
      .handle("atlas.own", (ctx) => at((atlas) => atlas.own(ctx.query.scope)))
      .handle("atlas.health", () => at((atlas) => atlas.health()))
      .handle("atlas.promote", (ctx) => at((atlas) => atlas.promote(ctx.payload)))
      .handle("atlas.draft", (ctx) => at((atlas) => atlas.draft(ctx.payload)))
      .handle("atlas.emit", (ctx) => at((atlas) => atlas.emit(ctx.payload)))
      .handle("atlas.link", (ctx) => at((atlas) => atlas.link(ctx.payload)))
      .handle("atlas.verify", (ctx) => at((atlas) => atlas.verify(ctx.payload)))
      .handle("atlas.review", () => at((atlas) => atlas.review()))
      .handle("atlas.hold", (ctx) => at((atlas) => atlas.hold(ctx.payload)))
      .handle("atlas.release", (ctx) => at((atlas) => atlas.release(ctx.payload)))
      .handle("atlas.propose", (ctx) => at((atlas) => atlas.propose(ctx.payload)))
      .handle("atlas.decide", (ctx) => at((atlas) => atlas.decide(ctx.payload)))
      .handle("atlas.answer", (ctx) => at((atlas) => atlas.answer(ctx.payload)))
      .handle("atlas.memoryDecide", (ctx) => at((atlas) => atlas.memoryDecide(ctx.payload)))
      .handle("atlas.territory", (ctx) => at((atlas) => atlas.territory(ctx.payload)))
      .handle("atlas.install", () => at((atlas) => atlas.install()))
      .handle("atlas.index", () => at((atlas) => atlas.index()))
      .handle("atlas.delegate", (ctx) =>
        Effect.gen(function* () {
          const ask = yield* model(ctx.payload.providerID, ctx.payload.modelID, Atlas.DELEGATE_SYSTEM)
          return yield* at((atlas) =>
            Atlas.delegate(
              {
                atlas,
                draft: (prompt) =>
                  ask.pipe(
                    Effect.flatMap((call) => call(prompt)),
                    Effect.map(Atlas.decodeReply),
                  ),
              },
              ctx.payload,
            ),
          )
        }),
      )
      .handle("atlas.mine", (ctx) =>
        Effect.gen(function* () {
          const ask = yield* model(ctx.payload.providerID, ctx.payload.modelID, Atlas.MINE_SYSTEM)
          return yield* at((atlas) => Atlas.mine({ atlas, model: ask }, ctx.payload))
        }),
      )
  }),
)
