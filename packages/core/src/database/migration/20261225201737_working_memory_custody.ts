import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261225201737_working_memory_custody",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`ALTER TABLE \`session\` ADD \`wm_event_id\` text;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`wm_message_id\` text;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`wm_cut_seq\` integer;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`wm_owner_message_id\` text;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`wm_owner_seq\` integer;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`wm_revision\` integer DEFAULT 0 NOT NULL;`)
      yield* tx.run(
        `CREATE INDEX \`event_wm_task_progress_idx\` ON \`event\` (\`aggregate_id\`,CASE WHEN json_valid(data) THEN json_extract(data, '$.structured.sessionId') END,CASE WHEN json_valid(data) THEN json_extract(data, '$.assistantMessageID') END,CASE WHEN json_valid(data) THEN json_extract(data, '$.callID') END,\`type\`,\`seq\`) WHERE type GLOB 'session.next.tool.progress.*';`,
      )
      yield* tx.run(
        `CREATE INDEX \`session_wm_invalid_seq_idx\` ON \`session_message\` (\`session_id\`) WHERE NOT (typeof(seq) = 'integer' AND seq BETWEEN -9007199254740991 AND 9007199254740991);`,
      )
    })
  },
} satisfies DatabaseMigration.Migration
