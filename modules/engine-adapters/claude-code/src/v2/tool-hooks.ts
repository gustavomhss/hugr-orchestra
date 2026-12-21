import type { HookCallback } from "@anthropic-ai/claude-agent-sdk"
import { HostedToolSettlement } from "@orchestra/core/session/runner"

/** Compatibility type for the two native Claude permission callbacks. */
export type Decision = HostedToolSettlement.Decision

/** Map Claude-specific event envelopes to the shared once-only post-execution callback. */
export function settleHook(decisions: ReadonlyMap<string, Promise<Decision>>): HookCallback {
  const settle = HostedToolSettlement.afterOnce(decisions)
  return async (input, _toolUseID, options) => {
    if (input.hook_event_name !== "PostToolUse" && input.hook_event_name !== "PostToolUseFailure") return {}
    const outcome = input.hook_event_name === "PostToolUse"
      ? { succeeded: true as const, response: input.tool_response }
      : { succeeded: false as const }
    const notes = await settle(input.tool_use_id, input.tool_name, outcome, options.signal)
    return notes?.length
      ? { hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: notes.join("\n") } }
      : {}
  }
}
