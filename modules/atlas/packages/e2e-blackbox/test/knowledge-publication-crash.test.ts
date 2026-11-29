import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { runNodeProbe } from "../src/harness.js"

const child = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "test", "knowledge-crash-child.js")

describe.skipIf(process.platform !== "linux")("knowledge publication survives actual SIGKILL", () => {
  it.each(["cas", "committed", "blob", "log", "acknowledged"])("recovers after the %s boundary", (phase) => {
    const repo = mkdtempSync(join(tmpdir(), "atlas-killed-export-"))
    try {
      const killed = runNodeProbe(child, [repo, phase], repo)
      expect(killed.error, killed.stderr).toBeUndefined()
      expect(killed.signal, killed.stderr).toBe("SIGKILL")
      expect(killed.exitCode).toBeNull()

      const inspected = runNodeProbe(child, [repo, "inspect"], repo)
      expect(inspected.exitCode, inspected.stderr).toBe(0)
      expect(JSON.parse(inspected.stdout)).toEqual({
        rows: phase === "cas" ? 0 : 1,
        pending: phase === "cas" || phase === "acknowledged" ? 0 : 1,
      })

      const recovered = runNodeProbe(child, [repo, "recover", phase], repo)
      expect(recovered.exitCode, recovered.stderr).toBe(0)
      const result = JSON.parse(recovered.stdout) as {
        recovered: { status: string; pending: number }
        replayed: { applied: number; staged: number; missing: number; rejected: number }
        entries: unknown[]
      }
      expect(result.recovered).toMatchObject({ status: "exported", pending: 0 })
      expect(result.replayed).toEqual({ applied: phase === "cas" ? 0 : 1, staged: 0, missing: 0, rejected: 0 })
      expect(result.entries).toHaveLength(phase === "cas" ? 0 : 1)
      if (phase !== "cas") expect(result.entries[0]).toMatchObject({ seat: "backend",
        at: "2026-11-28T20:00:00.000Z", source: { card: "C-crash", attempt: "a1" } })
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  })
})
