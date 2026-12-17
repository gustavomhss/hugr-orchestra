import { afterEach, expect, it } from "vitest"
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const temp: string[] = []
afterEach(() => { for (const dir of temp.splice(0)) rmSync(dir, { recursive: true, force: true }) })

it("reviews pinned #2042 evidence without inventing product authorization", async () => {
  const script = "../../../scripts/own-pilot.mjs"
  const { pilotPaths, pilot2042, pilotSnapshot } = await import(script)
  const root = fileURLToPath(new URL("../../../../../", import.meta.url))
  const dir = mkdtempSync(join(tmpdir(), "own-pilot-"))
  temp.push(dir)
  for (const path of pilotPaths) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    copyFileSync(join(root, path), join(dir, path))
  }
  const revision = "0bd38d75de14573af074d1fa05457e7341f1c5ea"
  const candidate = pilot2042(dir, revision)
  expect(candidate.status).toBe("HOLD")
  expect(candidate.units).toHaveLength(2)
  for (const unit of candidate.units) {
    expect(unit.owner).toBeNull()
    expect(unit.ratification).toBeNull()
    expect(unit.sources).toHaveLength(4)
  }
  const snapshot = pilotSnapshot(dir, revision)
  expect(snapshot).toEqual(pilotSnapshot(dir, revision))
  expect(snapshot.units[0].pack.advisory[0].claim).toContain("CLI retains lifecycle")
  expect(snapshot.units[1].pack.advisory[0].claim).toContain("Desktop-owned sidecar first")
  writeFileSync(join(dir, "apps/cli/src/services/daemon.ts"), "changed")
  expect(() => pilotSnapshot(dir, revision)).toThrow("pilot source drift")
})
