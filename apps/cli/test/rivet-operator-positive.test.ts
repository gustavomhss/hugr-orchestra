import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { fileURLToPath } from "node:url"

const fixture = fileURLToPath(new URL("./fixture/rivet-operator-positive.ts", import.meta.url))
type Receipt = {
  phase: string; grant: Record<string, unknown>; database: string; sourceTurns: number; sourceReads: number;
  masks: number; checkpoint?: string; bundle?: string; visibilityChecks: number; physicalTurns: number; deliveredWires: number;
  admittedSession?: string; admittedInput?: string; previewDigest?: string; previewBytes: number;
  deliveredVariant?: string; deliveredBodySHA256?: string; unauthorizedStatus?: number;
  freshBlocked?: string; staleBlocked?: string; historicalReconciled?: boolean
}

test.skipIf(process.platform !== "linux")("positive durable operator restart: native private landing, actual HTTP origin admission, one delivery, revoked launch", async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "rivet-operator-positive-")))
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
    const child = Bun.spawn([process.execPath, fixture, phase, root], { cwd: root,
      env: { ...env, ...(grant ? { ORCHESTRA_RIVET_ATLAS_CONTEXT: JSON.stringify(grant) } : {}) },
      stdin: "ignore", stdout: "pipe", stderr: "pipe" })
    const timeout = setTimeout(() => child.kill(), 210_000)
    try {
      const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
      if (code !== 0) throw new Error("positive operator phase " + phase + " failed (" + code + "): " + stderr.slice(-8000) + "\n" + stdout.slice(-2000))
      const receipts = stdout.split("\n").filter((line) => line.startsWith("RIVET_OPERATOR_POSITIVE "))
      expect(receipts).toHaveLength(1)
      const receipt = JSON.parse(receipts[0]!.slice("RIVET_OPERATOR_POSITIVE ".length)) as Receipt
      console.log(receipts[0])
      return receipt
    } finally { clearTimeout(timeout) }
  }
  try {
    const assigned = await launch("assign")
    const landed = await launch("land", assigned.grant)
    const resumed = await launch("resume", assigned.grant)
    const withdrawn = await launch("withdraw")
    const all = [assigned, landed, resumed, withdrawn]
    expect(all.map((receipt) => receipt.grant)).toEqual(Array(4).fill(assigned.grant))
    expect(all.map((receipt) => receipt.database)).toEqual(Array(4).fill(env.ORCHESTRA_DB))
    expect(assigned.physicalTurns).toBe(0)
    expect(landed.sourceReads).toBeGreaterThan(1)
    expect(landed.sourceTurns).toBeGreaterThan(landed.sourceReads)
    expect(landed.physicalTurns).toBe(landed.sourceTurns)
    expect(landed.masks).toBeGreaterThan(0)
    expect(landed.visibilityChecks).toBeGreaterThanOrEqual(3)
    expect(landed.bundle).toMatch(/^[0-9a-f]{40}$/)
    expect(landed.checkpoint).toMatch(/^[0-9a-f]{64}$/)
    for (const receipt of [resumed, withdrawn]) {
      expect(receipt.bundle).toBe(landed.bundle)
      expect(receipt.checkpoint).toBe(landed.checkpoint)
      expect(receipt.admittedSession).toMatch(/^ses_/)
      expect(receipt.admittedInput).toMatch(/^msg_/)
      expect(receipt.previewDigest).toMatch(/^[0-9a-f]{64}$/)
    }
    expect(resumed.previewBytes).toBeGreaterThan(0)
    expect(resumed.physicalTurns).toBe(1)
    expect(resumed.deliveredWires).toBe(1)
    expect(resumed.deliveredVariant).toBe("fixture-approved-variant")
    expect(resumed.deliveredBodySHA256).toMatch(/^[0-9a-f]{64}$/)
    expect(resumed.unauthorizedStatus).toBe(401)
    expect(withdrawn.physicalTurns).toBe(0)
    expect(withdrawn.deliveredWires).toBe(0)
    expect(withdrawn.admittedSession).toBe(resumed.admittedSession)
    expect(withdrawn.admittedInput).toBe(resumed.admittedInput)
    expect(withdrawn.previewDigest).toBe(resumed.previewDigest)
    expect(withdrawn).toMatchObject({ freshBlocked: "origin-grant-unavailable", staleBlocked: "origin-grant-unavailable",
      historicalReconciled: true })
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}, 900_000)
