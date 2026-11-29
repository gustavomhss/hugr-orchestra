import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"

// No foreign key to project_directory: removal must leave a tombstone, never turn a placed revision global.
export const ArtifactWorktreeOptInTable = sqliteTable("artifact_worktree_opt_in", {
  registration_id: text().primaryKey(),
})

export const ArtifactWorktreePlacementTable = sqliteTable("artifact_worktree_placement", {
  artifact_id: text().notNull(),
  revision: integer().notNull(),
  registration_id: text().notNull(),
  project_id: text().notNull(),
  directory: text().notNull(),
  hash: text().notNull(),
  generation: integer().notNull(),
}, (table) => [primaryKey({ columns: [table.artifact_id, table.revision] })])
