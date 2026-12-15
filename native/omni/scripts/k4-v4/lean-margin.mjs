// A single strict Lean margin replica on the frozen candidate and the attested workflow checkout.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import { join, resolve } from "node:path";
import { settle } from "../k4-isolation.mjs";
import { admit, gates, source as proofHead } from "./admission.mjs";
import { leanMarginReplay, marginSources } from "./lean-margin-replay.mjs";
import { consumer } from "../lean-impact/consumer.mjs";
import { gitPath, rgPath, supervisor, inputs } from "../lean-impact/workload.mjs";
import { schedule, judgeLean } from "../lean-impact/judge.mjs";
import { checkIdentity, checkReference, digest, frozenSources } from "../lean-impact/verify.mjs";

const phase = "margin";
assert.equal(process.argv.length, 2);
const env = process.env;
assert.equal(env.HUGR_PROOF_HEAD, proofHead);
assert(!env.HUGR_PROOF_ID);
assert.match(env.GITHUB_SHA, /^[a-f0-9]{40}$/);
assert.match(env.GITHUB_RUN_ID, /^[1-9]\d*$/);
assert(["A", "B"].includes(env.K4_REPLICA));
assert.equal(env.GITHUB_ACTIONS, "true");
assert.equal(env.GITHUB_RUN_ATTEMPT, "1");
assert.equal(env.GITHUB_REPOSITORY, "gustavomhss/hugr-orchestra");
const run = (exe, args) => execFileSync(exe, args, { encoding: "utf8" }).trim();
const hash = (path) => digest(readFileSync(path));
const out = resolve("lean-evidence");
mkdirSync(out);
const json = (name, value) => writeFileSync(join(out, name), JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const receipt = { schema: "hugr-omni-k4-lean-v3", phase, source: env.HUGR_PROOF_HEAD, workflowSHA: env.GITHUB_SHA,
  attempt: env.GITHUB_RUN_ATTEMPT, run: env.GITHUB_RUN_ID, repository: env.GITHUB_REPOSITORY,
  started: new Date().toISOString(), setup: [] };

function identity() {
  const source = run(gitPath, ["rev-parse", "HEAD"]);
  assert.equal(source, receipt.workflowSHA);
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
    sources: frozenSources(), overlay: marginSources(), replica: env.K4_REPLICA };
}

try {
  const before = identity();
  checkIdentity(before);
  for (const [key, value] of Object.entries(gates().leanInputs[before.target])) {
    assert.equal(before[key], value, "Lean input differs from control: " + key);
  }
  Object.assign(receipt, before, { before, identityHash: digest(JSON.stringify(before)) });
  receipt.admission = admit(before.target, {
    node: before.nodeHash, addon: before.addonHash, supervisor: before.supervisorHash,
  });
  assert(receipt.admission && typeof receipt.admission === "object" && !receipt.admission.then);
  assert(Object.keys(receipt.admission).length > 0);
  json("frozen.json", receipt);
  const backend = "omni";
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
if (receipt.error === undefined) {
  const { metrics, status, pass } = leanMarginReplay(out, receipt.source);
  console.log(JSON.stringify({ replica: receipt.replica, metrics, status, pass }));
  if (!pass) process.exitCode = 1;
}
