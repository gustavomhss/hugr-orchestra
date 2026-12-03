// Negative controls for full-QA qualification: complete coverage and a genuinely observed orphan are required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { qualify } from "./qa-ci/qualification.mjs";

const source = { head: "a".repeat(40) };
const plans = {
  agent: JSON.parse(readFileSync(new URL("../qa/workloads/agent.json", import.meta.url), "utf8")),
  shells: JSON.parse(readFileSync(new URL("../qa/workloads/shells.json", import.meta.url), "utf8")).shells,
};
const pairs = [["QA-A", "omni"], ["QA-A", "std"], ["QA-B", "omni"], ["QA-B", "std"], ["QA-C", "omni"],
  ["QA-D", "omni"], ["QA-D", "std"], ["QA-E", "omni"], ["QA-E", "std"], ["K6", "omni"]];

function measurements(workload, arm, negative) {
  const reps = negative ? 1 : 3;
  const repeated = (values) => Array.from({ length: reps }, () => values).flat();
  const tasks = {
    "QA-A": repeated(negative && arm === "std" ? ["cargo-test-cut", "npm-test-cut"]
      : ["cargo-test", "cargo-test-cut", "npm-test", "npm-test-cut"]),
    "QA-B": Array.from({ length: negative ? 2 : 10 }, (_, i) => "vite-" + i),
    "QA-C": ["bash", "zsh", "pwsh", "node-repl", "python-repl"],
    "QA-D": repeated(["daemon", "ignore-term", "flood", "lines", "editor", "prompt", "short-leftover", "beside-a-long-task"]),
    "QA-E": Array.from({ length: negative ? 200 : 600 }, (_, i) =>
      plans.agent.commands[i % plans.agent.commands.length].name + (i % 4 === 3 ? "-cancelled" : "")),
    K6: ["soak"],
  };
  return tasks[workload].map((name, index) => {
    const row = { kind: workload === "K6" ? "k6" : "task", workload, name, arm, ms: 10,
      hung: false, unobserved: false, incomplete: 0, lost: 0,
      orphans: negative && arm === "omni" && workload !== "K6" && index === 0 ? 1 : 0 };
    if (workload === "QA-B" || ["ignore-term", "short-leftover"].includes(name)) Object.assign(row, { stop_ms: 10, grace_ms: 100 });
    if (workload === "K6") Object.assign(row, { samples: 1000,
      before: { host: { fds: 10, rss_kb: 1024 }, supervisor: { fds: 8, rss_kb: 512 } },
      after: { host: { fds: 10, rss_kb: 1030 }, supervisor: { fds: 8, rss_kb: 513 } } });
    return row;
  });
}

function complete(negative = false) {
  const invocations = ["rust", "ts"].flatMap((lang) => pairs.map(([workload, arm]) => ({
    lang, workload, arm, seconds: 1, leftovers: [], records: [...measurements(workload, arm, negative), { kind: "end" }],
  })));
  const omni = { tasks: negative ? 219 : 651, k1_orphans: negative ? 5 : 0, k1_tasks: negative ? 5 : 0,
    k1_incomplete: 0, k1_unobserved: 0, k1_left_running: [], k2_hung: 0,
    k3_stops: negative ? 4 : 16, k3_p95_over_grace_ms: -90, k3_trees_survived: negative ? 1 : 0,
    k4_pid_p50_us: null, k4_round_trip_p50_us: null, k5_lost_bytes: 0,
    k6_host_fds_delta: 0, k6_supervisor_fds_delta: 0, k6_rss_growth_kb: 6, k7_crashes: 0,
    failed: [], skipped: [] };
  return { os: "linux", arch: "x86_64", mode: negative ? "quick" : "full", commit: "aaaaaaaa",
    versions: "test fixture", seconds: 1, inject_orphan: negative, no_k4: true,
    verdict: negative ? "fail" : "pass", oracle_control: { ok: true, detail: "test fixture: positive and negative controls" },
    k8_windows_parity: null, kpis: { rust: { omni: structuredClone(omni), std: {} }, ts: { omni: structuredClone(omni), std: {} } }, invocations };
}

test("complete full measurements and a real negative control qualify separately", () => {
  const full = qualify(complete(), 0, source, plans);
  const negative = qualify(complete(true), 1, source, plans, true);
  assert.equal(full.pass, true);
  assert.equal(full.coverage.length, 20);
  assert.equal(negative.pass, true);
  assert.equal(negative.negativeControl, true);
});

test("missing, duplicate and reordered invocations cannot hide behind a passing aggregate", () => {
  for (const corrupt of [
    (r) => r.invocations.pop(),
    (r) => { r.invocations[1] = structuredClone(r.invocations[0]); },
    (r) => r.invocations.reverse(),
  ]) {
    const report = complete();
    corrupt(report);
    assert.throws(() => qualify(report, 0, source, plans), /invocation/);
  }
});

test("a shortened agent loop or replaced task does not qualify full coverage", () => {
  for (const corrupt of [
    (rows) => rows.splice(100, 400),
    (rows) => { rows[100].name = "different-command"; },
  ]) {
    const report = complete();
    corrupt(report.invocations.find((i) => i.workload === "QA-E").records);
    assert.throws(() => qualify(report, 0, source, plans), /coverage differs/);
  }
});

test("K6 requires all 1000 samples and both supervisor measurements", () => {
  for (const corrupt of [
    (row) => { row.samples = 999; },
    (row) => { delete row.samples; },
    (row) => { row.before.supervisor = null; },
    (row) => { row.after.supervisor = null; },
  ]) {
    const report = complete();
    corrupt(report.invocations.find((i) => i.workload === "K6").records[0]);
    assert.throws(() => qualify(report, 0, source, plans), /K6/);
  }
});

test("partial or failed task observations and skipped Linux shells fail", () => {
  for (const fields of [{ hung: true }, { unobserved: true }, { incomplete: 1 }, { orphans: 1 },
    { fail: "spawn failed" }, { skip: "bash is not installed" }]) {
    const report = complete();
    Object.assign(report.invocations.find((i) => i.workload === "QA-C").records[0], fields);
    assert.throws(() => qualify(report, 0, source, plans));
  }
});

test("a missing or malformed end marker cannot qualify a partial stream", () => {
  for (const corrupt of [
    (rows) => rows.pop(),
    (rows) => rows.push({ kind: "end" }),
    (rows) => { rows.at(-1).hung = true; },
  ]) {
    const report = complete();
    corrupt(report.invocations[0].records);
    assert.throws(() => qualify(report, 0, source, plans), /end marker/);
  }
});

test("the negative control requires real orphan records in both languages and all injected workloads", () => {
  for (const lang of ["rust", "ts"]) {
    const report = complete(true);
    report.invocations.find((i) => i.lang === lang && i.workload === "QA-D" && i.arm === "omni").records[0].orphans = 0;
    assert.throws(() => qualify(report, 1, source, plans, true), /injected orphan/);
  }
});

test("setup errors, crashes and timeouts are not successful negative controls", () => {
  for (const status of [0, 2, 3, null]) assert.throws(() => qualify(complete(true), status, source, plans, true), /exit/);
  const report = complete(true);
  report.invocations[0].records[0].hung = true;
  assert.throws(() => qualify(report, 1, source, plans, true), /timeout/);
});

test("source mismatch, failed oracle controls and KPI limits stay failures", () => {
  for (const corrupt of [
    (r) => { r.commit = "bbbbbbbb"; },
    (r) => { r.oracle_control.ok = false; },
    (r) => { r.kpis.rust.omni.k3_p95_over_grace_ms = 501; },
    (r) => { r.kpis.rust.omni.k6_host_fds_delta = 1; },
    (r) => { r.kpis.ts.omni.k6_rss_growth_kb = 10 * 1024 + 1; },
  ]) {
    const report = complete();
    corrupt(report);
    assert.throws(() => qualify(report, 0, source, plans));
  }
});

test("stdlib behavior remains a measured baseline rather than an Omni target", () => {
  const report = complete();
  const row = report.invocations.find((i) => i.arm === "std").records[0];
  Object.assign(row, { orphans: 2, incomplete: 1, hung: true, fail: "root-only timeout left a descendant", lost: 3 });
  assert.equal(qualify(report, 0, source, plans).pass, true);
});
