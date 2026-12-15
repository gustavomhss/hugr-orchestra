// Synthetic evidence only, including tests for self-consistent tampering.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { tasks, failure } from "./cases.mjs";
import { schedule, judgeLean } from "./judge.mjs";
import { lean, digest, lockHash, replayLean, frozenSources } from "./verify.mjs";

test("verify exact sources, delayed replay, raw identity, two separate arms and preserved Git error", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "lean-synthetic-"));
  t.after(() => rmSync(folder, { force: true, recursive: true }));
  const head = "a".repeat(40), hash = digest("sample");
  const packages = JSON.parse(readFileSync(new URL("../../docs/evidence/releases/0.1.0/scoped-release-lock.json",
    import.meta.url))).packages;
  const target = "linux-x64-gnu", name = "hugr-omni-" + target;
  const native = packages.find((p) => p.name === name);
  const main = packages.find((p) => p.name === "hugr-omni");
  const identity = { target, platform: "linux", arch: "x64", cpu: "test CPU", threads: 2, lean,
    leanVersion: "0.11.0", node: "v22.23.5", git: "git version test", rg: "ripgrep 15.1.0",
    nodeHash: hash, gitHash: hash, rgHash: hash, coreHash: hash, cliHash: hash, leanLockHash: hash,
    inputs: { target, name, gitSha256: hash, rg: { binary: hash }, tarball: native.sha256 },
    lock: lockHash, sources: frozenSources(), bindingHash: main.files.find((f) => f.path === "index.js").sha256,
    namesHash: main.files.find((f) => f.path === "npm-names.cjs").sha256,
    addonHash: native.files.find((f) => f.path === "hugr-omni.node").sha256,
    supervisorHash: native.files.find((f) => f.path === "hugr-omni-supervisor").sha256 };
  const rows = Array.from(schedule(), (step) => ({ ...step, node: 100, probe: 101, matched: true, backend: "node", phase: "control" }));
  const raw = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  const reference = [...tasks, failure].map((argv, i) => {
    const fail = i === 4, reduced = i === 0 || i === 2;
    const output = { code: fail ? 128 : 0, stdout: fail ? digest("") : hash, bytes: fail ? 0 : 6,
      stderr: fail ? hash : digest(""), errorBytes: fail ? 6 : 0, shownBytes: fail ? 0 : reduced ? 2 : 6,
      shown: fail ? digest("") : reduced ? digest("ok") : hash };
    return { argv, output, cliOutput: output, status: reduced ? "reduced" : "passthrough",
      profile: i === 0 ? "git-status" : i === 2 ? "rg" : null };
  });
  const frozen = { ...identity, before: identity, identityHash: digest(JSON.stringify(identity)),
    schema: "hugr-omni-k4-lean-v3", repository: "gustavomhss/hugr-orchestra", workflowSHA: head,
    source: head, started: "synthetic", run: "42", attempt: "1", phase: "control" };
  const receipt = { ...frozen, after: identity, reference, rawHash: digest(raw), result: judgeLean(rows, "control"),
    setup: [0, 5000, 10000, 15000].map((ms) => ({ ms, idle: [ms, ms] })) };
  const save = (r) => writeFileSync(join(folder, "lean.json"), JSON.stringify(r));
  writeFileSync(join(folder, "frozen.json"), JSON.stringify(frozen));
  writeFileSync(join(folder, "pairs.jsonl"), raw);
  save(receipt);
  assert(replayLean(folder, head).result.pass);
  for (const mutate of [
    (r) => { r.rawHash = hash; }, (r) => { r.result.results.series.delayNs++; },
    (r) => { r.reference[4].output.code = 0; }, (r) => { r.after = {}; },
    (r) => { r.addonHash = hash; }, (r) => { r.reference[0].status = "passthrough"; },
    (r) => { r.setup.pop(); }, (r) => { r.attempt = "2"; },
  ]) {
    const copy = structuredClone(receipt);
    mutate(copy);
    save(copy);
    assert.throws(() => replayLean(folder, head));
  }
});
