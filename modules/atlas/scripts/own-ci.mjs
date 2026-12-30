// D24/D25. No store is opened. CLI writes only public, path-based review/repair inputs.
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

function read(path) {
  if (!lstatSync(path).isFile()) throw new Error("Own input must be a regular file")
  return readFileSync(path, "utf8")
}

function write(path, data) {
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx" })
}

// The separate snapshot guard verifies ancestry, every Git blob, current bytes and byte-for-byte recomposition.
// Recheck the canonical catalog before accepting even a structurally correct snapshot. This is an integrity
// check, NOT a claim about ratification or access by a session: Maestro binds the actual project at read time.
async function checkCatalog(report, reviewRoot) {
  const { territoryCatalog } = await import("../packages/retrieval/dist/src/host-context.js")
  const input = JSON.parse(read("TERRITORY-CATALOG.json"))
  const catalog = territoryCatalog(input.projectId, input)
  if (!report) return
  const { verifyHostReview } = await import("../packages/adapter-io/dist/src/own-review.js")
  const { parseOwnSnapshot } = await import("../packages/retrieval/dist/src/own-snapshot.js")
  const snapshot = parseOwnSnapshot(read("OWN-SNAPSHOT.json"))
  if (!snapshot) throw new Error("Host snapshot is malformed")
  verifyHostReview(reviewRoot, catalog.projectId, snapshot)
}

export function validateReport(report, base, head) {
  if (report.version !== 1 || report.base !== base || report.head !== head)
    throw new Error("Structural queue does not describe this comparison")
  for (const key of ["affected", "removed", "dependents", "missing", "extra", "unanchored", "orphaned"]) {
    if (!Array.isArray(report[key])) throw new Error("Missing field: " + key)
  }
}

/** A fully refreshed merge needs no new PR even though its diff is nonempty. Only known live units
 * enter repair. Removed or never-ratified units must first be handled by a separate governance decision. */
export function repairQueue(report, source) {
  const reasons = new Map()
  const add = (unit, path) => {
    if (!Object.hasOwn(report.members, unit) || report.missing.includes(unit)) return
    if (!reasons.has(unit)) reasons.set(unit, new Set())
    reasons.get(unit).add(path)
  }
  for (const row of source.units) {
    for (const path of row.stale) add(row.unit, path)
  }
  const gaps = new Set(report.unanchored)
  for (const [unit, files] of Object.entries(report.members)) {
    for (const file of files) if (gaps.has(file)) add(unit, file)
  }
  if (reasons.size > 0) {
    const causes = [...new Set([...reasons.values()].flatMap(paths => [...paths]))].sort()
    for (const unit of report.dependents) {
      for (const file of causes) add(unit, file)
    }
  }
  return {
    head: report.head,
    units: [...reasons.keys()].sort().map(unit => ({ unit, stale: [...reasons.get(unit)].sort() })),
  }
}

async function main([out, base, head, mode, operation, errors, reviewRoot]) {
  const report = JSON.parse(read(join(out, "structural.json")))
  validateReport(report, base, head)
  for (const key of ["affected", "removed", "dependents", "missing", "extra", "unanchored", "orphaned"])
    console.log("%s: %d", key, report[key].length)
  if (mode === "bootstrap") {
    if (existsSync("TERRITORY-CATALOG.json")) await checkCatalog()
    console.log("No host snapshot. Structural inventory only; publication remains on hold.")
    return
  }
  if (mode !== "host") throw new Error("Expected bootstrap or host")
  const queue = repairQueue(report, JSON.parse(read(join(out, "host-worklist.json"))))
  if (report.missing.length || report.extra.length)
    throw new Error("Host membership differs from inventory. Review additions and retirements before repair.")
  // Never send a PR merge ref to atlas repair. Missing declarations, corrupt bytes and orphans
  // need review; even a valid queue then cannot certify a publishable refresh of this tree.
  // Do not recompute decisions over new bytes to validate an old projection. Record review inputs first.
  try {
    await checkCatalog(report, reviewRoot)
  } catch (error) {
    write(join(out, "host-review.json"), queue)
    throw error
  }
  const valid = errors === "0" && !report.drift && report.orphaned.length === 0
  const postMerge = operation === "worklist" && valid
  write(join(out, postMerge ? "host-repair.json" : "host-review.json"), queue)
  if (!valid || (report.unanchored.length && (!postMerge || !queue.units.length)))
    throw new Error("Host anchors differ from inventory; see structural and repair queues.")
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await main(process.argv.slice(2))
