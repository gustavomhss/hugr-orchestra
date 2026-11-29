import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261129015306_session_execution_recovery",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`session_execution_attempt\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`phase\` text NOT NULL,
          \`step\` integer NOT NULL,
          \`terminal\` integer DEFAULT false NOT NULL,
          \`started_at\` integer NOT NULL,
          \`dispatched_at\` integer,
          \`finished_at\` integer,
          \`reason\` text,
          \`resolution\` text,
          \`note\` text,
          CONSTRAINT \`fk_session_execution_attempt_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_execution_state\` (
          \`session_id\` text PRIMARY KEY,
          \`attempt_id\` text,
          \`review_attempt_id\` text,
          \`next_step\` integer,
          \`next_terminal\` integer DEFAULT false NOT NULL,
          CONSTRAINT \`fk_session_execution_state_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`
        CREATE TABLE \`session_execution_tool\` (
          \`attempt_id\` text NOT NULL,
          \`call_id\` text NOT NULL,
          \`name\` text NOT NULL,
          \`executor\` text NOT NULL,
          \`assistant_message_id\` text,
          \`outcome\` text DEFAULT 'unknown' NOT NULL,
          \`source\` text,
          \`evidence\` text,
          CONSTRAINT \`session_execution_tool_pk\` PRIMARY KEY(\`attempt_id\`, \`call_id\`),
          CONSTRAINT \`fk_session_execution_tool_attempt_id_session_execution_attempt_id_fk\` FOREIGN KEY (\`attempt_id\`) REFERENCES \`session_execution_attempt\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`ALTER TABLE \`session_input\` ADD \`wake_requested\` integer DEFAULT false NOT NULL;`)
      yield* tx.run(
        `CREATE INDEX \`session_execution_attempt_session_idx\` ON \`session_execution_attempt\` (\`session_id\`);`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_execution_attempt_phase_idx\` ON \`session_execution_attempt\` (\`phase\`,\`session_id\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_execution_open_attempt_idx\` ON \`session_execution_attempt\` (\`session_id\`) WHERE "session_execution_attempt"."phase" in ('preparing', 'dispatching', 'held');`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_input_wake_pending_idx\` ON \`session_input\` (\`wake_requested\`,\`promoted_seq\`,\`session_id\`);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
