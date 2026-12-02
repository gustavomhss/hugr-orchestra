// The verification verdict and ReadManifest must consume the same captured SCIP bytes.
// This controlled corpus exercises cache poisoning; it is not a production coverage claim.
import { copyFileSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { deserializeSCIP, serializeSCIP } from "@c4312/scip"
import { id } from "@atlas/kernel"
import { afterEach, describe, expect, it } from "vitest"
import { readScip } from "../src/scip.js"
import { openSurface } from "../src/surface/index.js"
import { makeFixRepo } from "./harness/fix-repo.js"
import { makeFixScip, SYM_GREET } from "./harness/fix-scip.js"

const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()))
const options = { projectId: "project-verify-read", accessContextId: "local-project-read" }

function fixture() {
  const repo = makeFixRepo()
  const scip = makeFixScip()
  cleanups.push(repo.cleanup, scip.cleanup)
  mkdirSync(join(repo.repoPath, ".atlas"), { recursive: true })
  const indexPath = join(repo.repoPath, ".atlas/index.scip")
  copyFileSync(scip.scipPath, indexPath)
  // Use an exactly representable timestamp before priming the general reader's mtime/size cache.
  const timestamp = new Date("2026-01-01T00:00:00.000Z")
  utimesSync(indexPath, timestamp, timestamp)
  return { surface: openSurface(repo.repoPath, options), indexPath }
}

describe("surface verifyRead — consumed index identity", () => {
  it("binds a changed verdict to changed bytes even while the general reader retains a same-size/mtime entry", () => {
    const input = fixture()
    const cached = readScip(input.indexPath)
    const query = { kind: "dependency" as const, target: SYM_GREET, scope: "src/app.ts" }
    const cold = input.surface.snapshot()
    const warm = input.surface.snapshot()
    if (cold.state !== "ok" || warm.state !== "ok") throw new Error("controlled Atlas store missing")
    expect(warm.readManifest.manifestId).toBe(cold.readManifest.manifestId)
    expect(warm.readManifest.index?.artifacts.find((artifact) => artifact.path === ".atlas/index.scip")?.digest)
      .toBe(String(id({ bytes: readFileSync(input.indexPath).toString("hex") })))
    const before = input.surface.verifyRead(query)
    expect(before.state).toBe("ok")
    if (before.state !== "ok") throw new Error("controlled Atlas store missing")
    expect(before.snapshot.readManifest.manifestId).toBe(warm.readManifest.manifestId)
    expect(before.verification).toMatchObject({ state: "ok", ok: true, data: { verdict: "proven" } })
    const preserved = JSON.stringify(before)
    const oldStat = statSync(input.indexPath)
    const replacement = deserializeSCIP(readFileSync(input.indexPath))
    replacement.documents[1]!.relativePath = "src/new.ts"
    const bytes = serializeSCIP(replacement)
    writeFileSync(input.indexPath, bytes)
    utimesSync(input.indexPath, oldStat.atime, oldStat.mtime)
    expect(statSync(input.indexPath).size).toBe(oldStat.size)
    expect(statSync(input.indexPath).mtimeMs).toBe(oldStat.mtimeMs)
    expect(readScip(input.indexPath)).toEqual(cached)
    expect(cached.documents[1]?.relativePath).toBe("src/app.ts")

    const changed = input.surface.snapshot()
    if (changed.state !== "ok") throw new Error("controlled Atlas store missing")
    expect(changed.readManifest.manifestId).not.toBe(warm.readManifest.manifestId)
    expect(input.surface.snapshot()).toEqual(changed)
    const after = input.surface.verifyRead(query)
    if (after.state !== "ok") throw new Error("controlled Atlas store missing")
    expect(after.verification).toMatchObject({ state: "ok", ok: true, data: { verdict: "abstain" } })
    expect(after.snapshot.readManifest.code?.revision).toBe(before.snapshot.readManifest.code?.revision)
    expect(after.snapshot.readManifest.index?.digest).not.toBe(before.snapshot.readManifest.index?.digest)
    expect(after.snapshot.readManifest.manifestId).not.toBe(before.snapshot.readManifest.manifestId)
    expect(after.snapshot.readManifest.manifestId).toBe(changed.readManifest.manifestId)
    expect(after.snapshot.readManifest.index?.artifacts.find((artifact) => artifact.path === ".atlas/index.scip")?.digest)
      .toBe(String(id({ bytes: Buffer.from(bytes).toString("hex") })))
    expect(after.snapshot.catalog.manifestId).toBe(after.snapshot.readManifest.manifestId)
    expect(after.snapshot.catalog.edges.filter((edge) => edge.relation === "depends-on"))
      .toEqual([{ from: "src/new.ts", to: "src/util.ts", relation: "depends-on", source: "code-index" }])
    expect(JSON.stringify(before)).toBe(preserved)

    const witnessed = input.surface.verifyRead({ ...query, scope: "src/new.ts" })
    if (witnessed.state !== "ok") throw new Error("controlled Atlas store missing")
    expect(witnessed.verification).toMatchObject({ state: "ok", ok: true, data: { verdict: "proven" } })
    expect(witnessed.snapshot.readManifest.manifestId).toBe(after.snapshot.readManifest.manifestId)
    expect(witnessed.snapshot.readManifest.index?.sourceRevision).toBeNull()
    expect(witnessed.snapshot.readManifest.consistency.state).toBe("mixed")
  })

  it("refuses corrupted captured bytes instead of proving from an older cached index", () => {
    const input = fixture()
    readScip(input.indexPath)
    input.surface.snapshot()
    input.surface.snapshot()
    writeFileSync(input.indexPath, Buffer.from([255, 255, 255]))
    const result = input.surface.verifyRead({ kind: "dependency", target: SYM_GREET, scope: "src" })
    if (result.state !== "ok") throw new Error("controlled Atlas store missing")
    expect(result.snapshot.readManifest.index?.state).toBe("unreadable")
    expect(result.verification).toMatchObject({ state: "ok", ok: false, rejected: "index-identity-unavailable" })
    if (result.verification.state !== "ok") throw new Error("controlled verification result missing")
    expect(result.verification.data).toBeUndefined()
  })
})
