import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261128230000_activity_attestation_ledger",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`activity_attestation_ledger\` (
          \`receipt_id\` text PRIMARY KEY,
          \`approval_id\` text NOT NULL,
          \`target_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`kind\` text NOT NULL,
          \`receipt\` text NOT NULL
        );
      `)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`activity_attestation_ledger_approval_id_idx\` ON \`activity_attestation_ledger\` (\`approval_id\`);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
