import { failure, text } from "../contract"
import type { Tool } from "../contract"
import { proofMap } from "../proof-map"
import type { ProofMapInput } from "../proof-map"
import { descriptor } from "../registry"

const tool: Tool<ProofMapInput> = {
  ...descriptor("plan-proof-map"),
  handler(input) {
    const result = proofMap(input)
    if ("error" in result && result.error) return failure(result.error,
      "Use the original bounded artifact, unique IDs and explicit quotes. Relay links require step, control and assert; Task links omit them.")
    return text(result, {
      next: "Reacquire stale, partial or unpinned inputs. Resolve missing or conflicting witnesses with the owner before relying on a handoff.",
      invariant: "Declared quotes only. No semantic match, native schema validation, live step, check execution, authority or readiness. The digest covers only supplied artifact bytes.",
    })
  },
}
export default tool
