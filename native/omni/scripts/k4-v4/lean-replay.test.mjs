// Unit fixtures stay in temporary test directories. No command or candidate is launched.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { failure, tasks } from "../lean-impact/cases.mjs";
import { flows, schedule, judgeLean } from "../lean-impact/judge.mjs";
import { digest, frozenSources, lean, lockHash } from "../lean-impact/verify.mjs";
import { leanReplay } from "./lean-replay.mjs";

const head = "a".repeat(40);

function fixture(t, change = () => {}) {
  const folder = mkdtempSync(join(tmpdir(), "synthetic-lean-k4-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const save = (name, value) => writeFileSync(join(folder, name), JSON.stringify(value));
  const hash = digest("synthetic");
  const target = "linux-x64-gnu", name = "hugr-omni-" + target;
  const lock = JSON.parse(readFileSync(new URL("../../docs/evidence/releases/0.1.0/scoped-release-lock.json",
    import.meta.url)));
  const pkg = (key) => lock.packages.find((p) => p.name === key);
  const file = (key, path) => pkg(key).files.find((f) => f.path === path).sha256;
  const before = { target, platform: "linux", arch: "x64", threads: 2, cpu: "synthetic", lean, leanVersion: "0.11.0",
    node: "v22.23.5", git: "git version synthetic", rg: "ripgrep 15.1.0", nodeHash: hash, coreHash: hash,
    cliHash: hash, leanLockHash: hash, gitHash: hash, rgHash: hash, lock: lockHash, sources: frozenSources(),
    inputs: { name, target, tarball: pkg(name).sha256, gitSha256: hash, rg: { binary: hash } },
    addonHash: file(name, "hugr-omni.node"), supervisorHash: file(name, "hugr-omni-supervisor"),
    bindingHash: file("hugr-omni", "index.js"), namesHash: file("hugr-omni", "npm-names.cjs") };
  const frozen = { ...before, before, schema: "hugr-omni-k4-lean-v3", repository: "gustavomhss/hugr-orchestra",
    phase: "control", run: "42", source: head, workflowSHA: head, attempt: "1", started: "synthetic",
    identityHash: digest(JSON.stringify(before)) };
  const reference = [...tasks, failure].map((argv, i) => {
    const failed = i === 4, reduced = i === 0 || i === 2;
    const stdout = failed ? "" : "synthetic", stderr = failed ? "error" : "", shown = reduced ? "ok" : stdout;
    const output = { code: failed ? 128 : 0, stdout: digest(stdout), stderr: digest(stderr), shown: digest(shown),
      bytes: stdout.length, errorBytes: stderr.length, shownBytes: shown.length };
    return { argv, output, cliOutput: output, status: reduced ? "reduced" : "passthrough",
      profile: i === 0 ? "git-status" : i === 2 ? "rg" : null };
  });
  const rows = Array.from(schedule(), (step) => {
    const node = step.pair < 0 ? 50_000 : 1001 + 100 * flows.indexOf(step.flow);
    const row = { ...step, phase: "control", backend: "node", matched: true, node, probe: node + 10 };
    if (step.pair >= 0) change(row);
    return row;
  });
  const raw = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  const receipt = { ...frozen, after: before, reference, rawHash: digest(raw), result: judgeLean(rows, "control"),
    setup: [0, 5000, 10000, 15000].map((ms) => ({ ms, idle: [ms, ms] })) };
  save("frozen.json", frozen);
  save("lean.json", receipt);
  writeFileSync(join(folder, "pairs.jsonl"), raw);
  return { folder, raw, receipt, save };
}

test("six Lean intervals and the exact 20% delay on the reference, excluding warmups", (t) => {
  const { folder } = fixture(t);
  const report = leanReplay(folder, head);
  assert(report.pass && report.status === "pass");
  assert.equal(report.metrics.length, 6);
  assert.equal(report.negative.metrics.length, 6);
  for (const [i, m] of report.metrics.entries()) {
    const flow = Math.floor(i / 2);
    assert.equal(m.name, flows[flow] + (i % 2 ? ".p95" : ".p50"));
    assert.equal(m.ref, 1001 + 100 * flow);
    assert.equal(m.test, m.ref + 10);
    const delayed = report.negative.metrics[i];
    assert.equal(delayed.test - m.ref, 201 + 20 * flow);
    assert.equal(delayed.status, "excess");
  }
});

test("a failed control is preserved with all metrics and negative evidence", (t) => {
  const { folder } = fixture(t, (row) => {
    if (row.flow === "parallel") row.probe = 2 * row.node;
  });
  const report = leanReplay(folder, head);
  assert(!report.pass && !report.run.result.pass);
  assert.equal(report.status, "excess");
  assert.deepEqual(report.metrics.filter((m) => m.status === "excess").map((m) => m.name),
    ["parallel.p50", "parallel.p95"]);
  assert(report.negative.metrics.every((m) => m.status === "excess"));
});

test("a point pass cannot override an uncertain p95", (t) => {
  const { folder } = fixture(t, (row) => {
    if (row.flow === "series" && row.pair < 50) row.probe = 3 * row.node;
  });
  const report = leanReplay(folder, head);
  assert(report.run.result.pass && !report.pass);
  assert.equal(report.status, "inconclusive");
  assert.equal(report.metrics[1].status, "inconclusive");
});

test("reject altered source, negative result and truncated evidence", (t) => {
  const { folder, receipt, raw, save } = fixture(t);
  assert.throws(() => leanReplay(folder, "b".repeat(40)));
  const damaged = structuredClone(receipt);
  damaged.result.results.series.delayNs++;
  save("lean.json", damaged);
  assert.throws(() => leanReplay(folder, head));
  save("lean.json", receipt);
  writeFileSync(join(folder, "pairs.jsonl"), raw.slice(0, -1));
  assert.throws(() => leanReplay(folder, head));
});
