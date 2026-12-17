import { id } from "@atlas/kernel"
// @atlas/adapter-io — src/own-export.ts  (R7 / D21: the reviewed Own snapshot, built from the live store)
//
// `scripts/materialize-own-snapshot.mjs` writes OWN-SNAPSHOT.json and the static Own skills from a REVIEWED snapshot
// file, and refuses input from `.atlas/`. This module builds that input from the live store: each named unit's pack is
// the composed `own` leg's briefing (the one `atlas own` serves), anchored to every regular file git tracks under the
// unit at HEAD — conservative whole-file freshness (own-protocol, "CI Freshness Path"). The materializer replaces the
// WHOLE snapshot, so every committed unit that is not named is carried unchanged. `exportOwnSnapshot`
// (@atlas/retrieval) judges the result and names every fact that is not FRESH.

import { existsSync, lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { exportOwnSnapshot, OWN_SNAPSHOT_PATH, parseOwnSnapshot } from "@atlas/retrieval"
import type { OwnPackPlus, OwnSnapshot, OwnSnapshotUnit, OwnUnit } from "@atlas/retrieval"
import type { OwnLeg } from "./own-source.js"
import { prepareHostReview, reviewedHostExport } from "./own-review.js"
import { headSha, runGit } from "./run-git.js"

export type OwnExport =
  | {
      readonly ok: true
      readonly snapshot: OwnSnapshot
      readonly rebuilt: readonly string[]
      readonly carried: readonly string[]
    }
  | { readonly ok: false; readonly reason: string }

export type OwnReviewPreparation =
  | { readonly ok: true; readonly preparation: ReturnType<typeof prepareHostReview> }
  | { readonly ok: false; readonly reason: string }

/** Prepare metadata only. Never read relation decisions or produce a materializer input. */
export function buildOwnReviewPreparation(
  repoPath: string, own: OwnLeg, units: readonly string[], projectId: string,
): OwnReviewPreparation {
  const head = headSha(repoPath)
  if (head === undefined) return { ok: false, reason: "no readable HEAD commit" }
  try {
    const priorEntry = runGit(repoPath, ["ls-tree", head, "--", OWN_SNAPSHOT_PATH])
    const prior = /^100(?:644|755) blob /.test(priorEntry)
      ? parseOwnSnapshot(runGit(repoPath, ["show", `${head}:${OWN_SNAPSHOT_PATH}`]))
      : undefined
    if (priorEntry !== "" && prior === undefined) return { ok: false, reason: "malformed prior Own snapshot at HEAD" }
    const preparation = prepareHostReview(repoPath, head, projectId, own, units, prior?.units ?? [], blobsAt(repoPath, head, "."))
    if (headSha(repoPath) !== head) return { ok: false, reason: "ownership HEAD moved during preparation" }
    return { ok: true, preparation }
  } catch {
    return { ok: false, reason: "cannot verify the host territory catalog or inventory at HEAD; verify the project id and committed inputs" }
  }
}

/** Build the reviewed snapshot for `units` (repository paths relative to `repoPath`). Writes nothing.
 * A host publication includes the actual advertised drill closure, bounded to its 999 skill-file limit. */
export function buildOwnExport(
  repoPath: string,
  own: OwnLeg,
  units: readonly string[],
  options: { readonly includeDrill?: boolean; readonly hostProjectId?: string } = {},
): OwnExport {
  const head = headSha(repoPath)
  if (head === undefined) return { ok: false, reason: `'${repoPath}' has no readable HEAD commit` }
  const committed = committedSnapshot(repoPath)
  if (committed === "malformed") {
    return { ok: false, reason: `${OWN_SNAPSHOT_PATH} exists and does not parse; fix or remove it before exporting` }
  }
  if (options.hostProjectId !== undefined) {
    try {
      const result = reviewedHostExport(repoPath, head, options.hostProjectId, own, units, committed?.units ?? [], blobsAt(repoPath, head, "."))
      const snapshot = exportOwnSnapshot({
        snapshot: "atlas-own-reviewed:" + head + ":" + id({ payload: JSON.stringify(result.units) }), sourceRevision: head, units: result.units,
      })
      if (headSha(repoPath) !== head) return { ok: false, reason: "ownership HEAD moved during export" }
      return { ok: true, snapshot, rebuilt: result.rebuilt, carried: result.carried }
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : "ownership review failed" }
    }
  }
  const packs = new Map<string, { unit: OwnUnit; pack: OwnPackPlus }>(
    [...new Set(units)].sort().map((unit) => [
      unit,
      {
        unit: { level: "module", id: unit, grounding: treeAt(repoPath, head, unit) },
        pack: own(unit).pack,
      },
    ]),
  )
  if (options.includeDrill) {
    // Map iteration visits newly appended units too. Read each native pack once; never remove its drill pointers
    // or claim that a static package is closed while an advertised auxiliary is missing.
    if (packs.size > 999) return { ok: false, reason: "ownership drill closure exceeds 999 units" }
    for (const entry of packs.values()) {
      for (const unit of entry.pack.drill.finer) {
        if (packs.has(unit.id)) continue
        if (packs.size >= 999) return { ok: false, reason: "ownership drill closure exceeds 999 units" }
        packs.set(unit.id, { unit, pack: own(unit.id).pack })
      }
    }
  }
  const named = [...packs.keys()].sort()
  const rebuilt = named.map((name): OwnSnapshotUnit => {
    const entry = packs.get(name)!
    // A folded symbol's source is its containing file. Keep the native unit/grounding identity and anchor
    // conservatively to the whole tracked file, rather than asking Git for a nonexistent `file::symbol` path.
    const source = options.includeDrill ? name.split("::")[0]! : name
    return { unit: entry.unit, sourceBlobs: blobsAt(repoPath, head, source), pack: entry.pack }
  })
  const empty = rebuilt.filter((entry) => Object.keys(entry.sourceBlobs).length === 0).map((entry) => entry.unit.id)
  if (empty.length > 0) {
    return { ok: false, reason: `no tracked file at HEAD under: ${empty.join(", ")} — a unit is a repository path` }
  }
  const carried = (committed?.units ?? []).filter((entry) => !named.includes(entry.unit.id))
  if (options.includeDrill && rebuilt.length + carried.length > 999)
    return { ok: false, reason: "ownership export exceeds 999 units including carried units" }
  const all = [...rebuilt, ...carried].sort((a, b) => (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0))
  if (all.some((entry) => Object.keys(entry.sourceBlobs).some((path) =>
    path === OWN_SNAPSHOT_PATH || path.startsWith(".orchestra/skills/own/"))))
    return { ok: false, reason: "generated ownership output cannot be its own anchor" }
  try {
    const snapshot = exportOwnSnapshot({ snapshot: `atlas-own-export:${head}`, sourceRevision: head, units: all })
    return { ok: true, snapshot, rebuilt: named, carried: carried.map((entry) => entry.unit.id) }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** The committed snapshot at the repository root, none when absent, or "malformed". */
function committedSnapshot(repoPath: string): OwnSnapshot | undefined | "malformed" {
  const path = join(repoPath, OWN_SNAPSHOT_PATH)
  if (!existsSync(path)) return undefined
  if (!lstatSync(path).isFile()) return "malformed"
  return parseOwnSnapshot(readFileSync(path, "utf8")) ?? "malformed"
}

/** Every regular file git tracks under `unit` at `head`: path (relative to `repoPath`) → blob id. Symlinks, submodules
 *  and `.atlas/` paths are left out — the materializer refuses all three as anchors. */
function blobsAt(repoPath: string, head: string, unit: string): Record<string, string> {
  const entries = runGit(repoPath, ["ls-tree", "-r", "-z", head, "--", unit])
    .split("\0")
    .filter((line) => line !== "")
    .map((line) => {
      const tab = line.indexOf("\t")
      const meta = line.slice(0, tab).split(" ")
      return { mode: meta[0] ?? "", type: meta[1] ?? "", blob: meta[2] ?? "", path: line.slice(tab + 1) }
    })
  return Object.fromEntries(
    entries
      .filter((entry) => entry.type === "blob" && entry.mode !== "120000" && !entry.path.split("/").includes(".atlas"))
      .map((entry) => [entry.path, entry.blob]),
  )
}

/** The unit's git tree id at `head` — its structural identity — or null when git has none. */
function treeAt(repoPath: string, head: string, unit: string): string | null {
  try {
    return runGit(repoPath, ["rev-parse", `${head}:./${unit === "." ? "" : unit}`]).trim()
  } catch {
    return null
  }
}
