import {expect, test} from "bun:test"
import {BoardMetricFacts as F} from "../src/board/metric-facts"
import {BoardMetricPeriod as P} from "../src/board/metric-period"

const t = Date.parse("2027-01-01T03:00:00.000Z")
const row = (id: string, sessionID: string, assistantID: string, seq: number, kind: F.Kind, at: number, extra: Partial<F.Metadata> = {}): F.Metadata => ({
  id, aggregateID: sessionID, sessionID, assistantID, seq, kind, at, seat: null, provider: null, model: null, variant: null,
  usd: null, costSource: null, usageKnown: null, input: null, output: null, reasoning: null, cacheRead: null, cacheWrite: null, callID: null, ...extra,
})
const model = {seat: "archie", provider: "openai", model: "m", variant: "max"}
const usage = {usageKnown: 1, input: 100, output: 20, reasoning: 3, cacheRead: 4, cacheWrite: 5}
const o: F.Ownership = {direct: new Map([["child", new Set(["71"])], ["amb", new Set(["71", "72"])]]), windows: [
  {sessionID: "root", issueID: "71", fromSeq: 2, toSeq: 6}, {sessionID: "root", issueID: "72", fromSeq: 9, toSeq: null},
]}
const rows = [
  row("a", "child", "a", 1, "start", t-100, model),
  row("call", "child", "a", 2, "tool-called", t-2, {callID: "v"}),
  row("b", "child", "a", 3, "end", t, {...usage, usd: 2, costSource: "provider"}),
  row("err", "child", "a", 4, "failure", t+1),
  row("tf", "child", "a", 5, "tool-failed", t+2, {callID: "v"}),
  row("unmatched", "child", "a", 6, "tool-failed", t+3, {callID: "bad"}),
  row("c", "child", "c", 7, "start", t+10, model),
  row("d", "child", "c", 8, "end", t+20, {...usage, usd: 4, costSource: "catalog"}),
  row("e", "child", "e", 9, "start", t+30, model),
  row("f", "child", "e", 10, "end", t+35, {usd: 0, costSource: "provider"}),
  row("lost", "child", "g", 11, "start", t+40, model),
  row("r1", "root", "r1", 3, "start", t+1, {...model, seat: "maestro"}),
  row("r2", "root", "r2", 7, "start", t+2, {...model, seat: "maestro"}),
  row("r3", "root", "r3", 10, "start", t+3, {...model, seat: "maestro"}),
  row("amb", "amb", "a", 1, "start", t+1, model),
]
test("event-time settlement, independent failures, unknown charge, exact attribution", () => {
  const {facts, invalid} = F.facts(rows, o); expect(invalid).toBe(0)
  const child = facts.filter(f => f.sessionID === "child")
  const old = P.bounds(t-1, {period: "day", timezone: "America/Sao_Paulo"}), now = P.bounds(t+100, {period: "day", timezone: "America/Sao_Paulo"})
  expect(F.measure(child, old)).toMatchObject({started: 1, settled: 0, toolCalls: 1, errors: 0, toolErrors: 0, usd: null, incomplete: 1, tokens: null})
  expect(F.measure(child, now)).toEqual({started: 3, settled: 3, errors: 1, toolCalls: 0, toolErrors: 2, unmatchedToolErrors: 1, incomplete: 1, knownUsage: 2, knownCost: 1, unknownUsage: 1, unknownCost: 2, usd: 2, durationMs: 115, tokens: {input: 200, output: 40, reasoning: 6, cacheRead: 8, cacheWrite: 10}, partial: true})
  expect(facts.filter(f => f.sessionID === "root").map(f => f.allocation)).toEqual([{kind: "owned", issueID: "71"}, {kind: "unattributed", issueID: null}, {kind: "owned", issueID: "72"}])
  expect(facts.find(f => f.sessionID === "amb")?.allocation).toEqual({kind: "ambiguous", issueID: null})
  expect(F.measure([...child, ...child], now)).toEqual(F.measure(child, now))
  expect(F.facts([...rows, row("double", "child", "a", 12, "end", t+100, {...usage, usd: 1, costSource: "provider"})], o)).toMatchObject({invalid: 1})
})
