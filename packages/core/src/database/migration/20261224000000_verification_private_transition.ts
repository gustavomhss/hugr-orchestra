import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261224000000_verification_private_transition",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`verification_private_transition\` (
          \`owner_session\` text NOT NULL,
          \`input_id\` text NOT NULL,
          \`ordinal\` integer NOT NULL,
          \`plan_id\` text NOT NULL,
          \`reservation_parent_attempt_id\` text,
          \`previous\` text NOT NULL,
          \`payload\` text NOT NULL,
          \`digest\` text NOT NULL,
          \`mac\` text NOT NULL,
          CONSTRAINT \`verification_private_transition_pk\` PRIMARY KEY(\`owner_session\`, \`input_id\`, \`ordinal\`)
        );
      `)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`verification_private_plan_ordinal_idx\` ON \`verification_private_transition\` (\`plan_id\`,\`ordinal\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`verification_private_parent_attempt_idx\` ON \`verification_private_transition\` (\`reservation_parent_attempt_id\`);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
