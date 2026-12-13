// Synthetic wire controls. Real A/A measurements and delayed spawns are separate CI requirements.
import assert from "node:assert/strict";
import test from "node:test";
import { judgeAgent } from "./k4-agent-judge.mjs";

function batches(phase = "official", mode = "series") {
  const rows = [];
  const count = phase === "control" ? 1031 : 1030;
  for (let pair = 0; pair < count; pair++) {
    for (const arm of pair % 2 ? ["std", "probe"] : ["probe", "std"]) {
      const row = { phase, mode, pair, arm, totalNs: 100_000_000, pidNs: Array(10).fill(100_000), matched: true };
      if (pair === 1030 && arm === "probe") {
        row.injectedNs = 20_000_000;
        row.pidNs[4] += row.injectedNs;
        row.totalNs += row.injectedNs;
      }
      rows.push(row);
    }
  }
  return [...rows, { end: true }];
}

const judge = (rows) => judgeAgent(rows, "official", "series");
const probes = (rows) => rows.filter((r) => r.arm === "probe" && r.pair >= 30 && r.pair < 1030);
const failed = (result) => result.metrics.filter((m) => !m.pass).map((m) => m.name);

test("total allows exactly +3 ms even when the percentage rule would allow much more", () => {
  const rows = batches();
  for (const row of probes(rows)) row.totalNs += 3_000_000;
  const result = judge(rows);
  assert(result.pass);
  assert.equal(result.metrics.length, 22);
  assert.equal(result.metrics[0].marginNs, 0);
  for (const row of probes(rows)) row.totalNs++;
  assert.deepEqual(failed(judge(rows)), ["total.p50", "total.p95"]);
});

test("each position vetoes the batch independently at either PID limit, including fractional ns", () => {
  for (const [standard, allowed] of [[100_000, 400_000], [2_000_000, 2_500_000], [2_000_003, 2_500_003]]) {
    const rows = batches("margin", "parallel");
    for (const row of rows.slice(0, -1)) row.pidNs[9] = row.arm === "std" ? standard : allowed;
    assert(judgeAgent(rows, "margin", "parallel").pass);
    for (const row of probes(rows)) row.pidNs[9]++;
    const result = judgeAgent(rows, "margin", "parallel");
    assert.equal(result.pass, false);
    assert.deepEqual(failed(result), ["pid[9].p50", "pid[9].p95"]);
  }
});

test("warmups never enter nearest ranks 500 and 950 and the arms are sorted independently", () => {
  const rows = batches();
  for (const row of rows.slice(0, -1)) {
    if (row.pair < 30) row.totalNs = 400_000_000;
    else row.totalNs += row.arm === "probe" ? 1030 - row.pair : row.pair - 29;
  }
  const [median, tail] = judge(rows).metrics;
  assert.equal(median.standardNs, 100_000_500);
  assert.equal(median.probeNs, median.standardNs);
  assert.equal(tail.standardNs, 100_000_950);
  assert.equal(tail.probeNs, tail.standardNs);
});

test("a p95-only PID regression in one command fails despite fast totals", () => {
  const rows = batches();
  const probe = probes(rows);
  for (const row of probe.slice(0, 50)) row.pidNs[2] = 400_001;
  assert(judge(rows).pass);
  probe[50].pidNs[2] = 400_001;
  const result = judge(rows);
  assert.equal(result.pass, false);
  assert.deepEqual(failed(result), ["pid[2].p95"]);
});

test("wire identity, order, counts, output equivalence and even warmup timings are mandatory", () => {
  const rows = batches();
  for (const change of [{ arm: "std" }, { phase: "control" }, { mode: "parallel" }, { pair: 1 },
    { matched: false }, { fail: "error" }, { injectedNs: 20_000_000 }, { totalNs: 999_999 },
    { pidNs: Array(9).fill(1) }, { pidNs: Array(11).fill(1) }]) {
    assert.throws(() => judge([{ ...rows[0], ...change }, ...rows.slice(1)]));
  }
  for (const value of [0, -1, "100", 0.01, NaN, Infinity, null, undefined, 2 ** 53]) {
    assert.throws(() => judge([{ ...rows[0], totalNs: value }, ...rows.slice(1)]));
    assert.throws(() => judge([{ ...rows[0], pidNs: Array(10).fill(value) }, ...rows.slice(1)]));
  }
  assert.throws(() => judge(rows.slice(2)));
  assert.throws(() => judge([...rows, { end: true }]));
  assert.throws(() => judge([...rows.slice(0, -1), { end: true, fail: true }]));
  assert.throws(() => judge([rows[0], rows[1], rows[3], rows[2], ...rows.slice(4)]));
  assert.throws(() => judgeAgent(rows, "test", "series"));
  assert.throws(() => judgeAgent(rows, "official", "batched"));
});

test("the measured injection is isolated and replayed without changing the measured A/A population", () => {
  const rows = batches("control");
  const result = judgeAgent(rows, "control", "series");
  assert(result.pass && result.baselinePass && result.negative.pass && result.negative.isolated);
  assert.equal(result.negative.replayedSamples, 1000);
  assert.deepEqual(result.negative.failures, ["total.p50", "total.p95", "pid[4].p50", "pid[4].p95"]);
  assert.deepEqual(result.metrics, judge(batches()).metrics);
  assert.equal(probes(rows)[0].pidNs[4], 100_000);
  const injected = rows.at(-3);
  for (const bad of [undefined, 0, 19_999_999, 21_000_000]) {
    assert.throws(() => judgeAgent([...rows.slice(0, -3), { ...injected, injectedNs: bad },
      ...rows.slice(-2)], "control", "series"));
  }
  assert.throws(() => judgeAgent([...rows.slice(0, -3), { end: true }], "control", "series"));
});

test("a control cannot pass with either a red A/A or an undetected PID delay", () => {
  const noisy = batches("control");
  for (const row of probes(noisy)) row.totalNs += 3_000_001;
  const badBaseline = judgeAgent(noisy, "control", "series");
  assert.equal(badBaseline.baselinePass, false);
  assert.equal(badBaseline.pass, false);

  const insensitive = batches("control");
  for (const row of insensitive.slice(0, 2060)) row.pidNs[4] = 90_000_000;
  const missed = judgeAgent(insensitive, "control", "series");
  assert.equal(missed.baselinePass, true);
  assert.equal(missed.negative.pass, false);
  assert.equal(missed.pass, false);
});
