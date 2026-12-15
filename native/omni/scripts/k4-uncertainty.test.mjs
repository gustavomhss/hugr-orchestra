import test from "node:test";
import assert from "node:assert/strict";
import { diagnose, ranks, classify } from "./k4-uncertainty.mjs";

function fixture(change = () => {}) {
  const rows = [];
  for (let pair = 0; pair <= 1030; pair++) {
    for (const arm of pair % 2 ? ["std", "probe"] : ["probe", "std"]) {
      const row = { arm, pair, phase: "control", mode: "series", matched: true,
        pidNs: Array(10).fill(100_000), totalNs: 5_000_000 };
      if (pair < 30) row.totalNs += 80_000_000;
      else if (pair < 1030) change(row, pair - 30);
      else if (arm === "probe") {
        row.injectedNs = 20_000_000;
        row.pidNs[4] += row.injectedNs;
        row.totalNs += row.injectedNs;
      }
      rows.push(row);
    }
  }
  return [...rows, { end: true }];
}

test("all 22 inside, all near shifts detected and exactly four negative shifts", () => {
  const report = diagnose(fixture(), "series");
  assert(report.pass && report.negative && report.metrics.length === 22);
  assert.equal(report.metrics[0].standardNs, 5_000_000);
  assert(report.metrics.every((m) => m.state === "inside" && m.nearState === "excess"));
  assert.deepEqual(report.metrics.filter((m) => m.injectedState === "excess").map((m) => m.name),
    ["total.p50", "total.p95", "pid[4].p50", "pid[4].p95"]);
});

test("equality is no margin, 1 ns beyond the proportional limit is excess", () => {
  const result = diagnose(fixture((row) => {
    row.pidNs[0] = row.arm === "std" ? 2_000_000 : 2_500_001;
    if (row.arm === "probe") row.totalNs += 3_000_000;
  }), "series");
  assert(result.metrics[0].pass && result.metrics[0].state === "uncertain");
  assert(!result.pass && result.metrics[2].pointNs === 1 && result.metrics[2].state === "excess");
  assert.equal(classify(-1, -10, 0), "uncertain");
  assert.equal(classify(1, 0, 10), "uncertain");
});

test("49 vs 51 slow pairs move the p95 across a gap without certifying excess", () => {
  const report = diagnose(fixture((row, i) => {
    if (i < (row.arm === "std" ? 49 : 51)) row.totalNs += 10_000_000;
  }), "series");
  assert(!report.pass && report.metrics[1].pointNs === 7_000_000);
  assert.equal(report.metrics[1].state, "uncertain");
  assert.equal(report.metrics[0].state, "inside");
});

test("paired scheduling spikes cancel even when the slow fraction is on the boundary", () => {
  const report = diagnose(fixture((row, i) => {
    if (i % 20 === 0) row.totalNs += 10_000_000;
  }), "series");
  assert.deepEqual(report.metrics[1].bySizeNs, Array(3).fill([-3_000_000, -3_000_000]));
});

test("weighted ranks match literal expansion including ties, omitted and repeated blocks", () => {
  const counts = [0, 1, 1, 2, 0, 3, 0, 2, 0, 1];
  const data = Array.from({ length: 1000 }, (_, i) =>
    [i * 71 % 131, Math.floor(i / 100)]).sort((a, b) => b[0] - a[0]);
  const expanded = data.flatMap(([v, b]) => Array(counts[b]).fill(v)).reverse();
  assert.deepEqual(ranks({ values: data.map(([v]) => v), blocks: data.map(([, b]) => b) }, counts),
    [expanded[499], expanded[949]]);
});

test("reject truncation, swapped arms, mismatched receipt and absent delay before sampling", () => {
  const rows = fixture();
  assert.throws(() => diagnose(rows.slice(0, -1), "series"));
  assert.throws(() => diagnose([rows[1], rows[0], ...rows.slice(2)], "series"));
  assert.throws(() => diagnose(rows, "series", { pass: true }));
  rows[2060].injectedNs = 0;
  assert.throws(() => diagnose(rows, "series"));
});
