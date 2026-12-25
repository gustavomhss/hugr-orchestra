import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { fileURLToPath } from "node:url"

const fixture = fileURLToPath(new URL("./fixture/rivet-operator-flow.ts", import.meta.url))
type Receipt = { phase: string; grant: Record<string, unknown>; database: string; attempts: number; blocked: string; providerTurns: number; atlasRoot: string; atlasActor: string; policySHA256: string }

test.skipIf(process.platform !== "linux")("real Board assignment, scanner snapshot and persistent launch-scope Rivet consent via public HTTP", async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "rivet-operator-")))
  const home = path.join(root, "home")
  await fs.mkdir(home)
  const env = {
    PATH: process.env.PATH ?? "", HOME: home, USERPROFILE: home,
    XDG_DATA_HOME: path.join(home, "data"), XDG_CACHE_HOME: path.join(home, "cache"),
    XDG_CONFIG_HOME: path.join(home, "config"), XDG_STATE_HOME: path.join(home, "state"),
    TMPDIR: root, TMP: root, TEMP: root, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig"),
    ORCHESTRA_DB: path.join(root, "operator.db"), ORCHESTRA_TEST_HOME: home, ORCHESTRA_INHERIT_CREDENTIALS: "0",
    ORCHESTRA_DISABLE_MODELS_FETCH: "true", ORCHESTRA_DISABLE_AUTOUPDATE: "true",
    ORCHESTRA_DISABLE_AUTOCOMPACT: "1", ORCHESTRA_RIVET_DECISION_CONTEXT: "off",
  }
  async function launch(phase: string, grant?: Record<string, unknown>): Promise<Receipt> {
    const proc = Bun.spawn([process.execPath, fixture, phase, root], { cwd: root,
      env: { ...env, ...(grant ? { ORCHESTRA_RIVET_ATLAS_CONTEXT: JSON.stringify(grant) } : {}) },
      stdin: "ignore", stdout: "pipe", stderr: "pipe" })
    const timeout = setTimeout(() => proc.kill(), 210_000)
    try {
      const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
      if (code !== 0) throw new Error("operator phase " + phase + " failed: " + stderr.slice(-8000) + "\n" + stdout.slice(-2000))
      const receipts = stdout.split("\n").filter((line) => line.startsWith("RIVET_OPERATOR_FLOW "))
      expect(receipts).toHaveLength(1)
      return JSON.parse(receipts[0]!.slice("RIVET_OPERATOR_FLOW ".length)) as Receipt
    } finally { clearTimeout(timeout) }
  }
  try {
    const assigned = await launch("assign")
    const granted = await launch("grant", assigned.grant)
    const withdrawn = await launch("withdraw")
    expect([assigned, granted, withdrawn].map((r) => r.grant)).toEqual([assigned.grant, assigned.grant, assigned.grant])
    expect([assigned, granted, withdrawn].map((r) => r.database)).toEqual(Array(3).fill(env.ORCHESTRA_DB))
    expect([assigned, granted, withdrawn].map((r) => r.attempts)).toEqual([1, 1, 1])
    expect([assigned, granted, withdrawn].map((r) => r.atlasRoot)).toEqual(Array(3).fill(path.join(root, "repo")))
    expect([assigned, granted, withdrawn].map((r) => r.atlasActor)).toEqual(Array(3).fill("fixture@example.invalid"))
    expect(assigned.policySHA256).toMatch(/^[0-9a-f]{64}$/)
    expect([assigned, granted, withdrawn].map((r) => r.policySHA256)).toEqual(Array(3).fill(assigned.policySHA256))
    expect([assigned, granted, withdrawn].map((r) => r.blocked)).toEqual([
      "origin-grant-unavailable", "origin-authority-unavailable", "origin-grant-unavailable",
    ])
    expect([assigned, granted, withdrawn].map((r) => r.providerTurns)).toEqual([1, 0, 0])
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}, 450_000)
