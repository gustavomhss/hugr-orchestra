import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261129011534_artifact_revision_placement",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`ALTER TABLE \`capability_artifact\` ADD \`placement\` text DEFAULT 'global' NOT NULL;`)
    })
  },
} satisfies DatabaseMigration.Migration
