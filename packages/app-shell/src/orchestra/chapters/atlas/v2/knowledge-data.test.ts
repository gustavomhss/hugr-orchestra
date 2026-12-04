import { expect, test } from "bun:test"
import { createAtlasModel, type AtlasMemoryTask } from "../atlas-model"
import { atlasFixture } from "../atlas-model.fixture"
import type { AtlasReview } from "../atlas-types"
import {
  knowledgeAuthorityLabel,
  knowledgeFacts,
  knowledgeReview,
  knowledgeState,
  memoryCheckpointKey,
  nativeHistory,
  selectedCheckpoint,
} from "./knowledge-data"

test("fact authority is never inferred from an absent or unrecognized tier", () => {
  const fact = createAtlasModel(atlasFixture()).facts[0]
  expect(knowledgeAuthorityLabel({ ...fact, tier: "" })).toBe("orchestra.atlas.v2.fact.authorityUnknown")
  expect(knowledgeAuthorityLabel({ ...fact, tier: "unrecognized" })).toBe("orchestra.atlas.v2.fact.authorityUnknown")
  expect(knowledgeAuthorityLabel({ ...fact, tier: "T0" })).toBe("orchestra.atlas.v2.fact.governing")
  expect(knowledgeAuthorityLabel({ ...fact, tier: "T1" })).toBe("orchestra.atlas.v2.fact.governing")
  expect(knowledgeAuthorityLabel({ ...fact, tier: "T2" })).toBe("orchestra.atlas.v2.fact.advisory")
})

test("candidate, superseded and stale records retain their state before any governing label", () => {
  const fact = createAtlasModel(atlasFixture()).facts[0]
  expect(knowledgeAuthorityLabel({ ...fact, kind: "candidate", tier: "T1" })).toBe("orchestra.atlas.v2.fact.candidate")
  expect(knowledgeAuthorityLabel({ ...fact, retired: true, tier: "T1" })).toBe("orchestra.atlas.v2.fact.retiredStatus")
  expect(knowledgeAuthorityLabel({ ...fact, storedFreshness: "STALE", tier: "T1" })).toBe(
    "orchestra.atlas.knowledge.state.drifted",
  )
})

test("knowledge search respects scope boundaries and keeps unknown freshness distinct", () => {
  const fixture = atlasFixture()
  const model = createAtlasModel({
    ...fixture,
    facts: [
      ...fixture.facts,
      { ...fixture.facts[0], key: "outside", file: "packages/a-other/file.ts" },
      { ...fixture.facts[3], key: "unknown", storedFreshness: null },
    ],
  })
  expect(knowledgeFacts(model, { scope: "packages/a" }).map((fact) => fact.key)).toEqual(["k1", "k2", "k5"])
  expect(knowledgeFacts(model, { scope: "packages/a", text: "writes atomic" }).map((fact) => fact.key)).toEqual(["k1"])
  expect(knowledgeState(model.byKey.unknown)).toBe("unknown")
  expect(knowledgeState(model.byKey.k3)).toBe("retired")
  expect(knowledgeFacts(model, { state: "current" }).some((fact) => fact.key === "unknown")).toBe(false)
})

test("review uses native holds and proposals, retains unresolved proposals, and scopes batches", () => {
  const model = createAtlasModel(atlasFixture())
  const review: AtlasReview = {
    state: "ok",
    unreadable: false,
    held: ["k5"],
    proposals: [
      {
        id: "proposal",
        nodeKey: "missing-fact",
        toTier: "T1",
        reason: "A recorded decision is required",
        by: "owner",
        at: "2026-01-01",
      },
    ],
    memoryProposals: [],
    interview: { batch: [], deferred: 0 },
  }
  const queue = knowledgeReview(model, review)
  expect(queue.candidates).toEqual([])
  expect(queue.held.map((fact) => fact.key)).toEqual(["k5"])
  expect(queue.proposals[0].proposal.id).toBe("proposal")
  expect(queue.proposals[0].fact).toBeUndefined()
  expect(knowledgeReview(model, review, "packages/b").held).toEqual([])
  expect(knowledgeReview(model, { ...review, unreadable: true }).available).toBe(false)
  expect(knowledgeReview(model).available).toBe(false)
})

const checkpoint = (eventId?: string): AtlasMemoryTask => ({
  taskId: "task",
  eventId,
  source: ".atlas/members/backend/memory/task/",
  ref: "shared-grounding",
  attempted: [],
  failedWith: [],
  stoppedAt: "Waiting for review",
  lesson: "Keep the invariant",
})

test("checkpoint identity uses durable events rather than shared grounding or inferred attempts", () => {
  const first = checkpoint("event-first")
  const second = checkpoint("event-second")
  expect(memoryCheckpointKey(first)).not.toBe(memoryCheckpointKey(second))
  expect(selectedCheckpoint([first, second], "event-first").record).toBe(first)
  expect(selectedCheckpoint([first, second]).record).toBe(second)
  expect(selectedCheckpoint([first, second], "missing-event").record).toBeUndefined()
  expect(selectedCheckpoint([first, { ...first }]).ambiguous).toBe(true)
  expect(selectedCheckpoint([first, { ...first }]).record).toBeUndefined()
  const legacy = checkpoint()
  expect(memoryCheckpointKey(legacy)).toBeUndefined()
  expect(selectedCheckpoint([legacy]).record).toBe(legacy)
  expect(selectedCheckpoint([legacy], legacy.ref).record).toBeUndefined()
})

test("native history preserves source order without inventing timestamps or receipts", () => {
  const fixture = atlasFixture()
  const model = createAtlasModel({
    ...fixture,
    memory: {
      backend: [
        {
          eventId: "first",
          seq: 1,
          member: "backend",
          kind: "task",
          text: "Recorded lesson",
          scope: null,
          at: null,
          refs: ["grounding"],
          entry: { taskId: "task-a" },
        },
        {
          eventId: "second",
          seq: 2,
          member: "backend",
          kind: "task",
          text: "Later checkpoint",
          scope: null,
          at: null,
          refs: ["grounding"],
          entry: { taskId: "task-b" },
        },
      ],
    },
    orientation: [
      { eventId: "orientation", seq: 1, channel: "milestone", label: "Accepted milestone", supersedes: [] },
    ],
  })
  const history = nativeHistory(model)
  expect(history.available).toBe(false)
  expect(history.memory[0].records.map((record) => record.eventId)).toEqual(["second", "first"])
  expect(history.memory[0].records.map((record) => record.at)).toEqual([null, null])
  expect(history.orientation[0].eventId).toBe("orientation")
  expect(nativeHistory(model, "backend", "task-a").memory[0].records.map((record) => record.eventId)).toEqual(["first"])
  expect(nativeHistory(model, "backend").orientation).toEqual([])
})
