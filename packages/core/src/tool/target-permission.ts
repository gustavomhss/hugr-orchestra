export * as ToolTargetPermission from "./target-permission"

import { Effect } from "effect"
import { PermissionV2 } from "../permission"
import type { SessionSchema } from "../session/schema"
import type { Tool } from "./tool"

/** Caller policy and target privacy both constrain a cross-session read; every live prompt belongs to the caller. */
export function assert(
  permission: PermissionV2.Interface,
  context: Tool.Context,
  input: {
    readonly action: string
    readonly targetSessionID: SessionSchema.ID
    readonly resource?: string
  },
) {
  return Effect.gen(function* () {
    const resource = input.resource ?? input.targetSessionID
    const request = {
      sessionID: context.sessionID,
      agent: context.agent,
      action: input.action,
      resources: [resource],
      save: [resource],
      source: { type: "tool" as const, messageID: context.assistantMessageID, callID: context.toolCallID },
    }
    if (input.targetSessionID === context.sessionID) return yield* permission.assert(request)
    const denied = () => new PermissionV2.BlockedError({ rules: [{ action: input.action, resource, effect: "deny" }] })
    const caller = yield* permission.evaluate(request)
    if (caller === "deny") return yield* Effect.fail(denied())
    const target = yield* permission.evaluate({ ...request, sessionID: input.targetSessionID })
    if (target === "deny") return yield* Effect.fail(denied())
    // One owner decision satisfies both asks. askExplicit rechecks caller deny rules at approval time.
    if (caller === "ask" || target === "ask")
      yield* permission
        .askExplicit(request)
        .pipe(Effect.catchTag("PermissionV2.DeclinedError", (error) => Effect.die(error)))
    if (caller === "allow" && target === "allow") yield* permission.assert(request)
    // Target privacy can change while the owner is deciding; caller approval never overrides a new target deny.
    if ((yield* permission.evaluate({ ...request, sessionID: input.targetSessionID })) === "deny")
      return yield* Effect.fail(denied())
  })
}
