import { DateTime, Effect, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionStore } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import type { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessageTable } from "@orchestra/core/session/sql"
import { TaskTool } from "@orchestra/core/tool/task"
import { UpstreamResult } from "../../src/upstream-result"
import { LogicalTaskV2 } from "../../src/v2/governance/logical-task"

const model = { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("provider") }
const time = { created: DateTime.makeUnsafe(1_700_000_000_000), completed: DateTime.makeUnsafe(1_700_000_000_001) }
const terminal = [
  "Proposal ready.",
  "",
  "```upstream-result",
  JSON.stringify({ outcome: "done", artifacts: [{ kind: "plan", path: "docs/plan.md" }], blockers: [], risks: [], nextActions: [] }),
  "```",
  "",
].join("\n")

/**
 * The owner's request in a Maestro Session, the Maestro's completed native Task call to archie, the archie reply that
 * call's prompt received, the child's retained logical Task, and the Maestro assistant that records the plan.
 */
export const proposal = (parent: SessionSchema.ID, child: SessionSchema.ID, projectID: string) =>
  Effect.gen(function* () {
    const database = yield* Database.Service
    const binding = yield* LogicalTaskV2.ensure(
      { db: database.db, events: yield* EventV2.Service, store: yield* SessionStore.Service, canonical: (id) => id },
      { executionSessionID: child, authoritySessionID: parent, projectID, memberID: "archie", source: "host" },
    )
    const dispatch = SessionMessage.ID.make("msg_dispatch")
    const tool = {
      type: "tool" as const,
      id: "call_task",
      name: TaskTool.name,
      time,
      state: {
        status: "completed" as const,
        input: { subagent_type: "archie", description: "plan", prompt: "plan it" },
        content: [],
        structured: Schema.encodeSync(TaskTool.Output)({
          sessionID: child,
          agent: AgentV2.ID.make("archie"),
          text: terminal,
          sessionId: child,
          parentSessionId: parent,
          agentId: AgentV2.ID.make("archie"),
          structured: { upstreamResult: UpstreamResult.parse(terminal) },
        }),
      },
    }
    const rows: [SessionSchema.ID, SessionMessage.Message][] = [
      [parent, SessionMessage.User.make({ id: SessionMessage.ID.make("msg_owner"), type: "user", text: "Add CSV export", time })],
      [
        parent,
        SessionMessage.Assistant.make({ id: dispatch, type: "assistant", agent: "maestro", model, finish: "tool-calls", time, content: [tool] }),
      ],
      [
        child,
        SessionMessage.User.make({
          id: TaskTool.taskPromptID(
            { sessionID: parent, agent: AgentV2.defaultID, assistantMessageID: dispatch, toolCallID: "call_task" },
            child,
          ),
          type: "user",
          text: "plan it",
          time,
        }),
      ],
      [
        child,
        SessionMessage.Assistant.make({
          id: SessionMessage.ID.make("msg_author"),
          type: "assistant",
          agent: "archie",
          model,
          finish: "stop",
          time,
          content: [{ type: "text", id: "txt_author", text: terminal }],
        }),
      ],
      [
        parent,
        SessionMessage.Assistant.make({ id: SessionMessage.ID.make("msg_calling"), type: "assistant", agent: "maestro", model, time, content: [] }),
      ],
    ]
    yield* database.db
      .insert(SessionMessageTable)
      .values(
        rows.map((row, index) => ({
          id: row[1].id,
          session_id: row[0],
          type: row[1].type,
          seq: index + 1,
          time_created: DateTime.toEpochMillis(row[1].time.created),
          data: Schema.encodeSync(SessionMessage.Message)(row[1]),
        })),
      )
      .run()
      .pipe(Effect.orDie)
    return {
      parent,
      upstream: {
        parentMessageID: dispatch,
        parentCallID: "call_task",
        authorSessionID: child,
        authorMessageID: SessionMessage.ID.make("msg_author"),
        logicalTaskID: binding.taskId,
      },
    }
  })
