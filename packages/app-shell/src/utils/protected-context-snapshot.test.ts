import { describe, expect, test } from "bun:test"
import type { ProtectedContextSnapshot } from "@orchestra/session-ui/transcript-model"
import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import { SessionEvent } from "@orchestra/schema/session-event"
import { Schema } from "effect"
import type { ClientEvent, SessionMessageInfo } from "@/session-types"
import { createNativeEventAdapter } from "../context/server-event-native"
import { createV2SessionReducer } from "../context/server-session-v2-reducer"
import { createServerEventReader } from "../context/server-sdk"
import { createApiForServer } from "./server"
import { normalizeSessionMessages } from "./session-message"
import { protectedContextSnapshot } from "./protected-context-snapshot"

const SID = "ses_snapshot"
const MARKER = "msg_checkpoint"
const quote = "🧪 Keep <img src=x onerror=alert(1)> & café local."
const gist = "UNTRUSTED_PRODUCER_GIST"
const raw = "RAW_CHECKPOINT_WITNESS"
const seal = "c".repeat(64)
const source = {
  alias: "u1", messageID: "msg_prior_owner", seq: 1, kind: "human", status: "closed",
  sessionID: SID, custodyDigest: "a".repeat(64), hash: "b".repeat(64),
} as const
const owner = { ...source, alias: "u2", seq: 5, messageID: "msg_current" }
const close = { ...source, alias: "a1", kind: "assistant", seq: 4, messageID: "msg_previous" } as const
const exact = { quote: { source, field: "text" as const, start: 9, end: 9 + quote.length } }
const checkpoint: typeof SessionWorkingMemory.Checkpoint.Encoded = {
  scope: { agentID: "backend", projectID: "global", location: { directory: "/repo" } },
  artifact: {
    version: 1, sessionID: SID, inputID: owner.messageID, ownerKind: "human", owner, seal,
    boundary: { messageID: close.messageID, seq: close.seq },
    coverage: { algorithm: "sha256-chain-v1", count: 4, digest: "d".repeat(64), aliasHighWater: { u: 2, a: 1, t: 0 } },
    next: 6,
    items: [
      { id: "m1", section: "rules", fields: { kind: "must_not", rule: gist, quote }, src: [source], exact },
      { id: "m2", section: "decisions", fields: { by: "user", decision: gist, why: raw, quote }, src: [source], exact },
      { id: "m3", section: "decisions", fields: { by: "agreed", decision: gist, quote }, src: [source], exact },
      { id: "m4", section: "decisions", fields: { by: "agent", decision: gist, quote }, src: [source], exact },
      { id: "m5", section: "objective", fields: { goal: gist, why: raw, done_when: raw }, src: [source], exact: {} },
    ],
    protectedIDs: ["m1", "m2", "m3", "m5"],
    now: { doing: raw, next: raw, src: [close] },
    inventory: [], retired: [], proofRefs: [close],
  },
}
const expected: ProtectedContextSnapshot = {
  ownerKind: "human",
  items: [
    { id: "m1", section: "rules", quote },
    { id: "m2", section: "decisions", by: "user", quote },
    { id: "m3", section: "decisions", by: "agreed", quote },
  ],
}
const normalized = (messages: SessionMessageInfo[], id = MARKER) =>
  normalizeSessionMessages(SID, messages).parts.get(id)?.find((part) => part.type === "compaction")?.protectedSnapshot
const native = (messageID = MARKER, workingMemory: unknown = checkpoint) => ({
  id: "evt_end_" + messageID, type: "session.next.compaction.ended",
  durable: { aggregateID: SID, seq: 12, version: 2 },
  location: { directory: "/repo" },
  data: { timestamp: 4, sessionID: SID, messageID, reason: "auto", text: "plain summary", recent: "", workingMemory },
})
const start = (id: string) => ({
  id: "evt_start_" + id, type: "session.next.compaction.started", location: { directory: "/repo" },
  data: { timestamp: 2, sessionID: SID, messageID: id, reason: "auto" },
})
const fail = (id: string) => ({
  id: "evt_fail", type: "session.next.compaction.failed", location: { directory: "/repo" },
  data: { timestamp: 5, sessionID: SID, messageID: id, reason: "auto", error: { name: "UnknownError", message: "synthetic" } },
})
const persisted = (workingMemory: unknown = checkpoint) => ({
  id: MARKER, type: "compaction", reason: "auto", summary: "plain summary", recent: "", time: { created: 4 }, workingMemory,
})

describe("protected checkpoint projection", () => {
  test("uses the exact protected owner quote, role and stable item ID; nothing else", () => {
    expect(Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(checkpoint).artifact.seal).toBe(seal)
    const dto = protectedContextSnapshot(SID, checkpoint)
    expect(dto).toEqual(expected)
    for (const forbidden of [gist, raw, seal, "scope", "hash", "custodyDigest", "msg_prior_owner", "artifact", "m4", "m5"])
      expect(JSON.stringify(dto)).not.toContain(forbidden)

    const delegator = structuredClone(checkpoint) as any
    delegator.artifact.ownerKind = "delegator"
    delegator.artifact.owner.kind = "delegator"
    for (const item of delegator.artifact.items) {
      item.src[0].kind = "delegator"
      if (item.exact.quote) item.exact.quote.source.kind = "delegator"
    }
    expect(protectedContextSnapshot(SID, delegator)).toEqual({ ...expected, ownerKind: "delegator" })

    const empty = { ...checkpoint, artifact: { ...checkpoint.artifact, items: [], protectedIDs: [] } }
    expect(protectedContextSnapshot(SID, empty)).toEqual({ ownerKind: "human", items: [] })
  })

  test("refuses absent, malformed, foreign, unprotected and inconsistent evidence rather than inventing a snapshot", () => {
    for (const value of [undefined, null, {}, "plain summary", { ...checkpoint, extra: true }])
      expect(protectedContextSnapshot(SID, value)).toBeUndefined()
    expect(protectedContextSnapshot("ses_other", checkpoint)).toBeUndefined()
    const alterations = [
      (x: any) => x.artifact.owner.sessionID = "ses_other",
      (x: any) => x.artifact.owner.kind = "assistant",
      (x: any) => x.artifact.owner.messageID = "msg_other",
      (x: any) => x.artifact.owner.partID = "part_other",
      (x: any) => x.artifact.owner.alias = "t1",
      (x: any) => x.artifact.next = 1,
      (x: any) => x.artifact.retired = [{ id: "m1", afterSeq: 0, guarded: true, src: [source], quote: exact.quote }],
      (x: any) => x.artifact.items.push(x.artifact.items[0]),
      (x: any) => x.artifact.protectedIDs.push("m1"),
      (x: any) => x.artifact.protectedIDs.push("m99"),
      (x: any) => x.artifact.protectedIDs = ["m2", "m3", "m5"],
      (x: any) => x.artifact.items[0].exact.quote.source.sessionID = "ses_other",
      (x: any) => x.artifact.items[0].exact.quote.source.seq = 6,
      (x: any) => x.artifact.items[0].exact.quote.source.hash = "e".repeat(64),
      (x: any) => x.artifact.items[0].exact.quote.end++,
      (x: any) => x.artifact.items[0].fields.quote = "",
      (x: any) => x.artifact.items[0].fields.quote = "\ud800",
      (x: any) => { x.artifact.items[0].fields.quote = "No\u202e."; x.artifact.items[0].exact.quote.end = 13 },
      (x: any) => { x.artifact.items[0].fields.quote = "No\n."; x.artifact.items[0].exact.quote.end = 13 },
      (x: any) => x.artifact.items[0].src = new Array(8193).fill(source),
      (x: any) => { for (const item of x.artifact.items) item.src = new Array(8192).fill(source) },
      (x: any) => { x.artifact.items[0].fields.quote = "x".repeat(8193); x.artifact.items[0].exact.quote.end = 8202 },
      (x: any) => x.artifact.items = new Array(2049).fill(x.artifact.items[0]),
    ]
    for (const alter of alterations) {
      const copy = JSON.parse(JSON.stringify(checkpoint))
      alter(copy)
      expect(protectedContextSnapshot(SID, copy)).toBeUndefined()
    }
  })

  const answer = { ...source, alias: "u2", kind: "answer", messageID: "msg_answer_assistant", partID: "call_question", seq: 2 } as const
  const tool = { ...answer, alias: "t1", kind: "tool", status: "completed", hash: "e".repeat(64) } as const
  const answerFixture = () => {
    const copy = JSON.parse(JSON.stringify(checkpoint))
    copy.artifact.coverage.aliasHighWater.t = 1
    copy.artifact.coverage.aliasHighWater.u = 3
    copy.artifact.owner.alias = "u3"
    copy.artifact.items[0].src = [{ ...answer }]
    copy.artifact.items[0].exact.quote.source = { ...answer }
    copy.artifact.proofRefs = [{ ...close }, { ...tool }]
    return copy
  }

  test("owner-answer display requires a distinct structurally paired completed tool reference", () => {
    // The true native retention shape can hold the companion in proofRefs,
    // or exclusively in already-owned citations; exact repeated refs are one.
    const positives = [
      (x: any) => {
        x.artifact.proofRefs.push({ ...tool }, { ...answer })
        x.artifact.now.src.push({ ...tool }, { ...answer })
      },
      (x: any) => { x.artifact.proofRefs = [{ ...close }]; x.artifact.items[1].src.push({ ...tool }) },
      (x: any) => { x.artifact.proofRefs = [{ ...close }]; x.artifact.now.src.push({ ...tool }) },
      (x: any) => { x.artifact.proofRefs = [{ ...close }]; x.artifact.retired.push({ id: "m8", guarded: false, afterSeq: 1, src: [{ ...tool }] }); x.artifact.next = 9 },
    ]
    expect(protectedContextSnapshot(SID, answerFixture())).toEqual(expected)
    for (const alter of positives) {
      const copy = answerFixture()
      alter(copy)
      expect(protectedContextSnapshot(SID, copy)).toEqual(expected)
    }
    const negatives = [
      (x: any) => x.artifact.proofRefs.pop(),
      (x: any) => x.artifact.proofRefs[1].sessionID = "ses_other",
      (x: any) => x.artifact.proofRefs[1].messageID = "msg_other",
      (x: any) => x.artifact.proofRefs[1].partID = "call_other",
      (x: any) => x.artifact.proofRefs[1].seq = 3,
      (x: any) => x.artifact.proofRefs[1].custodyDigest = "f".repeat(64),
      (x: any) => x.artifact.proofRefs[1].kind = "answer",
      (x: any) => x.artifact.proofRefs[1].status = "error",
      (x: any) => x.artifact.proofRefs[1].alias = "u9",
      (x: any) => x.artifact.proofRefs[1].reservedAnswerAlias = "u8",
      (x: any) => x.artifact.proofRefs.push({ ...tool, alias: "t2" }),
      (x: any) => x.artifact.proofRefs.push({ ...tool, hash: "f".repeat(64) }),
      (x: any) => { delete x.artifact.items[0].src[0].partID; delete x.artifact.items[0].exact.quote.source.partID },
      (x: any) => { x.artifact.items[0].src[0].seq = -1; x.artifact.items[0].exact.quote.source.seq = -1; x.artifact.proofRefs[1].seq = -1 },
    ]
    for (const [index, alter] of negatives.entries()) {
      const copy = answerFixture()
      alter(copy)
      expect(protectedContextSnapshot(SID, copy), "answer mutation " + index).toBeUndefined()
    }
  })

  const { alias: _toolAlias, ...toolWithoutAlias } = tool
  const contradictory = [
    ["different sequence", { ...tool, seq: 3 }],
    ["different custody", { ...tool, custodyDigest: "f".repeat(64) }],
    ["error status", { ...tool, status: "error" }],
    ["copied negative sequence", { ...tool, seq: -1 }],
    ["incompatible role", { ...tool, kind: "assistant", status: "closed", alias: "a9" }],
    ["reserved answer", { ...tool, reservedAnswerAlias: "u8" }],
    ["opaque reservation", { ...toolWithoutAlias, kind: "other", status: "closed", reservedAlias: "t1" }],
    ["contradictory answer hash", { ...answer, hash: "f".repeat(64) }],
    ["contradictory tool hash", { ...tool, hash: "f".repeat(64) }],
    ["second answer alias", { ...answer, alias: "u9" }],
  ] as const
  for (const [label, conflict] of contradictory) {
    test("rejects otherwise paired physical part with additional " + label, () => {
      // Preserve the good companion and selected answer. Each extra ref is
      // independently cloned and still schema-shaped, so a closed-schema
      // rejection alone cannot make this counterfactual pass.
      const copy = answerFixture()
      copy.artifact.proofRefs.push({ ...conflict })
      expect(Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(copy).artifact.proofRefs).toHaveLength(3)
      expect(protectedContextSnapshot(SID, copy)).toBeUndefined()
    })
  }

  test("contradictory locator retained in a core citation cannot hide behind a good proof companion", () => {
    const copy = answerFixture()
    copy.artifact.now.src.push({ ...tool, seq: 3 })
    expect(Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(copy).artifact.now.src).toHaveLength(2)
    expect(protectedContextSnapshot(SID, copy)).toBeUndefined()
  })

  test("direct owner and quote locators must be genuine native row-shaped, not copied negative rows or tool parts", () => {
    for (const kind of ["human", "delegator"] as const) {
      const fixture = () => {
        const copy = JSON.parse(JSON.stringify(checkpoint))
        copy.artifact.owner.kind = kind
        copy.artifact.ownerKind = kind
        for (const item of copy.artifact.items) {
          item.src[0].kind = kind
          if (item.exact.quote) item.exact.quote.source.kind = kind
        }
        return copy
      }
      expect(protectedContextSnapshot(SID, fixture())).toEqual({ ...expected, ownerKind: kind })
      for (const mutate of [
        (x: any) => x.artifact.owner.seq = -1,
        (x: any) => x.artifact.owner.partID = "call_other",
        (x: any) => { x.artifact.items[0].src[0].partID = "call_other"; x.artifact.items[0].exact.quote.source.partID = "call_other" },
        (x: any) => { x.artifact.items[0].src[0].seq = -1; x.artifact.items[0].exact.quote.source.seq = -1 },
      ]) {
        const copy = fixture()
        mutate(copy)
        expect(protectedContextSnapshot(SID, copy)).toBeUndefined()
      }
    }
  })

  test("real event reader strips compatibility snapshot injection but retains native V2 projection", () => {
    const read = createServerEventReader()
    const reducer = createV2SessionReducer()
    const forged = { ...expected, items: [{ id: "mBAD", section: "rules", quote: "forged" }], seal }
    const legacy = {
      type: "session.compaction.ended", id: "evt_legacy", created: 4, durable: { aggregateID: SID, seq: 12, version: 2 },
      location: { directory: "/repo" },
      data: { sessionID: SID, messageID: MARKER, reason: "auto", text: "legacy summary", recent: "legacy recent" },
    } as const
    const injected = { ...legacy, protectedSnapshot: forged, workingMemory: checkpoint,
      data: { ...legacy.data, protectedSnapshot: forged, workingMemory: checkpoint } }
    const dataOnly = { ...legacy, data: { ...legacy.data, protectedSnapshot: forged, workingMemory: checkpoint } }
    for (const input of [legacy, dataOnly, injected]) {
      const observed = read(input as unknown as ClientEvent)!
      expect(observed.current).toMatchObject({ id: "evt_legacy", type: "session.compaction.ended", created: 4,
        data: { sessionID: SID, messageID: MARKER, reason: "auto", text: "legacy summary", recent: "legacy recent" } })
      expect(observed.current).not.toHaveProperty("protectedSnapshot")
      expect(observed.current).not.toHaveProperty("workingMemory")
      expect(observed.current!.data).not.toHaveProperty("protectedSnapshot")
      expect(observed.current!.data).not.toHaveProperty("workingMemory")
      expect(JSON.stringify(observed)).not.toContain("mBAD")
      expect(JSON.stringify(observed)).not.toContain(seal)
      const rows = reducer.reduce([], observed.current!)!.messages
      expect(rows[0]).toMatchObject({ id: MARKER, status: "completed", summary: "legacy summary", recent: "legacy recent" })
      expect(normalized(rows)).toBeUndefined()
    }
    const nativeWithoutTyped = native(MARKER, null)
    const nativeOnlyForgery = read({ ...nativeWithoutTyped, data: { ...nativeWithoutTyped.data, protectedSnapshot: forged } } as unknown as ClientEvent)!
    expect(nativeOnlyForgery.current!.data).not.toHaveProperty("protectedSnapshot")
    expect(normalized(reducer.reduce([], nativeOnlyForgery.current!)!.messages)).toBeUndefined()
    const exactNative = read(native() as unknown as ClientEvent)!
    expect(exactNative.current!.data).toHaveProperty("protectedSnapshot", expected)
    expect(normalized(reducer.reduce([], exactNative.current!)!.messages)).toEqual(expected)
  })

  test("all three existing history/reopen routes sanitize the same persisted native checkpoint", async () => {
    let current: object = persisted()
    const requests: string[] = []
    const fetcher = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
      const pathname = new URL(new Request(input, init).url).pathname
      requests.push(pathname)
      if (pathname.endsWith("/" + MARKER)) return Response.json({ data: current })
      if (pathname.endsWith("/context")) return Response.json({ data: [current] })
      return Response.json({ data: [current], cursor: { previous: null, next: null } })
    }, { preconnect: globalThis.fetch.preconnect })
    const api = createApiForServer({ server: { url: "http://localhost:4096" }, fetch: fetcher })
    const load = async () => [
      (await api.session.context({ sessionID: SID }))[0],
      await api.session.message({ sessionID: SID, messageID: MARKER }),
      (await api.message.list({ sessionID: SID })).data[0],
    ]
    for (const row of await load()) {
      expect(row).toMatchObject({ id: MARKER, type: "compaction", status: "completed", protectedSnapshot: expected })
      expect(row).not.toHaveProperty("workingMemory")
      expect(normalized([row as SessionMessageInfo])).toEqual(expected)
      expect(JSON.stringify(row)).not.toContain(seal)
    }
    expect(new Set(requests).size).toBe(3)
    for (const invalid of [
      { ...persisted(null), protectedSnapshot: expected },
      { ...persisted(), status: "running", protectedSnapshot: expected },
      { ...persisted(), status: "failed", protectedSnapshot: expected },
      persisted({ ...checkpoint, artifact: { ...checkpoint.artifact, sessionID: "ses_foreign" } }),
      { id: MARKER, type: "compaction", reason: "auto", summary: quote, recent: "", time: { created: 4 } },
    ]) {
      current = invalid
      for (const row of await load()) {
        expect(row).not.toHaveProperty("workingMemory")
        expect(row).not.toHaveProperty("protectedSnapshot")
        expect(normalized([row as SessionMessageInfo])).toBeUndefined()
      }
    }
  })

  test("the durable native V2 terminal settles only its exact marker, including cold load and replay", () => {
    const adapt = createNativeEventAdapter()
    const reducer = createV2SessionReducer()
    let rows: SessionMessageInfo[] = []
    const apply = (input: { type: string }) => {
      const event = adapt(input)!
      rows = reducer.reduce(rows, event)!.messages
      return event
    }
    // Encode the real wire schema, not a second handcrafted UI format.
    const encoded = Schema.encodeSync(SessionEvent.Compaction.EndedV2)(
      Schema.decodeUnknownSync(SessionEvent.Compaction.EndedV2)(native()),
    )
    apply(start(MARKER))
    apply(start("msg_newer"))
    expect(normalized(rows)).toBeUndefined()
    const event = apply(encoded)
    expect(JSON.stringify(event)).not.toContain("workingMemory")
    expect(normalized(rows)).toEqual(expected)
    expect(rows.find((row) => row.id === "msg_newer")).toMatchObject({ status: "running" })
    apply(native(MARKER, null))
    expect(normalized(rows)).toEqual(expected)
    expect(rows.filter((row) => row.id === MARKER)).toHaveLength(1)

    rows = []
    apply(encoded)
    expect(normalized(rows)).toEqual(expected)
    expect(rows[0]!.id).toBe(MARKER)

    rows = []
    apply(start(MARKER))
    apply(fail(MARKER))
    apply(encoded)
    expect(normalized(rows)).toBeUndefined()
    expect(rows[0]).toMatchObject({ status: "failed" })

    rows = [{ id: MARKER, type: "user", text: "not a marker", time: { created: 1 } }]
    apply(encoded)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.type).toBe("user")
    expect(normalized(rows)).toBeUndefined()
  })

  test("legacy/malformed/foreign terminal never publishes a typed disclosure", () => {
    const event = native()
    const cases = [
      { ...event, durable: { ...event.durable, version: 1 } },
      { ...event, durable: { ...event.durable, aggregateID: "ses_other" } },
      { ...event, durable: { ...event.durable, seq: -1 } },
      { ...event, durable: undefined },
      native(MARKER, { ...checkpoint, artifact: { ...checkpoint.artifact, sessionID: "ses_other" } }),
      native(MARKER, null),
      { ...event, data: { ...event.data, messageID: "" } },
    ]
    for (const input of cases) {
      const adapted = createNativeEventAdapter()(input)!
      expect(adapted.data).not.toHaveProperty("protectedSnapshot")
      const rows = createV2SessionReducer().reduce([], adapted)!.messages
      expect(normalized(rows, rows[0]!.id)).toBeUndefined()
    }
  })
})
