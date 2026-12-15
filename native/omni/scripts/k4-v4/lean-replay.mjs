// Recompute all three paired Lean controls. A failed v3 assessment remains visible in run.result.
import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { flows, count, warm } from "../lean-impact/judge.mjs";
import { digest, replayLean } from "../lean-impact/verify.mjs";
import { judge } from "./precision.mjs";

function verifyPoints(metrics, results, key) {
  assert.equal(metrics.length, 2 * flows.length);
  for (const [i, flow] of flows.entries()) {
    const source = results[flow][key];
    for (const [j, rank] of [500, 950].entries()) {
      const point = metrics[2 * i + j], v3 = source[j];
      assert.equal(v3.rank, rank);
      assert.equal(point.name, flow + (j ? ".p95" : ".p50"));
      assert.equal(point.ref, v3.nodeNs);
      assert.equal(point.test, v3.probeNs);
      assert.equal(point.point + 2 * v3.marginTenthsNs, 0, "Lean point differs from v3");
    }
  }
}

export function leanReplay(folder, head) {
  // This also checks frozen.json, hashes, parity, schedule, fields and original verdict.
  assert(lstatSync(folder).isDirectory());
  const run = replayLean(folder, head, false);
  assert.equal(run.phase, "control", "expected Lean control");
  assert.deepEqual([warm, count, flows.length], [30, 1000, 3]);
  const raw = readFileSync(join(folder, "pairs.jsonl"));
  assert.equal(digest(raw), run.rawHash, "Lean pairs changed after replay");
  const lines = raw.toString("utf8").split("\n");
  assert.equal(lines.pop(), "");
  assert.equal(lines.length, (count + warm) * flows.length);
  const rows = lines.map((line) => {
    const row = JSON.parse(line);
    assert.equal(JSON.stringify(row), line, "ambiguous Lean record");
    return row;
  });
  const columns = flows.map((name) => {
    const selected = rows.filter((row) => row.flow === name && row.pair >= 0);
    assert.equal(selected.length, count);
    assert(selected.every((row, i) => row.pair === i), "out-of-order Lean pairs");
    return { name, kind: "lean", standard: selected.map((row) => row.node), probe: selected.map((row) => row.probe) };
  });
  const metrics = judge(columns, count, "control");
  const { results } = run.result;
  verifyPoints(metrics, results, "metrics");

  // Preserve the exact v3 fault: one constant per flow applied to a copy of Node.
  // Never shift the measured probe or recompute the fault size inside a replica.
  const delayed = columns.map((column, i) => {
    const delayNs = Math.ceil(metrics[2 * i + 1].ref / 5);
    assert.equal(delayNs, results[column.name].delayNs);
    return { ...column, probe: column.standard.map((ns) => ns + delayNs) };
  });
  const base = judge(columns.map((c) => ({ ...c, probe: c.standard })), count, "control");
  const shifted = judge(delayed, count, "control");
  verifyPoints(shifted, results, "negative");
  const delayNs = Object.fromEntries(flows.map((name) => [name, results[name].delayNs]));
  for (const [i, m] of shifted.entries()) {
    const ref = base[i], shift = 20 * delayNs[flows[Math.floor(i / 2)]];
    for (const key of ["point", "low", "high"]) assert.equal(m[key], ref[key] + shift);
    assert.deepEqual(m.bands, ref.bands.map((b) => ({ ...b, lo: b.lo + shift, hi: b.hi + shift })));
  }
  const negative = { delayNs, metrics: shifted,
    pass: flows.every((name) => results[name].detected) && shifted.every((m) => m.status === "excess") };
  const pass = run.result.pass && negative.pass && metrics.every((m) => m.status === "pass");
  const status = pass ? "pass" : metrics.some((m) => m.status === "excess") ? "excess" : "inconclusive";
  return { run, metrics, negative, status, pass };
}
