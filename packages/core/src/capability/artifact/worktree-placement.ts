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
// This metadata does not authorize filesystem access or enable Move. The eventual native publisher
// must call bind in its publication transaction only with a verified native publication receipt;
// this inactive seam does not validate such a receipt and must not be called on existing revisions.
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
    optIn(id: string, expected?: { projectID: string; directory: string }) {
      return database.db.transaction((tx) => Effect.gen(function* () {
        const worktree = yield* registration(tx, id)
        if (!worktree || worktree.directory === worktree.root || (expected &&
          (worktree.projectID !== expected.projectID || worktree.directory !== expected.directory))) return false
        yield* tx.insert(ArtifactWorktreeOptInTable).values({ registration_id: id }).onConflictDoNothing().run()
        return true
      }), { behavior: "immediate" })
    },
    candidate(tx: Transaction, owner: Capability.Owner) {
      return Effect.gen(function* () {
        if (owner.location.workspaceID !== undefined) return undefined
        const row = yield* tx.select({ id: ProjectDirectoryTable.registration_id }).from(ProjectDirectoryTable)
          .innerJoin(ProjectTable, eq(ProjectDirectoryTable.project_id, ProjectTable.id))
          .where(and(eq(ProjectDirectoryTable.project_id, owner.projectID), eq(ProjectDirectoryTable.directory, owner.location.directory),
            eq(ProjectDirectoryTable.strategy, "git_worktree"), eq(ProjectTable.vcs, "git"))).get()
        if (!row?.id) return undefined
        const worktree = yield* registration(tx, row.id)
        return worktree && worktree.directory !== worktree.root ? row.id : undefined
      })
    },
    admit(tx: Transaction, id: string, owner: Capability.Owner) {
      return Effect.gen(function* () {
        const worktree = yield* registration(tx, id)
        if (!worktree || worktree.directory === worktree.root || worktree.projectID !== owner.projectID ||
          worktree.directory !== owner.location.directory || owner.location.workspaceID !== undefined) return false
        yield* tx.insert(ArtifactWorktreeOptInTable).values({ registration_id: id }).onConflictDoNothing().run()
        return true
      })
    },
    selected(tx: Transaction, owner: Capability.Owner) {
      return Effect.gen(function* () {
        if (owner.location.workspaceID !== undefined) return undefined
        const row = yield* tx.select({ id: ProjectDirectoryTable.registration_id }).from(ProjectDirectoryTable)
          .innerJoin(ArtifactWorktreeOptInTable, eq(ArtifactWorktreeOptInTable.registration_id, ProjectDirectoryTable.registration_id))
          .where(and(eq(ProjectDirectoryTable.project_id, owner.projectID),
            eq(ProjectDirectoryTable.directory, owner.location.directory))).get()
        return row?.id
      })
    },
    valid(tx: Transaction, id: string, owner: Capability.Owner) {
      return Effect.gen(function* () {
        const worktree = yield* registration(tx, id)
        const enabled = yield* tx.select().from(ArtifactWorktreeOptInTable)
          .where(eq(ArtifactWorktreeOptInTable.registration_id, id)).get()
        return !!enabled && !!worktree && worktree.directory !== worktree.root &&
          worktree.projectID === owner.projectID && worktree.directory === owner.location.directory &&
          owner.location.workspaceID === undefined
      })
    },
    bind(tx: Transaction, ref: Ref, id: string) {
      return Effect.gen(function* () {
        const worktree = yield* registration(tx, id)
        const enabled = yield* tx.select().from(ArtifactWorktreeOptInTable)
          .where(eq(ArtifactWorktreeOptInTable.registration_id, id)).get()
        const artifact = yield* tx.select().from(CapabilityArtifactTable).where(and(
          eq(CapabilityArtifactTable.id, ref.id), eq(CapabilityArtifactTable.revision, ref.revision),
        )).get()
        if (!worktree || !enabled || worktree.directory === worktree.root || !artifact || artifact.placement !== "worktree" ||
          !/^[a-f0-9]{64}$/.test(artifact.hash) || !nativeDocument(artifact) || artifact.owner.projectID !== worktree.projectID ||
          artifact.owner.location.directory !== worktree.directory || artifact.owner.location.workspaceID !== undefined) return false
        const created = yield* tx.insert(ArtifactWorktreePlacementTable).values({
          artifact_id: ref.id, revision: ref.revision, registration_id: id, project_id: worktree.projectID,
          directory: worktree.directory, hash: artifact.hash, generation: 1,
        }).onConflictDoNothing().returning({ id: ArtifactWorktreePlacementTable.artifact_id }).get()
        return !!created
      })
    },
    resolve(ref: Ref, transaction?: Transaction) {
      const lookup = (tx: Transaction) => Effect.gen(function* () {
        const placed = yield* tx.select().from(ArtifactWorktreePlacementTable).where(and(
          eq(ArtifactWorktreePlacementTable.artifact_id, ref.id), eq(ArtifactWorktreePlacementTable.revision, ref.revision),
        )).get()
        const artifact = yield* tx.select().from(CapabilityArtifactTable).where(and(
          eq(CapabilityArtifactTable.id, ref.id), eq(CapabilityArtifactTable.revision, ref.revision),
        )).get()
        if (!artifact) return { state: "unavailable" as const }
        if (artifact.placement === "global" && !placed) return { state: "global" as const }
        if (artifact.placement !== "worktree" || !placed) return { state: "unavailable" as const }
        const worktree = yield* registration(tx, placed.registration_id)
        if (!worktree || worktree.root === worktree.directory || worktree.projectID !== placed.project_id ||
          worktree.directory !== placed.directory || !artifact || artifact.hash !== placed.hash ||
          artifact.owner.projectID !== placed.project_id || artifact.owner.location.directory !== placed.directory ||
          artifact.owner.location.workspaceID !== undefined || !nativeDocument(artifact) || placed.generation !== 1)
          return { state: "unavailable" as const }
        return { state: "worktree" as const, registrationID: placed.registration_id,
          projectID: placed.project_id, directory: placed.directory, hash: placed.hash, generation: placed.generation }
      })
      return transaction ? lookup(transaction) : database.db.transaction(lookup, { behavior: "immediate" })
    },
  }
}

function nativeDocument(artifact: { kind: string; mime: string }) {
  if (artifact.kind === "document") return artifact.mime === "application/pdf"
  return artifact.kind === "sheet" && ["text/csv", "text/csv; charset=utf-8",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(artifact.mime)
}
