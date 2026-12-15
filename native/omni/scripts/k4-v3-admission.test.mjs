// Synthetic metadata collections only. No measured samples or release receipts are created here.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { admit, checkBindings, verifyCurrent } from "./k4-v3-admission.mjs";

const head = "a".repeat(40);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const cpuTable = {
  "linux-x64-gnu": ["epyc7763"],
  "darwin-arm64": ["applem1", "applem2"],
  "darwin-x64": ["intelcorei78700b", "intelcorei58500b"],
  "win32-x64-msvc": ["epyc7763", "epyc9v45"],
  "win32-arm64-msvc": ["cobalt100"],
};

function collection(phase = "official") {
  const controlsOnly = phase === "margin";
  const technical = { head, controlsOnly, controls: 20, controlRun: "501/" + head, minimumMarginNs: {} };
  const v2 = [], lean = [];
  for (const [target, models] of Object.entries(cpuTable)) {
    const binary = (kind) => digest(target + "/" + kind);
    const lane = { source: head, attempt: "1", target, nodeHash: binary("node"), addonHash: binary("addon"),
      supervisorHash: binary("supervisor") };
    const fields = ["node", "qa", "addon", "supervisor"];
    const identityBefore = Object.fromEntries(fields.map((kind) => [kind, { sha256: binary(kind) }]));
    const cells = ["rust", "node"].flatMap((language) => ["series", "parallel"].map((mode) => ({ language, mode })));
    for (const { language, mode } of cells) {
      v2.push({ target, phase: "control", run: "501", source: head, attempt: "1", language, mode,
        runs: [{ rawHash: digest([target, language, mode].join("/")), binaryHash: binary(language === "node" ? "node" : "qa") }] });
    }
    lean.push({ ...lane, phase: "control", cpu: models[0], run: "502", rawHash: digest(target) });
    if (controlsOnly) continue;
    technical.minimumMarginNs[target] = {};
    for (const cpu of models) {
      technical.minimumMarginNs[target][cpu] = 1;
      const agentRuns = cells.map(({ language, mode }) => ({ rawHash: digest([target, cpu, language, mode].join("/")) }));
      v2.push({ phase: "margin", target, source: { head }, github: { runId: "503", runAttempt: "1" },
        host: { cpus: [{ model: cpu }] }, identityBefore, agentRuns });
      lean.push({ ...lane, phase: "margin", cpu, run: "504", rawHash: digest(target + "/" + cpu) });
    }
  }
  return { technical, v2, lean, check: () => checkBindings(technical, v2, lean, head, phase) };
}

test("margin requires separate complete control matrices on the same revision", () => {
  const { check, lean } = collection("margin");
  assert.deepEqual(check().lean, { controlRun: "502", controls: 5, margins: 0, marginRun: undefined });
  lean.pop();
  assert.throws(check, /five controls/);
});

test("official requires identical CPU coverage across both replays and positive margins", () => {
  const { check, technical, lean } = collection();
  const apple = lean.find((r) => r.phase === "margin" && r.cpu === "applem1");
  apple.cpu = "Apple M1 (Virtual)";
  assert.deepEqual(check(), { technicalMarginRun: "503", lean: {
    controls: 5, controlRun: "502", margins: 8, marginRun: "504" } });
  apple.cpu = "Apple M2";
  assert.throws(check, /duplicate Lean CPU/);
  apple.cpu = "Apple M3";
  assert.throws(check, /CPU models differ/);
  apple.cpu = "Apple M1";
  technical.minimumMarginNs["darwin-arm64"].applem1 = 0;
  assert.throws(check, /strictly positive/);
});

test("reject mixed revisions, attempts, runs, duplicate samples and substituted binaries", () => {
  const mutations = [
    (x) => { x.technical.controlRun = "501/" + "b".repeat(40); },
    (x) => { x.lean[0].source = "c".repeat(40); },
    (x) => { x.lean[0].attempt = "2"; },
    (x) => { x.lean[0].run = "0"; },
    (x) => { x.lean[0].run = "900"; },
    (x) => { x.lean.at(-1).run = "901"; },
    (x) => { x.v2.at(-1).github.runId = "902"; },
    (x) => { x.lean.at(-1).rawHash = x.lean[0].rawHash; },
    (x) => { x.lean[0].rawHash = x.v2[0].runs[0].rawHash; },
    (x) => { x.lean[0].rawHash = "broken"; },
    (x) => { x.lean[0].nodeHash = digest("different"); },
    (x) => { x.lean.at(-1).addonHash = digest("different"); },
    (x) => { x.lean[0].supervisorHash = digest("different"); },
    (x) => { x.lean.push({ ...x.lean[0], rawHash: digest("other") }); },
    (x) => { x.lean.pop(); },
    (x) => { x.v2.pop(); },
    (x) => { x.lean[0].phase = "official"; },
    (x) => { x.lean[0].cpu = "generic"; },
  ];
  for (const mutate of mutations) {
    const fixture = collection();
    mutate(fixture);
    assert.throws(fixture.check, { name: "AssertionError" }, String(mutate));
  }
});

test("real entry rejects absent controls and malformed requests before admission", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "k4-v3-empty-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => admit(dir, dir, head, "official"), /20 controls/);
  assert.throws(() => admit(dir, dir, head, "control"), /unknown admission phase/);
  assert.throws(() => admit(dir, dir, "wrong", "margin"), /invalid candidate SHA/);
});

test("reject any live binary drift before timing", () => {
  const { v2, lean } = collection("margin");
  const target = lean[0].target;
  const names = ["node", "qa", "addon", "supervisor"];
  const current = { target, ...Object.fromEntries(names.map((name) => [name, digest(target + "/" + name)])) };
  verifyCurrent(v2, lean, current);
  for (const key of names) assert.throws(() => verifyCurrent(v2, lean, { ...current, [key]: digest("substitute") }));
});
