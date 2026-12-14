import { failure, text } from "../contract"
import type { Tool } from "../contract"
import { descriptor } from "../registry"
import { projectScenarios } from "../wind-tunnel"
import type { WindTunnelInput } from "../wind-tunnel"

const tool: Tool<WindTunnelInput> = {
  ...descriptor("plan-wind-tunnel"),
  handler(input) {
    const result = projectScenarios(input)
    if (result.error) return failure(result.error, "Supply a closed acyclic projection with unique IDs, known seeds and at most 1024 edges.")
    return text(result, {
      next: "Follow via back to a seed for one shortest witness. Inspect missing dependencies before treating unknown tasks as independent.",
      invariant: "Hypothetical reachability only. Complete and unaffected refer only to the declared graph, never actual safety, approval or dispatch.",
    })
  },
}
export default tool
