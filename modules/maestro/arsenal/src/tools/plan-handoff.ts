import { failure, text } from "../contract"
import type { Tool } from "../contract"
import { handoff } from "../handoff"
import type { HandoffInput } from "../handoff"
import { descriptor } from "../registry"

const tool: Tool<HandoffInput> = {
  ...descriptor("plan-handoff"),
  handler(input) {
    const result = handoff(input)
    if ("error" in result && result.error) return failure(result.error,
      "Supply complete scope, an owner per item and exact earlier outputs. For each Relay judge, declare context from that step’s reads with distinct basenames. Reacquire stale inputs.")
    return text(result, {
      next: "Preserve the exact artifact string. Independently review the source obligations, scope and proposed checks before host binding. Verify judge files are authorized, present and readable; context and paths are declarations only.",
      invariant: "Quotation and digest only. No host attestation, current checkout verification, check execution, permission, adoption or dispatch.",
    })
  },
}
export default tool
