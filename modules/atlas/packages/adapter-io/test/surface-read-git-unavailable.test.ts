import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { withDrift } from "../src/surface/read-git.js"
import type { PendingFact } from "../src/surface/read-store.js"
import type { AtlasFact } from "../src/surface/types.js"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function pending(storedFreshness: string | null): PendingFact {
  const fact: AtlasFact = {
    key: `fact-${storedFreshness ?? "unknown"}`,
    hash: "a".repeat(64),
    claim: "a claim",
    file: "src/a.ts",
    family: "advisory",
    tier: "T1",
    scope: "src",
    derivedAt: "01234567",
    subtree: "",
    obvious: null,
    promoted: true,
    why: null,
    kind: "advisory",
    authoring: null,
    storedFreshness,
    obviousBy: null,
    anchor: null,
    slot: null,
    seal: null,
    supersededBy: null,
    sameAs: null,
    provenance: null,
  }
  return { fact, rev: "0123456789abcdef0123456789abcdef01234567" }
}

describe("surface read-git — unavailable repository currentness", () => {
  it("overrides stored FRESH when HEAD is unavailable, while an already unknown row stays unknown", () => {
    const root = mkdtempSync(join(tmpdir(), "atlas-no-git-"))
    dirs.push(root)
    const rows = withDrift(root, [pending("FRESH"), pending(null)])
    expect(rows).toHaveLength(2)
    const fresh = rows[0]!
    const unknown = rows[1]!
    expect(fresh.drift).toEqual({ hunks: [], stat: "repository HEAD unavailable", commits: [] })
    expect("drift" in unknown).toBe(false)
  })
})
