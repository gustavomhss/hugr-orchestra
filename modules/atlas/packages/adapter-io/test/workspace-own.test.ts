import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { materializeStaticOwnSnapshot, parseOwnSnapshot, publishTerritoryCatalog } from "@atlas/retrieval"
import { prepareWorkspaceOwn } from "../src/surface/workspace-own.js"
import { runGit } from "../src/run-git.js"

let root = ""
let skill = ""
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "atlas-workspace-own-"))
  mkdirSync(join(root, "src"))
  writeFileSync(join(root, "src/a.ts"), "export const answer = 42\n")
  runGit(root, ["init"])
  runGit(root, ["add", "src/a.ts"])
  runGit(root, ["-c", "user.name=Atlas fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "source fixture"])
  const revision = runGit(root, ["rev-parse", "HEAD"]).trim()
  const content = JSON.stringify({ schemaVersion: 1, snapshot: "reviewed-fixture", sourceRevision: revision, units: [{
    unit: { level: "module", id: "src", grounding: runGit(root, ["rev-parse", "HEAD:src"]).trim() },
    sourceBlobs: { "src/a.ts": runGit(root, ["hash-object", "--no-filters", "src/a.ts"]).trim() },
    pack: { unit: "src", invariants: [{ nodeId: "fixture-invariant", tier: "T1", claim: "The fixture value is anchored.", freshness: "FRESH" }],
      shape: { contents: ["src/a.ts"], owner: "backend", tier: "T1" }, edges: { dependencies: [], dependents: [] },
      gotchas: [], memory: null, drill: { finer: [], refresh: { pull: "poke:src" }, complement: { pull: "relate:src" } },
      grounding: { source: "tree" }, tokenEstimate: 32, manifest: { pointers: [], truncated: false },
      pullReachable: [], advisory: [], advisoryDropped: 0 },
  }] })
  const snapshot = parseOwnSnapshot(content)
  if (!snapshot) throw new Error("Native snapshot fixture failed validation")
  const projected = materializeStaticOwnSnapshot(snapshot)
  for (const file of [...projected.skills, projected.coverage]) {
    mkdirSync(dirname(join(root, file.path)), { recursive: true })
    writeFileSync(join(root, file.path), file.content)
  }
  skill = projected.skills[0]!.path
  writeFileSync(join(root, "OWN-SNAPSHOT.json"), content)
  writeFileSync(join(root, "TERRITORY-CATALOG.json"), JSON.stringify(publishTerritoryCatalog("fixture-project", [
    { name: "source", owner: "backend", tier: "T1", globs: ["src/**"] },
  ])))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
const read = (projectId = "fixture-project") => prepareWorkspaceOwn({ root, projectId, scope: "src", mode: "context" })

describe("workspace Own uses native verification against the actual source", () => {
  it("prepares exactly verified context and refuses a different host project", () => {
    const result = read()
    expect(result.state).toBe("ready")
    if (result.state !== "ready") throw new Error("Native context should verify")
    expect(result.context.units[0]!.content).toBe(readFileSync(join(root, skill), "utf8"))
    expect(result.files).toEqual([])
    expect(read("foreign-project")).toMatchObject({ state: "blocked", reason: "boundary-invalid" })
  })
  it("refuses source changes that have not advanced HEAD", () => {
    writeFileSync(join(root, "src/a.ts"), "export const answer = 43\n")
    const result = read()
    expect(result).toMatchObject({ state: "blocked", reason: "artifacts-invalid" })
    if (result.state === "blocked") expect(result.details.join("\n")).toContain("source blob drift")
  })
  it("refuses edited static bytes rather than treating their receipt as authority", () => {
    writeFileSync(join(root, skill), readFileSync(join(root, skill), "utf8") + "\nUnreviewed addition\n")
    expect(read()).toMatchObject({ state: "blocked", reason: "artifacts-invalid" })
  })
  it.skipIf(process.platform === "win32")("refuses symlinked source anchors", () => {
    writeFileSync(join(root, "elsewhere.ts"), readFileSync(join(root, "src/a.ts")))
    rmSync(join(root, "src/a.ts"))
    symlinkSync(join(root, "elsewhere.ts"), join(root, "src/a.ts"))
    expect(read()).toMatchObject({ state: "blocked", reason: "ownership-source-unavailable" })
  })
})
