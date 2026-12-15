import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { cpus, release } from "node:os";
import { consumer } from "./consumer.mjs";
import { gitPath, inputs, rgPath, sha, supervisor } from "./workload.mjs";

const lean = "4c1558e93c9f50858676545c84636342a61fa7fa";
const read = (name) => readFileSync(name);
const git = (...args) => execFileSync(gitPath, args, { encoding: "utf8" }).trim();
assert.equal(git("-C", "lean", "rev-parse", "HEAD"), lean);
assert.equal(git("rev-parse", "HEAD"), process.env.GITHUB_SHA);
assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1");
const suffix = { darwin: "", linux: "-gnu", win32: "-msvc" }[process.platform];
const target = process.platform + "-" + process.arch + suffix;
const packageName = (target === "win32-x64-msvc" ? "@gmhs/" : "") + "hugr-omni-" + target;
assert.equal(process.version, "v22.23.5");
if (inputs) {
  assert.equal(target, process.env.LEAN_TARGET);
  assert.equal(inputs.target, target);
  assert.equal(inputs.name, packageName);
  assert.equal(sha(read(gitPath)), inputs.gitSha256);
  assert.equal(sha(read(rgPath)), inputs.rg.binary);
} else assert.equal(target, "linux-x64-gnu");
const lockFile = read("native/omni/docs/evidence/releases/0.1.0/scoped-release-lock.json");
assert.equal(sha(lockFile), "38de83d447d52c5dd93d2a886ecc893ed9af4eea4e757d9b4c6bf0a568d82c75");
const lock = JSON.parse(lockFile);
const hashes = {};
for (const [name, base, paths] of [
  ["hugr-omni", "native/omni/bindings/node/", ["index.js", "npm-names.cjs"]],
  [packageName, "bin/", ["hugr-omni.node", supervisor]],
]) {
  const pkg = lock.packages.find((p) => p.name === name);
  if (inputs && name === packageName) assert.equal(pkg.sha256, inputs.tarball);
  for (const path of paths) {
    hashes[path] = sha(read(base + path));
    assert.equal(hashes[path], pkg.files.find((f) => f.path === path).sha256);
  }
}

const { reference, measured } = await consumer("omni");

function summarize(rows) {
  const sorted = (xs) => xs.sort((a, b) => a - b);
  const a = sorted(rows.map((row) => row.node));
  const b = sorted(rows.map((row) => row.omni));
  const deltas = sorted(rows.map((row) => row.omni - row.node));
  const result = {};
  for (const p of [50, 95]) {
    const i = Math.ceil(p * rows.length / 100) - 1;
    result["p" + p] = { nodeNs: a[i], omniNs: b[i], differenceNs: b[i] - a[i],
      pairedDeltaNs: deltas[i] };
  }
  return result;
}

const results = {};
const scenarios = ["series", "parallel", "fresh-search-cli"];
for (const name of scenarios) results[name] = { warm: [], pairs: [] };
for (let i = -6; i < 100; i++) {
  for (let j = 0; j < scenarios.length; j++) {
    const name = scenarios[(j + i + 6) % scenarios.length];
    const order = i % 2 === 0 ? ["node", "omni"] : ["omni", "node"];
    const row = { pair: i, order };
    for (const arm of order) row[arm] = await measured(name, arm === "node" ? arm : "probe");
    results[name][i < 0 ? "warm" : "pairs"].push(row);
    appendFileSync("progress.jsonl", JSON.stringify({ name, ...row }) + "\n");
  }
}
for (const [name, data] of Object.entries(results)) {
  assert.equal(data.pairs.length, 100);
  data.summary = summarize(data.pairs);
  console.log(name, JSON.stringify(data.summary));
}
const report = { target, inputs, diagnosticOnly: true, run: process.env.GITHUB_RUN_ID, source: process.env.GITHUB_SHA,
  attempt: process.env.GITHUB_RUN_ATTEMPT, lean, leanVersion: JSON.parse(read("lean/package.json")).version,
  core: sha(read("lean/dist/core/index.js")), cli: sha(read("lean/dist/cli/index.js")),
  lock: sha(lockFile), hashes, node: process.version, cpu: cpus()[0].model, threads: cpus().length,
  kernel: release(), git: git("--version"), rg: execFileSync(rgPath, ["--version"], { encoding: "utf8" }).split("\n")[0],
  reference, results };
writeFileSync("lean-impact.json", JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
