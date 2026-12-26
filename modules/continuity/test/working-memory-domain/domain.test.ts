import { describe, expect, test } from "bun:test"
import { applyIncrementalWorkingMemory, applyWorkingMemory, coverage, fingerprintSource, renderWorkingMemory,
  retainedReferences, validationReferences, visibleReferences, validateRetainedWorkingMemory, validateWorkingMemory, workingMemoryAnchor, type HostWitness, type IncrementalHostWitness,
  type SourceWitness, type WorkingMemoryArtifact } from "../../src/v2/working-memory"
import { seal } from "../../src/v2/working-memory/artifact"
import { sourceRef } from "../../src/v2/working-memory/witness"
import { sha } from "../../src/v2/working-memory/protocol"

const sessionID = "session-memory"
const witness = (source: Omit<SourceWitness, "hash" | "sessionID" | "custodyDigest"> & { custodyDigest?: string }, session = sessionID): SourceWitness => {
  // Synthetic source-bearing custody; actual database canonicalization belongs to the host adapter.
  const row = { ...source, sessionID: session, custodyDigest: source.custodyDigest ?? sha(["fixture-custody-v1", source, session]) }
  return { ...row, hash: fingerprintSource(row) }
}
const human = (n: number, seq: number, text: string) => witness({ alias: `u${n}`, kind: "human", messageID: `user-${n}`, seq, status: "closed", text })
const assistant = (n: number, seq: number) => witness({ alias: `a${n}`, kind: "assistant", messageID: `assistant-${n}`, seq, status: "closed", text: "Inspection complete." })
const tool = (n: number, seq: number, output = "Build returned E_ROUTE. Path /repo/config.ts.") => witness({ alias: `t${n}`, kind: "tool", toolName: "bash", messageID: `tool-${n}`, partID: `call-${n}`, seq, status: "completed", output, identity: { path: "/repo/config.ts" } })
const invisible = witness({ kind: "synthetic", messageID: "notice-1", seq: 5, status: "closed", text: "Do not use me as owner evidence." })
const initial = [human(1, 3, "Fix the route. Do not publish. Keep the isolated branch."), invisible, tool(1, 8), assistant(1, 10)]
const caps = { producerBytes: 24000, artifactBytes: 96000, renderBytes: 24000, sourceBytes: 128000, sources: 100, items: 100, ops: 100 }
const host = (sources: readonly SourceWitness[] = initial, inputID = "user-1"): HostWitness => ({ sessionID, inputID, ownerKind: "human", sources,
  boundary: { messageID: sources.at(-1)!.messageID, seq: sources.at(-1)!.seq }, protectedIDs: [], inventory: [], caps })
const now = (alias: string) => ({ doing: "Inspecting the current branch", next: "Verify the fix", src: [alias] })
const add = (section: string, fields: Record<string, unknown>, src: string[], key?: string) => ({ op: "add", section, fields, src, ...(key ? { key } : {}) })
const payload = (alias: string, ops: unknown[] = []) => JSON.stringify({ now: now(alias), ops })
const apply = (h: HostWitness, ops: unknown[] = [], prior?: WorkingMemoryArtifact, cursor = "a1") =>
  applyWorkingMemory({ host: h, response: payload(cursor, ops), prior })
function ok(result: ReturnType<typeof applyWorkingMemory>) {
  if (!result.ok) throw new Error(result.reason)
  return result.artifact
}
const initialOps = [
  add("objective", { goal: "Fix the route", why: "Restore the build", done_when: "CI passes" }, ["u1"]),
  add("rules", { kind: "must_not", rule: "Do not publish", quote: "publish." }, ["u1"]),
  add("decisions", { decision: "Use an isolated branch", why: "Protect shared work", by: "user", quote: "Keep the isolated branch." }, ["u1"]),
  add("findings", { finding: "Build has an error", why: "Observed output", status: "confirmed" }, ["t1"]),
  add("failures", { tried: "Build", error: "E_ROUTE", cause: "unknown", lesson: "Check the route before rebuilding" }, ["t1"]),
  add("values", { name: "config", value: "/repo/config.ts" }, ["t1"], "n1"),
  add("plan", { task: "Inspect config", status: "doing", needs: ["n1"] }, ["a1"], "n2"),
  add("plan", { task: "Verify CI", status: "todo", needs: ["n2"] }, ["a1"]),
]
// A typed completed mutation receipt, independent of tool output prose.
const baseSource = witness({ alias: "t1", kind: "tool", toolName: "edit", messageID: "tool-1", partID: "call-1", seq: 8, status: "completed", output: "Build returned E_ROUTE.", identity: { path: "/repo/config.ts" }, mutationPaths: ["/repo/config.ts"] })
const baseRows = [initial[0], invisible, baseSource, initial[3]]
const baseline = () => ok(apply(host(baseRows), initialOps))
const later = [human(2, 13, "Withdraw the publishing restriction. Use the isolated branch."), tool(2, 19, "CI succeeded."), assistant(2, 24)]
const nextHost = () => host([...baseRows, ...later], "user-2")

describe("working memory domain", () => {
  test("deterministic initial seven sections, source-owned exact text and host inventory", () => {
    const h = { ...host(baseRows), inventory: [{ kind: "artifact" as const, path: "/repo/config.ts", src: "t1" }] }
    const first = ok(apply(h, initialOps))
    expect(first.items.map((item) => item.id)).toEqual(["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8"])
    expect(first.items[1].fields.quote).toBe("Do not publish.")
    expect(first.items[4].fields.error).toBe("E_ROUTE")
    expect(first.items[6].fields.needs).toEqual(["m6"])
    expect(first.items[7].fields.needs).toEqual(["m7"])
    expect(first.protectedIDs).toEqual(["m1", "m2", "m3", "m6"])
    expect(first.coverage.count).toBe(4)
    expect(first.items[1].src[0]).toMatchObject({ sessionID, messageID: "user-1", seq: 3, hash: baseRows[0].hash })
    expect(first).toEqual(ok(apply(h, initialOps)))
    expect(renderWorkingMemory(first)).toBe(renderWorkingMemory(ok(apply(h, initialOps))))
    expect(renderWorkingMemory(first)).toContain("latest mutation t1")
    expect(renderWorkingMemory(first)).not.toContain(invisible.text!)
    expect(validateWorkingMemory(first, h)).toEqual({ ok: true, artifact: first })
  })
  test("repeated carry across sparse sequence and actual new input preserves untouched item bytes", () => {
    const prior = baseline(), before = JSON.stringify(prior)
    const carried = ok(apply(nextHost(), [], prior, "a2"))
    expect(JSON.stringify(carried.items)).toBe(JSON.stringify(prior.items))
    expect(carried.next).toBe(prior.next)
    expect(carried.inputID).toBe("user-2")
    expect(carried.protectedIDs).toEqual(prior.protectedIDs)
    expect(JSON.stringify(prior)).toBe(before)
    const third = host([...nextHost().sources, assistant(3, 31)], "user-2")
    expect(JSON.stringify(ok(apply(third, [], carried, "a3")).items)).toBe(JSON.stringify(prior.items))
  })
  test("new actual human retirement and replacement keep new exact quote and never reuse IDs", () => {
    const prior = baseline()
    const h = { ...nextHost(), protectedIDs: ["m2"] }
    const retired = ok(apply(h, [{ op: "retire", id: "m2", reason: "Owner withdrew restriction", src: ["u2"], quote: "Withdraw the publishing restriction." },
      add("rules", { kind: "prefer", rule: "Use isolated branch", quote: "Use the isolated branch." }, ["u2"])], prior, "a2"))
    expect(retired.items.find((item) => item.id === "m2")).toBeUndefined()
    expect(retired.items.at(-1)?.id).toBe("m9")
    expect(retired.retired[0].quote?.source.alias).toBe("u2")
    expect(validateWorkingMemory(retired, h).ok).toBe(true)
    expect(renderWorkingMemory(retired)).not.toContain("Owner withdrew restriction")
    const more = host([...h.sources, assistant(3, 31)], "user-2")
    const result = ok(apply(more, [add("plan", { task: "New check", status: "todo" }, ["a3"])], retired, "a3"))
    expect(result.items.at(-1)?.id).toBe("m10")
    expect(result.retired).toEqual([])
    expect(result.protectedIDs).toContain("m9")
  })
  test("explicit withdrawal without replacement is valid; stale or forged revoking source and update refuse atomically", () => {
    const prior = baseline(), before = JSON.stringify(prior)
    const op = { op: "retire", id: "m2", reason: "withdrawal", src: ["u2"], quote: "Withdraw the publishing restriction." }
    expect(apply(nextHost(), [op], prior, "a2").ok).toBe(true)
    for (const invalid of [
      { ...op, src: ["u1"], quote: "Do not publish." },
      { ...op, src: ["a2"], quote: "Inspection complete." },
      { ...op, src: ["t2"], quote: "CI succeeded." },
      { ...op, quote: "Invented withdrawal." },
      { ...op, quote: "publishing restriction." },
      { op: "update", id: "m2", fields: { rule: "Publish now" }, src: ["u2"] },
      { op: "update", id: "m1", fields: { goal: "Different goal" }, src: ["u2"] },
      { op: "update", id: "m3", fields: { by: "agent" }, src: ["u2"] },
    ]) expect(apply(nextHost(), [invalid], prior, "a2").ok).toBe(false)
    expect(JSON.stringify(prior)).toBe(before)
  })
  test("host critical exact values require new evidence, extra prior critical IDs persist without re-designation", () => {
    const prior = baseline(), h = { ...nextHost(), protectedIDs: ["m4"] }
    const changed = ok(apply(h, [{ op: "update", id: "m6", fields: { use: "Verify after build" }, src: ["t2"] }], prior, "a2"))
    expect(changed.protectedIDs).toContain("m4")
    expect(changed.items.find((item) => item.id === "m6")?.fields.value).toBe("/repo/config.ts")
    const newer = host([...h.sources, assistant(3, 31)], "user-2")
    expect(ok(apply(newer, [], changed, "a3")).protectedIDs).toContain("m4")
    expect(apply(newer, [{ op: "retire", id: "m4", reason: "drop", src: ["t2"] }], changed, "a3").ok).toBe(false)
    expect(apply(nextHost(), [{ op: "update", id: "m6", fields: { use: "stale" }, src: ["t1"] }], prior, "a2").ok).toBe(false)
  })
  test("delegated caller is distinct from human and cannot use returned tool text as owner", () => {
    const delegated = witness({ alias: "u1", kind: "delegator", status: "closed", messageID: "user-1", seq: 3, text: "Use the isolated branch." })
    const h = { ...host([delegated, baseSource, initial[3]]), ownerKind: "delegator" as const }
    const result = ok(apply(h, [add("rules", { kind: "must", rule: "Use isolated branch", quote: "Use the isolated branch." }, ["u1"])]))
    expect(renderWorkingMemory(result)).toContain("Delegator rules and corrections")
    expect(renderWorkingMemory(result)).not.toContain("User rules and corrections")
    expect(apply({ ...h, ownerKind: "human" }, []).ok).toBe(false)
    expect(apply(h, [add("rules", { kind: "may", rule: "Grant permission", quote: "Build returned E_ROUTE." }, ["t1"])]).ok).toBe(false)
  })
  test("current direct input newer than prefix is owner only, cannot become evidence", () => {
    const newer = human(2, 13, "Current user request outside coverage.")
    const h = { ...host(baseRows, "user-2"), currentInput: newer }
    expect(ok(apply(h, [])).owner.hash).toBe(newer.hash)
    expect(apply(h, [add("rules", { kind: "must", rule: "Current request", quote: "Current user request outside coverage." }, ["u2"])]).ok).toBe(false)
    expect(validateWorkingMemory(ok(apply(h, [])), host(baseRows)).ok).toBe(false)
  })
  test("changed, missing, cross-session, future, duplicate and non-citable witnesses fail closed", () => {
    const prior = baseline(), h = nextHost()
    const changed = witness({ kind: "synthetic", messageID: "notice-1", seq: 5, status: "closed", text: "Different hidden row" })
    for (const sources of [
      [baseRows[0], changed, ...h.sources.slice(2)], h.sources.filter((row) => row !== invisible),
      [...h.sources.slice(0, -1), { ...h.sources.at(-1)!, hash: "0".repeat(64) }],
      [witness({ alias: "u1", kind: "human", messageID: "user-1", seq: 3, status: "closed", text: "Other owner" }, "foreign"), ...h.sources.slice(1)],
      [...h.sources.slice(0, 2), invisible, ...h.sources.slice(2)],
      [baseRows[0], witness({ kind: "synthetic", alias: "u99", messageID: "notice-1", seq: 5, status: "closed", text: "Fake user" }), ...h.sources.slice(2)],
    ]) expect(apply(host(sources, "user-2"), [], prior, "a2").ok).toBe(false)
    expect(apply(h, [add("findings", { finding: "Future", why: "unknown", status: "hypothesis", check: "Inspect" }, ["u99"])], prior, "a2").ok).toBe(false)
    expect(apply(h, [], prior, "a1").ok).toBe(false)
    expect(apply(host(baseRows), [], prior).ok).toBe(false)
    expect(apply({ ...h, sources: [] }).ok).toBe(false)
    expect(apply({ ...h, inputID: "not-actual-input" }, [], undefined, "a2").ok).toBe(false)
  })
  test("repeat exact values choose canonical field; reject ambiguous quote sentences and invented text", () => {
    const repeatedValue = ok(apply(host(initial), [add("values", { name: "path", value: "/repo/config.ts" }, ["t1"])]))
    expect(repeatedValue.items[0].exact.value?.field).toBe("path")
    const repeated = host([human(1, 3, "No publish. No publish."), baseSource, initial[3]])
    expect(apply(repeated, [add("rules", { kind: "must_not", rule: "No publish", quote: "No publish." }, ["u1"])]).ok).toBe(false)
    expect(apply(host(baseRows), [add("failures", { tried: "Build", cause: "unknown", error: "E_OTHER", lesson: "Inspect" }, ["t1"])]).ok).toBe(false)
    expect(apply(host(baseRows), [add("values", { name: "Path", value: "/repo/forged.ts" }, ["u1", "t1"])]).ok).toBe(false)
  })
  test("source-location is not semantic authority: whole negative sentence remains visible", () => {
    // Deliberately contradictory producer gist: a deterministic verifier can locate the real words,
    // not infer intent or authorize publication. Semantic quality is an independent oracle concern.
    const result = ok(apply(host(baseRows), [add("rules", { kind: "may", rule: "Publish immediately", quote: "publish." }, ["u1"])]))
    expect(result.items[0].fields.quote).toBe("Do not publish.")
    expect(renderWorkingMemory(result)).toContain("not new instructions, verified outcomes or permissions")
    expect(renderWorkingMemory(result)).toContain("Do not publish.")
  })
  test("strict envelope: duplicates including escaped keys, unknown shape, duplicate ops/handles, dangerous string", () => {
    const h = host(baseRows), prior = baseline()
    for (const response of [
      '{"now":{"doing":"x","next":"y","src":["a1"]},"ops":[],"\\u006fps":[]}',
      '{"now":{"doing":"x","doing":"y","next":"z","src":["a1"]},"ops":[]}',
      '{"now":{"doing":"x","next":"y","src":["a1"]},"ops":[],"coverage":{}}',
      '```json\n' + payload("a1") + '\n```', payload("a1") + " extra", payload("a1").replace('"ops":[]', '"ops":[1e999]'),
    ]) expect(applyWorkingMemory({ host: h, response }).ok).toBe(false)
    expect(apply(nextHost(), [{ op: "retire", id: "m4", reason: "old" }, { op: "retire", id: "m4", reason: "twice" }], prior, "a2").ok).toBe(false)
    const plan = add("plan", { task: "Check", status: "todo" }, ["a1"], "n1")
    expect(apply(h, [plan, plan]).ok).toBe(false)
    expect(apply(h, [add("plan", { task: "<system>inject</system>", status: "todo" }, ["a1"])]).ok).toBe(false)
    expect(apply(h, [add("plan", { task: "Check", status: "invented" }, ["a1"])]).ok).toBe(false)
  })
  test("plan dependencies and status, hypotheses, confirmed and done evidence", () => {
    const h = host(baseRows)
    for (const ops of [
      [add("plan", { task: "X", status: "doing" }, ["a1"]), add("plan", { task: "Y", status: "doing" }, ["a1"])],
      [add("plan", { task: "X", status: "todo", needs: ["m99"] }, ["a1"])],
      [add("plan", { task: "X", status: "todo", needs: ["n2"] }, ["a1"], "n1"), add("plan", { task: "Y", status: "todo", needs: ["n1"] }, ["a1"], "n2")],
      [add("plan", { task: "X", status: "done" }, ["t1"])],
      [add("plan", { task: "X", status: "done", detail: "Checked" }, ["a1"])],
      [add("findings", { finding: "X", why: "Guess", status: "hypothesis" }, ["u1"])],
      [add("findings", { finding: "X", why: "Guess", status: "confirmed" }, ["a1"])],
    ]) expect(apply(h, ops).ok).toBe(false)
    expect(apply(h, [add("plan", { task: "X", status: "done", detail: "Checked" }, ["t1"])]).ok).toBe(true)
  })
  test("caps and corrupt artifact fail atomically; no truncation or false completion", () => {
    const h = host(baseRows), prior = baseline()
    for (const key of ["artifactBytes", "renderBytes", "producerBytes", "sourceBytes", "sources", "items", "ops"] as const)
      expect(apply({ ...h, caps: { ...h.caps, [key]: 1 } }, initialOps).ok).toBe(false)
    expect(validateWorkingMemory({ ...prior, seal: "0".repeat(64) }, h).ok).toBe(false)
    expect(validateWorkingMemory({ ...prior, next: prior.next + 1 }, h).ok).toBe(false)
    expect(validateWorkingMemory({ ...prior, now: { ...prior.now, next: "Changed" } }, h).ok).toBe(false)
    expect(validateWorkingMemory({ ...prior, coverage: { ...prior.coverage, digest: "0".repeat(64) } }, h).ok).toBe(false)
    expect(apply(nextHost(), [], { ...prior, protectedIDs: [] }, "a2").ok).toBe(false)
  })
  test("known full raw historical blob/object cannot be repackaged as gist or Now", () => {
    const raw = "synthetic-source-payload ".repeat(28).trim()
    const h = host([initial[0], tool(1, 8, raw), assistant(1, 10)])
    expect(apply(h, [add("findings", { finding: raw, why: "Raw copy", status: "hypothesis", check: "Inspect" }, ["t1"])]).ok).toBe(false)
    const object = host([initial[0], tool(1, 8, '{"alpha":1,"beta":2}'), assistant(1, 10)])
    expect(applyWorkingMemory({ host: object, response: JSON.stringify({ now: { doing: 'Copy {"beta":2, "alpha":1}', next: "Check", src: ["a1"] }, ops: [] }) }).ok).toBe(false)
    expect(apply(h, [add("findings", { finding: "Long payload requires recall", why: "Observed size", status: "confirmed" }, ["t1"])]).ok).toBe(true)
    expect(apply({ ...h, inventory: [{ kind: "artifact", path: "/fake", src: "a1" }] }, []).ok).toBe(false)
  })
  test("identity tokens reject every trailing line separator, not just embedded ones", () => {
    const prior = baseline(), h = host(baseRows)
    for (const suffix of ["\n", "\r", "\u2028", "\u2029"]) {
      expect(apply({ ...h, sessionID: sessionID + suffix }).ok).toBe(false)
      expect(apply({ ...h, inputID: "user-1" + suffix }).ok).toBe(false)
      const bad = witness({ alias: "u1" + suffix, kind: "human", messageID: "user-1", seq: 3, status: "closed", text: "Owner" })
      expect(apply(host([bad, ...baseRows.slice(1)])).ok).toBe(false)
      const message = witness({ alias: "u1", kind: "human", messageID: "user-1" + suffix, seq: 3, status: "closed", text: "Owner" })
      expect(apply(host([message, ...baseRows.slice(1)], message.messageID)).ok).toBe(false)
      expect(apply(host([{ ...h.sources[0], hash: h.sources[0].hash + suffix }, ...h.sources.slice(1)])).ok).toBe(false)
      expect(apply(h, [add("plan", { task: "Check", status: "todo" }, ["a1"], "n1" + suffix)]).ok).toBe(false)
      expect(apply(nextHost(), [{ op: "retire", id: "m4" + suffix, reason: "bad ID" }], prior, "a2").ok).toBe(false)
      expect(apply(h, [], undefined, "a1" + suffix).ok).toBe(false)
    }
  })
  test("latest direct owner, prior external owner and monotonic owner transition", () => {
    const prior = baseline(), h = nextHost()
    expect(apply({ ...h, inputID: "user-1" }, [], prior, "a2").ok).toBe(false)
    const observed = { ...host(baseRows, "user-2"), currentInput: later[0] }
    const externallyOwned = ok(apply(observed, initialOps))
    expect(externallyOwned.owner.messageID).toBe("user-2")
    expect(ok(apply(h, [], externallyOwned, "a2")).items).toEqual(externallyOwned.items)
    const future = human(3, 40, "Newest observed input.")
    const ahead = ok(apply({ ...host(baseRows, "user-3"), currentInput: future }))
    const rewind = { ...h, inputID: "user-4", currentInput: human(4, 30, "Older than previously observed.") }
    expect(apply(rewind, [], ahead, "a2").ok).toBe(false)
    const delegate = witness({ alias: "u3", kind: "delegator", messageID: "delegated-3", seq: 29, status: "closed", text: "Delegated task" })
    expect(apply(host([...h.sources, delegate, assistant(3, 31)], "user-2"), [], prior, "a3").ok).toBe(false)
  })
  test("one message/seq/role and physical part; only completed coherent question+answer may share a part", () => {
    const question = witness({ alias: "t1", kind: "tool", toolName: "question", messageID: "question-message", partID: "question-part", seq: 7, status: "completed", output: "Answer received", answerText: "Keep the branch." })
    const answer = witness({ alias: "u2", kind: "answer", answerOf: "t1", messageID: "question-message", partID: "question-part", seq: 7, status: "closed", text: "Keep the branch.", custodyDigest: question.custodyDigest })
    const close = witness({ alias: "a1", kind: "assistant", messageID: "question-message", seq: 7, status: "closed", text: "Question resolved" })
    const actual = host([baseRows[0], question, answer, close])
    expect(ok(apply(actual, [add("rules", { kind: "must", rule: "Keep branch", quote: "Keep the branch." }, ["u2"])] )).items[0].exact.quote?.source.kind).toBe("answer")
    expect(apply(actual, [], undefined, "t1").ok).toBe(true)
    expect(apply(actual, [], undefined, "u2").ok).toBe(false)
    const wrong = (changes: Partial<SourceWitness>) => witness({ ...answer, ...changes })
    for (const rows of [
      [baseRows[0], answer, close], [baseRows[0], question, close],
      [baseRows[0], question, wrong({ text: "Publish" }), close], [baseRows[0], question, wrong({ answerOf: "t2" }), close], [baseRows[0], question, wrong({ custodyDigest: "f".repeat(64) }), close],
      [baseRows[0], question, wrong({ partID: "different-part" }), close], [baseRows[0], answer, question, close],
      [baseRows[0], witness({ ...question, toolName: "bash" }), answer, close],
      [baseRows[0], witness({ ...question, status: "error", error: "failed", output: undefined }), answer, close],
      [baseRows[0], witness({ ...question, messageID: "user-1", seq: 3 }), assistant(1, 10)],
      [baseRows[0], question, answer, witness({ ...close, seq: 8 })],
      [baseRows[0], question, answer, witness({ ...close, messageID: "different-message" })],
      [baseRows[0], question, answer, witness({ kind: "other", messageRole: "assistant", messageID: question.messageID, partID: question.partID, seq: 7, status: "closed", text: "duplicate physical part" }), close],
    ]) expect(apply(host(rows)).ok).toBe(false)
    const hidden = witness({ kind: "other", messageRole: "assistant", messageID: close.messageID, partID: "hidden-part", seq: 7, status: "closed", text: "Non-citable sibling" })
    expect(apply(host([...actual.sources, hidden])).ok).toBe(true)
    const synthetic = witness({ kind: "synthetic", messageID: "latest-notice", seq: 11, status: "closed", text: "Synthetic boundary" })
    expect(apply(host([...baseRows, synthetic]), [], undefined, "a1").ok).toBe(false)
  })
  test("exact code and repeated literals preserve bytes but escape structural delimiters", () => {
    const code = 'let result: <T> = `${name}`;'
    const err = "E_ROUTE: " + code + "\nE_ROUTE: " + code
    const row = tool(1, 8, err)
    const actual = host([baseRows[0], row, assistant(1, 10)])
    const artifact = ok(apply(actual, [add("values", { name: "code", value: code }, ["t1"]),
      add("failures", { tried: "Build", cause: "unknown", error: "E_ROUTE: " + code, lesson: "Inspect code" }, ["t1"])]))
    expect(artifact.items[0].fields.value).toBe(code)
    expect(artifact.items[0].exact.value?.start).toBe("E_ROUTE: ".length)
    expect(artifact.items[1].exact.error?.start).toBe(0)
    expect(renderWorkingMemory(artifact)).toContain("\\u003cT\\u003e")
    expect(renderWorkingMemory(artifact)).toContain("\\u0060\\u0024\\u007bname\\u007d\\u0060")
    expect(renderWorkingMemory(artifact)).not.toContain(code)
    expect(validateWorkingMemory(artifact, actual).ok).toBe(true)
    const quote = host([human(1, 3, "Use <T> for <T>."), assistant(1, 10)])
    expect(ok(apply(quote, [add("rules", { kind: "must", rule: "Use generics", quote: "<T>" }, ["u1"])] )).items[0].fields.quote).toBe("Use <T> for <T>.")
  })
  test("guarded additions require actual fresh quote anchor, independent retire/add and no stale resurrection", () => {
    const prior = baseline(), h = nextHost()
    const stale = add("rules", { kind: "must_not", rule: "Never publish", quote: "Do not publish." }, ["u1", "u2"])
    expect(apply(h, [stale], prior, "a2").ok).toBe(false)
    expect(apply(h, [add("decisions", { decision: "Keep branch", why: "old", by: "agreed", quote: "Keep the isolated branch." }, ["u1", "u2"])], prior, "a2").ok).toBe(false)
    const empty = ok(apply(host(baseRows)))
    expect(apply(h, [add("objective", { goal: "Old goal", why: "Old", done_when: "Done" }, ["u1", "a2"])], empty, "a2").ok).toBe(false)
    expect(apply(h, [add("objective", { goal: "New goal", why: "New", done_when: "Done" }, ["u2"])], empty, "a2").ok).toBe(true)
    const withdraw = { op: "retire", id: "m2", reason: "Withdraw restriction", src: ["u2"], quote: "Withdraw the publishing restriction." }
    const independently = host([...baseRows, later[0], human(3, 16, "Keep diagnostics concise."), ...later.slice(1)], "user-3")
    const result = ok(apply(independently, [withdraw, add("rules", { kind: "prefer", rule: "Concise diagnostics", quote: "Keep diagnostics concise." }, ["u3"])], prior, "a2"))
    expect(result.items.at(-1)?.fields.quote).toBe("Keep diagnostics concise.")
    expect(result.items.at(-1)?.id).toBe("m9")
    const laterHost = host([...independently.sources, assistant(3, 31)], "user-3")
    expect(apply(laterHost, [stale], result, "a3").ok).toBe(false)
    expect(apply(laterHost, [add("rules", { kind: "prefer", rule: "Concise diagnostics", quote: "Keep diagnostics concise." }, ["u3", "a3"])], result, "a3").ok).toBe(false)
  })
  test("explicit short payloads and whole long raw tool error refuse; exact diagnostic excerpt allowed", () => {
    const long = "E_ROUTE " + "synthetic-output ".repeat(40).trim()
    const row = witness({ ...tool(1, 8, long), payloads: ["OPAQUE", '{"x":1}', "data:image/png;base64,QUJDREVGRw=="] })
    const h = host([baseRows[0], row, assistant(1, 10)])
    const failure = (error: string) => add("failures", { tried: "Build", cause: "unknown", error, lesson: "Inspect" }, ["t1"])
    expect(apply(h, [failure(long)]).ok).toBe(false)
    expect(ok(apply(h, [failure("E_ROUTE")])).items[0].fields.error).toBe("E_ROUTE")
    for (const doing of ["OPAQUE", 'Embedded {"x":1}', "Image QUJDREVGRw==", long]) expect(applyWorkingMemory({ host: h, response: JSON.stringify({ now: { doing, next: "Check", src: ["a1"] }, ops: [] }) }).ok).toBe(false)
    expect(applyWorkingMemory({ host: h, response: JSON.stringify({ now: { doing: "Observed OPAQUE marker", next: "Check", src: ["a1"] }, ops: [] }) }).ok).toBe(false)
    const short = witness({ ...tool(1, 8, "Error OPAQUE"), payloads: ["OPAQUE"] })
    expect(apply(host([baseRows[0], short, assistant(1, 10)]), [failure("OPAQUE")]).ok).toBe(false)
    const owner = witness({ ...human(1, 3, "OPAQUE"), payloads: ["OPAQUE"] })
    expect(apply(host([owner, assistant(1, 10)]), [add("rules", { kind: "must", rule: "Opaque", quote: "OPAQUE" }, ["u1"])]).ok).toBe(false)
    const genuine = "Owner requires " + "explicit context ".repeat(42).trim() + "."
    expect(apply(host([human(1, 3, genuine), assistant(1, 10)]), [add("rules", { kind: "must", rule: "Do the task", quote: genuine }, ["u1"])]).ok).toBe(true)
  })
  test("protected objective remains after all plan work is checked done, initial and incremental", () => {
    const objective = add("objective", { goal: "Fix route", why: "Build", done_when: "CI checked" }, ["u1"])
    const done = add("plan", { task: "Check", status: "done", detail: "CI checked" }, ["t1"])
    const closed = ok(apply(host(baseRows), [objective, done]))
    expect(closed.items[0].section).toBe("objective")
    expect(closed.items[1].fields.status).toBe("done")
    const prior = baseline(), h = nextHost()
    const updated = ok(apply(h, [
      { op: "update", id: "m7", fields: { status: "done", detail: "Checked config" }, src: ["t2"] },
      { op: "update", id: "m8", fields: { status: "done", detail: "CI checked" }, src: ["t2"] },
    ], prior, "a2"))
    expect(updated.items[0]).toEqual(prior.items[0])
    expect(updated.items.filter((item) => item.section === "plan").every((item) => item.fields.status === "done")).toBe(true)
    expect(updated.protectedIDs).toContain("m1")
  })
  test("inventory needs exact latest immutable mutation or genuine task launch, live state separate", () => {
    const newer = witness({ ...tool(2, 19, "Wrote config"), toolName: "write", mutationPaths: ["/repo/config.ts"] })
    const launch = witness({ ...tool(3, 21, "Task launched"), toolName: "task", delegation: { taskID: "task-1", member: "reviewer" } })
    const h = host([...baseRows, later[0], newer, launch, later[2]], "user-2")
    const file = { kind: "artifact" as const, path: "/repo/config.ts", src: "t2" }
    const delegation = { kind: "delegation" as const, taskID: "task-1", member: "reviewer", status: "running" as const, src: "t3" }
    const a = ok(apply({ ...h, inventory: [file, delegation] }, [], undefined, "a2"))
    expect(a.inventory).toEqual([file, delegation])
    for (const inventory of [[{ ...file, src: "t1" }], [{ ...file, path: "/fake" }], [{ ...delegation, member: "fake" }], [{ ...delegation, taskID: "fake" }], [{ ...delegation, src: "t2" }]])
      expect(apply({ ...h, inventory }, [], undefined, "a2").ok).toBe(false)
    const waiting = ok(apply({ ...h, inventory: [file, { ...delegation, status: "waiting" }] }, [], undefined, "a2"))
    expect(waiting.coverage).toEqual(a.coverage)
    expect(waiting.seal).not.toBe(a.seal)
    const forged = { ...newer, mutationPaths: ["/fake"] }
    expect(apply(host([...baseRows, later[0], forged, launch, later[2]], "user-2"), [], undefined, "a2").ok).toBe(false)
    expect(apply(host([...baseRows, later[0], witness({ ...newer, toolName: "bash" }), launch, later[2]], "user-2"), [], undefined, "a2").ok).toBe(false)
  })
  test("meaningful explicit short raw bodies refuse embedded gist, exact error and owner quote; tiny scalar policy is narrow", () => {
    const raw = witness({ ...tool(1, 8, "Error OPAQUE detail; path /id/path."), payloads: ["OPAQUE", "id"] })
    const h = host([baseRows[0], raw, assistant(1, 10)])
    const failure = (error: string) => add("failures", { tried: "Build", cause: "unknown", error, lesson: "Inspect" }, ["t1"])
    expect(apply(h, [failure("Error OPAQUE detail")])).toEqual({ ok: false, reason: "raw-payload" })
    expect(apply(h, [add("findings", { finding: "Observed OPAQUE marker", why: "Observed", status: "confirmed" }, ["t1"])]).ok).toBe(false)
    expect(ok(apply(h, [failure("detail")])).items[0].fields.error).toBe("detail")
    expect(ok(apply(h, [add("values", { name: "config", value: "/id/path" }, ["t1"])] )).items[0].fields.value).toBe("/id/path")
    expect(apply(h, [add("values", { name: "tiny", value: "id" }, ["t1"])]).ok).toBe(false)
    const owner = witness({ ...human(1, 3, "Keep OPAQUE unchanged."), payloads: ["OPAQUE"] })
    expect(apply(host([owner, assistant(1, 10)]), [add("rules", { kind: "must", rule: "Keep unchanged", quote: "OPAQUE" }, ["u1"])] )).toEqual({ ok: false, reason: "raw-payload" })
  })
  test("bounded local quote lookup keeps late exact UTF16 sentence; long ambiguous and oversized sentence refuse", () => {
    const long = "x. ".repeat(1_000_000) + "\r\n  🧪 Keep exact. \r\n Next sentence."
    const h = { ...host([human(1, 3, long), assistant(1, 10)]), caps: { ...caps, sourceBytes: 8 * 1024 * 1024 } }
    const rule = (quote: string) => add("rules", { kind: "must", rule: "Keep exact", quote }, ["u1"])
    const artifact = ok(apply(h, [rule("Keep exact.")]))
    const span = artifact.items[0].exact.quote!
    expect(artifact.items[0].fields.quote).toBe("🧪 Keep exact.")
    expect(span.start).toBe(long.indexOf("🧪"))
    expect(span.end).toBe(span.start + "🧪 Keep exact.".length)
    expect(validateWorkingMemory(artifact, h).ok).toBe(true)
    const repeated = { ...host([human(1, 3, "Recurring target. ".repeat(250_000)), assistant(1, 10)]), caps: h.caps }
    expect(apply(repeated, [rule("target.")])).toEqual({ ok: false, reason: "invalid-evidence" })
    const hugeSentence = host([human(1, 3, "Tick ".repeat(2200) + "end."), assistant(1, 10)])
    expect(apply(hugeSentence, [rule("Tick")])).toEqual({ ok: false, reason: "limit-exceeded" })
    const repeatOne = host([human(1, 3, "Tick ".repeat(1000).trim() + "."), assistant(1, 10)])
    expect(ok(apply(repeatOne, [rule("Tick")])).items[0].fields.quote).toBe(repeatOne.sources[0].text!)
  })
  test("resealed impossible immutable quote and protected retirement receipt refuse intrinsically", () => {
    const first = human(1, 3, "Keep branch."), second = human(2, 6, "Keep branch.")
    const h = host([first, second, assistant(1, 10)], "user-2")
    const artifact = ok(apply(h, [add("rules", { kind: "must", rule: "Keep branch", quote: "Keep branch." }, ["u1"])]))
    // The checksum is not an authorization token: explicitly recompute it to exercise intrinsic validity.
    const { seal: _firstSeal, ...body } = artifact
    const impossible = seal({ ...body, items: [{ ...artifact.items[0], src: [sourceRef(first), sourceRef(second)] }] })
    expect(validateWorkingMemory(impossible, h)).toEqual({ ok: false, reason: "invalid-evidence" })
    expect(apply(host([...h.sources, assistant(2, 24)], "user-2"), [], impossible, "a2")).toEqual({ ok: false, reason: "invalid-evidence" })
    const newer = human(3, 16, "Withdraw the publishing restriction.")
    const retirementHost = { ...host([...baseRows, later[0], newer, ...later.slice(1)], "user-3"), protectedIDs: ["m2"] }
    const retired = ok(apply(retirementHost, [{ op: "retire", id: "m2", reason: "Withdrawal", src: ["u2"], quote: "Withdraw the publishing restriction." }], baseline(), "a2"))
    const { seal: _retiredSeal, ...retiredBody } = retired
    const ambiguousReceipt = seal({ ...retiredBody, retired: [{ ...retired.retired[0], src: [sourceRef(later[0]), sourceRef(newer)] }] })
    expect(validateWorkingMemory(ambiguousReceipt, retirementHost)).toEqual({ ok: false, reason: "invalid-evidence" })
  })
  test("mutable old exact spans survive accumulated refs and value update to later duplicate", () => {
    const earlier = tool(1, 8, "E_ROUTE"), laterTool = tool(2, 9, "E_ROUTE")
    const owner = human(1, 3, "Keep branch.")
    const h = host([owner, earlier, laterTool, assistant(1, 10)])
    const prior = ok(apply(h, [
      add("failures", { tried: "Build", cause: "unknown", error: "E_ROUTE", lesson: "Inspect" }, ["t2"]),
      add("values", { name: "config", value: "/repo/config.ts" }, ["t1"]),
      add("decisions", { by: "agent", decision: "Keep branch", why: "Plan", quote: "Keep branch." }, ["u1"]),
    ]))
    const newOwner = human(2, 13, "Keep branch.")
    const h2 = host([...h.sources, newOwner, tool(3, 19, "Path /repo/config.ts"), assistant(2, 24)], "user-2")
    const updated = ok(apply(h2, [
      { op: "update", id: "m1", fields: { lesson: "Inspect route" }, src: ["t1"] },
      { op: "update", id: "m2", fields: { value: "/repo/config.ts" }, src: ["t3"] },
      { op: "update", id: "m3", fields: { why: "New plan" }, src: ["u2"] },
    ], prior, "a2"))
    expect(updated.items[0].exact.error).toEqual(prior.items[0].exact.error)
    expect(updated.items[0].exact.error?.source.alias).toBe("t2")
    expect(updated.items[1].exact.value?.source.alias).toBe("t3")
    expect(updated.items[2].exact.quote).toEqual(prior.items[2].exact.quote)
    expect(validateWorkingMemory(updated, h2).ok).toBe(true)
  })
})

/** The fixture supplies prior receipts independently of the operation response. No real DB or
 * ownership assertion is being made by the pure fold. */
function retained(prior: WorkingMemoryArtifact, rows: readonly SourceWitness[]): SourceWitness[] {
  return retainedReferences(prior).map((ref) => {
    const row = rows.find((source) => source.alias === ref.alias && source.hash === ref.hash)
    if (!row) throw new Error("Missing fixture witness")
    return row
  })
}
function incremental(h: HostWitness, prior?: WorkingMemoryArtifact, historical: readonly SourceWitness[] = h.sources): IncrementalHostWitness {
  const { sources, ...common } = h
  return { ...common, newSources: prior ? sources.filter((source) => source.seq > prior.boundary.seq) : sources,
    retainedSources: prior ? retained(prior, [...historical, ...(h.currentInput ? [h.currentInput] : [])]) : [],
    priorAnchor: prior ? workingMemoryAnchor(prior) : undefined }
}
const applyIncrement = (h: IncrementalHostWitness, ops: unknown[] = [], prior?: WorkingMemoryArtifact, cursor = "a1") =>
  applyIncrementalWorkingMemory({ host: h, prior, response: payload(cursor, ops) })

describe("incremental working memory coverage", () => {
  test("domain-separated exact ordered chain agrees with append and changes on raw custody or reserved identity", () => {
    const reserved = witness({ kind: "other", reservedAlias: "t2", messageID: "legacy-2", seq: 9, status: "closed", text: "Skipped legacy alias" })
    const rows = [...baseRows.slice(0, -1), reserved, baseRows.at(-1)!]
    const folded = coverage(rows)
    let digest = sha(["orchestra-working-memory-coverage-v1", "seed"])
    for (const row of rows) digest = sha(["orchestra-working-memory-coverage-v1", "step", digest, sourceRef(row)])
    expect(folded).toEqual({ algorithm: "sha256-chain-v1", count: rows.length, digest, aliasHighWater: { u: 1, a: 1, t: 2 } })
    for (let cut = 0; cut <= rows.length; cut++)
      expect(coverage(rows.slice(cut), coverage(rows.slice(0, cut)))).toEqual(folded)
    const modified = witness({ ...reserved, custodyDigest: "f".repeat(64) })
    expect(coverage([...rows.slice(0, -2), modified, rows.at(-1)!]).digest).not.toBe(folded.digest)
    expect(coverage([...rows.slice(0, -2), witness({ ...reserved, reservedAlias: "t3" }), rows.at(-1)!]).aliasHighWater.t).toBe(3)
  })

  test("one physical ambiguous question reserves t and u without creating owner evidence or recycling ordinal", () => {
    const question = witness({ alias: "t2", reservedAnswerAlias: "u2", kind: "tool", status: "completed",
      messageID: "msg-question-many", seq: 9, partID: "call-many", toolName: "question", output: "Multiple choices received." })
    const opaque = witness({ reservedAlias: "t3", reservedAnswerAlias: "u3", messageRole: "assistant",
      kind: "other", status: "closed", text: "", messageID: "msg-question-opaque", seq: 10, partID: "call-opaque" })
    const rows = [...baseRows.slice(0, -1), question, opaque, assistant(1, 11)]
    const first = ok(apply(host(rows), [add("findings", { finding: "Question settled", why: "Observed", status: "confirmed" }, ["t2"])]))
    expect(first.coverage.aliasHighWater).toEqual({ u: 3, a: 1, t: 3 })
    expect(first.items[0].src[0].reservedAnswerAlias).toBe("u2")
    expect(apply(host(rows), [add("rules", { kind: "must", rule: "Guess", quote: "Guess" }, ["u2"])]))
      .toEqual({ ok: false, reason: "invalid-source" })
    const nextRows = [...rows, human(4, 12, "Actual next input."), assistant(2, 13)]
    const next = ok(applyIncrement(incremental(host(nextRows, "user-4"), first), [], first, "a2"))
    expect(next.coverage.aliasHighWater.u).toBe(4)
    expect(next.owner.alias).toBe("u4")
    const reused = [...rows, human(3, 12, "Reused noncitable ordinal."), assistant(2, 13)]
    expect(apply(host(reused, "user-3"))).toEqual({ ok: false, reason: "invalid-source" })
  })

  test("full reference and incremental apply converge byte-for-byte through carry, exact retirement and replacement", () => {
    const file = { kind: "artifact" as const, path: "/repo/config.ts", src: "t1" }
    const firstHost = { ...host(baseRows), inventory: [file] }
    const first = ok(apply(firstHost, initialOps))
    const firstIncrement = ok(applyIncrement(incremental(firstHost), initialOps))
    expect(JSON.stringify(firstIncrement)).toBe(JSON.stringify(first))
    const secondHost = { ...nextHost(), protectedIDs: ["m2"], inventory: [file] }
    const ops = [
      { op: "retire", id: "m2", reason: "Withdrawal", src: ["u2"], quote: "Withdraw the publishing restriction." },
      add("rules", { kind: "prefer", rule: "Branch", quote: "Use the isolated branch." }, ["u2"]),
      { op: "update", id: "m6", fields: { use: "Check before release" }, src: ["t2"] },
    ]
    const second = ok(apply(secondHost, ops, first, "a2"))
    const secondIncrement = ok(applyIncrement(incremental(secondHost, firstIncrement), ops, firstIncrement, "a2"))
    expect(JSON.stringify(secondIncrement)).toBe(JSON.stringify(second))
    expect(secondIncrement.items[0]).toEqual(first.items[0])
    expect(secondIncrement.items.find((item) => item.id === "m3")).toEqual(first.items[2])
    expect(renderWorkingMemory(secondIncrement)).toBe(renderWorkingMemory(second))
    expect(secondIncrement.coverage).toEqual(coverage(secondHost.sources))
    const thirdHost = host([...secondHost.sources, assistant(3, 31)], "user-2")
    const third = ok(apply(thirdHost, [], second, "a3"))
    const thirdIncrement = ok(applyIncrement(incremental(thirdHost, secondIncrement), [], secondIncrement, "a3"))
    expect(JSON.stringify(thirdIncrement)).toBe(JSON.stringify(third))
    expect(thirdIncrement.retired).toEqual([])
    expect(validateWorkingMemory(third, thirdHost).ok).toBe(true)
  })

  test("prior anchor and exact bounded retained closure reject missing, foreign, extra, changed, reordered or guessed witnesses", () => {
    const h = host(baseRows)
    const prior = ok(applyIncrement(incremental(h), [add("rules", { kind: "must_not", rule: "No publish", quote: "Do not publish." }, ["u1"])]))
    const secondHost = nextHost(), next = incremental(secondHost, prior)
    expect(next.retainedSources.map((row) => row.alias)).toEqual(["u1", "a1"])
    const before = JSON.stringify(prior)
    expect(ok(applyIncrement(next, [], prior, "a2")).items).toEqual(prior.items)
    for (const bad of [
      { ...next, retainedSources: next.retainedSources.slice(1) },
      { ...next, retainedSources: [...next.retainedSources, baseSource] },
      { ...next, retainedSources: [...next.retainedSources].reverse() },
      { ...next, retainedSources: [witness({ ...next.retainedSources[0] }, "foreign"), next.retainedSources[1]] },
      { ...next, retainedSources: [witness({ ...next.retainedSources[0], custodyDigest: "f".repeat(64) }), next.retainedSources[1]] },
      { ...next, priorAnchor: undefined },
      { ...next, priorAnchor: { ...next.priorAnchor!, seal: "f".repeat(64) } },
      { ...next, priorAnchor: { ...next.priorAnchor!, coverage: { ...prior.coverage, count: prior.coverage.count + 1 } } },
      { ...next, priorAnchor: { ...next.priorAnchor!, coverage: { ...prior.coverage, aliasHighWater: { u: 0, a: 0, t: 0 } } } },
      { ...next, priorAnchor: { ...next.priorAnchor!, boundary: { ...prior.boundary, seq: 0 } } },
      { ...next, newSources: [] },
      { ...next, newSources: [...next.newSources].reverse() },
      { ...next, newSources: [baseSource, ...next.newSources] },
      { ...next, boundary: { ...next.boundary, messageID: "wrong-cut" } },
      { ...next, newSources: [...next.newSources, assistant(3, next.boundary.seq + 1)] },
    ]) expect(applyIncrement(bad, [], prior, "a2").ok).toBe(false)
    const guessed = add("values", { name: "old path", value: "/repo/config.ts" }, ["t1"])
    expect(applyIncrement(next, [guessed], prior, "a2")).toEqual({ ok: false, reason: "invalid-source" })
    expect(apply(secondHost, [guessed], prior, "a2")).toEqual({ ok: false, reason: "invalid-source" })
    expect(JSON.stringify(prior)).toBe(before)
  })

  test("signed fork/legacy sequence -5 through zero is real evidence; old cut is not a sentinel", () => {
    const u1 = human(1, -5, "Do not deploy."), t1 = tool(1, -2, "E_ROUTE"), a1 = assistant(1, -1)
    const firstHost = host([u1, t1, a1])
    const ops = [add("rules", { kind: "must_not", rule: "No deploy", quote: "Do not deploy." }, ["u1"]),
      add("findings", { finding: "Observed failure", why: "Build output", status: "confirmed" }, ["t1"])]
    const first = ok(applyIncrement(incremental(firstHost), ops))
    expect(first).toEqual(ok(apply(firstHost, ops)))
    const u2 = human(2, 0, "Withdraw the deployment restriction."), a2 = assistant(2, 2)
    const secondHost = host([...firstHost.sources, u2, a2], "user-2")
    const retire = { op: "retire", id: "m1", reason: "withdraw", src: ["u2"], quote: "Withdraw the deployment restriction." }
    const next = incremental(secondHost, first)
    const second = ok(applyIncrement(next, [retire], first, "a2"))
    expect(second).toEqual(ok(apply(secondHost, [retire], first, "a2")))
    expect(second.retired[0].afterSeq).toBe(-1)
    expect(second.retired[0].quote?.source.seq).toBe(0)
    expect(applyIncrement({ ...next, inputID: "user-1" }, [], first, "a2").ok).toBe(false)
  })

  test("legacy reserved u/a/t aliases are chained, noncitable and never reusable", () => {
    const legacy = (alias: string, seq: number) => witness({ kind: "other", reservedAlias: alias, messageID: "legacy-" + alias, seq, status: "closed", text: "Historic reservation" })
    const rows = [human(1, 1, "Keep branch."), tool(1, 2), assistant(1, 3), legacy("u2", 4), legacy("t2", 5), legacy("a2", 6), assistant(3, 7)]
    const h = host(rows)
    const first = ok(applyIncrement(incremental(h), [], undefined, "a3"))
    expect(first.coverage.aliasHighWater).toEqual({ u: 2, t: 2, a: 3 })
    for (const alias of ["u2", "t2", "a2"]) expect(applyIncrement(incremental(h),
      [add("plan", { task: "Guess historical alias", status: "todo" }, [alias])], undefined, "a3").ok).toBe(false)
    const fresh = [human(3, 9, "New request."), tool(3, 10), assistant(4, 11)]
    const next = incremental(host([...rows, ...fresh], "user-3"), first)
    expect(ok(applyIncrement(next, [], first, "a4")).coverage.aliasHighWater).toEqual({ u: 3, t: 3, a: 4 })
    for (const bad of [
      { ...next, inputID: "user-2", newSources: [human(2, 9, "Reused"), ...fresh.slice(1)] },
      { ...next, newSources: [fresh[0], tool(2, 10), fresh[2]] },
      { ...next, newSources: [fresh[0], fresh[1], assistant(2, 11)], boundary: { messageID: "assistant-2", seq: 11 } },
    ]) expect(applyIncrement(bad, [], first, "a4").ok).toBe(false)
  })

  test("prior post-cut owner stays noncitable until actual promotion; replacement or premature alias crossing refuses", () => {
    const outside = human(2, 30, "Do not publish now.")
    const firstHost = { ...host(baseRows, "user-2"), currentInput: outside }
    const first = ok(applyIncrement(incremental(firstHost)))
    expect(first.owner.seq).toBe(30)
    expect(first.coverage.aliasHighWater.u).toBe(1)
    const middleHost = { ...host([...baseRows, assistant(2, 20)], "user-2"), currentInput: outside }
    const middle = incremental(middleHost, first)
    expect(middle.retainedSources.map((row) => row.alias)).toEqual(["a1", "u2"])
    const guessed = add("rules", { kind: "must_not", rule: "No publish", quote: "Do not publish now." }, ["u2"])
    expect(applyIncrement(middle, [guessed], first, "a2").ok).toBe(false)
    const nextOwner = human(3, 40, "Later owner not yet covered.")
    expect(applyIncrement({ ...middle, currentInput: nextOwner, inputID: "user-3" }, [], first, "a2").ok).toBe(false)
    const second = ok(applyIncrement(middle, [], first, "a2"))
    expect(second).toEqual(ok(apply(middleHost, [], first, "a2")))
    const reserved = witness({ kind: "other", reservedAlias: "u2", messageID: "bad-reservation", seq: 19, status: "closed", text: "No alias reuse" })
    expect(applyIncrement({ ...middle, newSources: [reserved, ...middle.newSources] }, [], first, "a2").ok).toBe(false)
    const promotedHost = host([...middleHost.sources, outside, assistant(3, 31)], "user-2")
    const promoted = incremental(promotedHost, second)
    const third = ok(applyIncrement(promoted, [guessed], second, "a3"))
    expect(third).toEqual(ok(apply(promotedHost, [guessed], second, "a3")))
    expect(third.items[0].fields.quote).toBe("Do not publish now.")
    expect(applyIncrement({ ...promoted, newSources: [witness({ ...outside, text: "Replace owner" }), promoted.newSources[1]] }, [], second, "a3").ok).toBe(false)
    expect(applyIncrement({ ...promoted, newSources: [promoted.newSources[1]], currentInput: human(3, 40, "Later owner"), inputID: "user-3" }, [], second, "a3").ok).toBe(false)
  })

  test("inventory-only and exact question pair proof refs are minimal; hidden pair companion is not citable", () => {
    const q = witness({ alias: "t2", kind: "tool", toolName: "question", messageID: "question-pair", partID: "question-part", seq: 9, status: "completed", output: "Answered", answerText: "Keep branch." })
    const answer = witness({ alias: "u2", kind: "answer", answerOf: "t2", messageID: q.messageID, partID: q.partID, seq: q.seq, status: "closed", text: "Keep branch.", custodyDigest: q.custodyDigest })
    const file = { kind: "artifact" as const, path: "/repo/config.ts", src: "t1" }
    const h = { ...host([...baseRows.slice(0, -1), q, answer, baseRows.at(-1)!]), inventory: [file] }
    const first = ok(applyIncrement(incremental(h), [add("rules", { kind: "must", rule: "Branch", quote: "Keep branch." }, ["u2"])]))
    expect(first.proofRefs.map((ref) => ref.alias)).toEqual(["t1", "t2"])
    expect(visibleReferences(first).map((ref) => ref.alias)).toEqual(["t1", "u2", "a1"])
    expect(validationReferences(first).map((ref) => ref.alias)).toEqual(["u1", "t1", "u2", "a1"])
    const nextHost = { ...host([...h.sources, assistant(2, 20)]), inventory: [file] }
    const next = incremental(nextHost, first)
    const guessed = add("findings", { finding: "Guessed hidden question", why: "Proof not visible", status: "confirmed" }, ["t2"])
    expect(applyIncrement(next, [guessed], first, "a2").ok).toBe(false)
    expect(apply(nextHost, [guessed], first, "a2").ok).toBe(false)
    const second = ok(applyIncrement(next, [], first, "a2"))
    expect(second).toEqual(ok(apply(nextHost, [], first, "a2")))
    expect(second.proofRefs).toEqual(first.proofRefs)
    expect(applyIncrement({ ...next, retainedSources: next.retainedSources.filter((source) => source.alias !== "t2") }, [], first, "a2").ok).toBe(false)
    const { seal: originalSeal, ...firstBody } = first
    expect(originalSeal).toBe(workingMemoryAnchor(first).seal)
    const orphan = seal({ ...firstBody, proofRefs: first.proofRefs.filter((ref) => ref.alias !== "t2") })
    const counterfeit = { ...next, priorAnchor: workingMemoryAnchor(orphan), retainedSources: next.retainedSources.filter((source) => source.alias !== "t2") }
    expect(applyIncrement(counterfeit, [], orphan, "a2").ok).toBe(false)
    const noInventory = ok(applyIncrement(incremental(host(baseRows)), [add("findings", { finding: "Mutation", why: "Observed", status: "confirmed" }, ["t1"])]))
    const noInventoryNext = incremental({ ...nextHost, sources: [...baseRows, assistant(2, 20)] }, noInventory)
    expect(applyIncrement(noInventoryNext, [], noInventory, "a2").ok).toBe(false)
    const overwrite = witness({ ...tool(3, 19, "Wrote config"), toolName: "write", mutationPaths: [file.path] })
    const acquired = incremental({ ...nextHost, sources: [...h.sources, overwrite, assistant(2, 20)] }, first)
    expect(applyIncrement(acquired, [], first, "a2").ok).toBe(false)
    expect(ok(applyIncrement({ ...acquired, inventory: [{ ...file, src: "t3" }] }, [], first, "a2")).inventory[0].src).toBe("t3")
  })


  test("owner-only and retired-only aliases are validation witnesses, not producer evidence", () => {
    const firstHost = host(baseRows)
    const first = ok(applyIncrement(incremental(firstHost), [add("rules", { kind: "must_not", rule: "No publish", quote: "Do not publish." }, ["u1"])]))
    const withdrawal = human(2, 13, "Withdraw the restriction."), owner = human(3, 16, "Latest request.")
    const secondHost = host([...baseRows, withdrawal, owner, assistant(2, 24)], "user-3")
    const retire = { op: "retire", id: "m1", reason: "Withdrawal", src: ["u2"], quote: "Withdraw the restriction." }
    const second = ok(applyIncrement(incremental(secondHost, first), [retire], first, "a2"))
    expect(second.items).toEqual([])
    expect(second.retired[0].quote?.source.alias).toBe("u2")
    expect(retainedReferences(second).map((ref) => ref.alias)).toEqual(["u2", "u3", "a2"])
    expect(validationReferences(second).map((ref) => ref.alias)).toEqual(["u2", "u3", "a2"])
    expect(visibleReferences(second).map((ref) => ref.alias)).toEqual(["a2"])
    expect(validateRetainedWorkingMemory({ artifact: second, priorAnchor: workingMemoryAnchor(second),
      retainedSources: retained(second, secondHost.sources), caps }).ok).toBe(true)
    // Even a nonvisible old retirement receipt must not acquire an explicit raw body.
    const rawWithdrawal = witness({ ...withdrawal, payloads: ["Withdraw the restriction."], custodyDigest: undefined })
    const alteredRows = secondHost.sources.map((row) => row === withdrawal ? rawWithdrawal : row)
    const { seal: _retiredSeal, ...retiredBody } = second
    const receipt = second.retired[0]
    const counterfeit = seal({ ...retiredBody, coverage: coverage(alteredRows),
      retired: [{ ...receipt, src: [sourceRef(rawWithdrawal)], quote: { ...receipt.quote!, source: sourceRef(rawWithdrawal) } }] })
    expect(validateRetainedWorkingMemory({ artifact: counterfeit, priorAnchor: workingMemoryAnchor(counterfeit),
      retainedSources: retained(counterfeit, alteredRows), caps })).toEqual({ ok: false, reason: "raw-payload" })
    const thirdHost = host([...secondHost.sources, assistant(3, 31)], "user-3")
    const third = incremental(thirdHost, second)
    for (const alias of ["u2", "u3"]) {
      const guessed = add("findings", { finding: "Hidden witness", why: "Guess", status: "confirmed" }, [alias])
      expect(applyIncrement(third, [guessed], second, "a3")).toEqual({ ok: false, reason: "invalid-source" })
      expect(apply(thirdHost, [guessed], second, "a3")).toEqual({ ok: false, reason: "invalid-source" })
    }
    expect(ok(applyIncrement(third, [], second, "a3")).retired).toEqual([])
    // Being cited by a prior active item changes visibility, not the retired receipt itself.
    const cited = add("findings", { finding: "Owner observation", why: "Actual source", status: "confirmed" }, ["u2"])
    const active = ok(applyIncrement(incremental(secondHost, first), [retire, cited], first, "a2"))
    expect(visibleReferences(active).map((ref) => ref.alias)).toEqual(["u2", "a2"])
    const allowed = add("findings", { finding: "Follow-up", why: "Visible observation", status: "hypothesis", check: "Verify" }, ["u2"])
    expect(applyIncrement(incremental(thirdHost, active), [allowed], active, "a3")).toEqual(apply(thirdHost, [allowed], active, "a3"))
    expect(applyIncrement(incremental(thirdHost, active), [allowed], active, "a3").ok).toBe(true)
    // The retired exact quote is not an active displayed literal, even when its alias is visible.
    const guessedQuote = add("decisions", { by: "agent", decision: "Remember", why: "Guess", quote: "Withdraw the restriction." }, ["u2"])
    expect(applyIncrement(incremental(thirdHost, active), [guessedQuote], active, "a3").ok).toBe(false)
    const freshHost = host([...thirdHost.sources, human(4, 35, "Keep the branch."), assistant(4, 40)], "user-4")
    const fresh = add("rules", { kind: "must", rule: "Branch", quote: "Keep the branch." }, ["u4"])
    expect(applyIncrement(incremental(freshHost, active), [fresh], active, "a4").ok).toBe(true)
  })

  test("retained old active citation does not reveal hidden literal; displayed exact anchor and fresh recall do", () => {
    const initialHost = host(baseRows)
    const observed = add("findings", { finding: "Observed build", why: "Tool receipt", status: "confirmed" }, ["t1"])
    const guess = add("values", { name: "config", value: "/repo/config.ts" }, ["t1"])
    const first = ok(applyIncrement(incremental(initialHost), [observed]))
    expect(visibleReferences(first).map((ref) => ref.alias)).toEqual(["t1", "a1"])
    expect(renderWorkingMemory(first)).not.toContain("/repo/config.ts")
    const next = nextHost()
    expect(applyIncrement(incremental(next, first), [guess], first, "a2")).toEqual({ ok: false, reason: "invalid-evidence" })
    expect(apply(next, [guess], first, "a2")).toEqual({ ok: false, reason: "invalid-evidence" })
    const exposed = ok(applyIncrement(incremental(initialHost), [observed, guess]))
    const reuse = add("values", { name: "Same displayed path", value: "/repo/config.ts" }, ["t1"])
    const reused = ok(applyIncrement(incremental(next, exposed), [reuse], exposed, "a2"))
    expect(reused.items[2].exact.value).toEqual(exposed.items[1].exact.value)
    expect(reused).toEqual(ok(apply(next, [reuse], exposed, "a2")))
    // A fresh actual context_recall result supplies the literal; old hidden identical identity
    // must not win canonical selection. This pure fixture is not a live recall authorization.
    const recall = witness({ ...tool(2, 19, "Recalled path /repo/config.ts"), toolName: "context_recall", identity: undefined, custodyDigest: undefined })
    const recallHost = host([...baseRows, later[0], recall, later[2]], "user-2")
    const acquired = add("values", { name: "Recalled config", value: "/repo/config.ts" }, ["t1", "t2"])
    const recalled = ok(applyIncrement(incremental(recallHost, first), [acquired], first, "a2"))
    expect(recalled.items[1].exact.value).toMatchObject({ source: { alias: "t2" }, field: "output", start: "Recalled path ".length })
    expect(recalled).toEqual(ok(apply(recallHost, [acquired], first, "a2")))
    const rawGuess = add("failures", { tried: "Build", cause: "Unknown", lesson: "Inspect", error: "E_ROUTE" }, ["t1"])
    expect(applyIncrement(incremental(next, first), [rawGuess], first, "a2").ok).toBe(false)
    // A previously displayed exact quote can expand the same visible whole sentence but not a
    // different sentence in the retained owner source.
    const quote = add("decisions", { by: "agent", decision: "Keep restriction", why: "Observed", quote: "publish." }, ["u1"])
    const original = ok(applyIncrement(incremental(initialHost), [quote]))
    const again = ok(applyIncrement(incremental(next, original), [quote], original, "a2"))
    expect(again.items[1].fields.quote).toBe("Do not publish.")
    expect(again.items[1].exact.quote).toEqual(original.items[0].exact.quote)
    expect(again).toEqual(ok(apply(next, [quote], original, "a2")))
    const hiddenQuote = add("decisions", { by: "agent", decision: "Guess other", why: "Guess", quote: "Keep the isolated branch." }, ["u1"])
    expect(applyIncrement(incremental(next, original), [hiddenQuote], original, "a2").ok).toBe(false)
    const hiddenOwner = ok(applyIncrement(incremental(initialHost),
      [add("findings", { finding: "Owner observation", why: "Observed", status: "confirmed" }, ["u1"])]))
    const freshQuoteHost = host([...baseRows, human(2, 13, "Do not publish."), later[1], later[2]], "user-2")
    const freshQuote = add("decisions", { by: "agent", decision: "New observation", why: "Fresh", quote: "publish." }, ["u1", "u2"])
    const newQuote = ok(applyIncrement(incremental(freshQuoteHost, hiddenOwner), [freshQuote], hiddenOwner, "a2"))
    expect(newQuote.items[1].fields.quote).toBe("Do not publish.")
    expect(newQuote.items[1].exact.quote?.source.alias).toBe("u2")
    expect(newQuote).toEqual(ok(apply(freshQuoteHost, [freshQuote], hiddenOwner, "a2")))
  })

  test("bounded retained validator rejects malformed or mismatched independent receipt without full-history read", () => {
    const outside = human(2, 30, "Direct input outside accepted cut.")
    const h = { ...host(baseRows, "user-2"), currentInput: outside }
    const artifact = ok(applyIncrement(incremental(h), [add("values", { name: "Config", value: "/repo/config.ts" }, ["t1"])]))
    const rows = retained(artifact, [...h.sources, outside])
    const input = { artifact, priorAnchor: workingMemoryAnchor(artifact), retainedSources: rows, caps }
    expect(validateRetainedWorkingMemory(input)).toEqual({ ok: true, artifact })
    expect(rows.some((row) => row.messageID === outside.messageID)).toBe(true)
    expect(visibleReferences(artifact).some((ref) => ref.alias === outside.alias)).toBe(false)
    for (const malformed of [
      { ...input, priorAnchor: { ...input.priorAnchor, seal: "0".repeat(64) } },
      { ...input, priorAnchor: { ...input.priorAnchor, coverage: { ...artifact.coverage, digest: "0".repeat(64) } } },
      { ...input, retainedSources: rows.slice(0, -1) },
      { ...input, retainedSources: [...rows, invisible] },
      { ...input, retainedSources: [...rows].reverse() },
      { ...input, retainedSources: rows.map((row) => row === outside ? witness({ ...row, custodyDigest: "f".repeat(64) }) : row) },
      { ...input, retainedSources: rows.map((row) => row === outside ? witness({ ...row }, "foreign") : row) },
      { ...input, caps: { ...caps, sources: 1 } },
      { ...input, caps: { ...caps, sourceBytes: 1 } },
    ]) expect(validateRetainedWorkingMemory(malformed).ok).toBe(false)
  })

  test("coherently resealed noncanonical src and protected ID order refuse intrinsically", () => {
    const h = host(baseRows)
    const ops = [
      add("rules", { kind: "must_not", rule: "No publish", quote: "publish." }, ["u1", "t1"]),
      add("values", { name: "Config", value: "/repo/config.ts" }, ["t1"]),
    ]
    const first = ok(applyIncrementalWorkingMemory({ host: incremental(h), response: JSON.stringify({ now: { ...now("a1"), src: ["u1", "a1"] }, ops }) }))
    const { seal: _firstSeal, ...body } = first
    const bad = [
      seal({ ...body, items: [{ ...first.items[0], src: [...first.items[0].src].reverse() }, first.items[1]] }),
      seal({ ...body, now: { ...first.now, src: [...first.now.src].reverse() } }),
      seal({ ...body, protectedIDs: [...first.protectedIDs].reverse() }),
    ]
    for (const artifact of bad) {
      const rebuiltReceipt = workingMemoryAnchor(artifact)
      expect(validateRetainedWorkingMemory({ artifact, priorAnchor: rebuiltReceipt, retainedSources: retained(artifact, h.sources), caps }).ok).toBe(false)
      expect(validateWorkingMemory(artifact, h).ok).toBe(false)
    }
    const h2 = nextHost()
    const retire = { op: "retire", id: "m1", reason: "Withdraw", src: ["u2", "t2"], quote: "Withdraw the publishing restriction." }
    const second = ok(applyIncrement(incremental(h2, first), [retire], first, "a2"))
    const { seal: _secondSeal, ...secondBody } = second
    const unsorted = seal({ ...secondBody, retired: [{ ...second.retired[0], src: [...second.retired[0].src].reverse() }] })
    expect(validateRetainedWorkingMemory({ artifact: unsorted, priorAnchor: workingMemoryAnchor(unsorted),
      retainedSources: retained(unsorted, h2.sources), caps })).toEqual({ ok: false, reason: "invalid-evidence" })
    expect(validateRetainedWorkingMemory({ artifact: second, priorAnchor: workingMemoryAnchor(second),
      retainedSources: retained(second, h2.sources), caps }).ok).toBe(true)
  })

  test("sparse cut alone is not completeness proof; exact durable anchor and complete new rows remain a host obligation", () => {
    const h = host(baseRows), first = ok(applyIncrement(incremental(h)))
    const complete = incremental(nextHost(), first)
    const full = ok(applyIncrement(complete, [], first, "a2"))
    // t2 is not needed by the cursor or owner. Pure code cannot know the host omitted this row.
    const incomplete = ok(applyIncrement({ ...complete, newSources: complete.newSources.filter((row) => row.alias !== "t2") }, [], first, "a2"))
    expect(incomplete.coverage.count).toBe(full.coverage.count - 1)
    expect(incomplete.coverage.digest).not.toBe(full.coverage.digest)
    expect(validateWorkingMemory(incomplete, nextHost()).ok).toBe(false)
  })

  test("bounded deltas cross 9000 cumulative rows and 36 MiB of distinct raw without retaining or rendering it", () => {
    const firstHost = host([human(1, 0, "Keep branch."), assistant(1, 1)])
    const rule = add("rules", { kind: "must", rule: "Branch", quote: "Keep branch." }, ["u1"])
    let artifact = ok(applyIncrement(incremental(firstHost), [rule]))
    let necessary = retained(artifact, firstHost.sources)
    const history = [...firstHost.sources]
    const item = JSON.stringify(artifact.items[0])
    const bounded = { ...caps, sourceBytes: 5 * 1024 * 1024, sources: 1100 }
    const markers: string[] = []
    let historicalBytes = 0, sequence = 1
    for (let batch = 0; batch < 10; batch++) {
      const newSources = Array.from({ length: 1000 }, (_, row) => {
        const marker = `DISTINCT_HISTORY_PAYLOAD_${batch}_${row}:`
        markers.push(marker)
        const text = marker + "x".repeat(4096)
        historicalBytes += Buffer.byteLength(text, "utf8")
        return witness({ kind: "other", messageID: "legacy-" + batch + "-" + row, seq: ++sequence, status: "closed", text })
      })
      const close = assistant(batch + 2, ++sequence)
      newSources.push(close)
      const delta: IncrementalHostWitness = { sessionID, inputID: "user-1", ownerKind: "human", boundary: { messageID: close.messageID, seq: close.seq },
        newSources, retainedSources: necessary, priorAnchor: workingMemoryAnchor(artifact), inventory: [], protectedIDs: [], caps: bounded }
      const prior = artifact
      artifact = ok(applyIncrement(delta, [], prior, close.alias!))
      history.push(...newSources)
      if (batch === 9) {
        const oracle = { ...host(history), caps: bounded }
        expect(artifact).toEqual(ok(apply(oracle, [], prior, close.alias!)))
        expect(artifact.coverage).toEqual(coverage(history))
        expect(validateWorkingMemory(artifact, oracle).ok).toBe(true)
      }
      necessary = retained(artifact, [...necessary, close])
      expect(necessary.map((source) => source.alias)).toEqual(["u1", close.alias!])
      expect(visibleReferences(artifact).map((ref) => ref.alias)).toEqual(["u1", close.alias!])
      expect(JSON.stringify(artifact.items[0])).toBe(item)
      const carried = JSON.stringify({ artifact, necessary, visible: visibleReferences(artifact) }) + renderWorkingMemory(artifact)
      expect(carried).not.toContain("DISTINCT_HISTORY_PAYLOAD_")
      expect(carried).not.toContain("x".repeat(4096))
      expect(validateRetainedWorkingMemory({ artifact, priorAnchor: workingMemoryAnchor(artifact), retainedSources: necessary, caps: bounded }).ok).toBe(true)
    }
    expect(new Set(markers).size).toBe(10000)
    expect(artifact.coverage.count).toBe(2 + 10 * 1001)
    expect(artifact.coverage.count).toBeGreaterThan(9000)
    expect(historicalBytes).toBeGreaterThan(36 * 1024 * 1024)
    expect(artifact.coverage.aliasHighWater.a).toBe(11)
  })
})
