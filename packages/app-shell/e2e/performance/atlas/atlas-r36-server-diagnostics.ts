import assert from "node:assert/strict"
import { AsyncLocalStorage } from "node:async_hooks"
import { channel } from "node:diagnostics_channel"

export const atlasR36ServerPrefix = "ATLAS_R36_SERVER "
const stages = [
  "artifact.stat", "artifact.readFile", "artifact.capture", "artifact.freshSha256", "artifact.digestCache", "artifact.canonicalDigest",
  "read.canonicalDigest", "catalog.enumerate", "catalog.capture", "catalog.key", "catalog.cache", "catalog.deserialize", "catalog.build", "catalog.freeze",
  "response.read", "response.eligibility", "response.identity", "response.equality", "response.cloneFreeze", "response.serialize", "response.cache", "response.body",
] as const
const results = [
  "available", "missing", "unreadable", "hit", "miss", "verification", "success", "failure", "eligible", "input-shape", "non-plain",
  "depth-limit", "member-limit", "weight-limit", "input-state", "input-rejected", "identity-rejected", "clone-failed", "serialize-failed",
  "wire-limit", "admitted", "superseded",
] as const
const counters = ["bytes", "proofHits", "equalityProofHits", "proofs", "proofLimit", "generation"] as const
const stageSet: ReadonlySet<unknown> = new Set(stages)
const resultSet: ReadonlySet<unknown> = new Set(results)
const maxStages = 1_024
const maxSamples = 8

type Stage = {
  readonly stage: typeof stages[number]
  readonly ms?: number
  readonly result?: typeof results[number]
} & Partial<Readonly<Record<typeof counters[number], number>>>

type AtlasR36ServerSample = {
  readonly schemaVersion: 1
  readonly sequence: number
  readonly outcome: "success" | "failure"
  readonly status: number | null
  readonly totalMs: number
  readonly wireBytes: number | null
  readonly stages: readonly Stage[]
  readonly droppedStages: number
}

/** Only the real native fixture subscribes. All other processes have no subscriber and no clocks or counters. */
export function createAtlasR36ServerDiagnostics() {
  assert.ok(process.platform === "linux" && process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true"
    && process.env.GITHUB_WORKSPACE && process.env.ORCHESTRA_ATLAS_R36_DIAGNOSTICS === "1")
  const scope = new AsyncLocalStorage<{ stages: Stage[]; droppedStages: number }>()
  const events = channel("orchestra.atlas.r36.snapshot")
  const capture = (event: unknown) => {
    const current = scope.getStore()
    if (!current) return
    if (current.stages.length >= maxStages || !isStage(event)) {
      current.droppedStages++
      return
    }
    current.stages.push(event)
  }
  const receipts: AtlasR36ServerSample[] = []
  let sequence = 0
  events.subscribe(capture)
  return {
    observe(request: Request, fetch: (request: Request) => Promise<Response>) {
      if (request.method !== "GET" || new URL(request.url).pathname !== "/api/atlas/snapshot") return fetch(request)
      const row = sequence++
      const current: { stages: Stage[]; droppedStages: number } = { stages: [], droppedStages: 0 }
      return scope.run(current, async () => {
        const started = performance.now()
        let status: number | null = null
        let wireBytes: number | null = null
        try {
          const response = await fetch(request)
          status = response.status
          const contentLength = response.headers.get("content-length")
          const bytes = contentLength !== null ? Number(contentLength) : undefined
          wireBytes = isCount(bytes) ? bytes : null
          return response
        } finally {
          const receipt: AtlasR36ServerSample = {
            schemaVersion: 1,
            sequence: row,
            outcome: status !== null && status >= 200 && status < 300 ? "success" : "failure",
            status,
            totalMs: performance.now() - started,
            wireBytes,
            stages: current.stages,
            droppedStages: current.droppedStages,
          }
          if (receipts.length < maxSamples) receipts.push(receipt)
        }
      })
    },
    close() {
      events.unsubscribe(capture)
      scope.disable()
      // Keep receipt serialization and pipe writes outside the measured response.
      for (const receipt of receipts) process.stderr.write(`${atlasR36ServerPrefix}${JSON.stringify(receipt)}\n`)
    },
  }
}

export function parseAtlasR36ServerLine(line: string): AtlasR36ServerSample | undefined {
  if (!line.startsWith(atlasR36ServerPrefix)) return undefined
  const sample: unknown = JSON.parse(line.slice(atlasR36ServerPrefix.length))
  if (!isRecord(sample) || Object.keys(sample).length !== 8 || sample.schemaVersion !== 1 || !isCount(sample.sequence)
    || (sample.outcome !== "success" && sample.outcome !== "failure")
    || (sample.status !== null && (!isCount(sample.status) || sample.status < 200 || sample.status > 599))
    || !isDuration(sample.totalMs) || (sample.wireBytes !== null && !isCount(sample.wireBytes))
    || !isCount(sample.droppedStages) || !Array.isArray(sample.stages) || !sample.stages.every(isStage)) {
    throw new Error("Invalid Atlas R36 server diagnostic receipt")
  }
  return sample as AtlasR36ServerSample
}

function isStage(value: unknown): value is Stage {
  return isRecord(value) && stageSet.has(value.stage) && Object.entries(value).every(([key, item]) => {
    if (key === "stage") return true
    if (key === "ms") return isDuration(item)
    if (key === "result") return resultSet.has(item)
    return counters.some((counter) => counter === key) && (item === undefined || isCount(item))
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

function isDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
}
