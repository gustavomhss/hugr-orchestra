export * as Watcher from "./watcher"

// @ts-ignore
import { createWrapper } from "@parcel/watcher/wrapper"
import type ParcelWatcher from "@parcel/watcher"
import { makeLocationNode } from "../effect/app-node"
import { Cause, Context, Effect, Layer } from "effect"
import { FileSystemWatcher } from "@orchestra/schema/filesystem-watcher"
import { VcsEvent } from "@orchestra/schema/vcs-event"
import path from "path"
import { Config } from "../config"
import { EventV2 } from "../event"
import { Flag } from "../flag/flag"
import { FSUtil } from "../fs-util"
import { Git } from "../git"
import { Location } from "../location"
import { lazy } from "../util/lazy"
import { Ignore } from "./ignore"
import { Protected } from "./protected"
import { WindowsWatcher } from "./windows-watcher"

declare const ORCHESTRA_LIBC: string | undefined

const SUBSCRIBE_TIMEOUT_MS = 10_000
type Timer = ReturnType<typeof setTimeout>
type TimerApi = {
  set: (callback: () => void, delay: number) => Timer
  clear: (timer: Timer) => void
}

export const Event = FileSystemWatcher.Event

const watcher = lazy((): Pick<typeof import("@parcel/watcher"), "subscribe"> | undefined => {
  if (process.platform === "win32") return WindowsWatcher
  try {
    const libc = typeof ORCHESTRA_LIBC === "undefined" ? undefined : ORCHESTRA_LIBC
    const binding = require(
      `@parcel/watcher-${process.platform}-${process.arch}${process.platform === "linux" ? `-${libc || "glibc"}` : ""}`,
    )
    return createWrapper(binding) as typeof import("@parcel/watcher")
  } catch {
    return
  }
})

function getBackend() {
  if (process.platform === "win32") return "windows"
  if (process.platform === "darwin") return "fs-events"
  if (process.platform === "linux") return "inotify"
}

function protecteds(dir: string) {
  return Protected.paths().filter((item) => {
    const relative = path.relative(dir, item)
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)
  })
}

export const hasNativeBinding = () => !!watcher()

export function closeSubscriptions(
  pendingSubscriptions: Iterable<Promise<{ unsubscribe: () => Promise<void> }>>,
  timeoutMs = SUBSCRIBE_TIMEOUT_MS,
  timerApi: TimerApi = { set: setTimeout, clear: clearTimeout },
) {
  const cleanup = [...pendingSubscriptions].map((pending) =>
    pending.then(
      (subscription) => subscription.unsubscribe(),
      () => undefined,
    ),
  )
  return new Promise<void>((resolve) => {
    let settled = false
    const timer = timerApi.set(() => {
      if (settled) return
      settled = true
      resolve()
    }, timeoutMs)
    Promise.allSettled(cleanup).then(() => {
      if (settled) return
      settled = true
      timerApi.clear(timer)
      resolve()
    })
  })
}

export interface Interface {}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/FileWatcher") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    if (yield* Flag.ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER) return Service.of({})

    const backend = getBackend()
    const location = yield* Location.Service
    if (!backend) {
      yield* Effect.logError("watcher backend not supported", {
        directory: location.directory,
        platform: process.platform,
      })
      return Service.of({})
    }

    const w = watcher()
    if (!w) return Service.of({})

    yield* Effect.logInfo("watcher backend", { directory: location.directory, platform: process.platform, backend })
    const events = yield* EventV2.Service
    const fs = yield* FSUtil.Service
    const git = yield* Git.Service
    const context = yield* Effect.context()
    const runFork = Effect.runForkWith(context)
    const pendingSubscriptions = new Set<Promise<ParcelWatcher.AsyncSubscription>>()
    yield* Effect.addFinalizer(() => Effect.promise(() => closeSubscriptions(pendingSubscriptions)))

    // A branch switch rewrites HEAD; `vcs.branch.updated` tells the app, as the earlier runtime's HEAD watcher did.
    const head = { file: undefined as string | undefined, check: Effect.void as Effect.Effect<void> }
    const callback: ParcelWatcher.SubscribeCallback = (error, updates) => {
      if (error) {
        runFork(Effect.logError("file watcher failed", { directory: location.directory, error }))
        return
      }
      for (const update of updates) {
        if (update.type === "create") runFork(events.publish(Event.Updated, { file: update.path, event: "add" }))
        if (update.type === "update") runFork(events.publish(Event.Updated, { file: update.path, event: "change" }))
        if (update.type === "delete") runFork(events.publish(Event.Updated, { file: update.path, event: "unlink" }))
        if (update.path === head.file) runFork(head.check)
      }
    }

    const subscribe = (directory: string, ignore: string[], receive = callback) => {
      const pending = w.subscribe(directory, receive, { ignore, backend })
      pendingSubscriptions.add(pending)
      return Effect.promise(() => pending).pipe(
        Effect.timeout(SUBSCRIBE_TIMEOUT_MS),
        Effect.catchCause((cause) => {
          return Effect.logError("failed to subscribe", { directory, cause: Cause.pretty(cause) })
        }),
      )
    }

    const config = (yield* (yield* Config.Service).entries())
      .filter((entry): entry is Config.Document => entry.type === "document")
      .flatMap((item) => item.info.watcher?.ignore ?? [])
    if (location.vcs && (yield* Flag.ORCHESTRA_EXPERIMENTAL_FILEWATCHER)) {
      yield* Effect.forkScoped(
        subscribe(location.directory, [...Ignore.PATTERNS, ...config, ...protecteds(location.directory)]),
      )
    }

    if (location.vcs?.type === "git") {
      const repository = yield* git.repo.discover(location.directory)
      const resolved = repository?.gitDirectory
      const vcs = resolved ? yield* fs.realPath(resolved).pipe(Effect.catch(() => Effect.succeed(resolved))) : undefined
      if (vcs && !config.includes(".git") && !config.includes(vcs) && (!resolved || !config.includes(resolved))) {
        if (repository) {
          const branch = { current: yield* git.history.branch(repository) }
          head.file = path.join(vcs, "HEAD")
          head.check = Effect.gen(function* () {
            const next = yield* git.history.branch(repository)
            if (next === branch.current) return
            branch.current = next
            yield* events.publish(VcsEvent.BranchUpdated, { branch: next })
          })
        }
        const ignore = (yield* fs.readDirectoryEntries(vcs).pipe(Effect.catch(() => Effect.succeed([])))).flatMap(
          (entry) => (entry.name === "HEAD" ? [] : [entry.name]),
        )
        yield* Effect.forkScoped(subscribe(vcs, ignore, (error, updates) => callback(error, updates.filter((update) => update.path === head.file))))
      }
    }

    return Service.of({})
  }).pipe(
    Effect.catchCause((cause) => {
      return Effect.logError("failed to init watcher service", { cause: Cause.pretty(cause) }).pipe(
        Effect.as(Service.of({})),
      )
    }),
  ),
)

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [FSUtil.node, Location.node, Config.node, Git.node, EventV2.node],
})
