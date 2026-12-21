import { runGit } from "../run-git.js"
import type { AtlasImpactDiffRead } from "./types-impact.js"

const MAX_FILES = 100
const MAX_BYTES = 200 * 1024

/** Captures the exact commit pair; a bounded patch presentation never limits the native analysis. */
export function readImpactDiff(
  repoPath: string,
  base: string,
  head: string,
  paths: readonly string[],
): AtlasImpactDiffRead {
  const diffs: { path: string; patch: string; binary: boolean; truncated: boolean }[] = []
  const limitations = new Set<string>()
  const budget = { bytes: 0 }
  if (paths.length > MAX_FILES) limitations.add("diff-file-limit")
  for (const path of paths.slice(0, MAX_FILES)) {
    if (budget.bytes >= MAX_BYTES) {
      limitations.add("diff-byte-limit")
      break
    }
    try {
      const flags = ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--no-color"]
      const binary = runGit(repoPath, [...flags, "--numstat", "-z", base, head, "--", path]).startsWith("-\t-\t")
      const bytes = Buffer.from(
        runGit(repoPath, [...flags, "--src-prefix=a/", "--dst-prefix=b/", base, head, "--", path]),
      )
      const remaining = MAX_BYTES - budget.bytes
      const truncated = bytes.length > remaining
      // Avoid replacing a partial UTF-8 suffix with an invented character in a retained patch.
      const patch = truncated
        ? new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, remaining), { stream: true })
        : bytes.toString("utf8")
      budget.bytes += Buffer.byteLength(patch)
      if (truncated) limitations.add("diff-byte-limit")
      diffs.push({ path, patch, binary, truncated })
      if (truncated) break
    } catch {
      limitations.add("diff-unavailable")
    }
  }
  return {
    diffs,
    diffPresentation: {
      totalFiles: paths.length,
      returnedFiles: diffs.length,
      omittedFiles: paths.length - diffs.length,
      maxFiles: MAX_FILES,
      maxBytes: MAX_BYTES,
      returnedBytes: budget.bytes,
    },
    limitations: [...limitations].sort(),
  }
}
