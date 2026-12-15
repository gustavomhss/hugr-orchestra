import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import { join, resolve } from "node:path";
import { settle } from "../k4-isolation.mjs";
import { consumer } from "../lean-impact/consumer.mjs";
import { gitPath, rgPath, supervisor, inputs } from "../lean-impact/workload.mjs";
import { checkIdentity, checkReference, digest, frozenSources } from "../lean-impact/verify.mjs";


const env = process.env;
assert(["darwin-x64","win32-x64-msvc","win32-arm64-msvc"].includes(env.LEAN_TARGET));
assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
assert.equal(env.GITHUB_REPOSITORY,"gustavomhss/hugr-orchestra");
const phase="diagnostic";
const run = (exe, args) => execFileSync(exe, args, { encoding: "utf8" }).trim();
const hash = (path) => digest(readFileSync(path));
const out = resolve("lean-evidence");
mkdirSync(out);
const json = (name, value) => writeFileSync(join(out, name), JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const receipt = { schema: "omni-lean-breakdown-v1", phase, source: env.GITHUB_SHA, workflowSHA: env.GITHUB_SHA,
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

  const scripts = ["diagnose.mjs", "windows.mjs", "windows-child.mjs", "intel.mjs"];
  const hashes = () => scripts.map(name => [name, hash(new URL(name, import.meta.url))]);
  receipt.diagnosticOnly = true;
  receipt.scripts = hashes();
  json("frozen.json", receipt);
  const { observe } = await import(process.platform === "darwin" ? "./intel.mjs" : "./windows.mjs");
  const { reference } = await consumer("omni");
  checkReference(reference);
  receipt.reference = reference;
  await settle(receipt.setup);
  const path = join(out,"pairs.jsonl");
  receipt.count = 0;
  await observe(reference, row => {
    assert.equal(row.pair,receipt.count-10);
    assert.deepEqual(row.order,row.pair%2 ? ["omni","node"] : ["node","omni"]);
    appendFileSync(path, JSON.stringify(row)+"\n");
    receipt.count++;
  });
  assert.equal(receipt.count,110);
  receipt.after = identity();
  assert.deepEqual(receipt.after,before);
  assert.deepEqual(hashes(),receipt.scripts);
  receipt.rawHash = hash(path);
  console.log("Preserved 10 warmups and 100 diagnostic pairs on", before.target);
} catch (error) {
  receipt.error = error.message;
  console.error(error);
  process.exitCode = 1;
} finally {
  receipt.finished = new Date().toISOString();
  json("lean.json", receipt);
}
