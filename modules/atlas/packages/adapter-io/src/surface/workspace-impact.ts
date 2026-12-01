import { runGit } from "../run-git.js"
import { canonicalImpactPath, readImpactRevision } from "./impact-revision.js"
import { impactReport } from "./impact-report.js"
import { readImpactDiff } from "./impact-diff.js"
import type {
  AtlasImpactInput,
  AtlasImpactOptions,
  AtlasImpactRefusal,
  AtlasImpactResult,
  AtlasImpactSide,
} from "./types-impact.js"

/** A comparison is an inspection over two explicit commits, with an independent native read per side. */
export async function compareWorkspaceImpact(
  repoPath: string,
  input: AtlasImpactInput,
  options: AtlasImpactOptions = {},
): Promise<AtlasImpactResult> {
  if (!input.executionId || input.executionId.length > 1024) return refused("invalid", "execution-id-required")
  if (input.scope !== "." && !canonicalImpactPath(input.scope)) return refused("invalid", "scope-invalid")
  if (!validRef(input.base) || !validRef(input.head)) return refused("invalid", "revision-required")
  try {
    if (runGit(repoPath, ["rev-parse", "--is-inside-work-tree"]).trim() !== "true")
      return refused("unavailable", "git-repository-unavailable")
  } catch {
    return refused("unavailable", "git-repository-unavailable")
  }
  const baseRevision = resolveRevision(repoPath, input.base)
  if (!baseRevision) return refused("invalid", "revision-unavailable", "base")
  const headRevision = resolveRevision(repoPath, input.head)
  if (!headRevision) return refused("invalid", "revision-unavailable", "head")
  const reading = { side: "base" as AtlasImpactSide }
  try {
    const base = await readImpactRevision(repoPath, baseRevision, options)
    reading.side = "head"
    const head = headRevision === baseRevision ? base : await readImpactRevision(repoPath, headRevision, options)
    if (
      input.scope !== "." &&
      ![...base.entries.keys(), ...head.entries.keys()].some(
        (path) => path === input.scope || path.startsWith(`${input.scope}/`),
      )
    )
      return refused("invalid", "scope-unavailable")
    return impactReport(input, base, head, (paths) => readImpactDiff(repoPath, baseRevision, headRevision, paths))
  } catch (error) {
    const known = new Set([
      "native-path-identity-conflict",
      "git-object-format-unsupported",
      "git-tree-entry-invalid",
      "checkout-source-mismatch",
      "revision-mutated-during-indexing",
    ])
    return refused(
      "unavailable",
      error instanceof Error && known.has(error.message) ? error.message : "revision-read-failed",
      reading.side,
    )
  }
}

function resolveRevision(repoPath: string, ref: string): string | undefined {
  try {
    const sha = runGit(repoPath, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]).trim()
    return /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sha) ? sha : undefined
  } catch {
    return undefined
  }
}

function validRef(ref: string): boolean {
  return ref.length > 0 && ref.length <= 1024 && !ref.includes("\0")
}
function refused(
  state: AtlasImpactRefusal["state"],
  reason: string,
  revisionSide: AtlasImpactSide | null = null,
): AtlasImpactRefusal {
  return { state, reason, revisionSide }
}
