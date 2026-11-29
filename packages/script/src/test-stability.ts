export type Case = {
  readonly id: string; readonly file: string; readonly title: string; readonly critical: boolean;
  readonly outcome: "expected" | "unexpected" | "flaky" | "skipped";
  readonly attempts: number;
}
export type Baseline = { readonly id: string; readonly owner: string; readonly reason: string; readonly expiresAt: string }

export function baseline(value: unknown, now: number): ReadonlyArray<Baseline> {
  const data = object(value)
  if (data.schemaVersion !== 1 || !Array.isArray(data.entries)) throw new Error("E2E_BASELINE_INVALID")
  const entries = data.entries.map((entry) => {
    const row = object(entry)
    if (typeof row.id !== "string" || !row.id || typeof row.owner !== "string" || !row.owner.trim() ||
        typeof row.reason !== "string" || !row.reason.trim() || typeof row.expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.expiresAt))
      throw new Error("E2E_BASELINE_ENTRY_INVALID")
    const expires = Date.parse(`${row.expiresAt}T23:59:59.999Z`)
    if (!Number.isFinite(expires) || new Date(expires).toISOString().slice(0, 10) !== row.expiresAt || expires <= now || expires > now + 14 * 24 * 60 * 60 * 1000)
      throw new Error(`E2E_BASELINE_EXPIRY_INVALID:${row.id}`)
    return { id: row.id, owner: row.owner, reason: row.reason, expiresAt: row.expiresAt }
  })
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) throw new Error("E2E_BASELINE_DUPLICATE")
  return entries
}

export function stability(cases: ReadonlyArray<Case>, status: string, known: ReadonlyArray<Baseline>) {
  const retried = cases.filter((test) => test.outcome === "flaky" || test.attempts > 1)
  const unapproved = retried.filter((test) => test.critical || !known.some((entry) => entry.id === test.id)).map((test) => test.id)
  const skipped = cases.filter((test) => test.outcome === "skipped").length
  const executed = cases.length - skipped
  const failed = status !== "passed" || executed === 0 || cases.some((test) => test.outcome === "unexpected")
  return {
    schemaVersion: 1, result: failed ? "failed" : retried.length > 0 ? "unstable" : "clean",
    admitted: !failed && unapproved.length === 0,
    executed, skipped, flaky: cases.filter((test) => test.outcome === "flaky").length,
    retried: retried.length, attempts: cases.reduce((sum, test) => sum + test.attempts, 0),
    unapproved, cases: [...cases],
  }
}

export function cleanReceipt(value: unknown) {
  const row = object(value)
  if (row.schemaVersion !== 1 || row.result !== "clean" || row.admitted !== true || !Array.isArray(row.cases) || row.cases.length === 0 ||
      !Array.isArray(row.unapproved) || row.unapproved.length !== 0 || row.flaky !== 0 || row.retried !== 0 ||
      typeof row.sourceSha !== "string" || !/^[a-f0-9]{40}$/.test(row.sourceSha) ||
      !positive(row.runId) || !positive(row.runAttempt) || typeof row.shard !== "string" || !row.shard)
    throw new Error("E2E_CLEAN_RECEIPT_REQUIRED")
  const cases = row.cases.map((entry) => {
    const item = object(entry)
    if (typeof item.id !== "string" || !item.id || typeof item.file !== "string" || typeof item.title !== "string" ||
        typeof item.critical !== "boolean" || (item.outcome !== "expected" && item.outcome !== "skipped") ||
        typeof item.attempts !== "number" || !Number.isSafeInteger(item.attempts) || item.attempts < 0 || item.attempts > 1 ||
        item.outcome === "expected" && item.attempts !== 1)
      throw new Error("E2E_CLEAN_CASE_INVALID")
    return item as Case
  })
  if (new Set(cases.map((test) => test.id)).size !== cases.length) throw new Error("E2E_DUPLICATE_CASE")
  const measured = stability(cases, "passed", [])
  for (const key of ["result", "executed", "skipped", "flaky", "retried", "attempts"] as const)
    if (row[key] !== measured[key]) throw new Error(`E2E_RECEIPT_COUNT_MISMATCH:${key}`)
  return row
}

export function cachedPass(value: unknown, inputKey: string, shard: string) {
  const row = cleanReceipt(value)
  if (!inputKey || row.inputKey !== inputKey || row.shard !== shard) throw new Error("E2E_CACHE_IDENTITY_MISMATCH")
  return row
}

export function requireStableQualification(values: ReadonlyArray<unknown>, expected: {
  readonly sourceSha: string; readonly runId: number; readonly shards: ReadonlyArray<string>;
}) {
  if (!/^[a-f0-9]{40}$/.test(expected.sourceSha) || !positive(expected.runId) || expected.shards.length === 0 ||
      new Set(expected.shards).size !== expected.shards.length || values.length !== expected.shards.length)
    throw new Error("E2E_QUALIFICATION_SCOPE_INVALID")
  const seen = new Set<string>()
  for (const value of values) {
    const row = object(value)
    if (row.schemaVersion !== 1 || row.sourceSha !== expected.sourceSha || row.runId !== expected.runId ||
        !positive(row.runAttempt) || typeof row.shard !== "string" || !expected.shards.includes(row.shard) || seen.has(row.shard) ||
        typeof row.reused !== "boolean") throw new Error("E2E_QUALIFICATION_IDENTITY_MISMATCH")
    const origin = cleanReceipt(row.origin)
    if (origin.shard !== row.shard || !row.reused && (origin.sourceSha !== row.sourceSha || origin.runId !== row.runId || origin.runAttempt !== row.runAttempt))
      throw new Error("E2E_QUALIFICATION_ORIGIN_MISMATCH")
    if (row.reused && (typeof row.inputKey !== "string" || !row.inputKey || origin.inputKey !== row.inputKey))
      throw new Error("E2E_QUALIFICATION_CACHE_MISMATCH")
    seen.add(row.shard)
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("E2E_RECEIPT_INVALID")
  return value as Record<string, unknown>
}

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}
