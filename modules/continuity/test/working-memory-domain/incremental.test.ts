import { describe, expect, test } from "bun:test"
import { applyIncrementalWorkingMemory, coverage, renderWorkingMemory, retainedReferences, validationReferences, visibleReferences,
  validateRetainedWorkingMemory, validateWorkingMemory, workingMemoryAnchor, type HostWitness, type IncrementalHostWitness,
  type SourceWitness, type WorkingMemoryArtifact } from "../../src/v2/working-memory"
import { seal } from "../../src/v2/working-memory/artifact"
import { sourceRef } from "../../src/v2/working-memory/witness"
import { sha } from "../../src/v2/working-memory/protocol"
import {
  sessionID, witness, human, assistant, tool, invisible, caps, host, now,
  add, payload, apply, ok, initialOps, baseSource, baseRows, later, nextHost, retireText,
} from "./fixture"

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
    const confirmation = retireText(first, "m2")
    const secondHost = { ...host([...baseRows, human(2, 13, confirmation), human(3, 16, "Use the isolated branch."), ...later.slice(1)], "user-3"), protectedIDs: ["m2"], inventory: [file] }
    const ops = [
      { op: "retire", id: "m2", reason: "Withdrawal", src: ["u2"], quote: confirmation },
      add("rules", { kind: "prefer", rule: "Branch", quote: "Use the isolated branch." }, ["u3"]),
      { op: "update", id: "m6", fields: { use: "Check before release" }, src: ["t2"] },
    ]
    const second = ok(apply(secondHost, ops, first, "a2"))
    const secondIncrement = ok(applyIncrement(incremental(secondHost, firstIncrement), ops, firstIncrement, "a2"))
    expect(JSON.stringify(secondIncrement)).toBe(JSON.stringify(second))
    expect(secondIncrement.items[0]).toEqual(first.items[0])
    expect(secondIncrement.items.find((item) => item.id === "m3")).toEqual(first.items[2])
    expect(renderWorkingMemory(secondIncrement)).toBe(renderWorkingMemory(second))
    expect(secondIncrement.coverage).toEqual(coverage(secondHost.sources))
    const thirdHost = host([...secondHost.sources, assistant(3, 31)], "user-3")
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
    const confirmation = retireText(first, "m1")
    const u2 = human(2, 0, confirmation), a2 = assistant(2, 2)
    const secondHost = host([...firstHost.sources, u2, a2], "user-2")
    const retire = { op: "retire", id: "m1", reason: "withdraw", src: ["u2"], quote: confirmation }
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


  test("already persisted v1 legacy retirement receipt remains valid on reopen without retroactive authority", () => {
    const prior = ok(apply(host(baseRows), initialOps))
    const h = nextHost(), carry = ok(apply(h, [], prior, "a2"))
    const { seal: _carrySeal, ...body } = carry
    const original = later[0], ref = sourceRef(original)
    // Build the old accepted v1 receipt from the previous reducer's exact
    // shape, not by asking the tightened reducer to allow a new retirement.
    const sentence = "Withdraw the publishing restriction."
    const legacy = seal({ ...body, items: carry.items.filter((item) => item.id !== "m2"),
      protectedIDs: carry.protectedIDs.filter((id) => id !== "m2"),
      retired: [{ id: "m2", guarded: true, afterSeq: prior.boundary.seq, src: [ref],
        quote: { source: ref, field: "text", start: 0, end: sentence.length } }] })
    expect(validateWorkingMemory(legacy, h)).toEqual({ ok: true, artifact: legacy })
    expect(validateRetainedWorkingMemory({ artifact: legacy, priorAnchor: workingMemoryAnchor(legacy),
      retainedSources: retained(legacy, h.sources), caps })).toEqual({ ok: true, artifact: legacy })
    expect(apply(h, [{ op: "retire", id: "m2", reason: "Old interpretation", src: ["u2"], quote: sentence }], prior, "a2"))
      .toEqual({ ok: false, reason: "protected-item" })
    expect(ok(applyIncrement(incremental(host([...h.sources, assistant(3, 31)], "user-2"), legacy), [], legacy, "a3")).items).toEqual(legacy.items)
  })


  test("owner-only and retired-only aliases are validation witnesses, not producer evidence", () => {
    const firstHost = host(baseRows)
    const first = ok(applyIncrement(incremental(firstHost), [add("rules", { kind: "must_not", rule: "No publish", quote: "Do not publish." }, ["u1"])]))
    const confirmation = retireText(first, "m1")
    const withdrawal = human(2, 13, confirmation), owner = human(3, 16, "Latest request.")
    const secondHost = host([...baseRows, withdrawal, owner, assistant(2, 24)], "user-3")
    const retire = { op: "retire", id: "m1", reason: "Withdrawal", src: ["u2"], quote: confirmation }
    const second = ok(applyIncrement(incremental(secondHost, first), [retire], first, "a2"))
    expect(second.items).toEqual([])
    expect(second.retired[0].quote?.source.alias).toBe("u2")
    expect(retainedReferences(second).map((ref) => ref.alias)).toEqual(["u2", "u3", "a2"])
    expect(validationReferences(second).map((ref) => ref.alias)).toEqual(["u2", "u3", "a2"])
    expect(visibleReferences(second).map((ref) => ref.alias)).toEqual(["a2"])
    expect(validateRetainedWorkingMemory({ artifact: second, priorAnchor: workingMemoryAnchor(second),
      retainedSources: retained(second, secondHost.sources), caps }).ok).toBe(true)
    // Even a nonvisible old retirement receipt must not acquire an explicit raw body.
    const rawWithdrawal = witness({ ...withdrawal, payloads: [confirmation], custodyDigest: undefined })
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
    const guessedQuote = add("decisions", { by: "agent", decision: "Remember", why: "Guess", quote: confirmation }, ["u2"])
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
    const confirmation = retireText(first, "m1")
    const h2 = host([...baseRows, human(2, 13, confirmation), ...later.slice(1)], "user-2")
    const retire = { op: "retire", id: "m1", reason: "Withdraw", src: ["u2", "t2"], quote: confirmation }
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
