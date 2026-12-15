// Research only. The v2 judge is authoritative and never imports this module.
import assert from "node:assert/strict";
import { judgeAgent } from "./k4-agent-judge.mjs";

export const design = Object.freeze({
  pairs: 1000, sizes: Object.freeze([10, 20, 50]), draws: 4096, seed: 0x4b340001,
  low: 0.025, high: 0.975, nearBudgetPercent: 110,
});

function column(rows, index, size) {
  const sorted = rows.map((row, i) => ({
    value: index === 0 ? row.totalNs : row.pidNs[index - 1],
    block: Math.floor(i / size),
  })).sort((a, b) => b.value - a.value);
  return {
    values: Float64Array.from(sorted, (x) => x.value),
    blocks: Uint8Array.from(sorted, (x) => x.block),
  };
}

// Descending ranks 51 and 501 equal ascending ranks 950 and 500.
export function ranks({ values, blocks }, counts) {
  let n = 0, i = 0;
  while (n < 51) n += counts[blocks[i++]];
  const upper = values[i - 1];
  while (n < 501) n += counts[blocks[i++]];
  return [values[i - 1], upper];
}

function resample(pairs, size, metrics) {
  const columns = Array.from({ length: 11 }, (_, j) =>
    [column(pairs.std, j, size), column(pairs.probe, j, size)]);
  const counts = new Uint16Array(design.pairs / size);
  const samples = metrics.map(() => new Float64Array(design.draws));
  let state = design.seed ^ size;
  function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  }
  // Draw zero is an identity check against the immutable judge. Never count it.
  for (let draw = -1; draw < design.draws; draw++) {
    counts.fill(draw < 0 ? 1 : 0);
    if (draw >= 0) {
      for (let i = 0; i < counts.length; i++) counts[Math.floor(next() * counts.length)]++;
    }
    for (let j = 0; j < columns.length; j++) {
      const reference = ranks(columns[j][0], counts);
      const probe = ranks(columns[j][1], counts);
      for (let k = 0; k < 2; k++) {
        const index = 2 * j + k;
        const std = reference[k];
        const limit = j === 0 ? std + 3_000_000 : Math.max(std * 1.25, std + 300_000);
        if (draw < 0) {
          const m = metrics[index];
          assert(m.standardNs === std && m.probeNs === probe[k] && m.limitNs === limit);
        } else samples[index][draw] = probe[k] - limit;
      }
    }
  }
  return samples.map((values) => {
    values.sort();
    return [design.low, design.high].map((p) => values[Math.ceil(p * values.length) - 1]);
  });
}

export function classify(point, lower, upper) {
  if (Math.max(point, upper) < 0) return "inside";
  if (Math.min(point, lower) > 0) return "excess";
  return "uncertain";
}

export function diagnose(records, mode, expected) {
  const result = judgeAgent(records, "control", mode);
  if (expected !== undefined) assert.deepEqual(result, expected);
  const measured = records.slice(60, 2060);
  const pairs = Object.fromEntries(["std", "probe"].map((arm) =>
    [arm, measured.filter((row) => row.arm === arm)]));
  const ranges = design.sizes.map((size) => resample(pairs, size, result.metrics));
  const metrics = result.metrics.map((m, i) => {
    const bySizeNs = ranges.map((r) => r[i]);
    const lowerNs = Math.min(...bySizeNs.map(([low]) => low));
    const upperNs = Math.max(...bySizeNs.map(([, high]) => high));
    const pointNs = m.probeNs - m.limitNs;
    const after = (ns) => classify(pointNs + ns, lowerNs + ns, upperNs + ns);
    // Marginal sensitivity only. Translating a whole probe column shifts each quantile exactly.
    const nearNs = Math.ceil((m.limitNs - m.standardNs) * design.nearBudgetPercent / 100);
    const shifted = i < 2 || i === 10 || i === 11;
    const injection = shifted ? result.negative.injectedNs : 0;
    assert.equal(result.negative.metrics[i].probeNs, m.probeNs + injection);
    return { ...m, pointNs, bySizeNs, lowerNs, upperNs, state: after(0),
      nearNs, nearFailsV2: pointNs + nearNs > 0, nearState: after(nearNs),
      injectedState: shifted ? after(injection) : null };
  });
  return { pass: result.pass, baseline: result.baselinePass, negative: result.negative.pass,
    injectedNs: result.negative.injectedNs, metrics };
}
