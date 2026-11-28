import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261128212640_activity_restore",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`activity_restore\` (
          \`preview_id\` text PRIMARY KEY,
          \`apply_id\` text NOT NULL,
          \`approval_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`confirmed_at\` integer NOT NULL,
          \`source\` text NOT NULL,
          \`destination\` text NOT NULL,
          \`identity\` text NOT NULL,
          \`outcome\` text NOT NULL
        );
      `)
    })
  },
} satisfies DatabaseMigration.Migration
