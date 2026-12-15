// One phase per invocation. A control never loads the Omni binding or starts its supervisor.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import { join, resolve } from "node:path";
import { settle } from "../k4-isolation.mjs";
import { admit } from "../k4-v3-admission.mjs";
import { consumer } from "./consumer.mjs";
import { gitPath, rgPath, supervisor, inputs } from "./workload.mjs";
import { schedule, judgeLean, phases } from "./judge.mjs";
import { checkIdentity, checkReference, digest, frozenSources, replayLean } from "./verify.mjs";

const phase = process.argv[2];
assert.equal(process.argv.length, 3);
assert(phases.includes(phase));
const env = process.env;
assert.equal(env.GITHUB_ACTIONS, "true");
assert.equal(env.GITHUB_RUN_ATTEMPT, "1");
assert.equal(env.GITHUB_REPOSITORY, "gustavomhss/hugr-orchestra");
const run = (exe, args) => execFileSync(exe, args, { encoding: "utf8" }).trim();
const hash = (path) => digest(readFileSync(path));
const out = resolve("lean-evidence");
mkdirSync(out);
const json = (name, value) => writeFileSync(join(out, name), JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const receipt = { schema: "hugr-omni-k4-lean-v3", phase, source: env.HUGR_PROOF_HEAD || env.GITHUB_SHA, workflowSHA: env.GITHUB_SHA,
  attempt: env.GITHUB_RUN_ATTEMPT, run: env.GITHUB_RUN_ID, repository: env.GITHUB_REPOSITORY,
  started: new Date().toISOString(), setup: [] };

function identity() {
  const source = run(gitPath, ["rev-parse", "HEAD"]);
  assert.equal(source, receipt.source);
  const models = cpus().map((cpu) => cpu.model.trim());
  assert.equal(new Set(models).size, 1);
  return { target: env.LEAN_TARGET, platform: process.platform, arch: process.arch, cpu: models[0],
    kernel: release(), threads: models.length, image: env.ImageOS, imageVersion: env.ImageVersion,
    lean: run(gitPath, ["-C", "lean", "rev-parse", "HEAD"]), leanVersion: JSON.parse(readFileSync("lean/package.json")).version,
    leanLockHash: hash("lean/package-lock.json"), coreHash: hash("lean/dist/core/index.js"),
    cliHash: hash("lean/dist/cli/index.js"), node: process.version, nodeHash: hash(process.execPath),
    git: run(gitPath, ["--version"]), gitHash: hash(gitPath),
    rg: run(rgPath, ["--version"]).split(/\r?\n/)[0], rgHash: hash(rgPath), inputs,
    lock: hash("native/omni/docs/evidence/releases/0.1.0/scoped-release-lock.json"),
    addonHash: hash("bin/hugr-omni.node"), supervisorHash: hash(join("bin", supervisor)),
    bindingHash: hash("native/omni/bindings/node/index.js"), namesHash: hash("native/omni/bindings/node/npm-names.cjs"),
    sources: frozenSources() };
}

try {
  const before = identity();
  checkIdentity(before);
  Object.assign(receipt, before, { before, identityHash: digest(JSON.stringify(before)) });
  if (phase !== "control") {
    receipt.admission = admit(env.HUGR_K4_TECH_EVIDENCE, env.HUGR_K4_LEAN_EVIDENCE, receipt.source, phase,
      { target: before.target, node: before.nodeHash, addon: before.addonHash, supervisor: before.supervisorHash });
  }
  json("frozen.json", receipt);
  const backend = phase === "control" ? "node" : "omni";
  const { reference, measured } = await consumer(backend);
  checkReference(reference);
  receipt.reference = reference;
  await settle(receipt.setup);
  const path = join(out, "pairs.jsonl");
  const rows = [];
  for (const step of schedule()) {
    const row = { ...step, phase, backend };
    for (const arm of step.order) row[arm] = await measured(step.flow, arm);
    row.matched = true;
    appendFileSync(path, JSON.stringify(row) + "\n");
    rows.push(row);
  }
  receipt.after = identity();
  assert.deepEqual(receipt.after, before);
  receipt.rawHash = hash(path);
  receipt.result = judgeLean(rows, phase);
  console.log(JSON.stringify(receipt.result));
} catch (error) {
  receipt.error = error.message;
  console.error(error);
  process.exitCode = 1;
} finally {
  receipt.finished = new Date().toISOString();
  json("lean.json", receipt);
}
if (!receipt.error) replayLean(out, receipt.source);
