// @atlas/cli — src/repair-cli.ts  (R9 / D24: `atlas repair --worklist <file>`)
//
// The repair PR for Own units a merge left stale. CI has no store, so it only uploads the worklist
// `own-snapshot-guard --worklist` writes (.github/workflows/atlas-worklist.yml). A maintainer with the store runs this
// at the Atlas root (or the host root with ATLAS_SOURCE_ROOT=.): own-export for exactly the worklist's units (adapter-io `buildOwnExport`), the materializer over
// that reviewed file, a commit of the two materialized paths on `atlas-repair-<HEAD sha, 12 chars>`, a push, and
// `gh pr create`. The PR merges only once the same `own-snapshot-guard` passes on it.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { buildOwnExport, headSha } from "@atlas/adapter-io"
import type { OwnExport } from "@atlas/adapter-io"
import type { CliDeps } from "./cli.js"
import type { CliVerdict } from "./render.js"
import { flagValue, NOT_COMPOSED, opsOutcome, opsRefusal, opsUsage } from "./ops-common.js"
import { runTool } from "./repair-run.js"
import type { ToolRun } from "./repair-run.js"

export const REPAIR_INVARIANT =
  "REPAIR (D24): a repair PR refreshes exactly the worklist's Own units from the live store, through own-export and the materializer, and merges only once own-snapshot-guard passes on it"

/** The two paths the materializer writes; the repair commit stages exactly these. */
const REPAIR_PATHS = ["OWN-SNAPSHOT.json", ".orchestra/skills/own"] as const

/** One worklist row, as `own-snapshot-guard --worklist` writes it. */
export interface WorklistUnit {
  readonly unit: string
  readonly stale: readonly string[]
}

/** What the runner reads and runs through — injected so a test starts no program. */
export interface RepairPorts {
  readonly repoPath: string
  readonly host?: boolean
  /** Absent when the runtime is not composed (no `own` leg). */
  readonly exportUnits: ((units: readonly string[], projectId?: string) => OwnExport) | undefined
  readonly head: () => string | undefined
  readonly tempDir: () => string
  /** The node binary the materializer runs under. */
  readonly node: string
  /** Run a program at repoPath or within the temporary checkout. */
  readonly run: (command: string, args: readonly string[], cwd?: string) => ToolRun
}

/** The production ports: the repository at cwd, the composed `own` leg, real programs through `repair-run.ts`. */
export function repairPorts(deps: CliDeps): RepairPorts {
  const repoPath = process.cwd()
  const own = deps.own
  const host = process.env.ATLAS_SOURCE_ROOT === "."
  return {
    repoPath,
    host,
    exportUnits: own === undefined ? undefined : (units, projectId) =>
      buildOwnExport(repoPath, own, units, host && projectId ? { hostProjectId: projectId } : {}),
    head: () => headSha(repoPath),
    tempDir: () => mkdtempSync(join(tmpdir(), "atlas-repair-")),
    node: process.execPath,
    run: (command, args, cwd = repoPath) => runTool(command, args, cwd),
  }
}

export function runRepair(ports: RepairPorts, flags: Readonly<Record<string, string>>): CliVerdict {
  const file = flagValue(flags, "worklist")
  if (file === undefined) return opsUsage("repair requires --worklist <file>: the file `own-snapshot-guard --worklist` wrote")
  const input = readWorklist(resolve(ports.repoPath, file))
  if (typeof input === "string") return opsUsage(`repair: ${input}`)
  const head = input.head === undefined && input.units.length === 0 ? undefined : ports.head()
  if (input.head !== undefined && input.head !== head) return opsRefusal("repair: worklist for another HEAD")
  const worklist = input.units
  if (worklist.length === 0) return opsOutcome(REPAIR_INVARIANT, "the worklist names no stale unit — nothing to repair", [])
  if (ports.exportUnits === undefined) return opsUsage(NOT_COMPOSED)
  const projectId = flagValue(flags, "project")
  if (ports.host && !projectId?.trim()) return opsUsage("repair: host mode requires --project <id>")
  if (!ports.host && projectId) return opsUsage("repair: --project requires ATLAS_SOURCE_ROOT=.")
  const status = ports.run("git", ["status", "--porcelain", "--", "."])
  if (!status.ok || status.output.trim() !== "") {
    return opsRefusal(
      "repair: the working tree has uncommitted changes (or git status failed); commit or stash them first — the repair branch must hold only the Own refresh",
    )
  }
  if (head === undefined) return opsRefusal("repair: the repository has no readable HEAD commit")
  const prefix = ports.run("git", ["rev-parse", "--show-prefix"])
  if (!prefix.ok || (ports.host && prefix.output.trim() !== ""))
    return opsRefusal("repair: host mode requires the repository root")
  const branch = `atlas-repair-${head.slice(0, 12)}${ports.host ? "-host" : ""}`
  if (!currentBase(ports, head)) return opsRefusal("repair: checkout must match origin/dev")
  const existing = ports.run("gh", [
    "pr", "list", "--state", "open", "--base", "dev", "--head", branch,
    "--json", "url,isCrossRepository", "--jq", ".[] | select(.isCrossRepository == false) | .url",
  ])
  if (!existing.ok) return opsRefusal("repair: could not check existing repair PRs")
  if (existing.output.trim() !== "")
    return opsOutcome(REPAIR_INVARIANT, "repair PR already open; no new publication", [existing.output.trim()])

  const units = worklist.map((entry) => entry.unit)
  const exported = ports.exportUnits(units, projectId)
  if (!exported.ok) return opsRefusal(`repair: own-export refused: ${exported.reason}`)
  if (exported.snapshot.sourceRevision !== head || ports.head() !== head)
    return opsRefusal("repair: HEAD changed during export")

  // Never switch the maintainer's branch or commit unrelated staged files. The
  // store stays at repoPath; only the reviewed projection enters the worktree.
  const temp = ports.tempDir()
  const checkout = join(temp, "checkout")
  const reviewed = join(temp, "reviewed-snapshot.json")
  writeFileSync(reviewed, `${JSON.stringify(exported.snapshot, null, 2)}\n`, { flag: "wx", mode: 0o600 })
  const added = ports.run("git", ["worktree", "add", "--detach", checkout, head])
  if (!added.ok) {
    rmSync(reviewed, { force: true })
    return opsRefusal(`repair: cannot prepare isolated checkout: ${added.output}`)
  }
  let published: string
  try {
    const cwd = join(checkout, prefix.output.replace(/\r?\n$/, ""))
    const script = join(ports.repoPath, ports.host ? "modules/atlas" : "", "scripts/materialize-own-snapshot.mjs")
    const materialized = ports.run(ports.node, [script, reviewed], cwd)
    if (!materialized.ok)
      return opsRefusal(`repair: the materializer refused, and nothing was changed: ${materialized.output}`)
    const staged = ports.run("git", ["add", "--all", "--", ...REPAIR_PATHS], cwd)
    if (!staged.ok) return opsRefusal(`repair: git add failed: ${staged.output}`)
    const commit = ports.run("git", ["commit", "-m", `chore(atlas): refresh Own snapshot for ${units.length} unit(s)`], cwd)
    if (!commit.ok) return opsRefusal(`repair: git commit failed: ${commit.output}`)
    const publication = publishRepair(ports, cwd, branch, head)
    if (!publication.ok) return opsRefusal(`repair: ${publication.output}`)
    published = publication.output
  } finally {
    rmSync(reviewed, { force: true })
    const removed = ports.run("git", ["worktree", "remove", "--force", checkout])
    if (!removed.ok) console.warn(`repair: temporary checkout needs cleanup: ${checkout}`)
  }
  if (remoteRef(ports, `refs/heads/${branch}`) !== published)
    return opsRefusal(`repair: remote branch ${branch} moved; no PR created`)
  if (!currentBase(ports, head)) return opsRefusal(`repair: origin/dev changed after push; no PR created for ${branch}`)
  const pr = ports.run("gh", [
    "pr",
    "create",
    "--base",
    "dev",
    "--head",
    branch,
    "--title",
    `chore(atlas): refresh Own snapshot (${units.length} unit(s))`,
    "--body",
    prBody(worklist),
  ])
  if (!pr.ok) return opsRefusal(`repair: branch ${branch} is pushed, and gh pr create failed: ${pr.output}; open the PR by hand`)
  return opsOutcome(REPAIR_INVARIANT, "the repair PR is open; it merges once own-snapshot-guard passes on it", [
    `branch: ${branch}`,
    ...units.map((unit) => `repaired ${unit}`),
    `pr: ${pr.output.trim()}`,
  ])
}

const OID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/

/** An empty string is absence; undefined means the remote query was inconclusive. */
function remoteRef(ports: RepairPorts, ref: string): string | undefined {
  const result = ports.run("git", ["ls-remote", "--heads", "origin", ref])
  if (!result.ok) return undefined
  if (result.output.trim() === "") return ""
  const [oid, name] = result.output.trimEnd().split("\t")
  return typeof oid === "string" && OID.test(oid) && name === ref ? oid : undefined
}

function publishRepair(ports: RepairPorts, cwd: string, branch: string, head: string): ToolRun {
  const ref = `refs/heads/${branch}`
  const candidate = ports.run("git", ["rev-parse", "HEAD"], cwd)
  if (!candidate.ok || !OID.test(candidate.output.trim())) return { ok: false, output: "cannot identify repair commit" }
  const oid = candidate.output.trim()
  const remote = remoteRef(ports, ref)
  if (remote === undefined) return { ok: false, output: "cannot inspect remote repair branch" }
  if (!currentBase(ports, head)) return { ok: false, output: "HEAD or origin/dev changed before publication" }
  if (remote === "") {
    if (remoteRef(ports, ref) !== "") return { ok: false, output: "remote repair branch appeared; retry without overwriting it" }
    // No force or reset. A non-fast-forward race is rejected by Git. Without
    // an atomic create-only server operation, a ref appearing at an ancestor
    // between this last query and push can still accept a fast-forward.
    const pushed = ports.run("git", ["push", "origin", `${oid}:${ref}`], cwd)
    return pushed.ok ? { ok: true, output: oid } : { ok: false, output: `git push failed: ${pushed.output}` }
  }
  const fetched = ports.run("git", ["fetch", "--no-tags", "--no-write-fetch-head", "origin", remote], cwd)
  if (!fetched.ok) return { ok: false, output: "cannot verify existing repair branch" }
  const parents = ports.run("git", ["rev-list", "--parents", "-n", "1", remote], cwd)
  const remoteTree = ports.run("git", ["rev-parse", `${remote}^{tree}`], cwd)
  const localTree = ports.run("git", ["rev-parse", `${oid}^{tree}`], cwd)
  if (!parents.ok || parents.output.trim() !== `${remote} ${head}` ||
      !remoteTree.ok || !localTree.ok || !OID.test(localTree.output.trim()) ||
      remoteTree.output.trim() !== localTree.output.trim())
    return { ok: false, output: "existing repair branch differs; refusing to push or open a PR" }
  return { ok: true, output: remote }
}

function currentBase(ports: RepairPorts, head: string): boolean {
  const remote = ports.run("git", ["ls-remote", "--exit-code", "origin", "refs/heads/dev"])
  return remote.ok && remote.output.trim() === `${head}\trefs/heads/dev` && ports.head() === head
}

/** The worklist rows, or why the file is not a worklist. */
function readWorklist(path: string): { units: readonly WorklistUnit[]; head: string | undefined } | string {
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"))
    const units = typeof value === "object" && value !== null && "units" in value ? value.units : undefined
    if (!Array.isArray(units) || !units.every(isWorklistUnit)) {
      return `${path} is not a worklist {units: [{unit, stale: [path]}]}`
    }
    if (new Set(units.map((row) => row.unit)).size !== units.length) return "duplicate worklist unit"
    const head = typeof value === "object" && value !== null && "head" in value ? value.head : undefined
    if (head !== undefined && (typeof head !== "string" || !OID.test(head)))
      return "invalid worklist head"
    return { units, head }
  } catch (error) {
    return `cannot read the worklist ${path}: ${error instanceof Error ? error.message : String(error)}`
  }
}

function isWorklistUnit(value: unknown): value is WorklistUnit {
  if (typeof value !== "object" || value === null) return false
  const row = value as Record<string, unknown>
  return (
    typeof row.unit === "string" &&
    (row.unit === "." || validPath(row.unit)) &&
    Array.isArray(row.stale) &&
    row.stale.length > 0 &&
    row.stale.every((path) => typeof path === "string" && validPath(path))
  )
}

function validPath(path: string): boolean {
  return !/[\\\x00-\x1f`*?\[\]]/.test(path) && !path.startsWith(":") &&
    path.split("/").every((part) => !["", ".", "..", ".git", ".atlas"].includes(part))
}

function prBody(worklist: readonly WorklistUnit[]): string {
  return [
    "Refreshes the Own snapshot for the units whose anchored source changed (R9, specs/atlas-ui/build/DECISIONS.md D24):",
    "",
    ...worklist.map((entry) => `- \`${entry.unit}\`: ${entry.stale.join(", ")}`),
    "",
    "Built by `atlas repair --worklist` from the live store (own-export, then scripts/materialize-own-snapshot.mjs). own-snapshot-guard must pass on this PR before it merges.",
  ].join("\n")
}
