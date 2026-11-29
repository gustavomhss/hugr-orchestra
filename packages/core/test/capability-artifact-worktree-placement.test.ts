import { expect, test } from "bun:test"
import path from "node:path"
import { Agent } from "@orchestra/schema/agent"
import { Capability } from "@orchestra/schema/capability"
import { Project } from "@orchestra/schema/project"
import { AbsolutePath } from "@orchestra/schema/schema"
import { SessionID } from "@orchestra/schema/session-id"
import { SessionMessage } from "@orchestra/schema/session-message"
import { eq } from "drizzle-orm"
import { Effect } from "effect"
import { ArtifactWorktreePlacement } from "../src/capability/artifact/worktree-placement"
import { ArtifactWorktreePlacementTable } from "../src/capability/artifact/worktree-placement.sql"
import { CapabilityArtifactTable } from "../src/capability/sql"
import { Database } from "../src/database/database"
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
