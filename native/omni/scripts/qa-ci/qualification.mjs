// Completeness checks around the existing QA judge. Stdlib failures are measured, never held to Omni's targets.
import assert from "node:assert/strict";

const LANGS = ["rust", "ts"];
const INVOCATIONS = [["QA-A", "omni"], ["QA-A", "std"], ["QA-B", "omni"], ["QA-B", "std"],
  ["QA-C", "omni"], ["QA-D", "omni"], ["QA-D", "std"], ["QA-E", "omni"], ["QA-E", "std"], ["K6", "omni"]];
const MISBEHAVE = ["daemon", "ignore-term", "flood", "lines", "editor", "prompt", "short-leftover", "beside-a-long-task"];

function integer(value, name, nonnegative = true) {
  assert(Number.isSafeInteger(value) && (!nonnegative || value >= 0), name + " must be a finite integer");
}

function names(mode, workload, arm, plans) {
  const full = mode === "full";
  const repeat = (values) => Array.from({ length: full ? 3 : 1 }, () => values).flat();
  if (workload === "QA-A") return repeat(full || arm === "omni"
    ? ["cargo-test", "cargo-test-cut", "npm-test", "npm-test-cut"] : ["cargo-test-cut", "npm-test-cut"]);
  if (workload === "QA-B") return Array.from({ length: full ? 10 : 2 }, (_, i) => "vite-" + i);
  if (workload === "QA-C") return plans.shells.filter((shell) => shell.os.includes("linux")).map((shell) => shell.name);
  if (workload === "QA-D") return repeat(MISBEHAVE);
  if (workload === "QA-E") return Array.from({ length: full ? 600 : 200 }, (_, i) =>
    plans.agent.commands[i % plans.agent.commands.length].name + (i % plans.agent.cancelEvery === plans.agent.cancelEvery - 1 ? "-cancelled" : ""));
  return ["soak"];
}

function record(record, workload, arm, negative) {
  assert.equal(record.workload, workload, "record workload mismatch");
  assert.equal(record.arm, arm, "record arm mismatch");
  assert.equal(record.kind, workload === "K6" ? "k6" : "task", "unexpected measurement kind");
  for (const key of ["ms", "orphans", "incomplete", "lost"]) integer(record[key], key);
  for (const key of ["hung", "unobserved"]) assert.equal(typeof record[key], "boolean", key + " must be boolean");
  assert(!("skip" in record), "all Linux shells and workloads must run; skip is not coverage");
  if (arm === "omni") {
    assert(!("fail" in record), "Omni task failed: " + record.fail);
    assert.equal(record.hung, false, "an Omni timeout is a failure");
    assert.equal(record.unobserved, false, "Omni K1 was not observed");
    assert.equal(record.incomplete, 0, "Omni K1 identity is incomplete");
    if (!negative) assert.equal(record.orphans, 0, "Omni left an orphan");
  }
  if (workload === "K6") {
    assert.equal(record.samples, 1000, "K6 must contain 1000 measured tasks");
    for (const side of ["before", "after"]) {
      for (const owner of ["host", "supervisor"]) {
        assert(record[side]?.[owner], "K6 is missing " + side + " " + owner);
        integer(record[side][owner].fds, "K6 fds");
        integer(record[side][owner].rss_kb, "K6 RSS");
      }
    }
  }
}

function omniKpis(kpis, negative) {
  assert(kpis && typeof kpis === "object", "Omni KPI summary is absent");
  for (const key of ["tasks", "k1_orphans", "k1_tasks", "k1_incomplete", "k1_unobserved", "k2_hung",
    "k3_stops", "k3_trees_survived", "k5_lost_bytes", "k7_crashes"]) integer(kpis[key], key);
  for (const key of ["k1_incomplete", "k1_unobserved", "k2_hung", "k7_crashes"]) assert.equal(kpis[key], 0, key + " must be zero");
  for (const key of ["failed", "skipped", "k1_left_running"]) assert.deepEqual(kpis[key], [], key + " must be empty");
  for (const key of ["k4_pid_p50_us", "k4_round_trip_p50_us"]) assert.equal(kpis[key], null, "K4 must remain separate");
  if (negative) {
    assert(kpis.k1_orphans > 0, "the negative control did not observe an orphan");
    return;
  }
  for (const key of ["k1_orphans", "k3_trees_survived", "k5_lost_bytes"]) assert.equal(kpis[key], 0, key + " must be zero");
  assert(kpis.k3_stops > 0, "K3 has no stops");
  integer(kpis.k3_p95_over_grace_ms, "K3 p95", false);
  assert(kpis.k3_p95_over_grace_ms <= 500, "K3 exceeds grace + 500 ms");
  for (const key of ["k6_host_fds_delta", "k6_supervisor_fds_delta", "k6_rss_growth_kb"]) integer(kpis[key], key, false);
  assert(kpis.k6_host_fds_delta <= 0 && kpis.k6_supervisor_fds_delta <= 0, "K6 descriptors did not return");
  assert(kpis.k6_rss_growth_kb <= 10 * 1024, "K6 RSS grew over 10 MB");
}

/** Qualify full workload coverage, or the real quick negative control, after the existing harness has finished. */
export function qualify(report, status, source, plans, negative = false) {
  const mode = negative ? "quick" : "full";
  assert.equal(status, negative ? 1 : 0, "unexpected harness exit; setup errors and crashes do not qualify");
  assert.equal(report.verdict, negative ? "fail" : "pass", "unexpected existing QA verdict");
  assert.equal(report.os, "linux");
  assert.equal(report.arch, "x86_64");
  assert.equal(report.mode, mode);
  assert.equal(report.inject_orphan, negative);
  assert.equal(report.no_k4, true, "K4 must be measured separately on the quiet release lane");
  assert.equal(report.k8_windows_parity, null, "Linux cannot establish Windows parity");
  assert.equal(report.oracle_control?.ok, true, "oracle positive/negative controls failed");
  assert(typeof report.oracle_control.detail === "string" && report.oracle_control.detail.length > 0, "oracle control detail is missing");
  assert.match(report.commit, /^[a-f0-9]{7,40}$/, "report commit is missing");
  assert(source.head.startsWith(report.commit), "report source differs from this checkout");
  assert.deepEqual(Object.keys(report.kpis).sort(), LANGS, "both languages must be measured");
  assert.equal(plans.agent.concurrency, 10);
  assert.equal(plans.agent.cancelEvery, 4);
  assert.equal(plans.agent.cancelWithinMs, 500);
  assert.equal(plans.agent.timeoutMs, 60000);
  assert(Array.isArray(plans.agent.commands) && plans.agent.commands.length > 0, "agent workload is empty");
  const shells = plans.shells.filter((shell) => shell.os.includes("linux")).map((shell) => shell.name);
  assert.deepEqual(shells, ["bash", "zsh", "pwsh", "node-repl", "python-repl"], "the five supported Linux shells must be represented");
  const expected = LANGS.flatMap((lang) => INVOCATIONS.map(([workload, arm]) => [lang, workload, arm]));
  assert.deepEqual(report.invocations.map((item) => [item.lang, item.workload, item.arm]), expected, "missing, duplicate or reordered invocation");
  const coverage = report.invocations.map((item) => {
    assert(Array.isArray(item.leftovers), "a final OS observation failed");
    item.leftovers.forEach((pid) => assert(Number.isSafeInteger(pid) && pid > 0, "invalid leftover PID"));
    if (item.arm === "omni") assert.deepEqual(item.leftovers, [], "Omni leftovers survived the runner");
    const records = item.records;
    assert(Array.isArray(records) && records.length > 1, "invocation did not produce measurements");
    assert.equal(records.at(-1).kind, "end", "runner did not reach its end marker");
    assert.equal(records.filter((row) => row.kind === "end").length, 1, "duplicate end marker");
    const end = records.at(-1);
    for (const key of ["workload", "name", "arm"]) assert(end[key] === undefined || end[key] === "", "malformed end marker");
    for (const key of ["fail", "skip", "samples", "before", "after"]) assert(!(key in end), "end marker carries a measurement");
    for (const key of ["orphans", "incomplete", "lost", "ms"]) assert(end[key] === undefined || end[key] === 0, "end marker carries a failure");
    for (const key of ["hung", "unobserved"]) assert(end[key] === undefined || end[key] === false, "end marker carries a failure");
    const measured = records.slice(0, -1);
    assert.deepEqual(measured.map((row) => row.name), names(mode, item.workload, item.arm, plans), "workload task coverage differs: " + item.workload + " " + item.arm);
    measured.forEach((row) => record(row, item.workload, item.arm, negative));
    if (negative && item.arm === "omni" && item.workload !== "K6") {
      assert(measured[0].orphans > 0, "injected orphan was not observed in " + item.lang + " " + item.workload);
    }
    return { lang: item.lang, workload: item.workload, arm: item.arm, records: measured.length,
      measuredSoakTasks: item.workload === "K6" ? measured[0].samples : null,
      observedOrphans: measured.reduce((n, row) => n + row.orphans, 0) };
  });
  for (const lang of LANGS) omniKpis(report.kpis[lang].omni, negative);
  return { pass: true, mode, negativeControl: negative, k4: "NOT_RUN_SEPARATE_RELEASE_GATE", k8: "N/A_LINUX", coverage };
}
