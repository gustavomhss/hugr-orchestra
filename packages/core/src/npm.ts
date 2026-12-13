export * as Npm from "./npm"

import path from "path"
import npa from "npm-package-arg"
import { Effect, Schema, Context, Layer, Option, FileSystem } from "effect"
import { NodeFileSystem } from "@effect/platform-node"
import { FSUtil } from "./fs-util"
import { Global } from "./global"
import { EffectFlock } from "./util/effect-flock"
import { Flock } from "./util/flock"
import { makeGlobalNode } from "./effect/app-node"
import { filesystem } from "./effect/app-node-platform"
import { LayerNode } from "./effect/layer-node"
import { makeRuntime } from "./effect/runtime"
import { PluginSdkPackage } from "./plugin/sdk-package"

export class InstallFailedError extends Schema.TaggedErrorClass<InstallFailedError>()("NpmInstallFailedError", {
  add: Schema.Array(Schema.String).pipe(Schema.optional),
  dir: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

export interface EntryPoint {
  readonly directory: string
  readonly entrypoint?: string
}

export interface Interface {
  readonly add: (pkg: string) => Effect.Effect<EntryPoint, InstallFailedError | PluginSdkPackage.VersionError | PluginSdkPackage.SetupError | PluginSdkPackage.ScopeError | EffectFlock.LockError>
  readonly install: (
    dir: string,
    input?: {
      add: {
        name: string
        version?: string
      }[]
    },
  ) => Effect.Effect<void, EffectFlock.LockError | InstallFailedError | PluginSdkPackage.VersionError | PluginSdkPackage.SetupError | PluginSdkPackage.ScopeError>
  readonly which: (pkg: string, bin?: string, options?: { readonly entrypoint?: boolean }) => Effect.Effect<string | undefined>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/Npm") {}

const illegal = process.platform === "win32" ? new Set(["<", ">", ":", '"', "|", "?", "*"]) : undefined

export function sanitize(pkg: string) {
  if (!illegal) return pkg
  return Array.from(pkg, (char) => (illegal.has(char) || char.charCodeAt(0) < 32 ? "_" : char)).join("")
}

const resolveEntryPoint = (name: string, dir: string): EntryPoint => {
  let entrypoint: string | undefined
  try {
    entrypoint = typeof Bun !== "undefined" ? import.meta.resolve(name, dir) : import.meta.resolve(dir)
  } catch {
    entrypoint = undefined
  }
  return {
    directory: dir,
    entrypoint,
  }
}

function insidePackage(directory: string, file: string) {
  const relative = path.relative(directory, file)
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

interface ArboristNode {
  name: string
  path: string
}

interface ArboristTree {
  edgesOut: Map<string, { to?: ArboristNode }>
}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const afs = yield* FSUtil.Service
    const global = yield* Global.Service
    const fs = yield* FileSystem.FileSystem
    const directory = (pkg: string) => path.join(global.cache, "packages", sanitize(pkg))
    const validate = (dir: string, add: string[]) => Effect.try({
      try: () => add.forEach((specifier) => PluginSdkPackage.requestSpec(specifier)),
      catch: (cause) => PluginSdkPackage.versionFailure(cause) ?? new InstallFailedError({ cause, add, dir }),
    })
    const reify = (input: { dir: string; add?: string[]; inspect?: boolean }) =>
      Effect.gen(function* () {
        const add = input.add ?? []
        yield* validate(input.dir, add)
        yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: async (signal) => {
              const lease = await Flock.acquire(`npm-install:${input.dir}`, { dir: path.join(global.state, "locks"), signal })
              // An abort racing the final mkdir must not orphan a late lease.
              if (!signal.aborted) return lease
              await lease.release()
              throw signal.reason
            },
            catch: (cause) => new InstallFailedError({ cause, add, dir: input.dir }),
          }).pipe(Effect.interruptible),
          (lease) => Effect.promise(() => lease.release()),
        )
        // Arborist/bridge filesystem promises do not cancel on Effect interruption.
        // Keep their lock and listener alive until they settle; only this acquired
        // critical section is masked, not the caller's outer installation effect.
        return yield* Effect.gen(function* () {
          const { NpmConfig } = yield* Effect.promise(() => import("./npm-config"))
          const { Arborist } = yield* Effect.promise(() => import("@npmcli/arborist"))
          const { PluginSdkRegistry } = yield* Effect.promise(() => import("./plugin/sdk-registry"))
          const { PluginSdkReconcile } = yield* Effect.promise(() => import("./plugin/sdk-reconcile"))
          const sdk = yield* Effect.acquireRelease(Effect.promise(() => PluginSdkRegistry.open()), (sdk) => Effect.promise(() => sdk.close()))
          const npmOptions = yield* NpmConfig.load(input.dir)
          yield* fs.makeDirectory(input.dir, { recursive: true }).pipe(
            Effect.mapError((cause) => new InstallFailedError({ cause, add, dir: input.dir })),
          )
          // A scoped registry wins over the default one, so no SDK-scope packument leaves the host.
          const scope = { [PluginSdkPackage.scope.slice(0, -1) + ":registry"]: sdk.registry }
          const options = {
            ...npmOptions,
            ...scope,
            path: input.dir,
            binLinks: true,
            progress: false,
            savePrefix: "",
            ignoreScripts: true,
          }
          // The installed runtime accepts its checked LRU SPI; published pacote
          // declarations incorrectly restrict this constructor option to Map.
          Object.assign(options, { packumentCache: sdk.packumentCache })
          const arborist = new Arborist(options)
          return yield* Effect.tryPromise({
            try: async () => {
              const actual = await arborist.loadActual()
              const virtual = await arborist.loadVirtual().catch((error: unknown) => {
                if (error && typeof error === "object" && "code" in error && error.code === "ENOLOCK") return
                throw error
              })
              if (virtual) await PluginSdkReconcile.reconcile(virtual, input.dir, sdk.dist, global.cache)
              await PluginSdkReconcile.reconcile(actual, input.dir, sdk.dist, global.cache)
              if (input.inspect) return actual
              const options = {
                ...npmOptions,
                ...scope,
                add,
                save: true,
                saveType: "prod" as const,
                packumentCache: sdk.packumentCache,
              }
              const tree = await arborist.reify(options)
              await PluginSdkReconcile.reconcile(tree, input.dir, sdk.dist, global.cache)
              return tree
            },
            catch: (cause) =>
              PluginSdkPackage.versionFailure(cause) ??
              (sdk.denied.length ? new PluginSdkPackage.ScopeError({ requested: sdk.denied[0] }) : undefined) ??
              new InstallFailedError({
                cause,
                add,
                dir: input.dir,
              }),
          }) as Effect.Effect<ArboristTree, InstallFailedError | PluginSdkPackage.VersionError | PluginSdkPackage.SetupError | PluginSdkPackage.ScopeError>
        }).pipe(Effect.uninterruptible)
      }).pipe(
        Effect.scoped,
        Effect.withSpan("Npm.reify", {
          attributes: input,
        }),
      )

    const add = Effect.fn("Npm.add")(function* (pkg: string) {
      const dir = directory(pkg)
      const name = (() => {
        try {
          return npa(pkg).name ?? pkg
        } catch {
          return pkg
        }
      })()

      if (yield* afs.existsSafe(path.join(dir, "node_modules", name))) {
        yield* reify({ dir, add: [pkg], inspect: true })
        return resolveEntryPoint(name, path.join(dir, "node_modules", name))
      }

      const tree = yield* reify({ dir, add: [pkg] })
      const first = tree.edgesOut.values().next().value?.to
      if (!first) {
        const result = resolveEntryPoint(name, path.join(dir, "node_modules", name))
        if (result.entrypoint) return result
        return yield* new InstallFailedError({ add: [pkg], dir })
      }
      return resolveEntryPoint(first.name, first.path)
    }, Effect.scoped)

    const install: Interface["install"] = Effect.fn("Npm.install")(function* (dir, input) {
      const add = input?.add.map((pkg) => [pkg.name, pkg.version].filter(Boolean).join("@")) ?? []
      yield* validate(dir, add)
      const canWrite = yield* afs.access(dir, { writable: true }).pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      )
      if (!canWrite) return

      if (yield* afs.existsSafe(path.join(dir, "node_modules"))) yield* reify({ dir, add, inspect: true })
      if (
        yield* Effect.gen(function* () {
          const nodeModulesExists = yield* afs.existsSafe(path.join(dir, "node_modules"))
          if (!nodeModulesExists) {
            yield* reify({ add, dir })
            return true
          }
          return false
        }).pipe(Effect.withSpan("Npm.checkNodeModules"))
      )
        return

      yield* Effect.gen(function* () {
        const pkg = yield* afs.readJson(path.join(dir, "package.json")).pipe(Effect.orElseSucceed(() => ({})))
        const lock = yield* afs.readJson(path.join(dir, "package-lock.json")).pipe(Effect.orElseSucceed(() => ({})))

        const pkgAny = pkg as any
        const lockAny = lock as any
        const declared = new Set([
          ...Object.keys(pkgAny?.dependencies || {}),
          ...Object.keys(pkgAny?.devDependencies || {}),
          ...Object.keys(pkgAny?.peerDependencies || {}),
          ...Object.keys(pkgAny?.optionalDependencies || {}),
          ...(input?.add || []).map((pkg) => pkg.name),
        ])

        const root = lockAny?.packages?.[""] || {}
        const locked = new Set([
          ...Object.keys(root?.dependencies || {}),
          ...Object.keys(root?.devDependencies || {}),
          ...Object.keys(root?.peerDependencies || {}),
          ...Object.keys(root?.optionalDependencies || {}),
        ])

        if (add.some((specifier) => {
          if (!PluginSdkPackage.requestSpec(specifier)) return false
          const parsed = npa(specifier)
          return root?.dependencies?.[parsed.name ?? PluginSdkPackage.manifest.name] !== parsed.rawSpec
        })) {
          yield* reify({ dir, add })
          return
        }

        for (const name of declared) {
          if (!locked.has(name)) {
            yield* reify({ dir, add })
            return
          }
        }
      }).pipe(Effect.withSpan("Npm.checkDirty"))

      return
    }, Effect.scoped)

    const which = Effect.fn("Npm.which")(function* (pkg: string, bin?: string, options?: { readonly entrypoint?: boolean }) {
      const dir = directory(pkg)
      const binDir = path.join(dir, "node_modules", ".bin")
      if (options?.entrypoint && !bin) return undefined

      const resolveBin = Effect.fnUntraced(function* (selected: string) {
        if (!options?.entrypoint) return Option.some(path.join(binDir, selected))
        // An explicit interpreter needs the package's declared file. On Windows the extensionless .bin file is
        // a shell shim, even when its name and Unix symlink counterpart both point to a JavaScript entrypoint.
        const parsed = yield* Effect.try({ try: () => npa(pkg), catch: (cause) => cause })
        if (!parsed.name) return Option.none<string>()
        const root = path.join(dir, "node_modules", parsed.name)
        const manifest = yield* afs.readJson(path.join(root, "package.json")).pipe(
          Effect.map(Schema.decodeUnknownOption(Schema.Struct({
            name: Schema.String,
            version: Schema.String,
            bin: Schema.Union([Schema.String, Schema.Record(Schema.String, Schema.String)]),
          }))),
        )
        if (Option.isNone(manifest) || manifest.value.name !== parsed.name) return Option.none<string>()
        if (parsed.type === "version" && manifest.value.version !== parsed.fetchSpec) return Option.none<string>()
        const declared = typeof manifest.value.bin === "string"
          ? (selected === parsed.name.split("/").at(-1) ? manifest.value.bin : undefined)
          : (Object.hasOwn(manifest.value.bin, selected) ? manifest.value.bin[selected] : undefined)
        if (!declared || path.isAbsolute(declared)) return Option.none<string>()
        const entry = path.resolve(root, declared)
        if (!insidePackage(root, entry)) return Option.none<string>()
        const realRoot = yield* fs.realPath(root)
        const realEntry = yield* fs.realPath(entry)
        if (!insidePackage(realRoot, realEntry)) return Option.none<string>()
        return (yield* fs.stat(realEntry)).type === "File" ? Option.some(realEntry) : Option.none<string>()
      })

      const pick = Effect.fnUntraced(function* () {
        const files = yield* fs.readDirectory(binDir).pipe(Effect.catch(() => Effect.succeed([] as string[])))

        if (files.length === 0) return Option.none<string>()
        // Caller picked a specific bin (e.g. pyright exposes both `pyright` and
        // `pyright-langserver`); trust the hint if the package provides it.
        if (bin) return files.includes(bin) ? Option.some(bin) : Option.none<string>()
        if (files.length === 1) return Option.some(files[0])

        const pkgJson = yield* afs.readJson(path.join(dir, "node_modules", pkg, "package.json")).pipe(Effect.option)

        if (Option.isSome(pkgJson)) {
          const parsed = pkgJson.value as { bin?: string | Record<string, string> }
          if (parsed?.bin) {
            const unscoped = pkg.startsWith("@") ? pkg.split("/")[1] : pkg
            const parsedBin = parsed.bin
            if (typeof parsedBin === "string") return Option.some(unscoped)
            const keys = Object.keys(parsedBin)
            if (keys.length === 1) return Option.some(keys[0])
            return parsedBin[unscoped] ? Option.some(unscoped) : Option.some(keys[0])
          }
        }

        return Option.some(files[0])
      })

      return Option.getOrUndefined(
        yield* Effect.gen(function* () {
          const bin = yield* pick()
          if (Option.isSome(bin)) {
            return yield* resolveBin(bin.value)
          }

          yield* fs.remove(path.join(dir, "package-lock.json")).pipe(Effect.orElseSucceed(() => {}))

          yield* add(pkg)

          const resolved = yield* pick()
          if (Option.isNone(resolved)) return Option.none<string>()
          return yield* resolveBin(resolved.value)
        }).pipe(
          Effect.scoped,
          Effect.orElseSucceed(() => Option.none<string>()),
        ),
      )
    })

    return Service.of({
      add,
      install,
      which,
    })
  }),
)

export const node = makeGlobalNode({
  service: Service,
  layer: layer,
  deps: [FSUtil.node, Global.node, filesystem, EffectFlock.node],
})

const { runPromise } = makeRuntime(Service, LayerNode.compile(node))

export async function install(...args: Parameters<Interface["install"]>) {
  return runPromise((svc) => svc.install(...args))
}

export async function add(...args: Parameters<Interface["add"]>) {
  return runPromise((svc) => svc.add(...args))
}

export async function which(...args: Parameters<Interface["which"]>) {
  return runPromise((svc) => svc.which(...args))
}
