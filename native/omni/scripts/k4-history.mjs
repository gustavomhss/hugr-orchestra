// Run only on the pinned historical checkouts specified in the audit workflow.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { diagnose, design } from "./k4-uncertainty.mjs";

const root = "native/omni/docs/evidence/qualification-2026-12-03/runs/";
const targets = ["darwin-arm64", "darwin-x64", "linux-x64-gnu", "win32-arm64-msvc", "win32-x64-msvc"];
const matrix = targets.flatMap((target) => ["node", "rust"].flatMap((language) =>
  ["series", "parallel"].map((mode) => [target, language, mode])));
const groups = [
  ["49120030388", "a619ec05542679344ebf33928e16f3857acd8778", "initial/" + root + "a619ec05/controls/", matrix],
  ["49122947297", "12d20195880b598905a5755364bc45f32379e2f0", root + "12d20195/", [
    ["darwin-x64", "node", "series"], ["darwin-x64", "node", "parallel"], ["linux-x64-gnu", "rust", "parallel"]]],
  ["49123962684", "6399a84c85a7af4a4897cbfe1c5f9336f46cfa67", root + "12d20195/matrix/", matrix],
  ["49141137679", "55573c69ae3328ee4d40e4aade865b8ff6aa1c20", root + "55573c69/matrix/k4-isolated-", [
    ["darwin-arm64", "node", "series"], ["win32-x64-msvc", "rust", "parallel"]]],
];

const digest = (input) => createHash("sha256").update(input).digest("hex");
function verify(bytes, hash) {
  if (digest(bytes) === hash) return "exact";
  // A Git checkout may normalize Windows line endings. No data-line edits permitted.
  const text = bytes.toString("utf8");
  assert(!text.includes("\r"));
  assert.equal(digest(text.replaceAll("\n", "\r\n")), hash);
  return "restored-crlf";
}
const judge = readFileSync(new URL("./k4-agent-judge.mjs", import.meta.url));
function audit(run, source, folder, [target, language, mode]) {
  const path = folder + [target, language, mode].join("-");
  const receipt = readFileSync(path + "/receipt.json");
  const r = JSON.parse(receipt);
  const name = "control-" + language + "-" + mode;
  assert.deepEqual([r.schema, r.phase, r.attempt, r.run, r.source, r.target, r.language, r.mode, r.runs.length],
    ["hugr-omni-k4-control-v2", "control", "1", run, source, target, language, mode, 1]);
  const [item] = r.runs;
  assert.deepEqual([item.name, item.status, item.phase, item.language, item.mode, item.pass, item.result.pass],
    [name, 0, "control", language, mode, r.pass, r.pass]);
  const judgeHash = r.hashes["scripts/k4-agent-judge.mjs"];
  const judgeBytes = verify(judge, judgeHash);
  const raw = readFileSync(path + "/" + name + ".jsonl");
  const rawBytes = verify(raw, item.rawHash);
  const rows = raw.toString("utf8").trimEnd().split(/\r?\n/).map((line) => JSON.parse(line));
  const result = diagnose(rows, mode, item.result);
  return { run, source, target, language, mode, cpu: r.cpu, path, receiptHash: digest(receipt),
    judgeHash, judgeBytes, rawHash: item.rawHash, rawBytes, ...result };
}

function summarize(cases) {
  const metrics = cases.flatMap((c) => c.metrics);
  const failures = metrics.filter((m) => !m.pass);
  const count = (rows, field) => Object.fromEntries(["inside", "excess", "uncertain"].map((state) =>
    [state, rows.filter((m) => m[field] === state).length]));
  return {
    cases: cases.length, baselinePass: cases.filter((c) => c.baseline).length,
    negativePass: cases.filter((c) => c.negative).length, pass: cases.filter((c) => c.pass).length,
    allInside: cases.filter((c) => c.metrics.every((m) => m.state === "inside")).length,
    metrics: metrics.length, states: count(metrics, "state"), failedStates: count(failures, "state"),
    nearFailsV2: metrics.filter((m) => m.nearFailsV2).length, near: count(metrics, "nearState"),
    injected: count(metrics, "injectedState"),
  };
}

const cases = groups.flatMap(([run, source, folder, cells]) =>
  cells.map((cell) => audit(run, source, folder, cell)));
assert.equal(cases.length, 45);
const byRun = Object.fromEntries(groups.map(([id]) => [id, summarize(cases.filter((c) => c.run === id))]));
const summary = summarize(cases);
console.log(JSON.stringify({ summary, byRun }));
for (const c of cases) {
  for (const m of c.metrics.filter((m) => !m.pass)) {
    console.log(c.run, c.target, c.language, c.mode, m.name, m.state, m.pointNs, m.lowerNs, m.upperNs);
  }
}
writeFileSync("analysis.json", JSON.stringify({ diagnosticOnly: true, design, summary, byRun, cases }, null, 2)
  + "\n", { flag: "wx" });
