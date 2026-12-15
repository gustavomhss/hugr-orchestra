// Join two independently replayed receipt trees. The caller owns GitHub artifact provenance.
// No measurement can start from this module. The requested phase is the NEXT phase.
import assert from "node:assert/strict";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkReadiness } from "./k4-readiness.mjs";
import { replayLean } from "./lean-impact/verify.mjs";

const coverage = { "linux-x64-gnu": 1, "darwin-x64": 2, "darwin-arm64": 2, "win32-x64-msvc": 2, "win32-arm64-msvc": 1 };
const targets = Object.keys(coverage).sort();

function model(value) {
  // Same normalization as k4-readiness. A clock speed or alias cannot supply a second CPU.
  assert.equal(typeof value, "string");
  const id = value.toLowerCase().replace(/\((r|tm|virtual)\)/g, "")
    .replace(/@?\s*\d+(?:\.\d+)?\s*[gm]hz/g, "").replace(/\b(cpu|processor|virtual)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
  assert(id && !["unknown", "generic", "unavailable", "na", "undefined"].includes(id), "missing CPU model");
  return id;
}

function* folders(dir, marker) {
  assert(lstatSync(dir).isDirectory(), "expected a receipt directory");
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    assert(entry.isFile() || entry.isDirectory(), "non-regular K4 input");
    if (entry.isDirectory()) yield* folders(join(dir, entry.name), marker);
  }
  const has = (name) => entries.some((item) => item.isFile() && item.name === name);
  if (marker === "lean.json") assert.equal(has(marker), has("pairs.jsonl"), "unpaired Lean receipt");
  if (has(marker)) yield dir;
}

function validRequest(head, phase) {
  assert.match(head, /^[a-f0-9]{40}$/, "invalid candidate SHA");
  assert(["margin", "official"].includes(phase), "unknown admission phase");
}

// Metadata checks only. Exported for synthetic unit tests. Never a substitute for admit().
export function checkBindings(technical, v2, lean, head, phase) {
  validRequest(head, phase);
  const official = phase === "official";
  assert.equal(technical.controlsOnly, !official);
  assert.equal(technical.controls, 20);
  assert.equal(technical.head, head);
  assert.match(technical.controlRun, /^[1-9]\d*\/[a-f0-9]{40}$/);
  const [controlRun, controlSource] = technical.controlRun.split("/");
  assert.equal(controlSource, head, "technical control source differs from candidate");
  const raw = new Set(), bindings = new Map(), runs = new Map();
  const controls = new Set(), margins = new Set(), technicalMargins = new Set();
  const seenControls = new Set();
  function pin(matrix, value) {
    assert.match(value, /^[1-9]\d*$/, "invalid run ID");
    if (runs.has(matrix)) assert.equal(runs.get(matrix), value, "mixed runs within " + matrix);
    runs.set(matrix, value);
  }
  function hash(value) {
    assert.match(value, /^[a-f0-9]{64}$/, "invalid K4 digest");
  }
  function sample(value) {
    hash(value);
    assert(!raw.has(value), "reused K4 observations");
    raw.add(value);
  }
  function bind(target, kind, value) {
    hash(value);
    const key = target + "/" + kind;
    if (bindings.has(key)) assert.equal(value, bindings.get(key), "binary differs for " + key);
    bindings.set(key, value);
  }
  for (const r of v2) {
    assert(Object.hasOwn(coverage, r.target), "unknown technical target");
    if (r.phase === "control") {
      assert.equal(r.source, head);
      assert.equal(r.attempt, "1");
      assert.equal(r.run, controlRun);
      const key = [r.target, r.language, r.mode].join("/");
      assert(!seenControls.has(key), "duplicate technical control");
      seenControls.add(key);
      assert.equal(r.runs.length, 1);
      sample(r.runs[0].rawHash);
      bind(r.target, r.language === "node" ? "node" : "qa", r.runs[0].binaryHash);
    } else {
      assert(official && r.phase === "margin", "unexpected technical phase");
      assert.equal(r.source.head, head);
      assert.equal(r.github.runAttempt, "1");
      pin("technical margin", r.github.runId);
      const cpu = model(r.host.cpus[0].model);
      const key = r.target + "/" + cpu;
      assert(!technicalMargins.has(key), "duplicate technical CPU");
      technicalMargins.add(key);
      for (const field of ["node", "qa", "addon", "supervisor"]) bind(r.target, field, r.identityBefore[field].sha256);
      for (const run of r.agentRuns) sample(run.rawHash);
    }
  }
  assert.equal(seenControls.size, 20);
  for (const r of lean) {
    assert(Object.hasOwn(coverage, r.target), "unknown Lean target");
    assert.equal(r.source, head, "Lean source differs from candidate");
    assert.equal(r.attempt, "1");
    sample(r.rawHash);
    for (const field of ["node", "addon", "supervisor"]) bind(r.target, field, r[field + "Hash"]);
    const cpu = model(r.cpu);
    if (r.phase === "control") {
      pin("Lean control", r.run);
      assert(!controls.has(r.target), "duplicate Lean control");
      controls.add(r.target);
    } else {
      assert(official && r.phase === "margin", "unexpected Lean phase");
      pin("Lean margin", r.run);
      const key = r.target + "/" + cpu;
      assert(!margins.has(key), "duplicate Lean CPU");
      margins.add(key);
    }
  }
  assert.deepEqual([...controls].sort(), targets, "Lean needs all five controls");
  if (official) {
    const expected = new Set();
    for (const target of targets) {
      const models = Object.entries(technical.minimumMarginNs[target]);
      assert.equal(models.length, coverage[target], "incomplete technical CPU coverage");
      for (const [cpu, ns] of models) {
        assert(Number.isFinite(ns) && ns > 0, "strictly positive technical margin required");
        expected.add(target + "/" + cpu);
      }
    }
    assert.deepEqual(technicalMargins, expected, "technical CPU coverage differs from replay");
    assert.deepEqual(margins, expected, "Lean and technical margin CPU models differ");
  }
  return { technicalMarginRun: runs.get("technical margin"),
    lean: { controls: controls.size, controlRun: runs.get("Lean control"),
      margins: margins.size, marginRun: runs.get("Lean margin") } };
}

export function verifyCurrent(v2, lean, current) {
  const control = lean.find((r) => r.phase === "control" && r.target === current.target);
  assert(control, "current target lacks a Lean control");
  for (const name of ["node", "addon", "supervisor"]) {
    assert.match(current[name], /^[0-9a-f]{64}$/);
    assert.equal(control[name + "Hash"], current[name], "current " + name + " differs from admission");
  }
  if (Object.hasOwn(current, "qa")) {
    const rust = v2.find((r) => r.target === current.target && r.phase === "control" && r.language === "rust");
    assert.equal(rust.runs[0].binaryHash, current.qa, "current Rust QA differs from admission");
  }
}

export function admit(v2Dir, leanDir, head, phase, current) {
  validRequest(head, phase);
  const technical = checkReadiness(v2Dir, { head, controlsOnly: phase === "margin" });
  const v2 = Array.from(folders(v2Dir, "receipt.json"), (folder) => JSON.parse(readFileSync(join(folder, "receipt.json"), "utf8")));
  const lean = Array.from(folders(leanDir, "lean.json"), (folder) => replayLean(folder, head));
  const inputs = checkBindings(technical, v2, lean, head, phase);
  if (current) verifyCurrent(v2, lean, current);
  return { phase, head, technical, ...inputs };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 6, "usage: node scripts/k4-v3-admission.mjs <v2-dir> <lean-dir> <head> <margin|official>");
  console.log(JSON.stringify(admit(...process.argv.slice(2))));
}
