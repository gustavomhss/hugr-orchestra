// Reproduce one complete Lean margin replica, including observed failures.
import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { flows, count, warm } from "../lean-impact/judge.mjs";
import { digest, replayLean } from "../lean-impact/verify.mjs";
import { control, source as proofHead } from "./admission.mjs";
import { judge } from "./precision.mjs";

export function marginSources() {
  const hashes = {};
  for (const name of ["lean-margin.mjs", "lean-margin-replay.mjs", "admission.mjs", "precision.mjs"]) {
    hashes[name] = digest(readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n"));
  }
  return hashes;
}

function verifyPoints(metrics, results) {
  assert.equal(metrics.length, 2 * flows.length);
  for (const [i, flow] of flows.entries()) {
    const source = results[flow].metrics;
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

export function leanMarginReplay(folder, head) {
  assert.equal(head, proofHead);
  // This also checks frozen.json, hashes, parity, schedule, fields and original verdict.
  assert(lstatSync(folder).isDirectory());
  const run = replayLean(folder, head, false);
  assert.equal(run.phase, "margin");
  assert(["A", "B"].includes(run.replica));
  assert.equal(run.before.replica, run.replica);
  assert.deepEqual(run.before.overlay, marginSources());
  const admission = run.admission;
  assert.equal(admission.cell, run.target + "-lean");
  assert.equal(admission.samples, count);
  assert.equal(admission.control, control);
  assert.equal(admission.source, head);
  assert.equal(admission.replica, run.replica);
  assert.match(admission.proof, /^[a-f0-9]{64}$/);
  for (const key of ["node", "addon", "supervisor"]) assert.equal(admission.bindings[key], run[key + "Hash"]);
  const frozen = JSON.parse(readFileSync(join(folder, "frozen.json"), "utf8"));
  assert.equal(frozen.replica, run.replica);
  assert.deepEqual(frozen.admission, run.admission);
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
  const metrics = judge(columns, count, "margin");
  verifyPoints(metrics, run.result.results);
  const pass = run.result.pass && metrics.every((m) => m.status === "pass" && m.high < 0);
  const status = pass ? "pass" : metrics.some((m) => m.status === "excess") ? "excess" : "inconclusive";
  return { run, metrics, status, pass };
}
