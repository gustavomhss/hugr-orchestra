export * as ArtifactWorktreeProvision from "./worktree-provision"

import { eq, or } from "drizzle-orm"
import { Effect } from "effect"
import path from "node:path"
import type { Database } from "../../database/database"
import { ProjectSchema } from "../../project/schema"
import { ProjectDirectoryTable, ProjectTable } from "../../project/sql"
import { AbsolutePath } from "../../schema"
import type { WorktreeProvider } from "./worktree-provider"
import { ArtifactWorktreeOptInTable } from "./worktree-placement.sql"

type Registration = Awaited<ReturnType<NonNullable<WorktreeProvider["registrations"]>>>[number]

/** Only call with registrations authenticated by the private custody bootstrap. */
export function install(database: Database.Interface, registrations: readonly Registration[]) {
  return database.db.transaction((tx) => Effect.gen(function* () {
    if (registrations.length > 8) return yield* Effect.die("Invalid artifact registrations")
    for (const item of registrations) {
      if (!item.projectID || item.projectID === ProjectSchema.ID.global || item.projectID.length > 128 ||
        !path.isAbsolute(item.directory) || path.resolve(item.directory) !== item.directory ||
        !path.isAbsolute(item.repository) || path.resolve(item.repository) !== item.repository ||
        item.directory === item.repository || !/^[A-Za-z0-9_-]{1,160}$/.test(item.registrationID))
        return yield* Effect.die("Invalid artifact registration")
      const projectID = ProjectSchema.ID.make(item.projectID)
      const directory = AbsolutePath.make(item.directory)
      const repository = AbsolutePath.make(item.repository)
      const project = yield* tx.select().from(ProjectTable).where(eq(ProjectTable.id, projectID)).get()
      if (project && (project.worktree !== repository || project.vcs !== "git"))
        return yield* Effect.die("Artifact project registration collision")
      const existing = yield* tx.select().from(ProjectDirectoryTable).where(or(
        eq(ProjectDirectoryTable.registration_id, item.registrationID), eq(ProjectDirectoryTable.directory, directory))).all()
      if (existing.some((row) => row.project_id !== projectID || row.directory !== directory ||
        row.registration_id !== item.registrationID || row.strategy !== "git_worktree"))
        return yield* Effect.die("Artifact worktree registration collision")
      if (!project) yield* tx.insert(ProjectTable).values({ id: projectID, worktree: repository, vcs: "git", sandboxes: [] }).run()
      if (!existing.length) yield* tx.insert(ProjectDirectoryTable).values({ project_id: projectID, directory,
        registration_id: item.registrationID, strategy: "git_worktree", type: "git_worktree" }).run()
      // A manifest entry is the administrator's explicit opt-in, including before the first publication.
      yield* tx.insert(ArtifactWorktreeOptInTable).values({ registration_id: item.registrationID }).onConflictDoNothing().run()
    }
  }), { behavior: "immediate" })
}
