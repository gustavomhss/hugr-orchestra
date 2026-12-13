// CI-only synthetic receipt trees. Nothing here launches the benchmark or the product.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { sources } from "./k4-agent.mjs";
import { judgeAgent } from "./k4-agent-judge.mjs";
import { checkReadiness } from "./k4-readiness.mjs";

const head = "a".repeat(40);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hashes = Object.fromEntries(sources.map((file) => [file, hash(readFileSync(new URL("../" + file, import.meta.url)))]));
const matrix = {
  "linux-x64-gnu": ["AMD EPYC 9V45"],
  "darwin-x64": ["Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz", "Intel Core i5-8500B"],
  "darwin-arm64": ["Apple M1 (Virtual)", "Apple M2"],
  "win32-arm64-msvc": ["Cobalt 200"],
  "win32-x64-msvc": ["AMD EPYC 9V74", "AMD EPYC 7763"],
};
const cells = ["rust", "node"].flatMap((language) => ["series", "parallel"].map((mode) => ({ language, mode })));

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), "k4-readiness-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function sample(folder, phase, { language, mode }, extraNs = 0) {
  const name = [phase, language, mode].join("-");
  const rows = [];
  const offset = parseInt(hash(basename(folder) + "/" + name).slice(0, 8), 16);
  const count = phase === "control" ? 1031 : 1030;
  for (let pair = 0; pair < count; pair++) {
    for (const arm of pair % 2 ? ["std", "probe"] : ["probe", "std"]) {
      const row = { arm, mode, phase, pair, matched: true, pidNs: Array(10).fill(100_000),
        totalNs: 10_000_000 + offset + (arm === "probe" ? extraNs : 0) };
      if (pair === 1030 && arm === "probe") {
        row.injectedNs = 20_000_000;
        row.pidNs[4] += row.injectedNs;
        row.totalNs += row.injectedNs;
      }
      rows.push(row);
    }
  }
  rows.push({ end: true });
  const raw = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
  writeFileSync(join(folder, name + ".jsonl"), raw);
  return { name, language, mode, phase, binaryHash: hash(language), rawHash: hash(raw),
    setup: [0, 5000, 10000, 15000].map((ms) => ({ ms, idle: [ms, ms] })),
    status: 0, pass: true, result: judgeAgent(rows, phase, mode) };
}

function control(directory, target, cell) {
  const folder = join(directory, [target, cell.language, cell.mode].join("-"));
  mkdirSync(folder);
  const [platform, arch] = target.split("-");
  return { folder, data: { phase: "control", schema: "hugr-omni-k4-control-v2", target, platform,
    arch, cpu: [matrix[target][0]], source: "b".repeat(40), run: "123", attempt: "1", pass: true,
    hashes, ...cell, runs: [sample(folder, "control", cell)] } };
}

function margin(directory, target, index, extraNs = 0) {
  const folder = join(directory, target + "-" + index);
  mkdirSync(folder);
  const [platform, arch] = target.split("-");
  const identity = Object.fromEntries(sources.map((path) => [path, { sha256: hashes[path] }]));
  identity.qa = { sha256: hash("rust") };
  identity.node = { sha256: hash("node") };
  return { folder, data: { phase: "margin", schema: "hugr-omni-k4-ci-v2", status: "pass", target, source: { head },
    github: { runAttempt: "1" }, host: { platform, arch, cpus: [{ model: matrix[target][index] }] },
    identityBefore: identity, identityAfter: identity, agentRuns: cells.map((cell) => sample(folder, "margin", cell, extraNs)) } };
}

function write({ folder, data }) {
  writeFileSync(join(folder, "receipt.json"), JSON.stringify(data));
}

test("admission requires 20 controls and the complete per-model preflight", (t) => {
  const directory = fixture(t);
  for (const target of Object.keys(matrix)) for (const cell of cells) write(control(directory, target, cell));
  assert.equal(checkReadiness(directory, { controlsOnly: true }).controls, 20);
  assert.throws(() => checkReadiness(directory, { head }), /coverage/);
  for (const [target, models] of Object.entries(matrix)) {
    for (let index = 0; index < models.length; index++) write(margin(directory, target, index));
  }
  const report = checkReadiness(directory, { head });
  assert.deepEqual(Object.keys(report.minimumMarginNs["darwin-arm64"]).sort(), ["applem1", "applem2"]);
  assert.equal(report.minimumMarginNs["linux-x64-gnu"].amdepyc9v45, 300_000);
});

test("another image of the same CPU is still the same model", (t) => {
  const directory = fixture(t);
  write(margin(directory, "darwin-x64", 0));
  const second = margin(directory, "darwin-x64", 1);
  second.data.host.cpus[0].model = "Intel Core i7-8700B @ 3.10GHz";
  write(second);
  assert.throws(() => checkReadiness(directory, { head }), /duplicate K4 CPU/);
});

test("a threshold pass with no headroom cannot authorize the official run", (t) => {
  const directory = fixture(t);
  write(margin(directory, "linux-x64-gnu", 0, 3_000_000));
  assert.throws(() => checkReadiness(directory, { head }), /strictly positive/);
  assert.throws(() => checkReadiness(directory, { head: "c".repeat(40) }), /source differs/);
});

test("a control summary cannot mask missing or tampered data", (t) => {
  const directory = fixture(t);
  const lane = control(directory, "darwin-arm64", cells[0]);
  const check = () => checkReadiness(directory, { controlsOnly: true });
  write(lane);
  assert.throws(check, /all 20 controls/);
  lane.data.hashes = { ...hashes, [sources[0]]: hash("wrong code") };
  write(lane);
  assert.throws(check, /source hash mismatch/);
  lane.data.hashes = hashes;
  lane.data.runs[0].result.negative.pass = false;
  write(lane);
  assert.throws(check, /verdict differs/);
  writeFileSync(join(lane.folder, lane.data.runs[0].name + ".jsonl"), "{}\n");
  assert.throws(check, /raw hash mismatch/);
});

test("a copied sample set cannot count for both languages", (t) => {
  const directory = fixture(t);
  const first = control(directory, "darwin-x64", cells[0]);
  const second = control(directory, "darwin-x64", cells[2]);
  const rust = first.data.runs[0];
  const node = second.data.runs[0];
  const raw = readFileSync(join(first.folder, rust.name + ".jsonl"));
  writeFileSync(join(second.folder, node.name + ".jsonl"), raw);
  node.rawHash = rust.rawHash;
  node.result = rust.result;
  write(first);
  write(second);
  assert.throws(() => checkReadiness(directory, { controlsOnly: true }), /reused a raw sample set/);
});

test("a control cannot drop its host setup record", (t) => {
  const directory = fixture(t);
  const lane = control(directory, "win32-x64-msvc", cells[1]);
  delete lane.data.runs[0].setup;
  write(lane);
  assert.throws(() => checkReadiness(directory, { controlsOnly: true }), /missing host isolation/);
});
