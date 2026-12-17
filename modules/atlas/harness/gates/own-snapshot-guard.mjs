#!/usr/bin/env node
// OWN-SNAPSHOT is Genesis-owned source of truth for static Own skills. This gate recomposes every byte;
// receipts never certify themselves. It rejects missing/empty snapshots, output drift, stale source blobs,
// and files outside snapshot projection. It does not judge fact quality.
// `--worklist <file>` (R9, D24) also writes the deterministic stale-source worklist — {units: [{unit, stale: [path]}]},
// sorted — as soon as the snapshot parses, so a repair run (`atlas repair --worklist`) has its input even when the
// gate then fails. Set OWN_SNAPSHOT_GUARD_STATUS=classify to distinguish stale-only refusal (3) from invalid projection (1).

import { execFileSync } from "node:child_process"
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { pathToFileURL, fileURLToPath } from "node:url"
import { ownAnchorFile, ownPathKind, ownRevisionBlob, ownRevisionSource } from "../../scripts/git-source-root.mjs"

const ROOT = process.env.OWN_SNAPSHOT_GUARD_ROOT ??
  (process.env.ATLAS_SOURCE_ROOT === "." ? process.cwd() : fileURLToPath(new URL("../..", import.meta.url)))
const SNAPSHOT_REL = "OWN-SNAPSHOT.json"
const SKILLS_REL = join(".orchestra", "skills", "own")
const SNAPSHOT = join(ROOT, SNAPSHOT_REL)
const SKILLS = join(ROOT, SKILLS_REL)
const IMPLEMENTATION =
  process.env.OWN_SNAPSHOT_GUARD_IMPL ?? fileURLToPath(new URL("../../packages/retrieval/dist/src/own-snapshot.js", import.meta.url))

function files(dir) {
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  )) {
    const path = join(dir, entry.name)
    const stat = lstatSync(path)
    if (stat.isDirectory()) out.push(...files(path))
    else if (stat.isFile()) out.push({ path: relative(ROOT, path), content: readFileSync(path, "utf8") })
    else fail([`static Own tree contains symlink or special entry: ${relative(ROOT, path)}`])
  }
  return out
}

function git(args) {
  return execFileSync("git", ["--no-replace-objects", "-C", ROOT, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })
}

function currentBlob(path) {
  try {
    return git(["hash-object", "--no-filters", "--", path]).trim()
  } catch {
    return undefined
  }
}

function fail(issues, code = 1) {
  console.error("own-snapshot-guard: FAIL\n")
  for (const issue of issues) console.error(`  ✗ ${issue}`)
  process.exit(code)
}

// The only argument form: none, or exactly `--worklist <file>`. Anything else is a usage failure, not ignored.
const argv = process.argv.slice(2)
if (!(argv.length === 0 || (argv.length === 2 && argv[0] === "--worklist" && argv[1] !== "" && !argv[1].startsWith("-")))) {
  fail(["usage: own-snapshot-guard [--worklist <file>]"])
}
const WORKLIST = argv.length === 2 ? resolve(process.cwd(), argv[1]) : undefined

if (ownPathKind(ROOT, SNAPSHOT_REL) !== "file") fail(["missing OWN-SNAPSHOT.json or unsafe snapshot path"])
if (!["directory", "missing"].includes(ownPathKind(ROOT, ".orchestra/skills/own")))
  fail(["static Own tree contains symlink or special entry"])
if (!existsSync(IMPLEMENTATION))
  fail([
    `missing compiled Own snapshot contract: ${relative(ROOT, IMPLEMENTATION)}; run npm run typecheck before this gate`,
  ])

let contract
try {
  contract = await import(pathToFileURL(IMPLEMENTATION).href)
} catch (error) {
  fail([`cannot load compiled Own snapshot contract: ${error instanceof Error ? error.message : String(error)}`])
}

const snapshot = contract.parseOwnSnapshot(readFileSync(SNAPSHOT, "utf8"))
if (snapshot === undefined) fail([`${SNAPSHOT_REL} is malformed, empty, or has invalid units/source blobs`])
if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(snapshot.sourceRevision))
  fail([`snapshot sourceRevision is not an immutable lowercase full Git OID: ${snapshot.sourceRevision}`])

contract.exportOwnSnapshot({ snapshot: snapshot.snapshot, sourceRevision: snapshot.sourceRevision, units: snapshot.units })
if (WORKLIST !== undefined) {
  const units = snapshot.units
    .map((entry) => ({
      unit: entry.unit.id,
      stale: Object.entries(entry.sourceBlobs)
        .filter(([path, blob]) => !ownAnchorFile(ROOT, path) || currentBlob(path) !== blob)
        .map(([path]) => path)
        .sort(),
    }))
    .filter((entry) => entry.stale.length > 0)
    .sort((a, b) => (a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : 0))
  writeFileSync(WORKLIST, `${JSON.stringify({ units }, null, 2)}\n`, { flag: "wx" })
  console.log(`own-snapshot-guard: worklist — ${units.length} stale unit(s) written to ${WORKLIST}`)
}

try {
  execFileSync("git", ["--no-replace-objects", "-C", ROOT, "cat-file", "-e", `${snapshot.sourceRevision}^{commit}`], { stdio: "ignore" })
  execFileSync("git", ["--no-replace-objects", "-C", ROOT, "merge-base", "--is-ancestor", snapshot.sourceRevision, "HEAD"], { stdio: "ignore" })
} catch {
  fail([`snapshot sourceRevision is not a Git commit reachable from HEAD: ${snapshot.sourceRevision}`])
}

const source = ownRevisionSource(snapshot.sourceRevision, git)
const revisionIssues = []
for (const entry of snapshot.units) {
  for (const [path, blob] of Object.entries(entry.sourceBlobs)) {
    try {
      if (!ownAnchorFile(ROOT, path)) {
        revisionIssues.push(`source anchor is not a regular file: ${entry.unit.id} -> ${path}`)
        continue
      }
    } catch {
      revisionIssues.push(`source anchor is not a regular file: ${entry.unit.id} -> ${path}`)
      continue
    }
    if (ownRevisionBlob(source, path, git) !== blob) {
      revisionIssues.push(`snapshot revision blob drift: ${entry.unit.id} -> ${path}`)
    }
  }
}
if (revisionIssues.length > 0) fail(revisionIssues)

const projection = files(SKILLS)
const hashes = new Map()
const observed = (path) => {
  if (!hashes.has(path)) hashes.set(path, currentBlob(path))
  return hashes.get(path)
}
const result = contract.verifyStaticOwnSnapshot(snapshot, projection, observed)
if (result.status === "HOLD") {
  // Exit 3 is opt-in and never a pass. A structural error, a read failure or
  // simultaneous skill drift must not be misreported as repairable blob drift.
  const staleOnly = process.env.OWN_SNAPSHOT_GUARD_STATUS === "classify" &&
    result.issues.length > 0 && result.issues.every((issue) => issue.startsWith("source blob drift: ")) &&
    [...hashes.values()].every((hash) => typeof hash === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash))
  fail(result.issues, staleOnly ? 3 : 1)
}

if (result.status !== "READY") fail(["unexpected verification result"])

console.log(
  `own-snapshot-guard: OK — ${snapshot.units.length} Genesis unit(s), ${projection.length} static Own file(s), source blobs fresh. Snapshot facts/units/blobs exactly recompose committed skills.`,
)
