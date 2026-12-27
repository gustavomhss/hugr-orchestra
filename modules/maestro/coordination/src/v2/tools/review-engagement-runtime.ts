export * as ReviewEngagementRuntimeV2 from "./review-engagement-runtime"

import { randomUUID } from "node:crypto"
import path from "node:path"
import { Deferred, Effect, Option } from "effect"
import type { FSUtil } from "@orchestra/core/fs-util"
import type { GitCli } from "@orchestra/core/git-cli"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { SessionStore, type SessionSchema, type SessionV2 } from "@orchestra/core/session"
import type { SessionExecution } from "@orchestra/core/session/execution"
import type { SessionRunner } from "@orchestra/core/session/runner"
import { TaskTool } from "@orchestra/core/tool/task"
import { Tool } from "@orchestra/core/tool/tool"
import { SessionMessage } from "@orchestra/schema/session-message"
import { ReviewVariantSchemaV2 } from "../workflow/review-variant-schema"
import type { ReviewEngagementStoreV2 } from "./review-engagement-store"

type Owner = { readonly token: string; readonly inputHash: string; readonly done: Deferred.Deferred<void> }
const owners = new Map<string, Owner>()
const failure = (reason: string, detail: string) => new Tool.Failure({ message: `${reason}: ${detail}`, metadata: { reason } })
const gitEnv = { GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" }

/** A follower can interrupt its own wait without touching the owner's drain. Both request kinds share this registry. */
export function withOwner<A, E, R>(namespace: string | undefined, identity: ReviewEngagementStoreV2.Identity,
  use: (held: { readonly entry: Owner; readonly owner: boolean }) => Effect.Effect<A, E, R>) {
  if (typeof namespace !== "string" || !namespace.trim())
    return Effect.fail(failure("engagement-evidence-storage-unavailable", "a stable database identity is required"))
  const key = `${namespace}\0${identity.leadID}`
  return Effect.acquireUseRelease(
    Effect.suspend(() => {
      const existing = owners.get(key)
      if (existing && existing.inputHash !== identity.inputHash)
        return Effect.fail(failure("engagement-request-conflict", "request ID already owns a different accepted input"))
      if (existing) return Effect.succeed({ entry: existing, owner: false })
      const entry: Owner = { token: randomUUID(), inputHash: identity.inputHash, done: Deferred.makeUnsafe<void>() }
      owners.set(key, entry)
      return Effect.succeed({ entry, owner: true })
    }),
    use,
    (held) => held.owner ? Effect.sync(() => {
      if (owners.get(key) === held.entry) owners.delete(key)
    }).pipe(Effect.andThen(Deferred.succeed(held.entry.done, undefined))) : Effect.void,
  )
}

export const root = Effect.fn("ReviewEngagementRuntimeV2.root")(function* (git: GitCli.Interface, cwd: string) {
  const result = yield* git.run(["rev-parse", "--show-toplevel"], { cwd,
    env: gitEnv,
    maxOutputBytes: 64 * 1024, timeout: "30 seconds" }).pipe(
    Effect.mapError(() => failure("engagement-root-unavailable", "Git root is unavailable")),
  )
  const worktree = result.text().replace(/\r?\n$/, "")
  if (result.exitCode !== 0 || result.truncated || !worktree)
    return yield* failure("engagement-root-unavailable", "Git root is unavailable")
  return worktree
})

/** Keeps the historical review on its original checkout even if the visible Git graph changes. */
export const repository = Effect.fn("ReviewEngagementRuntimeV2.repository")(function* (
  git: GitCli.Interface, fs: FSUtil.Interface, cwd: string,
) {
  const changed = failure("engagement-placement-changed", "the captured review repository is unavailable")
  const snapshot = Effect.gen(function* () {
    const options = { cwd, env: gitEnv, maxOutputBytes: 64 * 1024, timeout: "10 seconds" } as const
    const resolved = yield* git.run([
      "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir", "--git-path", "objects",
    ], options)
    const directories = resolved.text().replace(/\r?\n$/, "").split(/\r?\n/)
    if (resolved.exitCode !== 0 || resolved.truncated || directories.length !== 4 ||
      !directories.every((directory) => path.isAbsolute(directory))) return yield* changed
    const origin = yield* git.run(["remote", "get-url", "origin"], options)
    if (origin.truncated || (origin.exitCode !== 0 && origin.exitCode !== 2)) return yield* changed
    const places = yield* Effect.forEach([...directories, cwd], (directory) => Effect.gen(function* () {
      const canonical = yield* fs.realPath(directory)
      const identity = yield* fs.physicalIdentity(canonical)
      if (!LocationMutation.sameIdentity(identity, identity) || identity.type !== "Directory") return yield* changed
      return { canonical, identity }
    }))
    const relative = path.relative(places[0]!.canonical, places[4]!.canonical)
    if (path.isAbsolute(relative) || relative.split(path.sep)[0] === "..") return yield* changed
    return { places, origin: origin.exitCode === 0 ? projectOrigin(origin.text().trim()) : undefined }
  }).pipe(Effect.mapError(() => changed))
  const admitted = yield* snapshot
  const active = Effect.gen(function* () {
    const current = yield* snapshot
    if (current.origin !== admitted.origin || !current.places.every((place, index) => {
      const original = admitted.places[index]
      return original !== undefined && place.canonical === original.canonical &&
        LocationMutation.sameIdentity(place.identity, original.identity)
    })) return yield* changed
  })
  return { worktree: admitted.places[0]!.canonical, active }
})

// File and opaque transports do not supply a remote Project identity.
function projectOrigin(value: string) {
  const parsed = URL.canParse(value) ? new URL(value) : undefined
  if (parsed?.protocol === "file:") return
  const ssh = parsed ? undefined : value.match(/^(?:[^@/:]+@)?([^/:]+):(.+)$/)
  const host = parsed?.hostname ?? ssh?.[1]
  const name = (parsed?.pathname ?? ssh?.[2])?.replace(/^\/+/, "").replace(/\.git\/?$/, "").replace(/\/+$/, "")
  if (host && name) return `${host.toLowerCase()}/${name}`
}

export function holdPlacement<A, E>(store: SessionStore.Interface, sessionID: SessionSchema.ID, effect: Effect.Effect<A, E>) {
  return SessionStore.withPlacement(store, sessionID, "read", effect).pipe(
    Effect.flatMap(Option.match({
      onNone: () => Effect.fail(failure("engagement-placement-changed", "the Session is moving")),
      onSome: Effect.succeed,
    })),
  )
}

export function turn(sessions: SessionV2.Interface, execution: SessionExecution.Interface, identity: ReviewEngagementStoreV2.Identity,
  child: SessionSchema.ID, brief: string, turnKey: string) {
  return nativeTurn(sessions, execution, identity, child, brief, turnKey,
    execution.withRunner(child, (runner) => runner.run({ sessionID: child, force: true })))
}

export function historicalTurn(sessions: SessionV2.Interface, execution: SessionExecution.Interface,
  identity: ReviewEngagementStoreV2.Identity, child: SessionSchema.ID, brief: string, turnKey: string, pinned: {
    readonly store: SessionStore.Interface
    readonly runner: SessionRunner.Interface
    readonly active: Effect.Effect<void, Tool.Failure>
  }) {
  const drain = holdPlacement(pinned.store, child, pinned.active.pipe(
    Effect.andThen(pinned.runner.run({ sessionID: child, force: true })),
  ))
  return holdPlacement(pinned.store, child, pinned.active.pipe(
    Effect.andThen(nativeTurn(sessions, execution, identity, child, brief, turnKey, drain)),
  ))
}

const nativeTurn = Effect.fn("ReviewEngagementRuntimeV2.turn")(function* <E>(sessions: SessionV2.Interface,
  execution: SessionExecution.Interface, identity: ReviewEngagementStoreV2.Identity,
  child: SessionSchema.ID, brief: string, turnKey: string, drain: Effect.Effect<void, E>) {
  const prompt = SessionMessage.ID.make(ReviewVariantSchemaV2.promptID(identity.key, child, turnKey))
  yield* sessions.prompt({ id: prompt, sessionID: child, prompt: { text: brief }, delivery: "queue", resume: false }).pipe(
    Effect.mapError(() => failure("engagement-prompt-refused", "review prompt was refused")))
  const drained = yield* execution.exclusive(child, drain, { discardPending: true }).pipe(
    Effect.onInterrupt(() => execution.interrupt(child, { discardPending: true })),
    Effect.mapError(() => failure("engagement-execution-failed", "review execution failed")),
  )
  if (Option.isNone(drained)) return yield* failure("engagement-session-busy", "owned review Session is already running")
  const messages = yield* sessions.messages({ sessionID: child, order: "asc" }).pipe(
    Effect.mapError(() => failure("engagement-session-unavailable", "review messages are unavailable")))
  const reply = TaskTool.completedReply(messages, prompt)
  const part = reply?.content.findLast((part): part is SessionMessage.AssistantText => part.type === "text")
  return { prompt, messages, ...(reply && part ? { reply: { assistantMessageID: reply.id, textPartID: part.id, text: part.text } } : {}) }
})
