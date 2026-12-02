export * as MaestroSkillEvaluationTools from "./skill-evaluate"

import { eq, isNull, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import type { Location } from "@orchestra/core/location"
import type { PermissionV2 } from "@orchestra/core/permission"
import { SessionEvent, SessionMessage, SessionSchema, type SessionStore } from "@orchestra/core/session"
import { SessionDiagnostics } from "@orchestra/core/session/diagnostics"
import type { SessionExecution } from "@orchestra/core/session/execution"
import { SessionTable } from "@orchestra/core/session/sql"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolPermissionFailure } from "@orchestra/core/tool/permission-failure"
import { ToolTargetPermission } from "@orchestra/core/tool/target-permission"
import { SkillEvaluation } from "../skills/evaluation"
import { SkillEvaluationSchema } from "../skills/evaluation-schema"
import type { MaestroToolGate } from "./gate"

export const name = "maestro_evaluate_skills"
const failure = (reason: string) => new Tool.Failure({ message: `Skill evaluation: ${reason}` })
const limits = SkillEvaluationSchema.LIMITS

export function tools(input: {
  readonly gate: MaestroToolGate.Gate
  readonly permission: PermissionV2.Interface
  readonly store: SessionStore.Interface
  readonly database: Database.Interface
  readonly location: Location.Info
  readonly execution: Option.Option<SessionExecution.Interface>
}) {
  return {
    [name]: Tool.make({
      description:
        "Inspect retained native child Sessions for prompt/skill digests, or compare paired runs against a versioned skill suite. Reads actual completed skill loads, final response assertions and native usage/cost; no model-supplied scores. Fresh one-prompt Sessions only, in this parent tree and Location. Does not execute agents or certify general correctness. Load maestro-skill-evaluation for collection and digest rules.",
      input: SkillEvaluationSchema.Input,
      output: Schema.String,
      execute: (params, context) =>
        Effect.gen(function* () {
          yield* input.gate(context, AgentV2.defaultID, "Skill evaluation requires Maestro")
          if (Buffer.byteLength(JSON.stringify(params), "utf8") > limits.suiteBytes)
            return yield* failure("suite exceeds the byte limit")
          const problems =
            params.action === "compare"
              ? SkillEvaluationSchema.problems(params.suite)
              : new Set(params.sessionIDs).size !== params.sessionIDs.length
                ? ["Session IDs must be unique"]
                : []
          if (problems.length) return yield* failure(problems.join("; "))
          const skill = params.action === "compare" ? params.suite.skill : params.skill
          if (Option.isNone(input.execution)) return yield* failure("native Session execution is unavailable")
          const execution = input.execution.value
          const scope = {
            projectID: input.location.project.id,
            directory: input.location.directory,
            ...(input.location.workspaceID ? { workspaceID: input.location.workspaceID } : {}),
          }
          const parent = yield* SessionDiagnostics.locate(context.sessionID, scope)
          if (!parent) return yield* failure("calling Session does not belong to this Location")
          const source = { type: "tool" as const, messageID: context.assistantMessageID, callID: context.toolCallID }
          yield* input.permission
            .assert({
              action: name,
              resources: [`session:${context.sessionID}`],
              sessionID: context.sessionID,
              agent: context.agent,
              source,
            })
            .pipe(
              Effect.mapError((error) => ToolPermissionFailure.of(error) ?? failure("evaluation was not permitted")),
            )
          const lineage = Effect.fnUntraced(function* (sessionID: SessionSchema.ID) {
            if (!(yield* SessionDiagnostics.locate(context.sessionID, scope)))
              return yield* failure("caller placement changed")
            if (sessionID === context.sessionID) return yield* failure("a run must be a fresh child Session")
            let next: SessionSchema.ID | null = sessionID
            const visited = new Set<SessionSchema.ID>()
            while (next !== context.sessionID) {
              if (!next || visited.has(next) || visited.size >= limits.ancestors)
                return yield* failure("run is outside the bounded parent Session tree")
              visited.add(next)
              const found: Effect.Success<ReturnType<typeof SessionDiagnostics.locate>> =
                yield* SessionDiagnostics.locate(next, scope)
              if (!found) return yield* failure("run is unavailable in this Location")
              next = found.parentID
            }
          })
          const settled = Effect.fnUntraced(function* (sessionID: SessionSchema.ID) {
            yield* lineage(sessionID)
            const reverted = yield* input.database.db
              .all<{ present: number }>(
                sql`
            SELECT 1 AS present FROM session WHERE id = ${sessionID} AND revert IS NOT NULL
            UNION ALL SELECT 1 AS present FROM event WHERE aggregate_id = ${sessionID}
              AND type LIKE ${`${SessionEvent.RevertEvent.Committed.type}.%`} LIMIT 1
          `,
              )
              .pipe(Effect.orDie)
            if (reverted.length) return yield* failure("reverted execution is not a fresh evaluation Session")
            const pending = yield* input.database.db
              .all<{ present: number }>(
                sql`
            SELECT 1 AS present FROM session_input WHERE session_id = ${sessionID} AND promoted_seq IS NULL LIMIT 1
          `,
              )
              .pipe(Effect.orDie)
            if (pending.length) return yield* failure("run has a queued prompt")
            const children = yield* input.database.db
              .select({ id: SessionTable.id })
              .from(SessionTable)
              .where(eq(SessionTable.parent_id, sessionID))
              .limit(1)
              .all()
              .pipe(Effect.orDie)
            if (children.length) return yield* failure("nested execution is not qualified by this response evaluator")
          })
          const read = Effect.fnUntraced(function* (
            sessionID: SessionSchema.ID,
            assertions: readonly SkillEvaluationSchema.Assertion[],
          ) {
            yield* lineage(sessionID)
            // Both the caller's rules and the target Session's own rules must allow the read.
            yield* ToolTargetPermission.assert(input.permission, context, {
              action: "read",
              targetSessionID: sessionID,
              resource: `session:${sessionID}`,
            }).pipe(
              Effect.mapError((error) => ToolPermissionFailure.of(error) ?? failure("Session read was not permitted")),
            )
            const result = yield* execution.exclusive(
              sessionID,
              Effect.gen(function* () {
                yield* settled(sessionID)
                const rows = yield* capture(input.database, sessionID, scope)
                const messages = yield* Effect.forEach(rows, (row) =>
                  Effect.try({
                    try: () => JSON.parse(row.data),
                    catch: () => failure("retained message has invalid JSON"),
                  }).pipe(
                    Effect.flatMap((data) =>
                      Schema.decodeUnknownEffect(SessionMessage.Message)({
                        ...data,
                        id: row.id,
                        type: row.type,
                      }).pipe(Effect.mapError(() => failure("retained message cannot be decoded"))),
                    ),
                  ),
                )
                const evidence = SkillEvaluation.observe(messages, skill, assertions)
                const state = yield* input.store.scope(sessionID)
                if (state?.scope.skills.entry === skill)
                  evidence.issues.push("target-skill-preloaded-without-tool-receipt")
                const diagnostics = yield* SessionDiagnostics.collect({ sessionID, scope })
                if (!diagnostics) return yield* failure("run moved during collection")
                const after = yield* capture(input.database, sessionID, scope)
                if (SkillEvaluation.digest(JSON.stringify(rows)) !== SkillEvaluation.digest(JSON.stringify(after)))
                  return yield* failure("run changed during collection")
                // Exclusive execution still permits durable inbox admission. Recheck it and ancestry at the snapshot end.
                yield* settled(sessionID)
                return { evidence, diagnostics }
              }).pipe(Effect.provideService(Database.Service, input.database)),
            )
            if (Option.isNone(result)) return yield* failure("run is still active")
            return result.value
          })
          if (params.action === "inspect") {
            const sessions = yield* Effect.forEach(params.sessionIDs, (id) => read(id, []))
            return JSON.stringify({
              version: 1,
              action: "inspect",
              skill,
              sessions,
              interpretation: "Observed native evidence for preparing a suite; this is not a scored comparison.",
            })
          }
          const suite = params.suite
          const pairs: SkillEvaluation.Pair[] = []
          for (const item of suite.cases)
            for (const pair of item.pairs) {
              const baseline = yield* read(pair.baseline, item.assertions)
              const candidate = yield* read(pair.candidate, item.assertions)
              pairs.push(SkillEvaluation.pair(suite, item, baseline, candidate))
            }
          return JSON.stringify({
            version: 1,
            suiteSHA256: SkillEvaluation.digest(JSON.stringify(suite)),
            skill: suite.skill,
            status: pairs.every((pair) => pair.status === "measured") ? "measured" : "incomplete",
            interpretation:
              "Descriptive paired response/trigger measurements. No causal attribution or release verdict.",
            controls: {
              holdoutIsolationAttested: false,
              identicalEnvironmentAttested: false,
              independentJudgeAttested: false,
            },
            limitations: [
              "Assertions cover retained final response text only, not program behavior or external artifacts.",
              "Skill digests identify delivered content including its generated index and path; failed loads are not successful triggers.",
              "Costs retain provider/catalog provenance and are not invoiced charges. Unknown observations are excluded, never zero-filled.",
            ],
            groups: SkillEvaluation.summarize(pairs),
            pairs,
          })
        }).pipe(
          Effect.provideService(Database.Service, input.database),
          Effect.timeoutOrElse({
            duration: "30 seconds",
            orElse: () => Effect.fail(failure("bounded collection timed out")),
          }),
        ),
    }),
  }
}

/** The SQL CASE bounds each blob before transferring it; the extra row detects an incomplete history. */
const capture = Effect.fn("SkillEvaluation.capture")(function* (
  database: Database.Interface,
  sessionID: SessionSchema.ID,
  scope: SessionDiagnostics.Scope,
) {
  const rows = yield* database.db
    .all<{ id: string; type: string; seq: number; data: string | null }>(
      sql`
    SELECT m.id, m.type, m.seq,
      CASE WHEN length(CAST(m.data AS BLOB)) <= ${limits.messageBytes} THEN m.data ELSE NULL END AS data
    FROM session_message m JOIN session ON session.id = m.session_id
    WHERE m.session_id = ${sessionID} AND ${eq(SessionTable.project_id, scope.projectID)}
      AND ${eq(SessionTable.directory, scope.directory)}
      AND ${scope.workspaceID ? eq(SessionTable.workspace_id, scope.workspaceID) : isNull(SessionTable.workspace_id)}
    ORDER BY m.seq LIMIT ${limits.messages + 1}
  `,
    )
    .pipe(Effect.orDie)
  if (!rows.length || rows.length > limits.messages || rows.some((row) => row.data === null))
    return yield* failure("retained history is missing or exceeds the evaluation bounds")
  if (rows.some((row) => row.seq < 0))
    return yield* failure("imported or forked history is not a fresh evaluation Session")
  return rows.map((row) => ({ ...row, data: row.data! }))
})
