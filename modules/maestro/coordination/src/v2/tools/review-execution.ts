import { Context, Effect, Layer, type Option } from "effect"
import { Node } from "@orchestra/core/effect/app-node"
import { SessionExecution } from "@orchestra/core/session/execution"

/** The process-global Session execution, when the host exports one; without it a cold review is refused. */
export class Execution extends Context.Service<Execution, Option.Option<SessionExecution.Interface>>()(
  "@orchestra/maestro/tools/Execution",
) {}

export const executionNode = Node.makeGlobalNode({
  // A capture, never a fresh execution graph: the Location reads the process's own execution service when it has one.
  name: "maestro/tools/global/execution",
  layer: Layer.effect(Execution, Effect.serviceOption(SessionExecution.Service)),
  deps: [],
})
