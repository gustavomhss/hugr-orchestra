import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261128223845_activity_empty_ledger",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`activity_empty_batch\` (
          \`reservation_id\` text PRIMARY KEY,
          \`preview_id\` text NOT NULL UNIQUE,
          \`reserved_at\` integer NOT NULL,
          \`phase\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_empty_member\` (
          \`reservation_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`apply_id\` text NOT NULL,
          \`approval_id\` text NOT NULL,
          \`source\` text NOT NULL,
          \`destination\` text NOT NULL,
          \`identity\` text NOT NULL,
          CONSTRAINT \`fk_activity_empty_member_reservation_id_activity_empty_batch_reservation_id_fk\` FOREIGN KEY (\`reservation_id\`) REFERENCES \`activity_empty_batch\`(\`reservation_id\`)
        );
      `)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_empty_member_reservation_target_idx\` ON \`activity_empty_member\` (\`reservation_id\`,\`target_id\`);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
