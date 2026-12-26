import { describe, expect, test } from "bun:test"
import { Option, Schema, SchemaAST } from "effect"
import { Agent } from "../src/agent"
import { DurableEventManifest } from "../src/durable-event-manifest"
import { EventManifest } from "../src/event-manifest"
import { Location } from "../src/location"
import { ProjectID } from "../src/project-id"
import { SessionEvent } from "../src/session-event"
import { SessionMessage } from "../src/session-message"
import { SessionWorkingMemory } from "../src/session-working-memory"

const digest = "a".repeat(64)
const makeRef = <K extends SessionWorkingMemory.SourceKind, S extends SessionWorkingMemory.SourceStatus>(alias: string, messageID: string, seq: number, kind: K, status: S) => ({
  alias, messageID, seq, kind, status, sessionID: "session-memory", custodyDigest: digest, hash: "b".repeat(64),
})
const user = makeRef("u1", "msg_user", -5, "human", "closed")
const output = { ...makeRef("t1", "msg_tool", -4, "tool", "error"), partID: "call-1" }
const edit = { ...makeRef("t2", "msg_mutation", -3, "tool", "completed"), partID: "call-2" }
const task = { ...makeRef("t3", "msg_task", -2, "tool", "completed"), partID: "call-3" }
const close = makeRef("a1", "msg_boundary", 0, "assistant", "closed")
const owner = makeRef("u2", "msg_current", 9, "human", "closed")
const quoted = "🧪 Do not publish."
const error = "E_ROUTE\r\n  details"
const path = "/repo/config.ts"
const quote = { source: user, field: "text", start: 0, end: quoted.length } as const
const exactError = { source: output, field: "error", start: 4, end: 4 + error.length } as const
const value = { source: output, field: "path", start: 0, end: path.length } as const

// Deliberately plain durable data. Digests here are syntactically valid synthetic values,
// not claims about real source custody, semantic ground truth or authorization.
const artifact: typeof SessionWorkingMemory.Artifact.Encoded = {
  version: 1,
  sessionID: "session-memory",
  inputID: owner.messageID,
  ownerKind: "human",
  owner,
  boundary: { messageID: close.messageID, seq: 0 },
  coverage: { algorithm: "sha256-chain-v1", count: 7, digest, aliasHighWater: { u: 1, a: 1, t: 3 } },
  next: 9,
  items: [
    { id: "m1", section: "objective", fields: { goal: "Fix build", why: "Restore checks", done_when: "Verified" }, src: [user], exact: {} },
    { id: "m2", section: "rules", fields: { kind: "must_not", rule: "No publish", quote: quoted }, src: [user], exact: { quote } },
    { id: "m3", section: "decisions", fields: { by: "user", decision: "Isolate", why: "Protect work", quote: quoted }, src: [user], exact: { quote } },
    { id: "m4", section: "findings", fields: { finding: "Build failed", why: "Observed", status: "confirmed" }, src: [output], exact: {} },
    { id: "m5", section: "failures", fields: { tried: "Build", cause: "unknown", error, lesson: "Check route" }, src: [output], exact: { error: exactError } },
    { id: "m6", section: "values", fields: { name: "Config path", value: path }, src: [output], exact: { value } },
    { id: "m7", section: "plan", fields: { task: "Inspect", status: "doing", needs: ["m6"] }, src: [close], exact: {} },
  ],
  now: { doing: "Repair", next: "Verify", src: [close] },
  protectedIDs: ["m1", "m2", "m3", "m6"],
  inventory: [{ kind: "artifact", path, src: "t2" }, { kind: "delegation", taskID: "task-1", member: "reviewer", status: "running", src: "t3" }],
  retired: [{ id: "m8", afterSeq: -7, guarded: true, src: [user], quote }],
  proofRefs: [edit, task],
  seal: "c".repeat(64),
}
const checkpoint: typeof SessionWorkingMemory.Checkpoint.Encoded = {
  artifact,
  scope: { agentID: "backend", projectID: "project-wire", location: { directory: "/repo", workspaceID: "wrk_memory" } },
}

const plain = {
  id: "evt_old_compaction",
  type: "session.next.compaction.ended",
  durable: { aggregateID: "ses_memory", seq: 17, version: 1 },
  data: { timestamp: 100, sessionID: "ses_memory", messageID: "msg_compaction", reason: "auto", text: "plain summary", recent: "recent" },
} satisfies typeof SessionEvent.Compaction.Ended.Encoded

describe("SessionWorkingMemory parsed storage contract", () => {
  test("all seven sections and exact owner/custody receipts roundtrip without coercion or rewriting", () => {
    const decoded: SessionWorkingMemory.Checkpoint = Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(checkpoint)
    expect(Schema.encodeSync(SessionWorkingMemory.Checkpoint)(decoded)).toEqual(checkpoint)
    expect(Schema.encodeSync(SessionWorkingMemory.Artifact)(decoded.artifact)).toEqual(artifact)
    expect(Option.isSome(SessionWorkingMemory.decodeCheckpoint(checkpoint))).toBe(true)
    expect(Option.isSome(SessionWorkingMemory.decodeArtifact(artifact))).toBe(true)
    expect(Option.isNone(SessionWorkingMemory.decodeCheckpoint(JSON.stringify(checkpoint)))).toBe(true)
    expect(decoded.artifact.items.map((item) => item.section)).toEqual([...SessionWorkingMemory.SECTIONS])
    expect(decoded.artifact.items[1].fields.quote).toBe(quoted)
    expect(decoded.artifact.items[1].exact.quote?.end).toBe(quoted.length)
    expect(decoded.artifact.items[4].fields.error).toBe(error)
    expect(decoded.artifact.items[6].fields.needs).toEqual(["m6"])
    expect(decoded.artifact.owner.seq).toBe(9)
    expect(decoded.artifact.boundary.seq).toBe(0)
    expect(decoded.artifact.retired[0].afterSeq).toBe(-7)
    expect(decoded.artifact.proofRefs).toEqual([edit, task])
    expect(decoded.artifact.coverage.aliasHighWater).toEqual({ u: 1, a: 1, t: 3 })
    expect(Schema.encodeSync(Location.Ref)(decoded.scope.location)).toEqual(checkpoint.scope.location)
    // Scope fields intentionally reuse native canonical contracts without imposing locator-ID
    // heuristics on them, or treating a valid scope as an actual permission.
    expect(SessionWorkingMemory.Scope.fields.agentID).toBe(Agent.ID)
    expect(SessionWorkingMemory.Scope.fields.projectID).toBe(ProjectID)
    expect(SessionWorkingMemory.Scope.fields.location).toBe(Location.Ref)
  })

  test("an ambiguous question reserves one additional noncitable u ordinal on its actual t part only", () => {
    const decode = Schema.decodeUnknownSync(SessionWorkingMemory.SourceRef)
    const encode = Schema.encodeSync(SessionWorkingMemory.SourceRef)
    const citable = { ...edit, reservedAnswerAlias: "u8" }
    const { alias: _, ...editWithoutAlias } = edit
    const opaque = { ...editWithoutAlias, kind: "other" as const, status: "closed" as const, reservedAlias: "t2", reservedAnswerAlias: "u8" }
    expect(encode(decode(citable))).toEqual(citable)
    expect(encode(decode(opaque))).toEqual(opaque)
    const encodeUnknown = Schema.encodeUnknownSync(SessionWorkingMemory.SourceRef)
    // Strict encoded records omit optional keys; only Type-side encoding
    // accepts an explicit undefined and omits it from the wire result.
    for (const [explicit, canonical] of [
      [{ ...citable, reservedAlias: undefined }, citable],
      [{ ...opaque, alias: undefined }, opaque],
      [{ ...user, reservedAlias: undefined, reservedAnswerAlias: undefined }, user],
    ] as const) {
      expect(() => decode(explicit)).toThrow()
      expect(encodeUnknown(explicit)).toEqual(canonical)
    }
    for (const ordinal of [Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER]) {
      const toolAlias = `t${ordinal}`, reservedAnswerAlias = `u${ordinal}`
      const actual = { ...citable, alias: toolAlias, reservedAnswerAlias }
      const reserved = { ...opaque, reservedAlias: toolAlias, reservedAnswerAlias }
      expect(encode(decode(actual))).toEqual(actual)
      expect(encode(decode(reserved))).toEqual(reserved)
    }
    const { partID: _citablePart, ...citableWithoutPart } = citable
    const { partID: _opaquePart, ...opaqueWithoutPart } = opaque
    for (const ref of [
      { ...citable, reservedAnswerAlias: "t8" }, { ...citable, reservedAnswerAlias: "u9007199254740992" },
      { ...citable, reservedAnswerAlias: "u0" }, { ...citable, reservedAnswerAlias: "u08" },
      { ...citable, reservedAnswerAlias: "u8\n" }, { ...citable, alias: "t9007199254740992" },
      { ...citable, alias: "a2" }, citableWithoutPart, { ...citable, partID: undefined }, { ...citable, partID: "" }, { ...citable, status: "error" },
      { ...citable, kind: "other" }, { ...citable, reservedAlias: "t2" }, { ...citable, unexpected: true },
      { ...user, reservedAnswerAlias: "u8" }, { ...opaque, reservedAlias: "a2" }, { ...opaque, reservedAlias: "t9007199254740992" },
      { ...opaque, alias: "t2" }, opaqueWithoutPart, { ...opaque, partID: undefined }, { ...opaque, kind: "tool" }, { ...opaque, status: "completed" },
      { ...opaque, reservedAlias: undefined }, { ...user, reservedAlias: "t2" },
      { ...user, alias: undefined, reservedAnswerAlias: "u8" },
    ]) {
      expect(() => decode(ref)).toThrow()
      expect(() => encodeUnknown(ref)).toThrow()
    }
  })

  test("optional locators and implicit-local scope omit undefined keys; legacy reserved aliases remain distinct", () => {
    const reserved = {
      messageID: "legacy-row", seq: -1, reservedAlias: "t9", custodyDigest: digest, sessionID: "session-memory",
      kind: "other", status: "closed", hash: digest,
    } as const
    const decoded = Schema.decodeUnknownSync(SessionWorkingMemory.SourceRef)(reserved)
    if (decoded.reservedAlias === undefined || decoded.reservedAnswerAlias !== undefined) throw new Error("Expected ordinary reserved locator")
    expect(Schema.encodeSync(SessionWorkingMemory.SourceRef)({ ...decoded, alias: undefined, partID: undefined })).toEqual(reserved)
    expect(() => Schema.decodeUnknownSync(SessionWorkingMemory.SourceRef)({ ...reserved, alias: "t9" })).toThrow()
    const local: typeof SessionWorkingMemory.Checkpoint.Encoded = { ...checkpoint, scope: { ...checkpoint.scope, location: { directory: "/repo" } } }
    const decodedLocal = Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(local)
    expect(Schema.encodeSync(SessionWorkingMemory.Checkpoint)(decodedLocal)).toEqual(local)
    const old: typeof SessionWorkingMemory.Artifact.Encoded = { ...artifact, ownerKind: "delegator", owner: { ...owner, kind: "delegator" } }
    expect(Schema.encodeSync(SessionWorkingMemory.Artifact)(Schema.decodeUnknownSync(SessionWorkingMemory.Artifact)(old))).toEqual(old)
  })

  test("signed safe sequence and nonnegative safe counts/offsets/alias ordinals have exact boundaries", () => {
    const boundary = Schema.decodeUnknownSync(SessionWorkingMemory.Boundary)
    for (const seq of [Number.MIN_SAFE_INTEGER, -1, 0, 1, Number.MAX_SAFE_INTEGER]) {
      expect(boundary({ messageID: "msg_safe", seq }).seq).toBe(seq)
    }
    for (const seq of [Number.MIN_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER + 1, 0.5, Infinity, NaN, "1"]) {
      expect(() => boundary({ messageID: "msg_safe", seq })).toThrow()
    }
    const decodeCoverage = Schema.decodeUnknownSync(SessionWorkingMemory.Coverage)
    expect(decodeCoverage({ ...artifact.coverage, count: Number.MAX_SAFE_INTEGER, aliasHighWater: { ...artifact.coverage.aliasHighWater, t: Number.MAX_SAFE_INTEGER } }).count)
      .toBe(Number.MAX_SAFE_INTEGER)
    for (const count of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, "1"]) {
      expect(() => decodeCoverage({ ...artifact.coverage, count })).toThrow()
      expect(() => decodeCoverage({ ...artifact.coverage, aliasHighWater: { ...artifact.coverage.aliasHighWater, t: count } })).toThrow()
      expect(() => Schema.decodeUnknownSync(SessionWorkingMemory.ExactLocation)({ ...quote, start: count })).toThrow()
      expect(() => Schema.decodeUnknownSync(SessionWorkingMemory.ExactLocation)({ ...quote, end: count })).toThrow()
    }
    const ref = Schema.decodeUnknownSync(SessionWorkingMemory.SourceRef)
    expect(ref({ ...user, alias: `u${Number.MAX_SAFE_INTEGER}` }).alias).toBe(`u${Number.MAX_SAFE_INTEGER}`)
    expect(() => ref({ ...user, alias: "u9007199254740992" })).toThrow()
    expect(() => ref({ ...user, alias: undefined, reservedAlias: "t9007199254740992" })).toThrow()
    expect(() => Schema.decodeUnknownSync(SessionWorkingMemory.Item)({ ...artifact.items[0], id: "m9007199254740992" })).toThrow()
    for (const next of [0, -1, Number.MAX_SAFE_INTEGER + 1]) {
      expect(Option.isNone(SessionWorkingMemory.decodeArtifact({ ...artifact, next }))).toBe(true)
    }
  })

  test("portable decimal ordinals match the exact safe integer range at every sixteen-digit prefix boundary", () => {
    const decodeRef = Schema.decodeUnknownSync(SessionWorkingMemory.SourceRef)
    const encodeRef = Schema.encodeSync(SessionWorkingMemory.SourceRef)
    const decodeItem = Schema.decodeUnknownSync(SessionWorkingMemory.Item)
    const encodeItem = Schema.encodeSync(SessionWorkingMemory.Item)
    const maximum = BigInt(Number.MAX_SAFE_INTEGER)
    const decimal = maximum.toString()
    const { alias: _, ...userWithoutAlias } = user
    const candidates = new Set([0n, 1n, 9n, 10n, 999999999999999n, 1000000000000000n, maximum - 1n, maximum, maximum + 1n, 10000000000000000n])
    // Independent BigInt oracle: both sides of every lexical prefix boundary,
    // not an assertion generated by the actual regular expression.
    for (let digits = 1; digits <= decimal.length; digits++) {
      const scale = 10n ** BigInt(decimal.length - digits)
      const minimum = BigInt(decimal.slice(0, digits)) * scale
      const upper = minimum + scale - 1n
      for (const point of [minimum, upper]) for (const delta of [-1n, 0n, 1n]) candidates.add(point + delta)
    }
    for (const candidate of candidates) {
      const valid = candidate >= 1n && candidate <= maximum
      for (const prefix of ["u", "a", "t"]) {
        const alias = `${prefix}${candidate}`
        const citable = { ...user, alias }
        const reserved = { ...userWithoutAlias, reservedAlias: alias }
        if (valid) {
          expect(encodeRef(decodeRef(citable))).toEqual(citable)
          expect(encodeRef(decodeRef(reserved))).toEqual(reserved)
        } else {
          expect(() => decodeRef(citable)).toThrow()
          expect(() => decodeRef(reserved)).toThrow()
        }
      }
      const item = { ...artifact.items[0], id: `m${candidate}` }
      if (valid) expect(encodeItem(decodeItem(item))).toEqual(item)
      else expect(() => decodeItem(item)).toThrow()
    }
    for (const invalid of ["", "01", "-1", "+1", "1.0", "1e1", "1 ", "1\n", "1\r", "1\u2028", "1\u2029", "١", "１"]) {
      for (const prefix of ["u", "a", "t"]) expect(() => decodeRef({ ...user, alias: prefix + invalid })).toThrow()
      expect(() => decodeItem({ ...artifact.items[0], id: "m" + invalid })).toThrow()
    }
  })

  test("wrong versions, algorithms, structural identifiers, hashes, discriminants and field types refuse", () => {
    const invalid = [
      { ...artifact, version: 2 },
      { ...artifact, version: "1" },
      { ...artifact, coverage: { ...artifact.coverage, algorithm: "sha256" } },
      { ...artifact, coverage: { ...artifact.coverage, digest: "A".repeat(64) } },
      { ...artifact, seal: digest + "\n" },
      { ...artifact, sessionID: "session memory" },
      { ...artifact, inputID: "msg_\n" },
      { ...artifact, ownerKind: "assistant" },
      { ...artifact, owner: { ...owner, custodyDigest: "0".repeat(63) } },
      { ...artifact, owner: { ...owner, hash: "B".repeat(64) } },
      { ...artifact, owner: { ...owner, kind: "operator" } },
      { ...artifact, owner: { ...owner, status: "pending" } },
      { ...artifact, owner: { ...owner, partID: "call\u2028" } },
      { ...artifact, owner: { ...owner, alias: undefined, reservedAlias: "u01" } },
      { ...artifact, boundary: { ...artifact.boundary, messageID: "x".repeat(161) } },
      ...["u0", "u01", "x1", "a1\r", "u1\u2028"].map((alias) => ({ ...artifact, owner: { ...owner, alias } })),
      ...["m0", "m01", "x1", "m1\r", "m1\u2029"].map((id) => ({ ...artifact, protectedIDs: [id] })),
      { ...artifact, items: [{ ...artifact.items[0], section: "notes" }] },
      { ...artifact, items: [{ ...artifact.items[0], fields: { goal: 1 } }] },
      { ...artifact, items: [{ ...artifact.items[0], fields: { goal: ["string", 2] } }] },
      { ...artifact, items: [{ ...artifact.items[0], fields: { goal: { text: "nested" } } }] },
      { ...artifact, items: [{ ...artifact.items[0], fields: { goal: null } }] },
      { ...artifact, items: [{ ...artifact.items[1], exact: { quote: { ...quote, field: "unknown" } } }] },
      { ...artifact, retired: [{ ...artifact.retired[0], afterSeq: Number.MAX_SAFE_INTEGER + 1 }] },
      { ...artifact, inventory: [{ kind: "delegation", taskID: "task-x", member: "reviewer", status: "done", src: "t3" }] },
      { ...artifact, inventory: [{ kind: "task", src: "t3" }] },
      { ...artifact, inventory: [{ kind: "artifact", path, src: "t0" }] },
    ]
    for (const candidate of invalid) expect(Option.isNone(SessionWorkingMemory.decodeArtifact(candidate))).toBe(true)
    for (const field of ["text", "output", "error", ...SessionWorkingMemory.IDENTITY_ARGS] as const) {
      expect(Schema.decodeUnknownSync(SessionWorkingMemory.ExactLocation)({ ...quote, field }).field).toBe(field)
    }
    for (const status of ["queued", "running", "waiting", "unknown"] as const) {
      const decoded = Schema.decodeUnknownSync(SessionWorkingMemory.InventoryEntry)({ kind: "delegation", taskID: "task-1", member: "reviewer", status, src: "t3" })
      expect(decoded).toEqual({ kind: "delegation", taskID: "task-1", member: "reviewer", status, src: "t3" })
    }
    // Shape only: section-field closure, exact source order, semantic meaning and seal relation
    // remain the pure reducer's work, not a duplicate interpreter here.
    expect(Option.isSome(SessionWorkingMemory.decodeArtifact({ ...artifact,
      items: [{ ...artifact.items[0], fields: { aFutureField: "shape is string" } }] }))).toBe(true)
  })

  test("strict excess-property rejection applies recursively, including native scope and both inventory variants", () => {
    const corruptArtifacts = [
      { ...artifact, rawSources: [] },
      { ...artifact, boundary: { ...artifact.boundary, scope: "not here" } },
      { ...artifact, owner: { ...owner, text: "raw source not here" } },
      { ...artifact, coverage: { ...artifact.coverage, revision: 1 } },
      { ...artifact, coverage: { ...artifact.coverage, aliasHighWater: { ...artifact.coverage.aliasHighWater, x: 0 } } },
      { ...artifact, items: [{ ...artifact.items[1], hidden: true }] },
      { ...artifact, items: [{ ...artifact.items[1], exact: { quote, guessed: quote } }] },
      { ...artifact, items: [{ ...artifact.items[1], exact: { quote: { ...quote, raw: quoted } } }] },
      { ...artifact, items: [{ ...artifact.items[1], exact: { quote: { ...quote, source: { ...user, text: quoted } } } }] },
      { ...artifact, now: { ...artifact.now, transcript: "no" } },
      { ...artifact, retired: [{ ...artifact.retired[0], reason: "not stored" }] },
      { ...artifact, inventory: [{ ...artifact.inventory[0], status: "running" }] },
      { ...artifact, inventory: [{ ...artifact.inventory[1], path }] },
      { ...artifact, proofRefs: [{ ...edit, raw: path }] },
    ]
    const invalid = [
      ...corruptArtifacts.map((candidate) => ({ ...checkpoint, artifact: candidate })),
      { ...checkpoint, revision: 1 },
      { ...checkpoint, scope: { ...checkpoint.scope, authorized: true } },
      { ...checkpoint, scope: { ...checkpoint.scope, location: { ...checkpoint.scope.location, extra: true } } },
      { ...checkpoint, scope: { ...checkpoint.scope, agentID: 1 } },
      { ...checkpoint, scope: { ...checkpoint.scope, projectID: null } },
      { ...checkpoint, scope: { ...checkpoint.scope, location: { directory: "/repo", workspaceID: "bad-id" } } },
    ]
    const decode = Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)
    for (const candidate of invalid) {
      expect(Option.isNone(SessionWorkingMemory.decodeCheckpoint(candidate))).toBe(true)
      expect(() => decode(candidate)).toThrow()
    }
  })

  test("package subpath and root expose the same canonical namespace", async () => {
    const direct = await import("@orchestra/schema/session-working-memory")
    const root = await import("@orchestra/schema")
    expect(root.SessionWorkingMemory).toBe(direct.SessionWorkingMemory)
    expect(direct.SessionWorkingMemory.Checkpoint).toBe(SessionWorkingMemory.Checkpoint)
  })

  test("reusable codec identifiers are stable and unique", () => {
    const names = ["Boundary", "SourceRef", "AliasHighWater", "Coverage", "Section", "OwnerKind", "SourceKind", "SourceStatus",
      "IdentityArg", "ExactField", "ExactLocation", "Field", "Fields", "Item", "Retirement", "Now", "InventoryEntry", "Artifact", "Scope", "Checkpoint"] as const
    for (const name of names) expect(SchemaAST.resolveIdentifier(SessionWorkingMemory[name].ast)).toBe(`SessionWorkingMemory.${name}`)
  })

  test("historical plain compaction Ended version 1 roundtrips unchanged and does not decode a checkpoint", () => {
    const definition = SessionEvent.Compaction.Ended
    expect(DurableEventManifest.SessionDurable.definitions.get("session.next.compaction.ended.1")).toBe(definition)
    expect(DurableEventManifest.Durable.get("session.next.compaction.ended.1")).toBe(definition)
    expect(definition.durable).toEqual({ version: 1, aggregate: "sessionID" })
    expect(Object.keys(definition.data.fields)).toEqual(["timestamp", "sessionID", "messageID", "reason", "text", "recent"])
    const decode = Schema.decodeUnknownSync(definition, { onExcessProperty: "error" })
    expect(Schema.encodeSync(definition)(decode(plain))).toEqual(plain)
    expect(() => decode({ ...plain, data: { ...plain.data, workingMemory: checkpoint } })).toThrow()
  })

  test("one public terminal type roundtrips old and new envelopes; only the v2 stored shape gains the wrapper", () => {
    const definition = SessionEvent.Compaction.EndedV2
    expect(definition.type).toBe(SessionEvent.Compaction.Ended.type)
    expect(definition.durable).toEqual({ version: 2, aggregate: "sessionID" })
    expect(Object.keys(definition.data.fields)).toEqual([...Object.keys(SessionEvent.Compaction.Ended.data.fields), "workingMemory"])
    expect(DurableEventManifest.SessionDurable.definitions.get("session.next.compaction.ended.2")).toBe(definition)
    expect(DurableEventManifest.Durable.get("session.next.compaction.ended.2")).toBe(definition)
    expect(DurableEventManifest.Durable.has("session.next.compaction.ended.3")).toBe(false)
    expect(EventManifest.Latest.get(definition.type)).toBe(definition)
    for (const definitions of [SessionEvent.DurableDefinitions, SessionEvent.Definitions, EventManifest.ServerDefinitions, EventManifest.Definitions])
      expect(definitions.filter((entry) => entry.type === definition.type)).toEqual([definition])
    const typed: typeof SessionEvent.Compaction.EndedV2.Encoded = { ...plain, durable: { ...plain.durable, version: 2 }, data: { ...plain.data, workingMemory: checkpoint } }
    for (const envelope of [plain, typed]) {
      expect(Schema.encodeSync(SessionEvent.Durable)(Schema.decodeUnknownSync(SessionEvent.Durable)(envelope))).toEqual(envelope)
      expect(Schema.encodeSync(SessionEvent.All)(Schema.decodeUnknownSync(SessionEvent.All)(envelope))).toEqual(envelope)
    }
    const message: typeof SessionMessage.Compaction.Encoded = { id: plain.data.messageID, type: "compaction", reason: "auto", summary: "summary", recent: "", time: { created: 101 } }
    for (const row of [message, { ...message, workingMemory: checkpoint }])
      expect(Schema.encodeSync(SessionMessage.Message)(Schema.decodeUnknownSync(SessionMessage.Message)(row))).toEqual(row)
    for (const workingMemory of [
      { ...checkpoint, active: true },
      { ...checkpoint, artifact: { ...artifact, version: 2 } },
      { ...checkpoint, artifact: { ...artifact, now: { ...artifact.now, raw: "not durable" } } },
    ]) {
      const bad = { ...typed, data: { ...typed.data, workingMemory } }
      expect(() => Schema.decodeUnknownSync(SessionEvent.Durable)(bad)).toThrow()
      expect(() => Schema.decodeUnknownSync(SessionEvent.All)(bad)).toThrow()
      expect(() => Schema.decodeUnknownSync(SessionMessage.Message)({ ...message, workingMemory })).toThrow()
    }
  })
})
