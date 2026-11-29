import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261130000000_hold_interrupted_sessions",
  up(tx) {
    return Effect.gen(function* () {
      // Upgrade cannot infer whether an old running tool changed the world. Keep the projection and hold its Session.
      yield* tx.run(`INSERT INTO session_execution_attempt(id,session_id,phase,step,started_at,reason)
        SELECT 'legacy_' || session_id, session_id, 'held', 1, unixepoch() * 1000, 'legacy-tool-outcome-unknown'
        FROM session_message WHERE type = 'assistant' AND EXISTS (
          SELECT 1 FROM json_each(session_message.data, '$.content') AS tool
          WHERE json_extract(tool.value,'$.type') = 'tool'
            AND json_extract(tool.value,'$.state.status') IN ('pending','running')) GROUP BY session_id`)
      yield* tx.run(`INSERT INTO session_execution_state(session_id,attempt_id)
        SELECT session_id,id FROM session_execution_attempt`)
      yield* tx.run(`INSERT OR IGNORE INTO session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id)
        SELECT 'legacy_' || session_id, json_extract(tool.value,'$.id'), json_extract(tool.value,'$.name'),
          CASE WHEN json_extract(tool.value,'$.provider.executed') = 1 THEN 'provider' ELSE 'orchestra' END,
          session_message.id
        FROM session_message, json_each(session_message.data, '$.content') AS tool
        WHERE session_message.type = 'assistant' AND json_extract(tool.value,'$.type') = 'tool'
          AND json_extract(tool.value,'$.state.status') IN ('pending','running')`)
    })
  },
} satisfies DatabaseMigration.Migration
