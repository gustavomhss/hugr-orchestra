// Synthetic K4 wire only. No Git workload or candidate is started.
import assert from "node:assert/strict";
import test from "node:test";
import { judgeAgent } from "../k4-agent-judge.mjs";

const n = 48_000;
const end = 30 + n;
const delay = 20_000_000;

function records() {
  const rows = [];
  for (let pair = 0; pair <= end; pair++) {
    for (const arm of pair % 2 ? ["std", "probe"] : ["probe", "std"]) {
      // Opposite chronological order, same distribution. Keep warmup and extra pair extreme.
      const rank = pair < 30 || pair === end ? n * 2 : arm === "std" ? pair - 29 : end - pair;
      const row = { pair, arm, phase: "control", mode: "series", totalNs: 100_000_000 + rank,
        pidNs: Array(10).fill(100_000 + rank), matched: true };
      if (pair === end && arm === "probe") {
        row.injectedNs = delay;
        row.pidNs[4] += delay;
        row.totalNs += delay;
      }
      rows.push(row);
    }
  }
  rows.push({ end: true });
  return rows;
}

test("48k control uses exact independent ranks, 30 warmups and only the final injection", () => {
  const rows = records();
  const result = judgeAgent(rows, "control", "series", n);
  assert(result.pass && result.baselinePass && result.negative.pass);
  assert.equal(result.metrics.length, 22);
  for (const [i, m] of result.metrics.entries()) {
    const rank = i % 2 ? 45_600 : 24_000;
    assert.equal(m.standardNs, (i < 2 ? 100_000_000 : 100_000) + rank);
    assert.equal(m.probeNs, m.standardNs);
    assert.equal(m.marginNs, i < 2 ? 3_000_000 : 300_000);
  }
  assert.equal(result.negative.replayedSamples, n);
  assert.equal(result.negative.injectedNs, delay);
  assert.deepEqual(result.negative.failures, ["total.p50", "total.p95", "pid[4].p50", "pid[4].p95"]);
  assert.throws(() => judgeAgent(rows, "control", "series"), /record count/);

  // A valid end marker and the entire negative control cannot mask a lost measured pair.
  rows.splice(2 * (end - 1), 2);
  assert.throws(() => judgeAgent(rows, "control", "series", n), /record count/);
});

test("the planned count is explicit and limited to the frozen sizes", () => {
  for (const samples of [0, null, false, 1000.5, "48000", 47_999, 7_999, 8_001, 32_000, 128_000]) {
    assert.throws(() => judgeAgent([], "margin", "parallel", samples), /sample count/);
  }
  for (const samples of [1000, 2000, 4000, 8000, 10000, 12000, 16000, 24000, 48000, 64000]) {
    assert.throws(() => judgeAgent([], "official", "parallel", samples), /record count/);
  }
});
