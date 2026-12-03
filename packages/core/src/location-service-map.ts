import { Context, Deferred, Effect, Layer, LayerMap, Scope } from "effect"
import { LayerNode } from "./effect/layer-node"
import { Node } from "./effect/app-node"
import type { Location } from "./location"
import type { LocationError, LocationServices } from "./location-services"

export class Service extends Context.Service<
  Service,
  LayerMap.LayerMap<Location.Ref, LocationServices, LocationError>
>()("@orchestra/example/LocationServiceMap") {
  static get(ref: Location.Ref) {
    return Layer.unwrap(Effect.map(Service, (locations) => locations.get(ref)))
  }
}

export const node = LayerNode.unbound(Service, Node.tags.values.global)

export function buildLocationServiceMap(
  replacements: LayerNode.Replacements = [],
  extra: ReadonlyArray<Node.LocationNode<unknown, LocationError>> = [],
): Layer.Layer<Service> {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      // A hoisted global can depend on the same Location map (for example Arsenal observations).
      const self = Deferred.makeUnsafe<Context.Service.Shape<typeof Service>>()
      const locations = yield* LayerMap.make(
        (ref: Location.Ref) =>
          Layer.unwrap(
            Effect.promise(async () => {
              const { buildLocationLayer } = await import("./location-services")
              return buildLocationLayer(ref, replacements, extra, Deferred.await(self))
            }),
          ),
        { idleTimeToLive: "60 minutes" },
      )
      yield* Deferred.succeed(self, locations)
      return locations
    }),
  )
}

/** Lazy acquisitions must see the completed application's exports, not a constructor's partial context. */
export function withGlobalContext<A, E, R>(
  layer: Layer.Layer<A, E, R>,
  globalContext: Effect.Effect<Context.Context<never>>,
) {
  return layer.pipe(
    Layer.flatMap((context) => {
      const locations = Context.getUnsafe(context, Service)
      const contextEffect = (ref: Location.Ref) =>
        // Wait before entering the cache: early constructor forks must not retain a partial acquisition.
        globalContext.pipe(
          Effect.flatMap((globals) =>
            locations
              .contextEffect(ref)
              .pipe(Effect.updateContext((current: Context.Context<Scope.Scope>) => Context.merge(current, globals))),
          ),
        )
      return Layer.succeedContext(
        Context.add(context, Service, {
          ...locations,
          get: (ref) => Layer.effectContext(contextEffect(ref)),
          contextEffect,
        }),
      )
    }),
  )
}

export * as LocationServiceMap from "./location-service-map"
