export * as Reference from "./reference"

import { makeLocationNode } from "./effect/app-node"
import { Cause, Context, Effect, Layer, Scope, Types } from "effect"
import { Reference } from "@orchestra/schema/reference"
import { Global } from "./global"
import { EventV2 } from "./event"
import { Repository } from "./repository"
import { RepositoryCache } from "./repository-cache"
import { AbsolutePath } from "./schema"
import { State } from "./state"

export const LocalSource = Reference.LocalSource
export type LocalSource = Reference.LocalSource

export const GitSource = Reference.GitSource
export type GitSource = Reference.GitSource

export const Source = Reference.Source
export type Source = Reference.Source

export const Event = Reference.Event

export const Info = Reference.Info
export type Info = Reference.Info

type Data = {
  sources: Map<string, Types.DeepMutable<Source>>
}

type Draft = {
  add(name: string, source: Source): void
  remove(name: string): void
  list(): readonly [string, Source][]
}

export interface Interface extends State.Transformable<Draft> {
  readonly list: () => Effect.Effect<Info[]>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/Reference") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const global = yield* Global.Service
    const events = yield* EventV2.Service
    const cache = yield* RepositoryCache.Service
    const scope = yield* Scope.Scope
    const materialized = new Map<string, { info: Info; visible: boolean }>()
    const state = State.create<Data, Draft>({
      initial: () => ({ sources: new Map() }),
      draft: (draft) => ({
        add: (name, source) => draft.sources.set(name, source as Types.DeepMutable<Source>),
        remove: (name) => draft.sources.delete(name),
        list: () => Array.from(draft.sources.entries()) as [string, Source][],
      }),
      finalize: (draft) =>
        Effect.gen(function* () {
          materialized.clear()
          for (const [name, source] of draft.list()) {
            if (source.type === "local") {
              const info = new Info({
                name,
                path: source.path,
                ...(source.description === undefined ? {} : { description: source.description }),
                ...(source.hidden === undefined ? {} : { hidden: source.hidden }),
                source,
              })
              materialized.set(name, { info, visible: true })
              continue
            }
            const repository = Repository.parse(source.repository)
            if (!repository || !Repository.isRemote(repository)) continue
            if (source.branch) {
              try {
                Repository.validateBranch(source.branch)
              } catch {
                continue
              }
            }
            const target = yield* RepositoryCache.configuredPath(global.repos, repository, source.branch).pipe(
              Effect.catch((error) =>
                Effect.logWarning("Cannot use reference cache", { name, reason: error.message }).pipe(
                  Effect.as(undefined),
                ),
              ),
            )
            if (!target) continue
            const info = new Info({
              name,
              path: AbsolutePath.make(target.directory),
              ...(source.description === undefined ? {} : { description: source.description }),
              ...(source.hidden === undefined ? {} : { hidden: source.hidden }),
              source,
            })
            // Keep the configured path for a first-time clone. Existing directories must
            // pass the origin and checkout checks before they enter model guidance.
            const entry = { info, visible: !target.existing }
            materialized.set(name, entry)
            const show = Effect.fnUntraced(function* (visible: boolean) {
              if (materialized.get(name) !== entry || entry.visible === visible) return
              entry.visible = visible
              yield* events.publish(Event.Updated, {})
            })
            const unavailable = (error: RepositoryCache.CloneFailedError | RepositoryCache.FetchFailedError) =>
              Effect.logDebug("reference unavailable", { name, repository: source.repository, reason: error.message })
            yield* cache.ensure({ reference: repository, branch: source.branch, refresh: true }).pipe(
              Effect.tap((result) =>
                result.preservedPath
                  ? Effect.logWarning("Replaced reference cache and preserved the previous checkout", {
                      name,
                      preservedPath: result.preservedPath,
                    })
                  : Effect.void,
              ),
              Effect.tap(() => show(true)),
              Effect.tapError((error) =>
                error instanceof RepositoryCache.CacheOperationError ? show(false) : Effect.void,
              ),
              Effect.catchTags({
                RepositoryCacheCloneFailedError: unavailable,
                // The cache returns FetchFailedError only after checking the retained copy.
                RepositoryCacheFetchFailedError: (error) => show(true).pipe(Effect.andThen(unavailable(error))),
              }),
              Effect.catchCause((cause) =>
                Effect.logWarning("failed to materialize reference", {
                  name,
                  repository: source.repository,
                  cause: Cause.pretty(cause),
                }),
              ),
              Effect.forkIn(scope),
            )
          }
          yield* events.publish(Event.Updated, {})
        }),
    })

    return Service.of({
      transform: state.transform,
      reload: state.reload,
      list: Effect.fn("Reference.list")(function* () {
        return Array.from(materialized.values())
          .filter((entry) => entry.visible)
          .map((entry) => entry.info)
      }),
    })
  }),
)

export const locationLayer = layer

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [Global.node, EventV2.node, RepositoryCache.node],
})
