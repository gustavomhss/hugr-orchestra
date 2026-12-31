/** Base-owned, fixed package/test invocations. The future server policy must
 * protect this directory, the judge inputs and every workflow/action path. */
export const bootstrapBase = "a1bb13436bfaf9913c05671adfc93d8e9827077a"
export const gateDirectory = "script/guards/rivet-working-memory"
export const decisionPath = "docs/specs/rivet/working-memory-change-decision.json"
export const scopedDecisionDir = "docs/specs/rivet/working-memory-decisions/"
export const scopedActivationPath = "docs/specs/rivet/scoped-approval-activation.json"
export const invariants = ["WM01", "WM02", "WM03", "WM04", "WM05", "WM06", "WM07", "WM08", "WM09", "WM10", "WM11", "WM12"] as const
export type Invariant = typeof invariants[number]
export type Host = "linux" | "win32"
export type Anchor = { file: string; suite: string; name: string }
export type Group = { cwd: string; files: readonly string[]; passes: readonly Anchor[]; omni: boolean; linuxOnly?: true }
export const groups: readonly Group[] = [
  { cwd: "packages/schema", files: ["session-working-memory.test.ts", "event-manifest.test.ts"],
    passes: [{ file: "test/session-working-memory.test.ts", suite: "SessionWorkingMemory parsed storage contract", name: "all seven sections and exact owner/custody receipts roundtrip without coercion or rewriting" }], omni: false },
  { cwd: "modules/continuity", files: ["working-memory-domain/domain.test.ts", "working-memory-domain/incremental.test.ts", "working-memory-native.test.ts", "working-memory-projection.test.ts", "working-memory-producer-prompt.test.ts", "working-memory-conformance.test.ts", "v2-maintenance.test.ts", "v2-maintenance-boundaries.test.ts", "v2-strategy.test.ts", "v2-tools.test.ts", "frontier-native-read-behavior.test.ts", "working-memory-copied-history.test.ts", "working-memory-semantic-display-diagnostic.test.ts"],
    passes: [{ file: "test/working-memory-domain/domain.test.ts", suite: "working memory domain", name: "deterministic initial seven sections, source-owned exact text and host inventory" },
      { file: "test/working-memory-domain/incremental.test.ts", suite: "incremental working memory coverage", name: "bounded deltas cross 9000 cumulative rows and 36 MiB of distinct raw without retaining or rendering it" }, { file: "test/working-memory-native.test.ts", suite: "", name: "native cut, actual raw witness and historical-only reservations survive a delta without old raw retransmission" }, { file: "test/working-memory-projection.test.ts", suite: "", name: "actual accepted checkpoint: cold/warm native projection, live child overlay, exact recall and external causal refusal" }, { file: "test/working-memory-conformance.test.ts", suite: "", name: "F4 native semantic conformance, incremental continuity and two independent restart witnesses" }, { file: "test/working-memory-conformance.test.ts", suite: "", name: "F4 WM09: actual >10012 physical rows and >36 MiB through repeated native cuts; bounded restart and warm reads" }, { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "actual auto threshold, settled lifecycle, join before next attempt, protected memory and unchanged covered bytes" }, { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "actual recall allow→deny during the final bounded source read prevents the first producer dispatch" }, { file: "test/frontier-native-read-behavior.test.ts", suite: "", name: "actual native read → Continuity threshold mask → real paginated recall within configured capacity" },
      { file: "test/working-memory-domain/domain.test.ts", suite: "working memory domain", name: "guarded user decision retirement requires fresh owner evidence and allocates a replacement ID" },
      { file: "test/working-memory-domain/domain.test.ts", suite: "working memory domain", name: "guarded agreed decision retirement requires fresh owner evidence and allocates a replacement ID" },
      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native user decision replacement survives a database reopen without altering independent guarded items" },
      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native agreed decision replacement survives a database reopen without altering independent guarded items" },
      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native mixed valid then invalid exact delta preserves the prior checkpoint without partial coverage" },
      { file: "test/v2-maintenance.test.ts", suite: "Native Rivet maintenance", name: "native mixed invalid then valid exact delta preserves the prior checkpoint without partial coverage" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects invalid-shape once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two invalid-shape responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects invalid-source once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two invalid-source responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects protected-item once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two protected-item responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects invalid-dependency once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two invalid-dependency responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects invalid-now once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two invalid-now responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects raw-payload once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two raw-payload responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer corrects limit-exceeded once on the identical carrier" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native producer stops after two limit-exceeded responses and retains the prior checkpoint" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "native oversized producer stream refuses once without entering response correction" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "corrupt wider native closure duplicate hits its fixed local cap and does not fall back to a valid minimum" },
      { file: "test/v2-maintenance-boundaries.test.ts", suite: "Native Rivet maintenance", name: "actual recall revocation during correction custody prevents second provider and preserves previous checkpoint" },
      { file: "test/working-memory-copied-history.test.ts", suite: "Native copied Rivet history", name: "native fork retains negative local coverage but never copies owner authority into a new checkpoint" },
      { file: "test/working-memory-copied-history.test.ts", suite: "Native copied Rivet history", name: "native legacy import retains negative local coverage but never copies owner authority into a new checkpoint" },
      { file: "test/working-memory-semantic-display-diagnostic.test.ts", suite: "Native Rivet guarded consumer projection", name: "native matching owner paraphrase preserves legacy custody and displays only exact owner quotes on cold and warm consumer turns" },
      { file: "test/working-memory-semantic-display-diagnostic.test.ts", suite: "Native Rivet guarded consumer projection", name: "native contradictory owner paraphrase preserves legacy custody and displays only exact owner quotes on cold and warm consumer turns" },
      { file: "test/working-memory-projection.test.ts", suite: "", name: "native guarded quote-only projection preserves canonical receipt across cold and warm live delegation overlay" }
    ], omni: false },
  { cwd: "packages/core", files: ["session-working-memory-database.test.ts", "session-working-memory-event.test.ts", "session-working-memory-host.test.ts", "session-working-memory-view.test.ts", "event-replay-compaction-marker.test.ts", "session-history.test.ts", "session-projector.test.ts", "permission.test.ts", "session-compaction-failure.test.ts", "prompt-context-compaction.test.ts", "session-runner-stop.test.ts", "session-runner-concurrency.test.ts", "database-sqlite.test.ts", "session-subagent-models.test.ts", "session-run-coordinator-exclusive.test.ts", "session-runner-tool-registry.test.ts", "rivet-native-summary-source.test.ts", "frontier-cut.test.ts", "frontier-residency.test.ts", "frontier-runner.test.ts"],
    passes: [{ file: "test/session-working-memory-database.test.ts", suite: "", name: "opening a fresh or unchanged database verifies the exact fence and preserves a bound local pointer" },
      { file: "test/session-working-memory-database.test.ts", suite: "", name: "concurrent production opens serialize fresh and repaired working-memory fences" },
      { file: "test/session-runner-concurrency.test.ts", suite: "SessionRunnerLLM", name: "runs steering input accepted while the active provider turn fails" },
      { file: "test/session-runner-concurrency.test.ts", suite: "SessionRunnerLLM", name: "runs different sessions concurrently" }, { file: "test/session-working-memory-database.test.ts", suite: "", name: "the generated additive migration upgrades the pre-custody layout and preserves real preexisting data" }, { file: "test/session-run-coordinator-exclusive.test.ts", suite: "SessionRunCoordinator", name: "opt-in exclusive caller cancellation joins its exact owner cleanup and retains one durable wake" }, { file: "test/session-subagent-models.test.ts", suite: "SessionSubagentModels", name: "notifies only committed policy; deferred foreign-key commit failure rolls back without notification" }, { file: "test/database-sqlite.test.ts", suite: "", name: "one-shot all query plans release the committed WAL read snapshot" }, { file: "test/database-sqlite.test.ts", suite: "", name: "one-shot values query plans release the committed WAL read snapshot" }], omni: true },
  { cwd: "packages/server", files: ["event-stream.test.ts"],
    passes: [{ file: "test/event-stream.test.ts", suite: "event stream", name: "skips an event the public schema cannot name and keeps the subscription" }], omni: true },
  { cwd: "apps/cli", files: ["frontier-native-behavior.test.ts", "rivet-operator-flow.test.ts", "rivet-operator-positive.test.ts", "rivet-atlas-native-behavior.test.ts"],
    passes: [{ file: "test/frontier-native-behavior.test.ts", suite: "", name: "native Maestro: paired restored working memory with optional canonical Facts, same task outcome" }], omni: true, linuxOnly: true },
]
export const files = groups.flatMap((group) => group.files.map((file) => `${group.cwd}/test/${file}`))
const sharedAuthorityFiles = new Set([
  decisionPath, scopedActivationPath, "docs/specs/rivet/working-memory.md", "AGENTS.md", "CODEOWNERS", ".github/CODEOWNERS",
  "package.json", "bun.lock", "bunfig.toml", "tsconfig.json", "turbo.json", ".npmrc", ".bun-version", ".gitattributes", ".gitmodules",
  "script/test-guard.ts", "script/test-omni-control.ts", "packages/script/src/test-guard.ts", "packages/core/test/omni-control.ts",
  "modules/continuity/test/fixture.ts", "modules/continuity/test/preload.ts", "packages/core/test/preload.ts", "packages/core/test/session-runner-harness.ts",
  "apps/cli/test/fixture/frontier-native-behavior.ts", "apps/cli/test/fixture/rivet-operator-flow.ts", "apps/cli/test/fixture/rivet-operator-positive.ts", "apps/cli/test/fixture/rivet-atlas-native-behavior.ts",
  ...groups.map((group) => `${group.cwd}/bunfig.toml`),
])
const protectedFiles=new Set([...files,...sharedAuthorityFiles])
/** V2 may change exact enumerated native test cases, never a shared premise. */
export const scopedEvidencePath=(file:string)=>files.includes(file)&&!sharedAuthorityFiles.has(file)
const protectedPrefixes = [".github/workflows/", ".github/actions/", "script/", "packages/script/", "native/", "patches/", "tooling/", ".husky/", ...groups.map((group) => `${group.cwd}/test/`)]
const normalizedPath = (file:string) => file.split("/").map(part=>part.normalize("NFKC").toUpperCase().toLowerCase().split(":")[0]!.replace(/[. ]+$/u,"")).join("/")
const scopedNamespace = (file:string) => {
  const path=normalizedPath(file), expected=scopedDecisionDir.slice(0,-1).split("/"), parts=path.split("/")
  for(let i=0;i<Math.min(parts.length,expected.length);i++) {
    if(parts[i]===expected[i]) continue
    // A DOS short-name sibling could alias a protected namespace component.
    return /~[0-9]+(?:\.|$)/u.test(parts[i]!)
  }
  return parts.length<expected.length || path===scopedDecisionDir.slice(0,-1) || path.startsWith(scopedDecisionDir)
}
export const protectedPath = (file: string) => scopedNamespace(file) || normalizedPath(file)===scopedActivationPath || protectedFiles.has(file) || protectedPrefixes.some((prefix) => file.startsWith(prefix)) ||
  /(?:^|\/)(?:package\.json|bunfig\.toml|bun\.lock|tsconfig[^/]*\.json|\.npmrc|\.bun-version|\.gitattributes|\.gitmodules)$/u.test(file) || /(?:^|\/)(?:script|scripts|\.husky)\//u.test(file)
/** No expansive path allow-list: unknown/unusual paths run the gate. Only
 * ordinary prose under the repo-only docs tree may prove N/A. */
export type Change = { path: string; before: string; after: string; status: string }
/** New records are append-only in every route, including ordinary V1.
 * A malformed/modified/aliased namespace cannot downgrade to a V1 label. */
export function scopedRoute(changes:readonly Change[]) {
  const records=changes.filter(change=>scopedNamespace(change.path))
  if(!records.length) return "legacy" as const
  if(records.length!==1 || records[0]!.status!=="A" || records[0]!.before!=="000000" || records[0]!.after!=="100644" ||
    !/^docs\/specs\/rivet\/working-memory-decisions\/[a-f0-9]{64}\.json$/u.test(records[0]!.path) ||
    changes.some(x=>x.path===decisionPath))
    throw new Error("Scoped approval namespace must be one new immutable exact record; no legacy fallback")
  return "scoped" as const
}
export function select(changes: readonly Change[]) {
  const paths = changes.map((change) => change.path)
  if (!paths.length || new Set(paths).size !== paths.length || paths.some((file) => !file || file.startsWith("/") || file.includes("\\") ||
    file.split("/").some((part) => !part || part === "." || part === "..") || /[\x00-\x1f\x7f]/u.test(file)))
    throw new Error("Missing or ambiguous changed-path evidence")
  scopedRoute(changes)
  const judge = paths.filter(protectedPath).sort()
  const na = !judge.length && changes.every(({ path: file, before, after, status }) => /^docs\/[A-Za-z0-9_./-]+\.md$/u.test(file) &&
    !file.startsWith("docs/specs/rivet/") && (status === "M" && before === "100644" && after === "100644" ||
      status === "A" && before === "000000" && after === "100644" || status === "D" && before === "100644" && after === "000000"))
  return { mode: na ? "na" as const : "affected" as const, judge }
}
/** Raw Git status records, no rename speculation or filesystem mode inference. */
export function parseChanges(raw: string): Change[] {
  if (!raw.endsWith("\0")) throw new Error("Unterminated Git changed-path evidence")
  const tokens = raw.slice(0, -1).split("\0")
  if (tokens.length % 2 !== 0) throw new Error("Ambiguous Git mode/path evidence")
  const changes: Change[] = []
  for (let i = 0; i < tokens.length; i += 2) {
    const header = /^:([0-7]{6}) ([0-7]{6}) [a-f0-9]{40} [a-f0-9]{40} ([A-Z])$/u.exec(tokens[i])
    if (!header) throw new Error("Invalid Git raw mode evidence")
    changes.push({ path: tokens[i + 1], before: header[1], after: header[2], status: header[3] })
  }
  return changes
}
