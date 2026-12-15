// No process execution here. Recompute each decision from the raw, ordered rows.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { settled } from "../k4-isolation.mjs";
import { judgeLean } from "./judge.mjs";
import { tasks, failure } from "./cases.mjs";

export const lean = "4c1558e93c9f50858676545c84636342a61fa7fa";
export const lockHash = "38de83d447d52c5dd93d2a886ecc893ed9af4eea4e757d9b4c6bf0a568d82c75";
export const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const valid = (s) => assert.match(s, /^[0-9a-f]{64}$/);
const empty = digest("");
export const targets = ["linux-x64-gnu", "darwin-x64", "darwin-arm64", "win32-x64-msvc", "win32-arm64-msvc"];

export function frozenSources() {
  const hashes = {};
  for (const name of ["cases.mjs", "consumer.mjs", "fresh.mjs", "workload.mjs", "judge.mjs",
    "prepare.py", "qualify.mjs", "verify.mjs", "../k4-isolation.mjs", "../k4-v3-admission.mjs",
    "../../docs/k4-v3.md"]) {
    hashes[name] = digest(readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n"));
  }
  return hashes;
}

export function checkIdentity(r) {
  assert(targets.includes(r.target));
  assert.deepEqual([r.platform, r.arch], r.target.split("-").slice(0, 2));
  assert.equal(r.lean, lean);
  assert.equal(r.leanVersion, "0.11.0");
  assert.equal(r.node, "v22.23.5");
  assert.match(r.git, /^git version /);
  assert.match(r.rg, /^ripgrep 15\.1\.0\b/);
  assert.equal(r.inputs.target, r.target);
  assert.equal(r.gitHash, r.inputs.gitSha256);
  assert.equal(r.rgHash, r.inputs.rg.binary);
  for (const name of ["coreHash", "cliHash", "nodeHash", "gitHash", "rgHash", "leanLockHash"]) valid(r[name]);
  assert.equal(r.lock, lockHash);
  const bytes = readFileSync(new URL("../../docs/evidence/releases/0.1.0/scoped-release-lock.json",
    import.meta.url), "utf8").replaceAll("\r\n", "\n");
  assert.equal(digest(bytes), lockHash);
  const packages = JSON.parse(bytes).packages;
  const name = (r.target === "win32-x64-msvc" ? "@gmhs/" : "") + "hugr-omni-" + r.target;
  const native = packages.find((p) => p.name === name);
  assert.equal(r.inputs.name, name);
  assert.equal(native.sha256, r.inputs.tarball);
  const file = (p, path) => p.files.find((f) => f.path === path).sha256;
  assert.equal(r.addonHash, file(native, "hugr-omni.node"));
  assert.equal(r.supervisorHash, file(native, "hugr-omni-supervisor" + (r.platform === "win32" ? ".exe" : "")));
  const main = packages.find((p) => p.name === "hugr-omni");
  assert.equal(r.bindingHash, file(main, "index.js"));
  assert.equal(r.namesHash, file(main, "npm-names.cjs"));
  assert.deepEqual(r.sources, frozenSources());
  assert(Number.isInteger(r.threads) && r.threads >= 2);
  assert.equal(typeof r.cpu, "string");
  assert(r.cpu.trim() && !/^(?:unknown|generic|unavailable|n\/a)$/i.test(r.cpu.trim()));
}

export function checkReference(rows) {
  assert.deepEqual(rows.map((r) => r.argv), [...tasks, failure]);
  for (const [i, { status, profile, output, cliOutput }] of rows.entries()) {
    assert(["reduced", "passthrough", "normalized"].includes(status));
    const failed = i === tasks.length;
    for (const item of [output, cliOutput]) {
      for (const value of [item.stdout, item.stderr, item.shown]) valid(value);
      assert.equal(item.code, failed ? 128 : 0);
      for (const n of [item.bytes, item.errorBytes, item.shownBytes]) assert(Number.isSafeInteger(n) && n >= 0);
      if (failed) {
        assert(item.errorBytes > 0 && item.stderr !== empty);
        assert.equal(item.shown, item.stdout);
        assert.equal(status, "passthrough");
      } else {
        assert.equal(item.stderr, empty);
        assert(item.errorBytes === 0 && item.bytes > 0 && item.shownBytes > 0);
      }
    }
    for (const key of ["stdout", "stderr", "bytes", "errorBytes"]) assert.equal(output[key], cliOutput[key]);
    if (status === "passthrough") assert.equal(output.shown, output.stdout);
    if (i === 0 || i === 2) {
      assert.equal(status, "reduced");
      assert.equal(profile, i === 0 ? "git-status" : "rg");
      assert(output.shownBytes < output.bytes && output.shown !== output.stdout);
      assert.deepEqual(cliOutput, output);
    }
  }
}

export function replayLean(folder, head, requirePass = true) {
  function read(name) {
    const path = join(folder, name);
    assert(lstatSync(path).isFile());
    return readFileSync(path);
  }
  const r = JSON.parse(read("lean.json"));
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.equal(r.schema, "hugr-omni-k4-lean-v3");
  assert.equal(r.source, head);
  assert.equal(r.attempt, "1");
  assert.equal(r.repository, "gustavomhss/hugr-orchestra");
  assert.match(r.run, /^[1-9]\d*$/);
  assert.equal(r.error, undefined);
  checkIdentity(r);
  checkIdentity(r.before);
  assert.match(r.workflowSHA, /^[a-f0-9]{40}$/);
  assert.deepEqual(r.after, r.before);
  const frozen = JSON.parse(read("frozen.json"));
  assert.deepEqual(frozen.before, r.before);
  for (const name of ["phase", "source", "workflowSHA", "identityHash", "run", "attempt", "repository", "started"]) {
    assert.equal(frozen[name], r[name], "preflight mismatch " + name);
  }
  assert.equal(digest(JSON.stringify(r.before)), r.identityHash);
  for (const [key, value] of Object.entries(r.before)) assert.deepEqual(r[key], value);
  assert(settled(r.setup));
  checkReference(r.reference);
  const bytes = read("pairs.jsonl");
  assert.equal(digest(bytes), r.rawHash);
  const lines = bytes.toString("utf8").split("\n");
  assert.equal(lines.pop(), "");
  const result = judgeLean(lines.map((line) => JSON.parse(line)), r.phase);
  assert.deepEqual(r.result, result);
  if (requirePass) assert(result.pass, "Lean K4 did not pass on " + r.target);
  return r;
}
