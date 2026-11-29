import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261129000001_artifact_worktree_placement",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`CREATE TABLE artifact_worktree_opt_in (registration_id text PRIMARY KEY NOT NULL)`)
      yield* tx.run(`CREATE TABLE artifact_worktree_placement (
        artifact_id text NOT NULL, revision integer NOT NULL, registration_id text NOT NULL,
        project_id text NOT NULL, directory text NOT NULL, hash text NOT NULL, generation integer NOT NULL,
        PRIMARY KEY (artifact_id, revision)
      )`)
    })
  },
} satisfies DatabaseMigration.Migration
