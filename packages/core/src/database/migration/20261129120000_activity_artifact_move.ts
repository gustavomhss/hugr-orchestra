import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261129120000_activity_artifact_move",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`activity_artifact_move\` (
          \`id\` text PRIMARY KEY,
          \`generation\` text NOT NULL,
          \`registration_id\` text NOT NULL,
          \`hash\` text NOT NULL,
          \`bytes\` integer NOT NULL,
          \`state\` text NOT NULL,
          \`identity\` text,
          \`pending_preview_id\` text,
          \`pending_direction\` text,
          \`pending_source\` text,
          \`pending_destination\` text,
          \`last_receipt\` text
        );
      `)
      yield* tx.run(`
        CREATE UNIQUE INDEX \`activity_artifact_move_registration_hash_idx\`
        ON \`activity_artifact_move\` (\`registration_id\`, \`hash\`);
      `)
      yield* tx.run(`
        CREATE TABLE \`activity_artifact_move_attempt\` (
          \`preview_id\` text PRIMARY KEY,
          \`item_id\` text NOT NULL,
          \`generation\` text NOT NULL,
          \`registration_id\` text NOT NULL,
          \`hash\` text NOT NULL,
          \`direction\` text NOT NULL,
          \`source\` text NOT NULL,
          \`destination\` text NOT NULL,
          \`identity\` text,
          \`started_at\` integer NOT NULL,
          \`finished_at\` integer,
          \`outcome\` text NOT NULL,
          \`receipt\` text
        );
      `)
    })
  },
} satisfies DatabaseMigration.Migration
