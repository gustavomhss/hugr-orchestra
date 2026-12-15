import assert from "node:assert/strict";
import test from "node:test";
import { compare, judgeLean, schedule, flows } from "./judge.mjs";

function samples(phase = "control") {
  return Array.from(schedule(), (step) => ({ ...step, phase, matched: true,
    backend: phase === "control" ? "node" : "omni", node: 1001,
    probe: step.pair < 0 ? 999999999 : 1101 }));
}

for (const [rank, index] of [[500, 0], [950, 1]]) {
  test("rank " + rank + " allows equality and rejects one ns above, independently", () => {
    const node = Array.from({ length: 1000 }, (_, i) => (i + 1) * 100);
    const probe = node.map((v) => v * 11 / 10);
    const metric = (phase) => compare(node, probe, phase)[index];
    assert.equal(metric("control").nodeNs, rank * 100);
    assert(metric("control").pass && metric("official").pass && !metric("margin").pass);
    probe[rank - 1]--;
    assert(metric("margin").pass);
    probe[rank - 1] += 2;
    for (const phase of ["control", "margin", "official"]) assert(!metric(phase).pass);
    assert(compare(node, probe, "official")[1 - index].pass);
  });
}

test("compute percentiles separately and never round the budget", () => {
  const node = Array(500).fill(1001).concat(Array(500).fill(2003));
  const probe = Array(500).fill(2203).concat(Array(500).fill(1101));
  assert(compare(node, probe, "margin").every((m) => m.pass));
  probe[999] = 1102;
  assert(!compare(node, probe, "official")[0].pass);
});

test("30 warm-ups excluded per flow, negative shifts reference by ceil(p95/5) without mutation", () => {
  const rows = samples();
  assert.equal(rows.length, 3090);
  for (const row of rows) if (row.pair >= 940) row.node = 3011;
  const original = structuredClone(rows);
  const verdict = judgeLean(rows, "control");
  assert.deepEqual(rows, original);
  assert(verdict.pass);
  for (const flow of flows) {
    const r = verdict.results[flow];
    assert.equal(r.delayNs, 603);
    assert.equal(r.metrics[1].nodeNs, 3011);
    assert.equal(r.metrics[1].probeNs, 1101);
    assert.deepEqual(r.negative.map((m) => m.probeNs), [1604, 3614]);
    assert(r.detected && r.negative.every((m) => !m.pass));
  }
});

test("a single p95 overrun blocks the whole control despite successful injection", () => {
  const rows = samples();
  for (const row of rows) if (row.flow === "fresh-search-cli" && row.pair >= 949) row.probe++;
  const result = judgeLean(rows, "control");
  const flow = result.results["fresh-search-cli"];
  assert(flow.metrics[0].pass && !flow.metrics[1].pass && flow.detected && !result.pass);
});

test("strict margin, no phase substitution or compensation", () => {
  for (const phase of ["margin", "official"]) {
    const rows = samples(phase);
    for (const row of rows) if (row.flow === "series") Object.assign(row, { node: 1000, probe: 1100 });
    assert.equal(judgeLean(rows, phase).pass, phase === "official");
    assert.throws(() => judgeLean(rows, "control"));
  }
});

test("reject missing, reordered, invalid, divergent and extra samples including warm-up", () => {
  const rows = samples();
  assert.throws(() => judgeLean(rows.slice(1), "control"));
  assert.throws(() => judgeLean([rows[1], rows[0], ...rows.slice(2)], "control"));
  assert.throws(() => judgeLean([...rows, rows[0]], "control"));
  for (const change of [{ matched: false }, { order: ["probe", "node"] }, { pair: 1 },
    { node: 0 }, { node: 1.5 }, { probe: Number.MAX_SAFE_INTEGER }, { probe: NaN },
    { backend: "omni" }, { phase: "margin" }, { timeout: true }]) {
    assert.throws(() => judgeLean([{ ...rows[0], ...change }, ...rows.slice(1)], "control"));
  }
});
