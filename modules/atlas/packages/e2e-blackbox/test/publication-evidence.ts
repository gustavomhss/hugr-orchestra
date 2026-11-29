// Filesystem observations of the real CLI writer, without importing its store or publication implementation.
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect } from "vitest"

type Row = { nodeKey: string; contentHash: string; claimNorm: string; derivedAt?: string }
type Event = { id: string; nodeKey: string; contentHash: string; payload: { seat: string; row: Row } }
type Projection = { gen: number; current: Array<[string, Row]>; knowledgeExports?: Event[] }

/** One uncontended write publishes a row plus its export intention, then acknowledges that exact event.
 *  Counting only the first generation would reject the recovery protocol; accepting any count would hide
 *  extra writes. Pin both generations, unchanged rows on acknowledgement, the event and its complete blob. */
export function expectKnowledgePublication(
  repoPath: string,
  before: readonly string[],
  expected: { seat: string; claim: string },
): void {
  const dir = join(repoPath, ".atlas")
  const next = Math.max(0, ...before.map((name) => Number(name.split(".")[1]))) + 1
  const committedName = `projection.${next}.json`
  const acknowledgedName = `projection.${next + 1}.json`
  const after = readdirSync(dir).filter((name) => /^projection\.\d+\.json$/.test(name)).sort()
  expect(after).toStrictEqual([...before, committedName, acknowledgedName].sort())
  const committed = JSON.parse(readFileSync(join(dir, committedName), "utf8")) as Projection
  const acknowledged = JSON.parse(readFileSync(join(dir, acknowledgedName), "utf8")) as Projection
  expect(committed.gen).toBe(next)
  expect(acknowledged.gen).toBe(next + 1)
  expect(committed.knowledgeExports).toHaveLength(1)
  expect(acknowledged.knowledgeExports ?? []).toStrictEqual([])
  const { gen: _committedGen, knowledgeExports: _pending, ...committedState } = committed
  const { gen: _acknowledgedGen, knowledgeExports: _acknowledged, ...acknowledgedState } = acknowledged
  expect(acknowledgedState).toStrictEqual(committedState)

  const event = committed.knowledgeExports![0]!
  expect(event.id).toMatch(/^[a-f0-9]{64}$/)
  expect(event.nodeKey).toBe(event.payload.row.nodeKey)
  expect(event.contentHash).toBe(event.payload.row.contentHash)
  expect(event.payload.seat).toBe(expected.seat)
  expect(event.payload.row.claimNorm).toBe(expected.claim)
  const row = new Map(committed.current).get(event.nodeKey)
  expect(row).toBeDefined()
  const { derivedAt: _stamp, ...persistedRow } = row!
  const { derivedAt: _eventStamp, ...exportedRow } = event.payload.row
  expect(persistedRow).toStrictEqual(exportedRow)

  const actor = encodeURIComponent(expected.seat).replaceAll(".", "%2E").replaceAll("*", "%2A")
  const log = readFileSync(join(dir, "members", actor, "knowledge", `${event.nodeKey.slice(0, 2)}.jsonl`), "utf8")
    .split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as Event)
  expect(log.filter((entry) => entry.id === event.id)).toStrictEqual([event])
  const blob = readFileSync(join(dir, "blobs", event.contentHash.slice(0, 2), event.contentHash), "utf8")
  expect(blob).toBe(readFileSync(join(dir, "cas", event.contentHash.slice(0, 2), event.contentHash), "utf8"))
  expect(JSON.parse(blob)).toMatchObject({ claimNorm: expected.claim })
}
