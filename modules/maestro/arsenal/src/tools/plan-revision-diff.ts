import { failure, text } from "../contract"
import type { Tool } from "../contract"
import { descriptor } from "../registry"
import { revisionDiff } from "../revision-diff"
import type { RevisionDiffInput } from "../revision-diff"

const tool: Tool<RevisionDiffInput> = {
  ...descriptor("plan-revision-diff"),
  handler(input) {
    const result = revisionDiff(input)
    if (!result.scope) return failure(result.error ?? "invalid_projection", result.side
      ? "Repair the " + result.side + " projection: provide a closed DAG of unique tasks with at most 1024 edges."
      : "Supply distinct revision labels.")
    return text(result, {
      next: result.next === "complete-projections" ? "Complete both projections before excluding tasks from review."
        : result.next === "review-impact" ? "Recheck direct changes and downstream witnesses."
        : "Confirm revision freshness and fingerprint provenance before relying on this comparison.",
      invariant: "Follow via only in witnessTrees[side] up to seed. Only declared projections are compared. Preserved means no declared impact, not verified freshness, reusable evidence, approval or dispatch.",
    })
  },
}
export default tool
