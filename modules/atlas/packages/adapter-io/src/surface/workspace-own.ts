// The workspace prepares native Own projections. This reader does not publish files or grant host authority.
import { lstatSync, readFileSync, realpathSync } from "node:fs"
import { isAbsolute, join, relative, resolve, sep } from "node:path"
import { inspectOwnSnapshot, materializeStaticOwnSnapshot, OWN_SNAPSHOT_PATH, verifyHostContext } from "@atlas/retrieval"
import type { StaticOwnFile, VerifiedHostContext } from "@atlas/retrieval"
import { composeRuntime } from "../compose.js"
import { buildOwnExport } from "../own-export.js"
import { headSha, runGit } from "../run-git.js"
import { TERRITORY_CATALOG_FILE } from "../territory-write.js"

export type WorkspaceOwn =
  | { readonly state: "ready"; readonly context: VerifiedHostContext; readonly files: readonly StaticOwnFile[] }
  | { readonly state: "blocked"; readonly reason: string; readonly details: readonly string[] }

/** Exact native validation, with current working bytes for every declared source anchor. */
export function prepareWorkspaceOwn(input: {
  readonly root: string; readonly projectId: string; readonly scope: string; readonly mode: "context" | "ownership"
}): WorkspaceOwn {
  try {
    if (input.scope !== "." && !canonical(input.scope)) return blocked("scope-path-invalid")
    const root = realpathSync(input.root)
    const head = headSha(root)
    if (!head) return blocked("repository-head-unavailable")
    const catalogContent = read(root, TERRITORY_CATALOG_FILE)
    const catalog: unknown = JSON.parse(catalogContent)
    const existing = input.mode === "context" ? read(root, OWN_SNAPSHOT_PATH) : undefined
    const built = input.mode === "ownership" ? build(root, input.scope) : undefined
    if (built?.state === "blocked") return built
    const snapshotContent = built?.snapshotContent ?? existing!
    const inspection = inspectOwnSnapshot(snapshotContent)
    if (inspection.status === "HOLD") return blocked(inspection.reason, inspection.evidence)
    if (inspection.sourcePaths.length > 5000 || inspection.artifactPaths.length > 1000)
      return blocked("ownership-read-limit")
    // An older published snapshot is usable only when its source revision is an ancestor of this checkout.
    runGit(root, ["merge-base", "--is-ancestor", inspection.sourceRevision, head])
    const files = built?.files ?? inspection.artifactPaths.map((path) => ({ path, content: read(root, path) }))
    const selfAnchored = built ? [...files, { path: OWN_SNAPSHOT_PATH, content: snapshotContent }]
      .filter((file) => inspection.sourcePaths.includes(file.path) && read(root, file.path) !== file.content) : []
    if (selfAnchored.length) return blocked("ownership-output-is-source-anchor", selfAnchored.map((file) => file.path))
    const currentBlobs = Object.fromEntries(inspection.sourcePaths.map((path) => [path, blob(root, path)]))
    const verification = verifyHostContext({ projectId: input.projectId, catalog, snapshotContent, files, currentBlobs })
    if (verification.status === "HOLD") return blocked(verification.reason, verification.evidence)
    if (!verification.context.units.some((unit) => unit.unit === input.scope)) return blocked("ownership-unit-unavailable", [input.scope])
    // A stable read is checked across all consumed bytes; no newer HEAD is silently substituted for a source anchor.
    if (headSha(root) !== head || read(root, TERRITORY_CATALOG_FILE) !== catalogContent)
      return blocked("ownership-changed-during-read")
    if (existing !== undefined && read(root, OWN_SNAPSHOT_PATH) !== existing)
      return blocked("ownership-changed-during-read")
    if (!built && files.some((file) => read(root, file.path) !== file.content))
      return blocked("ownership-changed-during-read")
    if (inspection.sourcePaths.some((path) => blob(root, path) !== currentBlobs[path]))
      return blocked("source-changed-during-read")
    return { state: "ready", context: verification.context,
      files: input.mode === "ownership" ? [...files, { path: OWN_SNAPSHOT_PATH, content: snapshotContent }] : [] }
  } catch (error) {
    return blocked("ownership-source-unavailable", [error instanceof Error ? error.message : String(error)])
  }
}

function build(root: string, scope: string) {
  const runtime = composeRuntime(root)
  if (runtime.readRefusal) return blocked("ownership-read-refused", [String(runtime.readRefusal)])
  const exported = buildOwnExport(root, runtime.own, [scope], { includeDrill: true })
  if (!exported.ok) return blocked("ownership-export-refused", [exported.reason])
  const output = materializeStaticOwnSnapshot(exported.snapshot)
  return { state: "ready" as const, snapshotContent: `${JSON.stringify(exported.snapshot, null, 2)}\n`,
    files: [...output.skills, output.coverage] }
}

function canonical(path: string) {
  return path.length > 0 && path.length < 4096 && !isAbsolute(path) && !path.includes("\\") &&
    !/[\x00-\x1f]/.test(path) && path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
}
function fenced(root: string, path: string) {
  if (!canonical(path)) throw new Error("Non-canonical ownership path")
  const target = resolve(root, path)
  const offset = relative(root, target)
  if (offset === ".." || offset.startsWith(`..${sep}`) || isAbsolute(offset)) throw new Error("Ownership path escapes project")
  let current = root
  const parts = path.split("/")
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i]!)
    const stat = lstatSync(current)
    if (stat.isSymbolicLink() || (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile()))
      throw new Error("Ownership source is not a regular confined file")
  }
  return target
}
function read(root: string, path: string) {
  const target = fenced(root, path)
  if (lstatSync(target).size > 4 * 1024 * 1024) throw new Error("Ownership artifact exceeds bounded reader")
  const content = readFileSync(target, "utf8")
  if (Buffer.byteLength(content) > 4 * 1024 * 1024) throw new Error("Ownership artifact changed size while reading")
  return content
}
function blob(root: string, path: string) {
  fenced(root, path)
  const hash = runGit(root, ["hash-object", "--no-filters", "--", path]).trim()
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(hash)) throw new Error("Ownership source blob unavailable")
  return hash
}
function blocked(reason: string, details: readonly string[] = []) {
  return { state: "blocked" as const, reason, details }
}
