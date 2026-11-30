// Exact terminal typecheck and blocking judge from the immutable SOL publication.
export const publishedTypecheckCommand = [
  "set -euo pipefail",
  "[[ $(pwd -P) = \"${SOL_WORKTREE}\" && $(git --no-replace-objects rev-parse --show-toplevel) = \"${SOL_WORKTREE}\" && $(git --no-replace-objects rev-parse --verify 'HEAD^{commit}') = \"${SOL_PLAN_HEAD}\" ]]",
  "cd packages/tui",
  "[[ $(pwd -P) = \"${SOL_WORKTREE}/packages/tui\" ]]",
  "bun typecheck",
].join("\n")

export const publishedJudge = {
  id: "diagnostic-regression-judge",
  assert: "A real blocking Orchestra judge checks the one regression and preserved behavior on the independently bound exact pinned and scoped diff.",
  judge: [
    "Does the exact pinned two-file diff fix only this regression? FAIL if the complete pinned diff or context is unavailable. FAIL unless formats a serializable null-prototype error record uses a genuinely data-only null prototype with own enumerable code E_BAD and checks errorFormat first, then errorMessage returning without throwing, then errorData.code equal to E_BAD and errorData.message and errorData.formatted. All those diagnostic strings must equal these exact bytes:",
    "{",
    "  \"code\": \"E_BAD\"",
    "}",
    "Actual LF, two spaces, no trailing newline. FAIL if nonempty explicit messages (including a nested record message) no longer win before generic or custom coercion, including when custom coercion is also present; FAIL if successful existing custom coercion is bypassed or changed. Verify precedence and coercion explicitly from code, diff and context, not from test counts. FAIL if the original four tests are changed/removed, new test scope is widened, or existing native Error message, name, stack/cause or formatted diagnostics, record message behavior, empty-object/opaque diagnostics or custom coercion behavior change. FAIL if the change is more than the minimal relevant source fallback and the exact frozen appended regression, or adds a broad catch, mock, serializer redesign, public API, caller, config, CI, dependency or other out-of-scope change. This ballot does not attest CI or Atlas evidence and is not the independent native code receipt.",
  ].join("\n"),
  blocking: true,
  diff: true,
  context: [
    "packages/tui/src/util/error.ts",
    "packages/tui/test/util/error.test.ts",
    "packages/tui/src/routes/session/index.tsx",
  ],
} as const
