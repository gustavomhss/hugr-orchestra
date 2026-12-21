// harness/gates/ears-coamend-base-discovery.test.mjs — regression teeth for default-branch discovery.
//
// The production repository's default branch is `dev`. This test proves the diff gate does not silently
// assume `origin/master`, while preserving its fail-closed CI behavior when no valid base ref is present.

import { describe, it, expect } from "vitest"
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const GATE = join(dirname(fileURLToPath(import.meta.url)), "ears-coamend-guard.mjs")

const block = (ears, clause) =>
  [
    "## Requirements",
    "",
    "### REQ-TOOLS-6b — base discovery",
    "source: INV-X @ reference/x.md#x",
    ears,
    `normative-clause: "${clause}"`,
    "",
  ].join("\n")

const git = (root, args) =>
  execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  })

function setup() {
  const root = mkdtempSync(join(tmpdir(), "atlas-coamend-base-"))
  const reqDir = join(root, "docs", "requirements")
  mkdirSync(reqDir, { recursive: true })
  const file = join(reqDir, "req-fix.md")

  git(root, ["init", "-q"])
  git(root, ["config", "user.email", "t@t"])
  git(root, ["config", "user.name", "t"])
  writeFileSync(
    file,
    block(
      "The `atlas-query` tool shall return a single `≤ ~2K` band.",
      "return a `≤ ~2K` pack of `tier≥T1` invariants",
    ),
  )
  git(root, ["add", "-A"])
  git(root, ["commit", "-q", "-m", "base"])
  const base = git(root, ["rev-parse", "HEAD"]).trim()

  // Working-tree amendment: both the normative clause and its EARS restatement move together.
  writeFileSync(
    file,
    block(
      "The `atlas-query` tool shall return a governing band beside a separately capped advisory band.",
      "return a `≤ ~2K` governing pack beside an ADVISORY band",
    ),
  )
  return { base, root }
}

function runGate(root) {
  const env = {
    ...process.env,
    CI: "1",
    EARS_COAMEND_ROOT: root,
    GITHUB_BASE_REF: "",
  }
  delete env.EARS_COAMEND_BASE
  try {
    const stdout = execFileSync(process.execPath, [GATE], {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
    return { code: 0, out: stdout }
  } catch (error) {
    return {
      code: error.status ?? -1,
      out: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    }
  }
}

describe("#198 base discovery — current default branch and fail-closed CI", () => {
  it("uses origin/dev when origin/master and origin/HEAD are absent", () => {
    const { base, root } = setup()
    try {
      git(root, ["update-ref", "refs/remotes/origin/dev", base])
      const result = runGate(root)
      expect(result.code, result.out).toBe(0)
      expect(result.out).toContain(`since ${base.slice(0, 8)}`)
      expect(result.out).toContain("(base: origin/dev)")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("still fails closed in CI when no PR/default-branch ref can be resolved", () => {
    const { root } = setup()
    try {
      const result = runGate(root)
      expect(result.code).not.toBe(0)
      expect(result.out).toContain("could not resolve a merge base")
      expect(result.out).toContain("origin/dev")
      expect(result.out).toContain("EARS_COAMEND_BASE")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
