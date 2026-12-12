import { describe, expect } from "bun:test"
import { $ } from "bun"
import fs from "fs/promises"
import path from "path"
import { eq } from "drizzle-orm"
import { Deferred, Effect, Fiber, Schema } from "effect"
import { MoveSession } from "@orchestra/core/control-plane/move-session"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { ProjectDirectories } from "@orchestra/core/project/directories"
import { AppProcess } from "@orchestra/core/process"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionExecutionLocal } from "@orchestra/core/session/execution/local"
import { SessionProjector } from "@orchestra/core/session/projector"
import { SessionTable } from "@orchestra/core/session/sql"
import { SessionStore } from "@orchestra/core/session/store"
import { expectSpawn } from "./fixture/omni-expect"
import { MoveSessionWriter } from "./fixture/move-session-writer"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([
      MoveSession.node,
      SessionExecution.node,
      LocationServiceMap.node,
      Database.node,
      EventV2.node,
      ProjectDirectories.node,
      Project.node,
      SessionProjector.node,
      SessionStore.node,
      AppProcess.node,
    ]),
    [[SessionExecution.node, SessionExecutionLocal.node]],
  ),
)

function abs(input: string) {
  return AbsolutePath.make(input)
}

async function initRepo(directory: string) {
  await $`git init`.cwd(directory).quiet()
  await $`git config core.autocrlf false`.cwd(directory).quiet()
  await $`git config core.fsmonitor false`.cwd(directory).quiet()
  await $`git config commit.gpgsign false`.cwd(directory).quiet()
  await $`git config user.email test@orchestra.test`.cwd(directory).quiet()
  await $`git config user.name Test`.cwd(directory).quiet()
  await fs.writeFile(path.join(directory, "tracked.txt"), "initial\n")
  await $`git add tracked.txt`.cwd(directory).quiet()
  await $`git commit -m root`.cwd(directory).quiet()
}

describe("MoveSession", () => {
  // Windows Git setup and transfer can exceed Bun's default five-second fixture budget.
  it.live("copies session changes to another project directory and retains the source", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const root = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      yield* Effect.promise(() => initRepo(root.path))
      const source = abs(yield* Effect.promise(() => fs.realpath(root.path)))
      const destination = abs(`${root.path}-move-destination`)
      yield* Effect.addFinalizer(() =>
        Effect.promise(() => fs.rm(destination, { recursive: true, force: true })).pipe(Effect.ignore),
      )
      yield* Effect.promise(() => $`git worktree add --detach ${destination} HEAD`.cwd(root.path).quiet())
      const moved = abs(yield* Effect.promise(() => fs.realpath(destination)))
      yield* Effect.promise(() => fs.writeFile(path.join(source, "tracked.txt"), "changed\n"))
      yield* Effect.promise(() => fs.writeFile(path.join(source, "untracked.txt"), "new\n"))

      const projectID = (yield* Project.Service.use((service) => service.resolve(source))).id
      const sessionID = SessionV2.ID.make("ses_move")
      const { db } = yield* Database.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: projectID, worktree: source, sandboxes: [], time_created: 1, time_updated: 1 })
        .run()
        .pipe(Effect.orDie)
      yield* db
        .insert(SessionTable)
        .values({
          id: sessionID,
          project_id: projectID,
          slug: "move",
          directory: source,
          title: "move",
          version: "test",
          time_created: 1,
          time_updated: 1,
        })
        .run()
        .pipe(Effect.orDie)

      const moves = yield* MoveSession.Service
      const execution = yield* SessionExecution.Service
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      const owner = yield* execution.exclusive(sessionID,
        Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
      ).pipe(Effect.forkChild)
      yield* Deferred.await(entered)
      const move = moves.moveSession({ sessionID, destination: { directory: moved }, moveChanges: true })
      const busy = yield* move.pipe(Effect.result)
      yield* Deferred.succeed(release, undefined)
      yield* Fiber.join(owner)
      expect(busy).toMatchObject({ _tag: "Failure", failure: { _tag: "Session.BusyError", sessionID } })
      expect((yield* SessionStore.Service.use((store) => store.get(sessionID)))?.location.directory).toBe(source)
      expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "tracked.txt"), "utf8"))).toBe("initial\n")
      const events = yield* EventV2.Service
      const projecting = yield* Deferred.make<void>()
      const commit = yield* Deferred.make<void>()
      const notified = yield* Deferred.make<void>()
      yield* events.project(SessionEvent.Moved, (event) => event.data.sessionID === sessionID
        ? Deferred.succeed(projecting, undefined).pipe(Effect.andThen(Deferred.await(commit)))
        : Effect.void)
      const unsubscribe = yield* events.listen((event) =>
        Schema.is(SessionEvent.Moved)(event) && event.data.sessionID === sessionID
          ? Deferred.succeed(notified, undefined).pipe(Effect.asVoid)
          : Effect.void)
      yield* Effect.addFinalizer(() => unsubscribe)
      const moving = yield* move.pipe(Effect.forkChild)
      yield* Deferred.await(projecting)
      const cancelling = yield* Fiber.interrupt(moving).pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.succeed(commit, undefined)
      yield* Fiber.join(cancelling)
      yield* Deferred.await(notified)

      expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "tracked.txt"), "utf8"))).toBe("changed\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "untracked.txt"), "utf8"))).toBe("new\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(source, "tracked.txt"), "utf8"))).toBe("changed\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(source, "untracked.txt"), "utf8"))).toBe("new\n")
      expect(
        yield* db
          .select({ directory: SessionTable.directory, path: SessionTable.path })
          .from(SessionTable)
          .where(eq(SessionTable.id, sessionID))
          .get(),
      ).toEqual({ directory: moved, path: "" })
    }),
    process.platform === "win32" ? 30_000 : 5_000,
  )

  it.live("moves within a checkout without transferring existing changes", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const root = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      yield* Effect.promise(() => initRepo(root.path))
      const source = abs(yield* Effect.promise(() => fs.realpath(root.path)))
      const destination = abs(path.join(source, "packages"))
      yield* Effect.promise(() => fs.mkdir(destination))
      yield* Effect.promise(() => fs.writeFile(path.join(source, "tracked.txt"), "changed\n"))
      yield* Effect.promise(() => fs.writeFile(path.join(source, "untracked.txt"), "new\n"))

      const projectID = (yield* Project.Service.use((service) => service.resolve(source))).id
      const sessionID = SessionV2.ID.make("ses_move_nested")
      const { db } = yield* Database.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: projectID, worktree: source, sandboxes: [], time_created: 1, time_updated: 1 })
        .run()
        .pipe(Effect.orDie)
      yield* db
        .insert(SessionTable)
        .values({
          id: sessionID,
          project_id: projectID,
          slug: "move-nested",
          directory: source,
          title: "move nested",
          version: "test",
          time_created: 1,
          time_updated: 1,
        })
        .run()
        .pipe(Effect.orDie)

      yield* MoveSession.Service.use((service) =>
        service.moveSession({ sessionID, destination: { directory: destination }, moveChanges: true }),
      )

      expect(yield* Effect.promise(() => fs.readFile(path.join(source, "tracked.txt"), "utf8"))).toBe("changed\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(source, "untracked.txt"), "utf8"))).toBe("new\n")
      expect(
        yield* db
          .select({ directory: SessionTable.directory, path: SessionTable.path })
          .from(SessionTable)
          .where(eq(SessionTable.id, sessionID))
          .get(),
      ).toEqual({ directory: destination, path: "packages" })
    }),
    process.platform === "win32" ? 30_000 : 5_000,
  )

  it.live("copies nested session changes and retains source and unrelated files", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const root = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      yield* Effect.promise(() => initRepo(root.path))
      const source = abs(yield* Effect.promise(() => fs.realpath(root.path)))
      const sourceDirectory = abs(path.join(source, "packages"))
      yield* Effect.promise(() => fs.mkdir(sourceDirectory))
      yield* Effect.promise(() => fs.writeFile(path.join(sourceDirectory, "tracked.txt"), "initial\n"))
      yield* Effect.promise(() => fs.writeFile(path.join(sourceDirectory, "staged.txt"), "initial\n"))
      yield* Effect.promise(() => $`git add packages/tracked.txt packages/staged.txt`.cwd(source).quiet())
      yield* Effect.promise(() => $`git commit -m packages`.cwd(source).quiet())
      const destination = abs(`${root.path}-move-nested-destination`)
      yield* Effect.addFinalizer(() =>
        Effect.promise(() => fs.rm(destination, { recursive: true, force: true })).pipe(Effect.ignore),
      )
      yield* Effect.promise(() => $`git worktree add --detach ${destination} HEAD`.cwd(source).quiet())
      const moved = abs(path.join(yield* Effect.promise(() => fs.realpath(destination)), "packages"))
      yield* Effect.promise(() => fs.writeFile(path.join(sourceDirectory, "tracked.txt"), "changed\n"))
      yield* Effect.promise(() => fs.writeFile(path.join(sourceDirectory, "staged.txt"), "staged\n"))
      yield* Effect.promise(() => $`git add packages/staged.txt`.cwd(source).quiet())
      yield* Effect.promise(() => fs.writeFile(path.join(sourceDirectory, "untracked.txt"), "new\n"))
      yield* Effect.promise(() => fs.writeFile(path.join(source, "tracked.txt"), "unrelated\n"))
      yield* Effect.promise(() => fs.writeFile(path.join(source, "untracked.txt"), "unrelated\n"))

      const projectID = (yield* Project.Service.use((service) => service.resolve(source))).id
      const sessionID = SessionV2.ID.make("ses_move_nested_checkout")
      const { db } = yield* Database.Service
      yield* db
        .insert(ProjectTable)
        .values({ id: projectID, worktree: source, sandboxes: [], time_created: 1, time_updated: 1 })
        .run()
        .pipe(Effect.orDie)
      yield* db
        .insert(SessionTable)
        .values({
          id: sessionID,
          project_id: projectID,
          slug: "move-nested-checkout",
          directory: sourceDirectory,
          title: "move nested checkout",
          version: "test",
          time_created: 1,
          time_updated: 1,
        })
        .run()
        .pipe(Effect.orDie)

      yield* MoveSession.Service.use((service) =>
        service.moveSession({ sessionID, destination: { directory: moved }, moveChanges: true }),
      )

      expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "tracked.txt"), "utf8"))).toBe("changed\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "staged.txt"), "utf8"))).toBe("staged\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "untracked.txt"), "utf8"))).toBe("new\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(sourceDirectory, "tracked.txt"), "utf8"))).toBe(
        "changed\n",
      )
      expect(yield* Effect.promise(() => fs.readFile(path.join(sourceDirectory, "untracked.txt"), "utf8"))).toBe("new\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(sourceDirectory, "staged.txt"), "utf8"))).toBe(
        "staged\n",
      )
      expect(yield* Effect.promise(() => $`git status --porcelain -- packages/staged.txt`.cwd(source).text())).toBe(
        "M  packages/staged.txt\n",
      )
      expect(yield* Effect.promise(() => fs.readFile(path.join(source, "tracked.txt"), "utf8"))).toBe("unrelated\n")
      expect(yield* Effect.promise(() => fs.readFile(path.join(source, "untracked.txt"), "utf8"))).toBe("unrelated\n")
    }),
    process.platform === "win32" ? 30_000 : 5_000,
  )

  it.live("reports the real writer failure before READY when its descriptor source is missing", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const source = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      const control = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      const error = yield* MoveSessionWriter.start(source.path, control.path).pipe(Effect.flip)
      expect(error).toBeInstanceOf(AppProcess.AppProcessError)
      expect(error.exitCode).toBeDefined()
      expect(error.exitCode).not.toBe(0)
      expect(error.stderr).toContain("ENOENT")
      expect(error.stderr).toContain("open-fd.txt")
    }),
  )

  it.live("retains every independent writer byte acknowledged before Session Moved commits, including an already-open descriptor", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const root = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      const control = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      yield* Effect.promise(() => initRepo(root.path))
      const source = abs(yield* Effect.promise(() => fs.realpath(root.path)))
      yield* Effect.promise(async () => {
        await fs.writeFile(path.join(source, "renamed.txt"), "initial rename\n")
        await fs.writeFile(path.join(source, "open-fd.txt"), "initial descriptor\n")
        await fs.writeFile(path.join(source, "stat-only.txt"), "unchanged content\n")
        await $`git add renamed.txt open-fd.txt stat-only.txt`.cwd(source).quiet()
        await $`git commit -m writer-baseline`.cwd(source).quiet()
      })
      const destination = abs(`${root.path}-move-writer-destination`)
      yield* Effect.addFinalizer(() =>
        Effect.promise(() => fs.rm(destination, { recursive: true, force: true })).pipe(Effect.ignore),
      )
      yield* Effect.promise(() => $`git worktree add --detach ${destination} HEAD`.cwd(source).quiet())
      const moved = abs(yield* Effect.promise(() => fs.realpath(destination)))
      const captured = {
        "tracked.txt": "captured tracked\n",
        "untracked.txt": "captured untracked\n",
        "renamed.txt": "captured rename\n",
        "open-fd.txt": "captured descriptor\n",
      }
      yield* Effect.promise(() => Promise.all(Object.entries(captured).map(([name, value]) =>
        fs.writeFile(path.join(source, name), value))))
      yield* Effect.promise(() => $`git add renamed.txt`.cwd(source).quiet())
      const indexBefore = yield* Effect.promise(() => $`git diff --cached --binary`.cwd(source).text())
      const projectID = (yield* Project.Service.use((service) => service.resolve(source))).id
      const sessionID = SessionV2.ID.make("ses_move_independent_writer")
      const database = yield* Database.Service
      yield* database.db.insert(ProjectTable)
        .values({ id: projectID, worktree: source, sandboxes: [], time_created: 1, time_updated: 1 })
        .run().pipe(Effect.orDie)
      yield* database.db.insert(SessionTable).values({
        id: sessionID, project_id: projectID, slug: "move-writer", directory: source,
        title: "move writer", version: "test", time_created: 1, time_updated: 1,
      }).run().pipe(Effect.orDie)

      // Only stat information changes. Plain git diff can silently refresh it on disk.
      yield* Effect.promise(() => fs.utimes(path.join(source, "stat-only.txt"), 1, 1))
      const sourceIndex = path.join(source, ".git", "index")
      const indexBytes = yield* Effect.promise(() => fs.readFile(sourceIndex))
      const writer = yield* MoveSessionWriter.start(source, control.path)
      expect(writer.ready.descriptorOpen).toBe(true)
      expect(writer.ready.pid).not.toBe(process.pid)
      const observed = { projections: 0, acknowledged: false }
      const lifetime = { active: true }
      yield* Effect.addFinalizer(() => Effect.sync(() => { lifetime.active = false }))
      const events = yield* EventV2.Service
      yield* events.project(SessionEvent.Moved, (event, origin) => {
        if (!lifetime.active || origin.replay || event.data.sessionID !== sessionID) return Effect.void
        return Effect.gen(function* () {
          observed.projections++
          // Durable projectors are joined before commit returns, so the old post-publish cleanup must follow this ACK.
          const result = yield* writer.release
          expect(result.ack.pid).toBe(writer.ready.pid)
          expect(result.ack.writes).toBe(5)
          expect(result.ack.descriptorClosed).toBe(true)
          expect(result.exitCode).toBe(0)
          observed.acknowledged = true
        }).pipe(Effect.orDie)
      })
      const move = yield* MoveSession.Service
      yield* move.moveSession({ sessionID, destination: { directory: moved }, moveChanges: true })

      expect(observed).toEqual({ projections: 1, acknowledged: true })
      expect(yield* Effect.promise(() => fs.readFile(sourceIndex))).toEqual(indexBytes)
      const retained = yield* Effect.promise(() => Promise.all(Object.keys(MoveSessionWriter.contents).map(async (name) =>
        [name, await Bun.file(path.join(source, name)).exists() ? await Bun.file(path.join(source, name)).text() : null] as const)))
      expect(Object.fromEntries(retained)).toEqual(MoveSessionWriter.contents)
      yield* Effect.forEach(Object.entries(captured), ([name, value]) => Effect.gen(function* () {
        expect(yield* Effect.promise(() => fs.readFile(path.join(moved, name), "utf8"))).toBe(value)
      }))
      expect(yield* Effect.promise(() => Bun.file(path.join(moved, "late.txt")).exists())).toBe(false)
      expect(yield* Effect.promise(() => $`git diff --cached --binary`.cwd(source).text())).toBe(indexBefore)
      expect(yield* database.db.select({ directory: SessionTable.directory, path: SessionTable.path })
        .from(SessionTable).where(eq(SessionTable.id, sessionID)).get()).toEqual({ directory: moved, path: "" })
    }),
    60_000,
  )

  for (const moveChanges of [undefined, false]) {
    it.live(`moves only the Session and retains source changes when moveChanges is ${moveChanges}`, () =>
      Effect.gen(function* () {
        expectSpawn(import.meta.path)
        const root = yield* Effect.acquireRelease(
          Effect.promise(() => tmpdir()),
          (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
        )
        yield* Effect.promise(() => initRepo(root.path))
        const source = abs(yield* Effect.promise(() => fs.realpath(root.path)))
        const destination = abs(`${root.path}-move-without-changes`)
        yield* Effect.addFinalizer(() =>
          Effect.promise(() => fs.rm(destination, { recursive: true, force: true })).pipe(Effect.ignore),
        )
        yield* Effect.promise(() => $`git worktree add --detach ${destination} HEAD`.cwd(source).quiet())
        const moved = abs(yield* Effect.promise(() => fs.realpath(destination)))
        yield* Effect.promise(() => fs.writeFile(path.join(source, "tracked.txt"), "changed\n"))
        yield* Effect.promise(() => fs.writeFile(path.join(source, "untracked.txt"), "new\n"))
        const projectID = (yield* Project.Service.use((service) => service.resolve(source))).id
        const sessionID = SessionV2.ID.make(`ses_move_without_changes_${moveChanges}`)
        const database = yield* Database.Service
        yield* database.db.insert(ProjectTable)
          .values({ id: projectID, worktree: source, sandboxes: [], time_created: 1, time_updated: 1 })
          .run().pipe(Effect.orDie)
        yield* database.db.insert(SessionTable).values({
          id: sessionID, project_id: projectID, slug: "move-without-changes", directory: source,
          title: "move without changes", version: "test", time_created: 1, time_updated: 1,
        }).run().pipe(Effect.orDie)
        const move = yield* MoveSession.Service
        yield* move.moveSession({ sessionID, destination: { directory: moved }, moveChanges })

        expect(yield* Effect.promise(() => fs.readFile(path.join(source, "tracked.txt"), "utf8"))).toBe("changed\n")
        expect(yield* Effect.promise(() => fs.readFile(path.join(source, "untracked.txt"), "utf8"))).toBe("new\n")
        expect(yield* Effect.promise(() => fs.readFile(path.join(moved, "tracked.txt"), "utf8"))).toBe("initial\n")
        expect(yield* Effect.promise(() => Bun.file(path.join(moved, "untracked.txt")).exists())).toBe(false)
        expect(yield* database.db.select({ directory: SessionTable.directory, path: SessionTable.path })
          .from(SessionTable).where(eq(SessionTable.id, sessionID)).get()).toEqual({ directory: moved, path: "" })
      }),
      process.platform === "win32" ? 30_000 : 5_000,
    )
  }

})
