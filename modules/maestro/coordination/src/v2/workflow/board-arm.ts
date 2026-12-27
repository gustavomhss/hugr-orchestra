export * as BoardArmV2 from "./board-arm"
import { isDeepStrictEqual } from "node:util"
import { Effect, Option } from "effect"
import type { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import type { Relay } from "@orchestra/core/relay"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { BoardTaskWorkflowMandate } from "@orchestra/core/board/task-workflow-mandate"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { WorkflowGateV2 } from "../governance/workflow"
import { WorkflowRecordsV2 } from "./records"
import { WorkflowRelayV2 } from "./relay"
const hold = (reason: string) => new RelayWorkflowBinding.Held({ reason })
type Services = {
    readonly db: Database.Interface["db"]
    readonly events: EventV2.Interface
    readonly relay: Pick<Relay.Interface, "create" | "currentStep" | "holder">
    readonly authorize: Effect.Effect<void, RelayWorkflowBinding.Held>
    readonly materialized: Effect.Effect<
      Effect.Success<ReturnType<typeof RelayWorkflowBinding.revalidate>>,
      RelayWorkflowBinding.Held
    >
    readonly directory: string
    readonly checks: ReadonlySet<string>
}
type Held=RelayWorkflowBinding.Held
/** Same native arm creator, immutable sprint, no transferred holder or synthetic tool action. */
const admitNative=Effect.fn("BoardArmV2.admitNative")(function* (
  services:Services,
  bound:Pick<BoardWorkflowMandate.Bound,"executionSessionID"|"token"|"binding">,
  policy:{guard:Effect.Effect<void,Held>;read:Effect.Effect<unknown|undefined,Held>;publish:Effect.Effect<void>},
) {
  yield* policy.guard
  yield* services.authorize
  const plan = yield* services.materialized,
    binding = bound.binding
  if (!isDeepStrictEqual(plan.definition, binding.definition)) return yield* hold("WORKFLOW_MATERIALIZATION_DRIFT")
  const last = plan.sprint.work_packages.at(-1)?.checklist ?? []
  if (!WorkflowRelayV2.GLOBAL_ACCEPTANCE.every((name) => last.some((control) => control.host_check === name)))
    return yield* hold("WORKFLOW_GLOBAL_ACCEPTANCE_MISSING")
  if (
    plan.sprint.work_packages.some((wp) =>
      (wp.checklist ?? []).some((c) => c.host_check && !services.checks.has(c.host_check)),
    )
  )
    return yield* hold("WORKFLOW_HOST_CHECK_UNBOUND")
  const old = yield* policy.read
  if (old && !isDeepStrictEqual(old, bound)) return yield* hold("WORKFLOW_TASK_BINDING_MISMATCH")
  if (!old)
    yield* services.relay
      .create({
        token: bound.token,
        sprint: plan.sprint,
        agentID: bound.executionSessionID,
        meta: {
          workdir: services.directory,
          token: bound.token,
          project_id: binding.definition.publication.projectID,
          session_id: bound.executionSessionID,
          workflow: binding,
        },
      })
      .pipe(
        Effect.mapError((error) =>
          error instanceof RelayWorkflowBinding.Held ? error : hold("WORKFLOW_ARM_BINDING_MISMATCH"),
        ),
      )
  const holder = yield* services.relay
    .holder(bound.token)
    .pipe(Effect.mapError(() => hold("WORKFLOW_ARM_BINDING_MISMATCH")))
  if (Option.getOrUndefined(holder) !== bound.executionSessionID) return yield* hold("WORKFLOW_ARM_BINDING_MISMATCH")
  const view = yield* services.relay
    .currentStep(bound.token, binding,services.directory)
    .pipe(
      Effect.mapError((error) =>
        error instanceof RelayWorkflowBinding.Held ? error : hold("WORKFLOW_STATE_ACQUISITION"),
      ),
    )
  if (!old) {
    if (view.state !== "active" || view.pending || view.ledgerSeq !== -1 || view.attempt !== 0)
      return yield* hold("WORKFLOW_BOARD_ARM_NOT_PRISTINE")
    yield* services.events.transact(
      Effect.gen(function* () {
        yield* policy.guard
        const existing = yield* policy.read
        if (existing) {
          if (!isDeepStrictEqual(existing, bound)) return yield* hold("WORKFLOW_TASK_BINDING_MISMATCH")
          return
        }
        yield* policy.publish
      }),
    )
  }
  return view
})

export const admit=(services:Services,bound:BoardWorkflowMandate.Bound)=>admitNative(services,bound,{
 guard:BoardWorkflowMandate.current(services.db,bound).pipe(Effect.asVoid),
 read:WorkflowRecordsV2.read(services.db,bound.executionSessionID),
 publish:services.events.publish(MaestroEvent.Task.WorkflowBoundV2,bound,{id:WorkflowGateV2.eventID(bound.executionSessionID)}).pipe(Effect.asVoid),
})
export const admitTask=(services:Services,bound:BoardTaskWorkflowMandate.Bound)=>admitNative(services,bound,{
 guard:BoardTaskWorkflowMandate.pristine(services.db,bound).pipe(Effect.andThen(BoardTaskWorkflowMandate.current(services.db,bound)),Effect.flatMap(w=>services.directory===w.child.directory?Effect.void:Effect.fail(hold('WORKFLOW_TASK_WORKDIR_MISMATCH')))),
 read:WorkflowRecordsV2.readTask(services.db,bound.executionSessionID),
 publish:services.events.publish(MaestroEvent.Task.WorkflowBoundV3,bound,{id:WorkflowGateV2.eventID(bound.executionSessionID)}).pipe(Effect.asVoid),
})
