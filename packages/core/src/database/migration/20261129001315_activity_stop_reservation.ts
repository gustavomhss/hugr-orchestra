import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261129001315_activity_stop_reservation",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`activity_stop_reservation\` (
          \`reservation_id\` text PRIMARY KEY,
          \`owner_id\` text NOT NULL,
          \`instance_id\` text NOT NULL,
          \`human_id\` text NOT NULL,
          \`phase\` text NOT NULL
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_stop_reservation_target\` (
          \`reservation_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`tree_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`members\` text NOT NULL,
          CONSTRAINT \`fk_activity_stop_reservation_target_reservation_id_activity_stop_reservation_reservation_id_fk\` FOREIGN KEY (\`reservation_id\`) REFERENCES \`activity_stop_reservation\`(\`reservation_id\`)
        );
      `)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_stop_reservation_target_idx\` ON \`activity_stop_reservation_target\` (\`reservation_id\`,\`target_id\`);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
