import { describe, expect, test } from "bun:test"
import { EventV2 } from "@orchestra/core/event"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Session } from "@orchestra/schema/session"
import { SessionEvent } from "@orchestra/schema/session-event"
import { SessionMessage } from "@orchestra/schema/session-message"
import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { DateTime, Deferred, Effect, Layer, Queue, Ref, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { encodeEvent, eventFrames, eventStream } from "../src/handlers/event"

const it = testEffect(Layer.empty)
const liveIt = testEffect(AppNodeBuilder.build(
  LayerNode.group([Database.node, EventV2.node]),
  [[Database.node, Database.layerFromPath(":memory:")]],
))

type Subscriber = Parameters<EventV2.Interface["listen"]>[0]

// Only the event bus is a stand-in: it hands the stream's listener back so the test can publish while nothing reads.
function bus() {
  const listeners: Subscriber[] = []
  const service = {
    listen: (listener: Subscriber) =>
      Effect.sync(() => {
        listeners.push(listener)
        return Effect.void
      }),
  } as unknown as EventV2.Interface
  const publish = (count: number) =>
    Effect.forEach(
      Array.from({ length: count }),
      () =>
        Effect.forEach(
          listeners,
          (listener) => listener({ id: EventV2.ID.create(), type: "server.connected", data: {} } as never),
          { discard: true },
        ),
      { discard: true },
    )
  // The real bus hands every listener the same payload object.
  const broadcast = (id: string) => {
    const event = { id, type: "server.connected", data: {} } as never
    return Effect.forEach(listeners, (listener) => listener(event), { discard: true })
  }
  const publishUnknown = () => {
    const event = { id: EventV2.ID.create(), type: "research.record.committed", data: { sessionID: "ses_x" } } as never
    return Effect.forEach(listeners, (listener) => listener(event), { discard: true })
  }
  return { service, publish, broadcast, publishUnknown }
}

describe("event stream", () => {
  liveIt.live("delivers historical and current compaction data through the real public SSE encoder", () =>
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const pull = yield* Stream.toPull(eventStream(events))
      const decoder = new TextDecoder()
      const readChunk = Effect.map(pull, (chunk) => chunk.map((bytes) => decoder.decode(bytes, { stream: true })).join(""))
      let pending = ""
      while (!pending.includes("server.connected") || !pending.includes("\n\n")) pending += yield* readChunk
      // The connected frame is sent only after the real bus listener is installed.
      const sessionID = Session.ID.make("ses_sse_memory")
      const owner = { alias: "u1", sessionID, messageID: "msg_owner", seq: 0, kind: "human", status: "closed",
        hash: "a".repeat(64), custodyDigest: "b".repeat(64) } as const
      // Synthetic shape fixture; these digests are not evidence of a real checkpoint.
      const checkpoint = {
        scope: { agentID: "backend", projectID: "global", location: { directory: "/project" } },
        artifact: {
          version: 1, sessionID, inputID: owner.messageID, ownerKind: "human", owner,
          boundary: { messageID: owner.messageID, seq: owner.seq },
          coverage: { algorithm: "sha256-chain-v1", count: 1, digest: "c".repeat(64), aliasHighWater: { u: 1, a: 0, t: 0 } },
          next: 1, items: [], now: { doing: "Check SSE", next: "Verify shape", src: [owner] },
          protectedIDs: [], inventory: [], retired: [], proofRefs: [], seal: "d".repeat(64),
        },
      } as const satisfies typeof SessionWorkingMemory.Checkpoint.Encoded
      const workingMemory = Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(checkpoint)
      const plain = { sessionID, messageID: SessionMessage.ID.make("msg_sse_v1"), reason: "auto", text: "plain summary", recent: "plain recent" } as const
      const typed = { sessionID, messageID: SessionMessage.ID.make("msg_sse_v2"), reason: "manual", text: "typed summary", recent: "" } as const
      const v1ID = EventV2.ID.make("evt_sse_memory_v1")
      const v2ID = EventV2.ID.make("evt_sse_memory_v2")
      const extension = { ...plain, timestamp: DateTime.makeUnsafe(10), workingMemory }
      yield* events.publish(SessionEvent.Compaction.Ended, extension, { id: v1ID })
      yield* events.publish(SessionEvent.Compaction.EndedV2, { ...typed, timestamp: DateTime.makeUnsafe(20), workingMemory }, { id: v2ID })
      const frames: Array<unknown> = []
      while (frames.length < 2) {
        const complete = pending.split("\n\n")
        pending = complete.pop()!
        for (const frame of complete) {
          const data = frame.split("\n").find((line) => line.startsWith("data:"))
          if (data && (data.includes(v1ID) || data.includes(v2ID))) frames.push(JSON.parse(data.slice(5)))
        }
        if (frames.length < 2) pending += yield* readChunk
      }
      expect(frames).toEqual([
        { id: v1ID, type: SessionEvent.Compaction.Ended.type, durable: { aggregateID: sessionID, seq: 0, version: 1 }, data: { ...plain, timestamp: 10 } },
        { id: v2ID, type: SessionEvent.Compaction.Ended.type, durable: { aggregateID: sessionID, seq: 1, version: 2 }, data: { ...typed, timestamp: 20, workingMemory: checkpoint } },
      ])
    }).pipe(Effect.timeout("5 seconds")),
  )

  test("skips an event the public schema cannot name and keeps the subscription", () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const events = bus()
          const pull = yield* Stream.toPull(eventStream(events.service))
          const decoder = new TextDecoder()
          const text = (chunk: ReadonlyArray<Uint8Array>) => chunk.map((bytes) => decoder.decode(bytes)).join("")
          // The first pull installs the subscriber and delivers the connected event.
          expect(text(yield* pull)).toContain("server.connected")
          yield* events.publishUnknown()
          const id = EventV2.ID.create()
          yield* events.broadcast(id)
          let received = ""
          while (!received.includes(id)) received += text(yield* pull)
          expect(received).toContain(id)
          expect(received).not.toContain("research.record.committed")
        }),
      ),
    ))

  test("keeps a reader that falls behind by a burst of events", () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const events = bus()
          const pull = yield* Stream.toPull(eventStream(events.service))
          const decoder = new TextDecoder()
          const frames = (chunk: ReadonlyArray<Uint8Array>) =>
            chunk
              .map((bytes) => decoder.decode(bytes))
              .join("")
              .split("data:").length - 1

          // The first pull installs the subscriber and delivers the connected event.
          let received = frames(yield* pull)
          // A slow renderer reads nothing while a model streams: the queue has to hold the whole burst.
          yield* events.publish(1000)
          while (received < 1001) received += frames(yield* pull)

          expect(received).toBe(1001)
        }),
      ),
    ))

  test("encodes an event once for every subscriber and gives them the same frame", () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const events = bus()
          // The real encoder behind a counter: how often each event id was encoded.
          const encoded = new Map<string, number>()
          const frame = eventFrames((data) => {
            const id = (data as { id: string }).id
            encoded.set(id, (encoded.get(id) ?? 0) + 1)
            return encodeEvent(data)
          })
          const pulls = yield* Effect.forEach([1, 2, 3], () => Stream.toPull(eventStream(events.service, frame)))
          const decoder = new TextDecoder()
          // Each subscriber first sees its own connected event and heartbeat; the frame under test is the one with `id`.
          const frameOf = Effect.fnUntraced(function* (pull: (typeof pulls)[number], id: string) {
            let text = ""
            while (!text.includes(id)) text += (yield* pull).map((bytes) => decoder.decode(bytes)).join("")
            return text.split("\n\n").find((part) => part.includes(id))
          })
          // Install every subscriber's listener before the event is published.
          yield* Effect.forEach(pulls, (pull) => frameOf(pull, "server.connected"))

          const id = EventV2.ID.create()
          yield* events.broadcast(id)
          const received = yield* Effect.forEach(pulls, (pull) => frameOf(pull, id))

          expect(received[0]).toContain(id)
          expect(received[1]).toBe(received[0])
          expect(received[2]).toBe(received[0])
          expect(encoded.get(id)).toBe(1)
        }),
      ),
    ))

  it.effect("emits default heartbeat comments at the production 15-second cadence", () =>
    Effect.gen(function* () {
      const events = bus()
      const decoder = new TextDecoder()
      const connected = yield* Deferred.make<string>()
      const heartbeats = yield* Queue.unbounded<void>()
      const heartbeatCount = yield* Ref.make(0)
      let buffer = ""

      yield* Effect.forkScoped(
        Stream.runForEach(eventStream(events.service), (bytes) =>
          Effect.gen(function* () {
            buffer += decoder.decode(bytes, { stream: true })
            const frames = buffer.split("\n\n")
            buffer = frames.pop()!
            yield* Effect.forEach(frames, (frame) => {
              if (frame.includes("server.connected")) return Deferred.succeed(connected, frame)
              if (frame !== ": heartbeat") return Effect.void
              return Ref.update(heartbeatCount, (count) => count + 1).pipe(
                Effect.andThen(Queue.offer(heartbeats, undefined)),
              )
            }, { discard: true })
          }),
        ),
      )

      expect(yield* Deferred.await(connected)).toContain("server.connected")
      yield* TestClock.adjust(0)
      const baseline = yield* Ref.get(heartbeatCount)
      expect(baseline === 0 || baseline === 1).toBe(true)

      yield* TestClock.adjust(14_999)
      expect(yield* Ref.get(heartbeatCount)).toBe(baseline)
      yield* TestClock.adjust(1)
      yield* Queue.take(heartbeats)
      expect(yield* Ref.get(heartbeatCount)).toBe(baseline + 1)

      yield* TestClock.adjust(14_999)
      expect(yield* Ref.get(heartbeatCount)).toBe(baseline + 1)
      yield* TestClock.adjust(1)
      yield* Queue.take(heartbeats)
      expect(yield* Ref.get(heartbeatCount)).toBe(baseline + 2)
    }),
  )
})
