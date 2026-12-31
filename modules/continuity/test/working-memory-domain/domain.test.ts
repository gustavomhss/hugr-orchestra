import { describe, expect, test } from "bun:test"
import { applyWorkingMemory, renderWorkingMemory, validateWorkingMemory, type SourceWitness } from "../../src/v2/working-memory"
import { renderConsumerWorkingMemory, seal } from "../../src/v2/working-memory/artifact"
import { canonical } from "../../src/v2/working-memory/protocol"
import { sourceRef } from "../../src/v2/working-memory/witness"
import {
  sessionID, witness, human, assistant, tool, invisible, initial, caps, host,
  add, payload, apply, ok, initialOps, baseSource, baseRows, baseline, later, nextHost, retireText,
} from "./fixture"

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
  test("unrelated fresh owner text cannot retire guarded memory", () => {
    const prior = baseline(), before = JSON.stringify(prior)
    const h = host([...baseRows, human(2, 13, "Continue the tests."), assistant(2, 24)], "user-2")
    const retire = { op: "retire", id: "m2", reason: "Alleged withdrawal", src: ["u2"], quote: "Continue the tests." }
    expect(apply(h, [retire], prior, "a2")).toEqual({ ok: false, reason: "protected-item" })
    expect(JSON.stringify(prior)).toBe(before)
    expect(ok(apply(h, [], prior, "a2")).items).toEqual(prior.items)
  })
  test("new actual human retirement and replacement keep new exact quote and never reuse IDs", () => {
    const prior = baseline()
    const confirmation = retireText(prior, "m2")
    const h = { ...host([...baseRows, human(2, 13, confirmation), human(3, 16, "Use the isolated branch."), ...later.slice(1)], "user-3"), protectedIDs: ["m2"] }
    const retired = ok(apply(h, [{ op: "retire", id: "m2", reason: "Owner withdrew restriction", src: ["u2"], quote: confirmation },
      add("rules", { kind: "prefer", rule: "Use isolated branch", quote: "Use the isolated branch." }, ["u3"])], prior, "a2"))
    expect(retired.items.find((item) => item.id === "m2")).toBeUndefined()
    expect(retired.items.at(-1)?.id).toBe("m9")
    expect(retired.retired[0].quote?.source.alias).toBe("u2")
    expect(validateWorkingMemory(retired, h).ok).toBe(true)
    expect(renderWorkingMemory(retired)).not.toContain("Owner withdrew restriction")
    const more = host([...h.sources, assistant(3, 31)], "user-3")
    const result = ok(apply(more, [add("plan", { task: "New check", status: "todo" }, ["a3"])], retired, "a3"))
    expect(result.items.at(-1)?.id).toBe("m10")
    expect(result.retired).toEqual([])
    expect(result.protectedIDs).toContain("m9")
  })
  test("explicit withdrawal without replacement is valid; stale or forged revoking source and update refuse atomically", () => {
    const prior = baseline(), before = JSON.stringify(prior)
    const action = retireText(prior, "m2")
    const op = { op: "retire", id: "m2", reason: "withdrawal", src: ["u2"], quote: action }
    const directedHost = host([...baseRows, human(2, 13, action), ...later.slice(1)], "user-2")
    expect(apply(directedHost, [op], prior, "a2").ok).toBe(true)
    expect(apply(nextHost(), [{ ...op, quote: "Withdraw the publishing restriction." }], prior, "a2")).toEqual({ ok: false, reason: "protected-item" })
    for (const invalid of [
      { ...op, src: ["u1"], quote: "Do not publish." },
      { ...op, src: ["a2"], quote: "Inspection complete." },
      { ...op, src: ["t2"], quote: "CI succeeded." },
      { ...op, quote: "Invented withdrawal." },
      { ...op, quote: "publishing restriction." },
      { op: "update", id: "m2", fields: { rule: "Publish now" }, src: ["u2"] },
      { op: "update", id: "m1", fields: { goal: "Different goal" }, src: ["u2"] },
      { op: "update", id: "m3", fields: { by: "agent" }, src: ["u2"] },
    ]) expect(apply(directedHost, [invalid], prior, "a2").ok).toBe(false)
    expect(JSON.stringify(prior)).toBe(before)
  })

  for (const scenario of [
    { by: "user", id: "m3", stale: "u1", oldQuote: "Keep the isolated branch.", withdrawal: "Withdraw the isolated branch choice.",
      replacement: "Use the named review branch.", decision: "Use the named review branch", protectedIDs: ["m1", "m2", "m6", "m9", "m10"] },
    { by: "agreed", id: "m9", stale: "u2", oldQuote: "Agreed: sort notes by title.", withdrawal: "Withdraw the earlier ordering agreement.",
      replacement: "Sort notes by date.", decision: "Sort notes by date", protectedIDs: ["m1", "m2", "m3", "m6", "m10"] },
  ]) test(`guarded ${scenario.by} decision retirement requires fresh owner evidence and allocates a replacement ID`, () => {
    const proposal = witness({ alias: "a2", kind: "assistant", messageID: "assistant-2", seq: 12, status: "closed", text: "I propose sorting notes by title." })
    const agreement = human(2, 13, "Agreed: sort notes by title.")
    const rows = [...baseRows, proposal, agreement, assistant(3, 24)]
    const prior = ok(apply(host(rows, "user-2"), [...initialOps,
      add("decisions", { decision: "Sort notes by title", why: "Owner accepted it", by: "agreed", quote: "Agreed: sort notes by title." }, ["a2", "u2"]),
    ], undefined, "a3"))
    const before = JSON.stringify(prior)
    expect(prior.items.find((item) => item.id === scenario.id)?.fields.by).toBe(scenario.by)
    expect(prior.protectedIDs).toEqual(["m1", "m2", "m3", "m6", "m9"])
    const confirmation = retireText(prior, scenario.id)
    const h = host([...rows, human(3, 31, confirmation), human(4, 35, scenario.replacement), assistant(4, 42)], "user-4")
    const retire = { op: "retire", id: scenario.id, reason: "Owner changed the choice", src: ["u3"], quote: confirmation }
    const newDecision = add("decisions", { decision: scenario.decision, why: "Owner selected it", by: "user", quote: scenario.replacement }, ["u4"])
    const oldInterpretation = host([...rows, human(3, 31, scenario.withdrawal), human(4, 35, scenario.replacement), assistant(4, 42)], "user-4")
    expect(apply(oldInterpretation, [{ ...retire, quote: scenario.withdrawal }, newDecision], prior, "a4")).toEqual({ ok: false, reason: "protected-item" })
    const actual = ok(apply(h, [retire, newDecision], prior, "a4"))
    expect(actual.items.some((item) => item.id === scenario.id)).toBe(false)
    expect(actual.items.slice(0, -1)).toEqual(prior.items.filter((item) => item.id !== scenario.id))
    expect(actual.items.at(-1)).toMatchObject({ id: "m10", section: "decisions",
      fields: { decision: scenario.decision, why: "Owner selected it", by: "user", quote: scenario.replacement } })
    expect(actual.protectedIDs).toEqual(scenario.protectedIDs)
    expect(actual.retired).toHaveLength(1)
    expect(actual.retired[0]).toMatchObject({ id: scenario.id, guarded: true, afterSeq: prior.boundary.seq,
      quote: { source: { alias: "u3", seq: 31 }, field: "text", start: 0, end: confirmation.length } })
    expect(actual.retired[0].src).toEqual([actual.retired[0].quote!.source])
    expect(validateWorkingMemory(actual, h).ok).toBe(true)
    expect(renderWorkingMemory(actual)).not.toContain(`${scenario.id} ·`)
    for (const invalid of [
      { ...retire, src: [scenario.stale], quote: scenario.oldQuote },
      { ...retire, src: [scenario.stale, "u3"], quote: scenario.oldQuote },
      { ...retire, src: ["a4"], quote: "Inspection complete." },
      { op: "update", id: scenario.id, fields: { decision: "Use a different choice", by: "agent" }, src: ["u3"] },
    ]) expect(apply(h, [invalid], prior, "a4")).toEqual({ ok: false, reason: "protected-item" })
    expect(JSON.stringify(prior)).toBe(before)
  })

  test("directed retirement refuses wrong item, stale/replayed checkpoint, narration, wrong owner and foreign session", () => {
    const prior = baseline(), before = JSON.stringify(prior)
    const action = retireText(prior, "m2")
    const run = (text: string, kind: "human" | "delegator" = "human", session = sessionID) => {
      const row = witness({ alias: "u2", kind, messageID: "user-2", seq: 13, status: "closed", text }, session)
      const h = host([...baseRows, row, assistant(2, 24)], "user-2")
      return apply(h, [{ op: "retire", id: "m2", src: ["u2"], reason: "Retirement", quote: action }], prior, "a2")
    }
    expect(run(action).ok).toBe(true)
    for (const other of [retireText(prior, "m3"), `Retire m2 ${"A".repeat(43)}`,
      `Do not ${action}`, `${action}. I changed my mind.`, `I was asked: ${action}`, `${action}\nKeep the restriction.`])
      expect(run(other).ok).toBe(false)
    expect(run(action, "delegator").ok).toBe(false)
    expect(run(action, "human", "foreign-session").ok).toBe(false)
    const carried = ok(apply(nextHost(), [], prior, "a2"))
    const replay = host([...nextHost().sources, human(3, 30, action), assistant(3, 35)], "user-3")
    expect(apply(replay, [{ op: "retire", id: "m2", src: ["u3"], reason: "Replay", quote: action }], carried, "a3"))
      .toEqual({ ok: false, reason: "protected-item" })
    expect(JSON.stringify(prior)).toBe(before)
    // Objective retirement remains the existing separate guarded contract.
    expect(apply(nextHost(), [{ op: "retire", id: "m1", src: ["u2"], reason: "Goal changed", quote: "Withdraw the publishing restriction." }], prior, "a2").ok).toBe(true)
  })

  test("directed action remains noncitable outside the cut and cannot cross valid sessions or owner kinds", () => {
    const prior = baseline(), action = retireText(prior, "m2")
    const current = human(2, 30, action)
    const outside = { ...host([...baseRows, assistant(2, 24)], "user-2"), currentInput: current }
    const retire = (id: string, text: string, alias = "u2") => ({ op: "retire", id, reason: "Explicit retirement", src: [alias], quote: text })
    expect(apply(outside, [retire("m2", action)], prior, "a2")).toEqual({ ok: false, reason: "invalid-source" })
    expect(ok(apply(outside, [], prior, "a2")).items).toEqual(prior.items)

    const foreign = "other-valid-session"
    const foreignRows = baseRows.map((row) => witness({ ...row, custodyDigest: undefined }, foreign))
    const foreignHost = { ...host(foreignRows), sessionID: foreign }
    const other = ok(apply(foreignHost, initialOps))
    expect(other.seal).not.toBe(prior.seal)
    const foreignNext = (text: string) => ({ ...host([
      ...foreignRows, witness({ ...human(2, 13, text), custodyDigest: undefined }, foreign),
      witness({ ...assistant(2, 24), custodyDigest: undefined }, foreign),
    ], "user-2"), sessionID: foreign })
    expect(apply(foreignNext(action), [retire("m2", action)], other, "a2")).toEqual({ ok: false, reason: "protected-item" })
    const otherAction = retireText(other, "m2")
    expect(apply(foreignNext(otherAction), [retire("m2", otherAction)], other, "a2").ok).toBe(true)

    const delegator = witness({ alias: "u1", kind: "delegator", messageID: "user-1", seq: 3, status: "closed", text: "Keep the branch." })
    const delegatedRows = [delegator, baseSource, assistant(1, 10)]
    const member = ok(apply({ ...host(delegatedRows), ownerKind: "delegator" as const },
      [add("rules", { kind: "must", rule: "Keep branch", quote: "Keep the branch." }, ["u1"])]))
    const memberAction = retireText(member, "m1")
    const guide = renderConsumerWorkingMemory(member)
    expect(guide).toContain(`exact delegator "${retireText(member, "mN")}" only; no human answer or question.`)
    expect(guide).not.toContain("or single question")
    expect(Buffer.byteLength(guide)).toBeLessThanOrEqual(Buffer.byteLength(renderWorkingMemory(member)))
    const actualDelegator = witness({ alias: "u2", kind: "delegator", messageID: "user-2", seq: 13, status: "closed", text: memberAction })
    const memberHost = { ...host([...delegatedRows, actualDelegator, assistant(2, 24)], "user-2"), ownerKind: "delegator" as const }
    expect(apply(memberHost, [retire("m1", memberAction)], member, "a2").ok).toBe(true)
    const humanImplication = human(2, 13, memberAction)
    const continuingDelegator = witness({ alias: "u3", kind: "delegator", messageID: "user-3", seq: 16, status: "closed", text: "Continue." })
    const wrongOwner = { ...host([...delegatedRows, humanImplication, continuingDelegator, assistant(2, 24)], "user-3"), ownerKind: "delegator" as const }
    expect(apply(wrongOwner, [retire("m1", memberAction)], member, "a2")).toEqual({ ok: false, reason: "protected-item" })
    expect(ok(apply(wrongOwner, [], member, "a2")).items).toEqual(member.items)
  })

  test("only a native question directed at the exact old item and checkpoint can retire through an answer", () => {
    const prior = baseline()
    const action = retireText(prior, "m2")
    const wanted = { header: "Rivet", question: `${action}? Do not publish.`,
      options: [{ label: "Retire m2", description: "Retire" }, { label: "Keep m2", description: "Keep" }], multiple: false }
    const run = (input: unknown, selected = "Retire m2", payload = true) => {
      const q = witness({ alias: "t2", kind: "tool", toolName: "question", messageID: "directed-question", partID: "part", seq: 19,
        status: "completed", output: "Question answered.", answerText: selected, ...(payload ? { payloads: [canonical(input)] } : {}) })
      const a = witness({ alias: "u3", kind: "answer", answerOf: "t2", messageID: q.messageID, partID: q.partID, seq: q.seq,
        status: "closed", text: selected, custodyDigest: q.custodyDigest })
      const h = host([...baseRows, human(2, 13, "Continue work."), q, a, assistant(2, 24)], "user-2")
      const result = apply(h, [{ op: "retire", id: "m2", reason: "Owner selected", src: ["u3"], quote: selected }], prior, "a2")
      return { result, h }
    }
    for (const prompt of [wanted, { header: wanted.header, question: wanted.question, options: wanted.options }]) {
      const { result, h } = run({ questions: [prompt] })
      const artifact = ok(result)
      expect(artifact.items.some((item) => item.id === "m2")).toBe(false)
      expect(artifact.retired[0].quote?.source.kind).toBe("answer")
      expect(artifact.proofRefs).toContainEqual(expect.objectContaining({ alias: "t2", kind: "tool" }))
      expect(validateWorkingMemory(artifact, h).ok).toBe(true)
    }
    for (const input of [
      { questions: [{ ...wanted, question: `${action}? Keep the branch.` }] },
      { questions: [{ ...wanted, question: `${retireText(prior, "m3")}? Do not publish.` }] },
      { questions: [{ ...wanted, question: `Retire m2 ${"A".repeat(43)}? Do not publish.` }] },
      { questions: [{ ...wanted, multiple: true }] },
      { questions: [{ ...wanted, options: [{ label: "Retire m2", description: "Keep instead" }, wanted.options[1]] }] },
      { questions: [{ ...wanted, options: [...wanted.options, wanted.options[0]] }] },
      { questions: [wanted, wanted] }, { questions: [{ ...wanted, header: "Unrelated question" }] },
    ]) expect(run(input).result).toEqual({ ok: false, reason: "protected-item" })
    expect(run({ questions: [wanted] }, "Keep m2").result).toEqual({ ok: false, reason: "protected-item" })
    expect(run({ questions: [wanted] }, "Retire m2", false).result).toEqual({ ok: false, reason: "protected-item" })
    const confirmation = human(2, 13, action)
    const keep = witness({ alias: "t2", kind: "tool", toolName: "question", messageID: "later-keep", partID: "keep", seq: 19,
      status: "completed", output: "Question answered.", answerText: "Keep m2", payloads: [canonical({ questions: [wanted] })] })
    const answer = witness({ alias: "u3", kind: "answer", answerOf: "t2", messageID: keep.messageID, partID: keep.partID, seq: keep.seq,
      status: "closed", text: "Keep m2", custodyDigest: keep.custodyDigest })
    const denied = host([...baseRows, confirmation, keep, answer, assistant(2, 24)], "user-2")
    expect(apply(denied, [{ op: "retire", id: "m2", reason: "Ignored later denial", src: ["u2"], quote: action }], prior, "a2"))
      .toEqual({ ok: false, reason: "protected-item" })
  })

  test("native directed guidance fits even the minimum single guarded item and leaves canonical receipt unchanged", () => {
    const h = host([human(1, 3, "x"), assistant(1, 10)])
    for (const op of [
      add("rules", { kind: "may", rule: "x", quote: "x" }, ["u1"]),
      add("decisions", { by: "user", decision: "x", why: "x", quote: "x" }, ["u1"]),
      add("decisions", { by: "agreed", decision: "x", why: "x", quote: "x" }, ["u1"]),
    ]) {
      const artifact = ok(apply(h, [op]))
      const stored = renderWorkingMemory(artifact)
      const native = renderConsumerWorkingMemory(artifact)
      expect(native).toContain(retireText(artifact, "mN"))
      expect(native).toContain('quote: "x"')
      expect(Buffer.byteLength(native)).toBeLessThanOrEqual(Buffer.byteLength(stored))
      expect(renderWorkingMemory(artifact)).toBe(stored)
      expect(validateWorkingMemory(artifact, h).ok).toBe(true)
    }
    const objective = ok(apply(h, [add("objective", { goal: "x", why: "x", done_when: "x" }, ["u1"])]))
    expect(renderConsumerWorkingMemory(objective)).toBe(renderWorkingMemory(objective))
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
    const confirmation = retireText(prior, "m2")
    const withdraw = { op: "retire", id: "m2", reason: "Withdraw restriction", src: ["u2"], quote: confirmation }
    const independently = host([...baseRows, human(2, 13, confirmation), human(3, 16, "Keep diagnostics concise."), ...later.slice(1)], "user-3")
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
    const prior = baseline(), confirmation = retireText(prior, "m2")
    const directed = human(2, 13, confirmation), newer = human(3, 16, confirmation)
    const retirementHost = { ...host([...baseRows, directed, newer, ...later.slice(1)], "user-3"), protectedIDs: ["m2"] }
    const retired = ok(apply(retirementHost, [{ op: "retire", id: "m2", reason: "Withdrawal", src: ["u2"], quote: confirmation }], prior, "a2"))
    const { seal: _retiredSeal, ...retiredBody } = retired
    const ambiguousReceipt = seal({ ...retiredBody, retired: [{ ...retired.retired[0], src: [sourceRef(directed), sourceRef(newer)] }] })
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
