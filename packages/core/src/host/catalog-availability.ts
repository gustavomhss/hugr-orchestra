export * as CatalogAvailability from "./catalog-availability"

import { Context, Effect, Layer } from "effect"
import type { Catalog } from "../catalog"
import { Config } from "../config"
import { Location } from "../location"
import { LocationServiceMap } from "../location-service-map"
import { ModelV2 } from "../model"
import { ModelExecutionOptions } from "../model-execution-options"
import type { ProviderV2 } from "../provider"
import { ExecutionHost } from "../session/runner/execution-host"

/** Applications can expose execution-host availability without creating an API credential or connection. */
export const AdditionalProviders = Context.Reference<
  (catalog: Catalog.Interface) => Effect.Effect<ProviderV2.Info[], never, Location.Service>
>("@orchestra/server/CatalogAvailability", { defaultValue: () => () => Effect.succeed([]) })

/** Exact eligible hosted models. Undefined retains the behavior of older embedding contributions. */
export const AdditionalModels = Context.Reference<
  (catalog: Catalog.Interface) => Effect.Effect<ModelV2.Info[] | undefined, never, Location.Service>
>("@orchestra/server/CatalogAvailability/Models", { defaultValue: () => () => Effect.succeed(undefined) })

/** A host application may select its configured model without manufacturing an ordinary API connection. */
export const DefaultModel = Context.Reference<
  (catalog: Catalog.Interface) => Effect.Effect<ModelV2.Info | undefined, never, Location.Service>
>("@orchestra/server/CatalogAvailability/DefaultModel", { defaultValue: () => () => Effect.succeed(undefined) })

/** One reference layer for the product, backed by the same Location registry used by model admission. */
export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const locations = yield* LocationServiceMap.Service
    const resolve = Effect.fn("CatalogAvailability.resolve")(function* (catalog: Catalog.Interface) {
      const location = yield* Location.Service
      const selection = yield* Effect.gen(function* () {
        const config = yield* Config.Service
        const hosts = yield* ExecutionHost.Service
        const entries = yield* config.entries()
        const agents = entries.flatMap((entry) => (entry.type === "document" ? [entry.info.agents?.maestro] : []))
        const engine = agents.findLast((agent) => agent?.engine !== undefined)?.engine
        // A secondary hosted seat must not change the primary conversation's native provider picker.
        if (!engine || engine === "orchestra") return
        const host = hosts.get(engine)
        const providerID = ExecutionHost.providerFor(engine, hosts)
        if (!host || host.id !== engine || !providerID || !ExecutionHost.qualified(host)) return
        return { host, providerID, configured: agents.findLast((agent) => agent?.model !== undefined)?.model ?? Config.latest(entries, "model") }
      }).pipe(Effect.provide(locations.get({ directory: location.directory, workspaceID: location.workspaceID })))
      if (!selection) return
      const provider = yield* catalog.provider.get(selection.providerID)
      if (!provider || provider.disabled) return
      const candidates = (yield* catalog.model.all()).filter((model) => model.enabled && model.providerID === selection.providerID)
      const eligible = yield* Effect.forEach(candidates, (model) =>
        ModelExecutionOptions.resolve(model, ModelV2.Ref.make({ providerID: model.providerID, id: model.id })).pipe(
          Effect.flatMap((resolved) => selection.host.describeModel(resolved)),
          Effect.map((decision) => decision.status === "ready"),
          Effect.catch(() => Effect.succeed(false)),
          Effect.map((ready) => ready ? [model] : []),
        ),
      )
      const models = eligible.flat()
      if (!models.length) return
      const preferred = models.find((model) => selection.configured === `${model.providerID}/${model.id}`) ?? models[0]
      return {
        models,
        preferred,
        provider: { ...provider, api: { ...provider.api, settings: { ...provider.api.settings, executionHost: selection.host.id } } },
      }
    })
    return Context.make(AdditionalProviders, (catalog) =>
      resolve(catalog).pipe(Effect.map((value) => value ? [value.provider] : [])),
    ).pipe(
      Context.add(AdditionalModels, (catalog) => resolve(catalog).pipe(Effect.map((value) => value?.models ?? []))),
      Context.add(DefaultModel, (catalog) => resolve(catalog).pipe(Effect.map((value) => value?.preferred))),
    )
  }),
)
