// K4 v2. Each invocation covers one language, CPU and mode. Pooling runs would hide regressions.
import assert from "node:assert/strict";

const WARM = 30;
// Never infer N from the wire: a truncated large run cannot qualify as a smaller one.
const COUNTS = [1_000, 2_000, 4_000, 8_000, 10_000, 12_000, 16_000, 24_000, 48_000, 64_000];
const POSITION = 4;
const DELAY_NS = 20_000_000;
const FIELDS = ["arm", "matched", "mode", "pair", "phase", "pidNs", "totalNs"];
const INJECTED_FIELDS = [...FIELDS, "injectedNs"].sort();

function validate(record, phase, mode, pair, arm, end) {
  const injected = pair === end && arm === "probe";
  assert.deepEqual(Object.keys(record).sort(), injected ? INJECTED_FIELDS : FIELDS, "unexpected K4 fields");
  assert.equal(record.phase, phase);
  assert.equal(record.mode, mode);
  assert.equal(record.pair, pair);
  assert.equal(record.arm, arm);
  assert.equal(record.matched, true, "unexpected output or exit");
  // Leave headroom for exact quarter-ns limits and the negative replay, even on corrupt input.
  assert(Number.isSafeInteger(record.totalNs) && record.totalNs > 0 && record.totalNs <= Number.MAX_SAFE_INTEGER / 16);
  assert(Array.isArray(record.pidNs) && record.pidNs.length === 10, "expected ten synchronous PID measurements");
  let spent = 0;
  for (const ns of record.pidNs) {
    assert(Number.isSafeInteger(ns) && ns > 0, "invalid PID duration");
    spent += ns;
  }
  // Even in parallel, the caller issues the ten synchronous spawns consecutively.
  assert(spent <= record.totalNs, "PID intervals exceed batch duration");
  if (injected) {
    assert(Number.isSafeInteger(record.injectedNs) && record.injectedNs >= DELAY_NS, "missing 20 ms delay");
    assert(record.pidNs[POSITION] >= record.injectedNs, "injection outside the measured PID interval");
  }
}

function score(std, probe) {
  const metrics = [];
  function compare(label, read, limit) {
    const reference = std.map(read).sort((a, b) => a - b);
    const candidate = probe.map(read).sort((a, b) => a - b);
    // All approved counts are multiples of 20. The nearest ranks are exact in either arm.
    const n = reference.length;
    for (const [suffix, index] of [["p50", n / 2 - 1], ["p95", 19 * n / 20 - 1]]) {
      const standardNs = reference[index];
      const probeNs = candidate[index];
      const limitNs = limit(standardNs);
      metrics.push({ name: label + "." + suffix, standardNs, probeNs, limitNs,
        marginNs: limitNs - probeNs, pass: probeNs <= limitNs });
    }
  }
  compare("total", (row) => row.totalNs, (ns) => ns + 3_000_000);
  for (let i = 0; i < 10; i++) {
    compare(`pid[${i}]`, (row) => row.pidNs[i], (ns) => Math.max(ns * 1.25, ns + 300_000));
  }
  return metrics;
}

function negativeControl(std, probe, metrics, injectedNs) {
  // The extra pair provides a measured delay only. Its two observations never enter the A/A distribution.
  const delayed = probe.map((row) => ({
    totalNs: row.totalNs + injectedNs,
    pidNs: row.pidNs.map((ns, i) => i === POSITION ? ns + injectedNs : ns),
  }));
  const replay = score(std, delayed);
  const failures = replay.filter((metric) => !metric.pass).map((metric) => metric.name);
  const expected = ["total.p50", "total.p95", `pid[${POSITION}].p50`, `pid[${POSITION}].p95`];
  const isolated = replay.every((metric, index) =>
    metric.probeNs === metrics[index].probeNs + (expected.includes(metric.name) ? injectedNs : 0));
  const pass = isolated && failures.length === expected.length && expected.every((name) => failures.includes(name));
  return { pass, injectedNs, position: POSITION, replayedSamples: probe.length, isolated, failures, metrics: replay };
}

/** Fail closed on incomplete or ambiguous wire data. Keep the A/A verdict separate from the negative replay. */
export function judgeAgent(records, phase, mode, samples = 1000) {
  assert(COUNTS.includes(samples), "invalid K4 sample count");
  assert(["control", "margin", "official"].includes(phase), "invalid K4 phase");
  assert(["series", "parallel"].includes(mode), "invalid K4 mode");
  const end = WARM + samples;
  const pairs = phase === "control" ? end + 1 : end;
  assert(Array.isArray(records) && records.length === pairs * 2 + 1, "incorrect K4 record count");
  assert.deepEqual(records.at(-1), { end: true }, "missing final K4 marker");
  const measured = { std: [], probe: [] };
  for (let pair = 0; pair < pairs; pair++) {
    const order = pair % 2 === 0 ? ["probe", "std"] : ["std", "probe"];
    for (const [offset, arm] of order.entries()) {
      const record = records[pair * 2 + offset];
      validate(record, phase, mode, pair, arm, end);
      if (pair >= WARM && pair < end) measured[arm].push(record);
    }
  }
  const metrics = score(measured.std, measured.probe);
  const pass = metrics.every((metric) => metric.pass);
  if (phase !== "control") return { pass, metrics };
  const negative = negativeControl(measured.std, measured.probe, metrics, records[end * 2].injectedNs);
  return { pass: pass && negative.pass, metrics, baselinePass: pass, negative };
}
