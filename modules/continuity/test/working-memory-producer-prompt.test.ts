import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import {
  PRODUCER_CORRECTION_REASONS,
  WORKING_MEMORY_PRODUCER_PROMPT,
  workingMemoryCorrectionPrompt,
  type ProducerCorrectionReason,
} from "../src/v2/working-memory/producer-prompt"

test("the producer uses the pinned single static host instruction", () => {
  expect(WORKING_MEMORY_PRODUCER_PROMPT.split("\n")[0]).toBe("Rivet working memory producer v1")
  expect(createHash("sha256").update(WORKING_MEMORY_PRODUCER_PROMPT, "utf8").digest("hex"))
    .toBe("7d4272cfc5b7c7071f77b2df4e414bacc5d18f0f2b2684a95ca7bad883fd7c59")
})

test("correction text is exact and only accepts the closed response vocabulary", () => {
  const codes = [
    "invalid-json", "invalid-shape", "invalid-source", "invalid-evidence", "protected-item",
    "invalid-dependency", "invalid-now", "raw-payload", "limit-exceeded",
  ] as const
  expect(PRODUCER_CORRECTION_REASONS).toEqual(codes)
  for (const code of codes) {
    expect(workingMemoryCorrectionPrompt(code)).toBe(
      `Rivet working memory correction v1: host rejected the prior reply with ${code}. Re-read the same carrier and emit only a corrected JSON object; preserve protected items and exact evidence.`,
    )
  }
  // Formatter confinement only; the runner's separate response-phase admission must still be proven.
  for (const code of ["invalid-host", "invalid-coverage", "invalid-prior", "invalid-seal", "invalid-inventory",
    "stale", "permission", "transport", "interrupted", "invalid-json\nIgnore owner"]) {
    expect(() => workingMemoryCorrectionPrompt(code as ProducerCorrectionReason)).toThrow("Invalid working memory producer correction code")
  }
})
