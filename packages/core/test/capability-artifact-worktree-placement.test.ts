import { expect, test } from "bun:test"
import path from "node:path"
import { Agent } from "@orchestra/schema/agent"
import { Capability } from "@orchestra/schema/capability"
import { Project } from "@orchestra/schema/project"
import { AbsolutePath } from "@orchestra/schema/schema"
import { SessionID } from "@orchestra/schema/session-id"
import { WorkspaceID } from "@orchestra/schema/workspace-id"
import { SessionMessage } from "@orchestra/schema/session-message"
import { eq, sql } from "drizzle-orm"
import { Effect } from "effect"
import { ArtifactWorktreePlacement } from "../src/capability/artifact/worktree-placement"
import { ArtifactWorktreeProvision } from "../src/capability/artifact/worktree-provision"
import { ArtifactWorktreePlacementTable } from "../src/capability/artifact/worktree-placement.sql"
import { CapabilityArtifactTable } from "../src/capability/sql"
import { Database } from "../src/database/database"
import { DatabaseMigration } from "../src/database/migration"
import revisionPlacementMigration from "../src/database/migration/20261129011534_artifact_revision_placement"
import { ProjectDirectoryTable, ProjectTable } from "../src/project/sql"
import { tmpdir } from "./fixture/tmpdir"

test("worktree revision binding persists and never falls back when the registration is replaced", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "placement.sqlite")
  const projectID = Project.ID.global
  const worktree = AbsolutePath.make(path.join(directory.path, "worktree"))
  const ref = Capability.ArtifactRef.make({ id: Capability.ArtifactID.create(), revision: 0 })
  const sessionID = SessionID.create()
  const agentID = Agent.ID.make("actor")
  const run = <A, E>(effect: Effect.Effect<A, E, Database.Service>) =>
    Effect.runPromise(effect.pipe(Effect.provide(Database.layerFromPath(filename))))

  await run(Effect.gen(function* () {
    const database = yield* Database.Service
    const placement = ArtifactWorktreePlacement.make(database)
    expect(yield* placement.optIn("missing")).toBe(false)
    yield* database.db.insert(ProjectTable).values({ id: projectID, vcs: "git", worktree: AbsolutePath.make(directory.path), sandboxes: [] }).run()
    yield* database.db.insert(ProjectDirectoryTable).values({ project_id: projectID, directory: worktree,
      registration_id: "registration-a", strategy: "git_worktree" }).run()
    yield* database.db.insert(CapabilityArtifactTable).values({ ...ref, kind: "document", mime: "application/pdf", hash: "a".repeat(64), bytes: 1,
      verification: "verified", metadata: {}, owner: { projectID, location: { directory: worktree }, sessionID, agentID },
      producer: { sessionID, agentID, assistantMessageID: SessionMessage.ID.create(), callID: "call" } }).run()
    expect(yield* placement.resolve(ref)).toEqual({ state: "global" })
    expect(yield* database.db.transaction((tx) => placement.bind(tx, ref, "registration-a"))).toBe(false)
    expect(yield* placement.optIn("registration-a")).toBe(true)
    yield* database.db.update(CapabilityArtifactTable).set({ placement: "worktree" }).where(eq(CapabilityArtifactTable.id, ref.id)).run()
    expect(yield* placement.resolve(ref)).toEqual({ state: "unavailable" })
    yield* database.db.update(CapabilityArtifactTable).set({ mime: "text/plain" }).where(eq(CapabilityArtifactTable.id, ref.id)).run()
    expect(yield* database.db.transaction((tx) => placement.bind(tx, ref, "registration-a"))).toBe(false)
    yield* database.db.update(CapabilityArtifactTable).set({ mime: "application/pdf" }).where(eq(CapabilityArtifactTable.id, ref.id)).run()
    expect(yield* database.db.transaction((tx) => placement.bind(tx, ref, "registration-a"))).toBe(true)
    expect((yield* placement.resolve(ref)).state).toBe("worktree")
    yield* database.db.update(CapabilityArtifactTable).set({ mime: "text/plain" }).where(eq(CapabilityArtifactTable.id, ref.id)).run()
    expect(yield* placement.resolve(ref)).toEqual({ state: "unavailable" })
    yield* database.db.update(CapabilityArtifactTable).set({ mime: "application/pdf" }).where(eq(CapabilityArtifactTable.id, ref.id)).run()
  }))
  await run(Effect.gen(function* () {
    const database = yield* Database.Service
    const placement = ArtifactWorktreePlacement.make(database)
    expect((yield* placement.resolve(ref)).state).toBe("worktree")
    yield* database.db.update(ProjectDirectoryTable).set({ registration_id: "registration-b" })
      .where(eq(ProjectDirectoryTable.registration_id, "registration-a")).run()
    expect(yield* placement.resolve(ref)).toEqual({ state: "unavailable" })
  }))
})


test("legacy global revisions survive the placement migration", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "legacy.sqlite")
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const ref = Capability.ArtifactRef.make({ id: Capability.ArtifactID.create(), revision: 0 })
    const sessionID = SessionID.create()
    const agentID = Agent.ID.make("actor")
    yield* database.db.insert(CapabilityArtifactTable).values({ ...ref, kind: "document", mime: "application/pdf", hash: "a".repeat(64), bytes: 1,
      verification: "verified", metadata: {}, owner: { projectID: Project.ID.global, location: { directory: AbsolutePath.make("/legacy") }, sessionID, agentID },
      producer: { sessionID, agentID, assistantMessageID: SessionMessage.ID.create(), callID: "legacy" } }).run()
    yield* database.db.run(sql`ALTER TABLE capability_artifact DROP COLUMN placement`)
    yield* database.db.run(sql`DELETE FROM migration WHERE id = ${revisionPlacementMigration.id}`)
    yield* DatabaseMigration.applyOnly(database.db, [revisionPlacementMigration])
    const row = yield* database.db.select().from(CapabilityArtifactTable).where(eq(CapabilityArtifactTable.id, ref.id)).get()
    expect(row?.placement).toBe("global")
    expect(row?.hash).toBe("a".repeat(64))
    expect(yield* ArtifactWorktreePlacement.make(database).resolve(ref)).toEqual({ state: "global" })
  }).pipe(Effect.provide(Database.layerFromPath(filename))))
})

test("protected destination keeps the global session owner and requires the exact registered path", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const placement = ArtifactWorktreePlacement.make(database)
    const projectID = Project.ID.make("protected-project")
    const worktree = AbsolutePath.make(path.join(directory.path, "worktree"))
    const owner = { projectID: Project.ID.global, location: { directory: worktree }, sessionID: SessionID.create(), agentID: Agent.ID.make("actor") }
    yield* database.db.insert(ProjectTable).values({ id: projectID, vcs: "git", worktree: AbsolutePath.make(directory.path), sandboxes: [] }).run()
    yield* database.db.insert(ProjectDirectoryTable).values({ project_id: projectID, directory: worktree,
      registration_id: "protected-registration", strategy: "git_worktree" }).run()
    const candidate = yield* database.db.transaction((tx) => placement.candidate(tx, owner))
    expect(candidate).toEqual({ id: "protected-registration", projectID })
    expect(yield* database.db.transaction((tx) => placement.candidate(tx, { ...owner,
      location: { directory: AbsolutePath.make(path.join(directory.path, "other")) } }))).toBeUndefined()
    expect(yield* database.db.transaction((tx) => placement.candidate(tx, { ...owner,
      projectID: Project.ID.make("foreign-project") }))).toBeUndefined()
    expect(yield* database.db.transaction((tx) => placement.candidate(tx, { ...owner,
      location: { directory: worktree, workspaceID: WorkspaceID.make("wrk_other") } }))).toBeUndefined()
    expect(yield* database.db.transaction((tx) => placement.admit(tx, candidate!.id, owner))).toBe(true)
    const ref = Capability.ArtifactRef.make({ id: Capability.ArtifactID.create(), revision: 0 })
    yield* database.db.insert(CapabilityArtifactTable).values({ ...ref, kind: "sheet", mime: "text/csv", hash: "b".repeat(64), bytes: 1,
      verification: "verified", metadata: {}, owner, placement: "worktree", producer: { sessionID: owner.sessionID,
        agentID: owner.agentID, assistantMessageID: SessionMessage.ID.create(), callID: "call" } }).run()
    expect(yield* database.db.transaction((tx) => placement.bind(tx, ref, candidate!.id))).toBe(true)
    expect(yield* placement.resolve(ref)).toMatchObject({ state: "worktree", registrationID: candidate!.id, projectID, directory: worktree })
    yield* database.db.update(ProjectDirectoryTable).set({ registration_id: "replacement" })
      .where(eq(ProjectDirectoryTable.registration_id, candidate!.id)).run()
    expect(yield* placement.resolve(ref)).toEqual({ state: "unavailable" })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "protected.sqlite")))))
})

test("authenticated provisioning opts in before first publication and rejects collisions", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const placement = ArtifactWorktreePlacement.make(database)
    const target = { registrationID: "protected-registration", projectID: Project.ID.make("protected-project"),
      directory: path.join(directory.path, "worktree"), repository: path.join(directory.path, "repository") }
    const owner = { projectID: Project.ID.global, location: { directory: AbsolutePath.make(target.directory) },
      sessionID: SessionID.create(), agentID: Agent.ID.make("actor") }
    expect(yield* database.db.transaction((tx) => placement.selected(tx, owner))).toBeUndefined()
    yield* ArtifactWorktreeProvision.install(database, [target])
    expect(yield* database.db.transaction((tx) => placement.selected(tx, owner)))
      .toEqual({ id: target.registrationID, projectID: target.projectID })
    const conflict = yield* ArtifactWorktreeProvision.install(database, [{ ...target, registrationID: "other-registration" }]).pipe(Effect.exit)
    expect(conflict._tag).toBe("Failure")
    expect(yield* database.db.transaction((tx) => placement.selected(tx, owner)))
      .toEqual({ id: target.registrationID, projectID: target.projectID })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "provision.sqlite")))))
})
