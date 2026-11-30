export { publishedJudge } from "../../../../../packages/core/test/fixture/sol-published-judge"

// The exact terminal typecheck from the immutable SOL publication.
export const publishedTypecheckCommand = [
  "set -euo pipefail",
  "[[ $(pwd -P) = \"${SOL_WORKTREE}\" && $(git --no-replace-objects rev-parse --show-toplevel) = \"${SOL_WORKTREE}\" && $(git --no-replace-objects rev-parse --verify 'HEAD^{commit}') = \"${SOL_PLAN_HEAD}\" ]]",
  "cd packages/tui",
  "[[ $(pwd -P) = \"${SOL_WORKTREE}/packages/tui\" ]]",
  "bun typecheck",
].join("\n")
