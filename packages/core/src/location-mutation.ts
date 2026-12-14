export * as LocationMutation from "./location-mutation"

import { makeLocationNode } from "./effect/app-node"
import path from "path"
import { Context, Effect, FileSystem, Layer, Option, Schema } from "effect"
import { FSUtil } from "./fs-util"
import { Location } from "./location"

export const Kind = Schema.Literals(["file", "directory"])
export type Kind = typeof Kind.Type

/**
 * Mutation paths do not accept project references. Relative paths must stay
 * inside the active Location. Absolute paths outside it require separate
 * `external_directory` approval.
 */
export const ResolveInput = Schema.Struct({
  path: Schema.String,
  /** Selects the external approval boundary; it does not validate the target type. */
  kind: Kind.pipe(Schema.optional),
})
export type ResolveInput = typeof ResolveInput.Type

export class PathError extends Schema.TaggedErrorClass<PathError>()("LocationMutation.PathError", {
  path: Schema.String,
  reason: Schema.Literals(["relative_escape", "location_escape", "non_directory_ancestor", "symlink_limit"]),
}) {}

export interface ExternalDirectoryAuthorization {
  readonly action: "external_directory"
  /** Canonical existing directory used as the external approval boundary. */
  readonly directory: string
  /** `external_directory` permission resource. */
  readonly resource: string
  readonly save: string
}

export const externalDirectoryPermission = (input: ExternalDirectoryAuthorization) => ({
  action: input.action,
  resources: [input.resource],
  save: [input.save],
})

export interface Target {
  /** Canonical existing path, or missing path below a canonical directory. */
  readonly canonical: string
  /** Permission resource: Location-relative for internal paths, canonical for external paths. */
  readonly resource: string
  readonly externalDirectory?: ExternalDirectoryAuthorization
  /** Null when resolution found a physical path whose final entry is missing. */
  readonly identity?: Identity | null
}

export type Identity = Pick<FileSystem.File.Info, "type" | "dev" | "ino" | "birthtime">

export function sameIdentity(left: Identity, right: Identity) {
  if (left.type !== right.type || left.dev !== right.dev) return false
  const birth = Option.getOrUndefined(left.birthtime)?.getTime()
  const otherBirth = Option.getOrUndefined(right.birthtime)?.getTime()
  const ino = Option.getOrUndefined(left.ino)
  const otherIno = Option.getOrUndefined(right.ino)
  if (ino || otherIno) return ino === otherIno && birth === otherBirth
  // Some Windows filesystems omit the inode.
  return birth !== undefined && birth > 0 && birth === otherBirth
}

/** Compare the authorized resource and the physical target observed before and after consent. */
export function sameTarget(approved: Target, current: Target) {
  return approved.canonical === current.canonical && approved.resource === current.resource &&
    approved.externalDirectory?.directory === current.externalDirectory?.directory &&
    (!approved.identity ? current.identity === approved.identity
      : !!current.identity && sameIdentity(approved.identity, current.identity))
}

export interface Interface {
  /**
   * Resolve a path and derive its permission resources. Relative paths must
   * stay inside the Location. Absolute paths outside it require separate
   * `external_directory` approval. This does not approve the mutation.
   */
  readonly resolve: (input: ResolveInput) => Effect.Effect<Target, PathError | FSUtil.Error>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/LocationMutation") {}

interface ResolvedPath {
  readonly canonical: string
  readonly identity?: Identity
  readonly directory: string
}

const slash = (value: string) => value.replaceAll("\\", "/")

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const location = yield* Location.Service
    // Capturing this service need not access disk; the first actual resolution fixes the physical root for this Location.
    const locationRoot = yield* Effect.cached(fs.realPath(location.directory))

    function notFound<A>(effect: Effect.Effect<A, FSUtil.Error>) {
      return effect.pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(undefined)))
    }

    // A dangling symlink is not missing: a write through it creates the file where it points.
    const followDangling = Effect.fnUntraced(function* (start: string, links: { remaining: number }) {
      let current = start
      while (true) {
        if ((yield* notFound(fs.realPath(current))) !== undefined) return current
        const link = yield* fs.readLink(current).pipe(Effect.orElseSucceed(() => undefined))
        if (link === undefined) return current
        if (links.remaining === 0) return yield* new PathError({ path: start, reason: "symlink_limit" })
        links.remaining--
        const parent = (yield* notFound(fs.realPath(path.dirname(current)))) ?? path.dirname(current)
        current = path.resolve(parent, link)
      }
    })

    const resolvePath: (
      requested: string,
      links: { remaining: number },
    ) => Effect.Effect<ResolvedPath, PathError | FSUtil.Error> = Effect.fnUntraced(function* (requested, links) {
      const absolute = yield* followDangling(requested, links)
      const existing = yield* notFound(fs.realPath(absolute))
      if (existing !== undefined) {
        const info = yield* fs.stat(existing)
        return {
          canonical: existing,
          identity: info,
          directory: info.type === "Directory" ? existing : path.dirname(existing),
        } satisfies ResolvedPath
      }

      let anchor = path.dirname(absolute)
      while (true) {
        const canonical = yield* notFound(fs.realPath(anchor))
        if (canonical !== undefined) {
          const info = yield* fs.stat(canonical)
          if (info.type !== "Directory") {
            return yield* new PathError({ path: absolute, reason: "non_directory_ancestor" })
          }
          return {
            canonical: path.resolve(canonical, path.relative(anchor, absolute)),
            directory: canonical,
          } satisfies ResolvedPath
        }
        // A missing ancestor can itself be a dangling directory link; preserve the requested suffix through it.
        const followed = yield* followDangling(anchor, links)
        if (followed !== anchor)
          return yield* resolvePath(path.resolve(followed, path.relative(anchor, absolute)), links)
        const parent = path.dirname(anchor)
        if (parent === anchor) return yield* new PathError({ path: absolute, reason: "non_directory_ancestor" })
        anchor = parent
      }
    })

    const resolve = Effect.fn("LocationMutation.resolve")(function* (input: ResolveInput) {
      const root = yield* locationRoot
      const relative = !path.isAbsolute(input.path)
      const absolute = path.resolve(location.directory, input.path)
      const lexicallyInternal = FSUtil.contains(location.directory, absolute)
      if (relative && !lexicallyInternal) return yield* new PathError({ path: input.path, reason: "relative_escape" })

      const resolved = yield* resolvePath(absolute, { remaining: 40 })
      if (lexicallyInternal && !FSUtil.contains(root, resolved.canonical)) {
        return yield* new PathError({ path: input.path, reason: "location_escape" })
      }

      const external = !lexicallyInternal
      const resource = external ? slash(resolved.canonical) : slash(path.relative(root, resolved.canonical) || ".")
      const externalDirectory =
        input.kind === "directory" && resolved.identity?.type === "Directory" ? resolved.canonical : resolved.directory
      const externalResource = slash(path.join(externalDirectory, "*"))
      return {
        canonical: resolved.canonical,
        resource,
        identity: resolved.identity ?? null,
        externalDirectory: external
          ? {
              action: "external_directory",
              directory: externalDirectory,
              resource: externalResource,
              save: externalResource,
            }
          : undefined,
      } satisfies Target
    })

    return Service.of({ resolve })
  }),
)

export const locationLayer = layer

export const node = makeLocationNode({
  service: Service,
  layer: layer.pipe(Layer.orDie),
  deps: [FSUtil.node, Location.node],
})
