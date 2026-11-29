export * as ArtifactWorktreePlacement from "./worktree-placement"

import { and, eq } from "drizzle-orm"
import { Effect } from "effect"
import type { Capability } from "@orchestra/schema/capability"
import type { Database } from "../../database/database"
import { ProjectDirectoryTable, ProjectTable } from "../../project/sql"
import { CapabilityArtifactTable } from "../sql"
import { ArtifactWorktreeOptInTable, ArtifactWorktreePlacementTable } from "./worktree-placement.sql"

type Transaction = Parameters<Parameters<Database.Interface["db"]["transaction"]>[0]>[0]
type Ref = Capability.ArtifactRef

// Internal operator boundary only. A caller must authenticate the human before calling optIn.
// This metadata does not authorize filesystem access or enable Move.
export function make(database: Database.Interface) {
  const registration = (tx: Pick<Transaction, "select">, id: string) => tx.select({
    registrationID: ProjectDirectoryTable.registration_id,
    projectID: ProjectDirectoryTable.project_id,
    directory: ProjectDirectoryTable.directory,
    root: ProjectTable.worktree,
  }).from(ProjectDirectoryTable).innerJoin(ProjectTable, eq(ProjectDirectoryTable.project_id, ProjectTable.id))
    .where(and(eq(ProjectDirectoryTable.registration_id, id), eq(ProjectDirectoryTable.strategy, "git_worktree"),
      eq(ProjectTable.vcs, "git"))).get()

  return {
    optIn(id: string) {
      return database.db.transaction((tx) => Effect.gen(function* () {
        const worktree = yield* registration(tx, id)
        if (!worktree || worktree.directory === worktree.root) return false
        yield* tx.insert(ArtifactWorktreeOptInTable).values({ registration_id: id }).onConflictDoNothing().run()
        return true
      }), { behavior: "immediate" })
    },
    bind(tx: Transaction, ref: Ref, id: string) {
      return Effect.gen(function* () {
        const worktree = yield* registration(tx, id)
        const enabled = yield* tx.select().from(ArtifactWorktreeOptInTable)
          .where(eq(ArtifactWorktreeOptInTable.registration_id, id)).get()
        const artifact = yield* tx.select().from(CapabilityArtifactTable).where(and(
          eq(CapabilityArtifactTable.id, ref.id), eq(CapabilityArtifactTable.revision, ref.revision),
        )).get()
        if (!worktree || !enabled || worktree.directory === worktree.root || !artifact ||
          !/^[a-f0-9]{64}$/.test(artifact.hash) || !["document", "sheet"].includes(artifact.kind) || artifact.owner.projectID !== worktree.projectID ||
          artifact.owner.location.directory !== worktree.directory || artifact.owner.location.workspaceID !== undefined) return false
        const created = yield* tx.insert(ArtifactWorktreePlacementTable).values({
          artifact_id: ref.id, revision: ref.revision, registration_id: id, project_id: worktree.projectID,
          directory: worktree.directory, hash: artifact.hash, generation: 1,
        }).onConflictDoNothing().returning({ id: ArtifactWorktreePlacementTable.artifact_id }).get()
        return !!created
      })
    },
    resolve(ref: Ref) {
      return database.db.transaction((tx) => Effect.gen(function* () {
        const placed = yield* tx.select().from(ArtifactWorktreePlacementTable).where(and(
          eq(ArtifactWorktreePlacementTable.artifact_id, ref.id), eq(ArtifactWorktreePlacementTable.revision, ref.revision),
        )).get()
        if (!placed) return { state: "global" as const }
        const worktree = yield* registration(tx, placed.registration_id)
        const artifact = yield* tx.select().from(CapabilityArtifactTable).where(and(
          eq(CapabilityArtifactTable.id, ref.id), eq(CapabilityArtifactTable.revision, ref.revision),
        )).get()
        if (!worktree || worktree.root === worktree.directory || worktree.projectID !== placed.project_id ||
          worktree.directory !== placed.directory || !artifact || artifact.hash !== placed.hash ||
          artifact.owner.projectID !== placed.project_id || artifact.owner.location.directory !== placed.directory ||
          artifact.owner.location.workspaceID !== undefined || !["document", "sheet"].includes(artifact.kind) || placed.generation !== 1)
          return { state: "unavailable" as const }
        return { state: "worktree" as const, registrationID: placed.registration_id,
          projectID: placed.project_id, directory: placed.directory, hash: placed.hash, generation: placed.generation }
      }), { behavior: "immediate" })
    },
  }
}
