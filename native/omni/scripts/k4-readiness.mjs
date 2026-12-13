// Audit the complete artifact set supplied by the trusted workflow, never a subset of green jobs.
// The workflow owns GitHub run provenance. The reviewer replays every raw pair before admission.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { settled } from "./k4-isolation.mjs";
import { sources } from "./k4-agent.mjs";
import { judgeAgent } from "./k4-agent-judge.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const targets = { "linux-x64-gnu": 1, "darwin-x64": 2, "darwin-arm64": 2, "win32-x64-msvc": 2, "win32-arm64-msvc": 1 };
const modes = ["node-parallel", "node-series", "rust-parallel", "rust-series"];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (file) => readFileSync(file, "utf8");
const sourceDigests = new Map(sources.map((file) => {
  // Windows checkout may use core.autocrlf. Only source text has EOL variants. Raw logs are byte exact.
  const lf = read(join(root, file)).replaceAll("\r\n", "\n");
  return [file, { lf: digest(lf), crlf: digest(lf.replaceAll("\n", "\r\n")) }];
}));

function verifySources(target, hashes) {
  for (const [path, expected] of sourceDigests) {
    const hash = hashes[path];
    assert(hash === expected.lf || (target.startsWith("win32-") && hash === expected.crlf),
      target + " source hash mismatch " + path);
  }
}

function cpuModel(value) {
  assert.equal(typeof value, "string");
  const model = value.toLowerCase().replace(/\((r|tm|virtual)\)/g, "")
    .replace(/@?\s*\d+(?:\.\d+)?\s*[gm]hz/g, "").replace(/\b(cpu|processor|virtual)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
  assert(model && !["unknown", "generic", "unavailable", "na", "undefined"].includes(model), "missing CPU model");
  return model;
}

function host(target, platform, arch, models) {
  assert(Object.hasOwn(targets, target), "unknown K4 target");
  assert.deepEqual([platform, arch], target.split("-").slice(0, 2), "K4 host/target mismatch");
  const distinct = new Set(models.map(cpuModel));
  assert.equal(distinct.size, 1, "ambiguous K4 CPU model");
  return [...distinct][0];
}

function* receipts(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    assert(!item.isSymbolicLink(), "symlinks are not K4 evidence");
    if (item.isDirectory()) yield* receipts(path);
    if (item.isFile() && item.name === "receipt.json") yield { directory, receipt: JSON.parse(read(path)) };
  }
}

function replay(directory, run, phase, seen) {
  const key = run.language + "-" + run.mode;
  assert(modes.includes(key));
  assert.equal(run.phase, phase);
  assert.equal(run.name, phase + "-" + key);
  assert.equal(run.status, 0);
  assert.equal(run.error, undefined);
  assert.equal(run.pass, true);
  assert(Array.isArray(run.setup) && run.setup.length && settled(run.setup), "K4 missing host isolation");
  assert.match(run.binaryHash, /^[a-f0-9]{64}$/);
  const bytes = readFileSync(join(directory, run.name + ".jsonl"));
  assert.equal(digest(bytes), run.rawHash, "K4 raw hash mismatch");
  assert(!seen.has(run.rawHash), "K4 reused a raw sample set");
  seen.add(run.rawHash);
  const records = bytes.toString("utf8").trimEnd().split(/\r?\n/).map((line) => JSON.parse(line));
  const result = judgeAgent(records, phase, run.mode);
  assert.deepEqual(result, run.result, "K4 verdict differs from raw samples");
  assert(result.pass, "K4 replay failed");
  if (phase === "control") assert(result.baselinePass && result.negative.pass);
  else assert(result.metrics.every((item) => item.marginNs > 0), "K4 margin must be strictly positive");
  return Math.min(...result.metrics.map((item) => item.marginNs));
}

export function checkReadiness(directory, { controlsOnly = false, head } = {}) {
  const controls = new Set();
  const controlRuns = new Set();
  const seen = new Set();
  const margins = new Map(Object.keys(targets).map((target) => [target, new Map()]));
  if (!controlsOnly) assert.match(head, /^[a-f0-9]{40}$/, "missing candidate SHA");
  for (const { directory: folder, receipt } of receipts(directory)) {
    const target = receipt.target;
    assert.equal(receipt.error, undefined);
    if (receipt.phase === "control") {
      assert.equal(receipt.schema, "hugr-omni-k4-control-v2");
      assert.equal(receipt.attempt, "1");
      assert.match(receipt.source, /^[a-f0-9]{40}$/);
      assert.match(receipt.run, /^[1-9]\d*$/);
      controlRuns.add(receipt.run + "/" + receipt.source);
      assert.equal(receipt.pass, true);
      host(target, receipt.platform, receipt.arch, receipt.cpu);
      verifySources(target, receipt.hashes);
      assert.equal(receipt.runs.length, 1);
      const run = receipt.runs[0];
      assert.equal(receipt.language, run.language);
      assert.equal(receipt.mode, run.mode);
      const key = target + "/" + run.name;
      assert(!controls.has(key), "duplicate K4 control " + key);
      controls.add(key);
      replay(folder, run, "control", seen);
      continue;
    }
    assert(!controlsOnly, "unexpected non-control evidence");
    assert.equal(receipt.phase, "margin");
    assert.equal(receipt.schema, "hugr-omni-k4-ci-v2");
    assert.equal(receipt.github.runAttempt, "1");
    assert.equal(receipt.status, "pass");
    assert.equal(receipt.source.head, head, "margin source differs from candidate");
    assert.deepEqual(receipt.identityBefore, receipt.identityAfter);
    verifySources(target, Object.fromEntries(sources.map((path) => [path, receipt.identityBefore[path].sha256])));
    const model = host(target, receipt.host.platform, receipt.host.arch, receipt.host.cpus.map((cpu) => cpu.model));
    assert(!margins.get(target).has(model), "duplicate K4 CPU model for " + target);
    assert.deepEqual(receipt.agentRuns.map((run) => run.language + "-" + run.mode).sort(), modes);
    const minimum = Math.min(...receipt.agentRuns.map((run) => {
      const binary = run.language === "node" ? "node" : "qa";
      assert.equal(run.binaryHash, receipt.identityBefore[binary].sha256, "K4 binary mismatch");
      return replay(folder, run, "margin", seen);
    }));
    margins.get(target).set(model, minimum);
  }
  assert.equal(controls.size, Object.keys(targets).length * modes.length, "K4 needs all 20 controls");
  assert.equal(controlRuns.size, 1, "mixed K4 control sources or runs");
  if (!controlsOnly) {
    for (const [target, models] of margins) {
      assert.equal(models.size, targets[target], "K4 CPU coverage " + target);
    }
  }
  return { controls: controls.size, controlRun: [...controlRuns][0], controlsOnly, head,
    minimumMarginNs: Object.fromEntries([...margins].map(([target, models]) => [target, Object.fromEntries(models)])) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const controlsOnly = args.includes("--controls-only");
  const paths = args.filter((arg) => arg !== "--controls-only");
  assert(paths.length === 1 && args.length === 1 + Number(controlsOnly),
    "usage: node scripts/k4-readiness.mjs <extracted-artifacts> [--controls-only]");
  const head = controlsOnly ? undefined : process.env.HUGR_PROOF_HEAD ||
    execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  console.log(JSON.stringify(checkReadiness(paths[0], { controlsOnly, head })));
}
