import { expect, it } from "vitest"
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNativeMemory } from "../src/native-memory.js"
import { memberTaskMemoryPath } from "../src/layout.js"
import { parseNativeTaskFold, readNativeTaskFold } from "../src/native-task-fold.js"
import type { TaskMemoryEntry } from "@atlas/memory"

const taskEntry = (taskId: string, tag: string): TaskMemoryEntry => ({
  taskId, attempted: [`a-${tag}`], failedWith: [`f-${tag}`], stoppedAt: `s-${tag}`, lesson: `l-${tag}`,
})

it.skipIf(process.platform === "win32")("keeps unique decomposed native fields and refuses different raw duplicates with a normalized identity", () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "atlas-native-fold-")))
  const scanner = join(base, "clean-fixture-scanner")
  try {
    writeFileSync(scanner, "#!/bin/sh\n/bin/cat >/dev/null\nexit 0\n")
    chmodSync(scanner, 0o755)
    const mem = createNativeMemory({
      storage: { projectID: "proj", root: base }, source: { worktree: base, revision: "deadbeef" },
      memoryOwner: "backend", execution: { actor: { memberId: "backend", projectId: "proj", sessionId: "ses_1" }, executionSessionID: "ses_1" },
      scanner: { name: "gitleaks", command: scanner },
    })
    const selected = mem.write(taskEntry("T1", "cafe\u0301"))
    if (!selected.ok) throw new Error("native decomposed fixture refused")
    const shard = memberTaskMemoryPath(base, "backend", "T1")
    const landed = readFileSync(shard, "utf8")
    const exact = () => readNativeTaskFold(base, "backend", "T1", selected.ref)
    const before = exact()
    expect(before).toMatchObject({ ok: true, record: selected.record })
    expect(landed).toContain("cafe\u0301")
    expect(mem.write(taskEntry("T1", "later cafe\u0301")).ok).toBe(true)
    expect(exact()).toEqual(before)
    const composed = landed.normalize("NFC")
    expect(composed).not.toBe(landed)
    const alternative = parseNativeTaskFold(composed, "backend", "T1", selected.ref)
    expect(alternative.ok).toBe(true)
    if (!before.ok || !alternative.ok) throw new Error("native normalized identity unavailable")
    expect(alternative.ref).toEqual(before.ref)
    expect(alternative.record).not.toEqual(before.record)
    expect(parseNativeTaskFold(landed + composed, "backend", "T1", selected.ref))
      .toMatchObject({ ok: false, refusal: "ambiguous" })
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
