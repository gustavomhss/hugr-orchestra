// Validation controls for the release gate, using synthetic protocol records. The benchmark stays in qa/.
import assert from "node:assert/strict";
import test from "node:test";
import { artifactTarget, judge, parseRecords, verifyArtifact } from "./k4-ci.mjs";

const record = (arm, pid, rt = pid) => ({ kind: "k4", workload: "K4", name: "spawn-exit", arm,
  pid_p50_us: pid, rt_p50_us: rt, samples: 1000 });
const pair = (omni = 400, std = 100) => [record("omni", omni), record("std", std), { kind: "end" }];

test("the declared OR criterion admits either exact boundary and rejects a value above both", () => {
  assert.equal(judge(pair(400, 100)).pass, true); // +300 us, more than 1.25x.
  assert.equal(judge(pair(2500, 2000)).pass, true); // 1.25x, more than +300 us.
  assert.equal(judge(pair(400.001, 100)).pass, false);
  assert.equal(judge(pair(2500.001, 2000)).pass, false);
});

test("both time-to-PID and exit must meet their targets", () => {
  const records = [record("omni", 400, 500), record("std", 100, 100), { kind: "end" }];
  const result = judge(records);
  assert.equal(result.metrics.pid_p50_us.pass, true);
  assert.equal(result.metrics.rt_p50_us.pass, false);
  assert.equal(result.pass, false);
});

test("the pair, full sample count and exactly one final end marker are mandatory", () => {
  for (const records of [[], pair().slice(0, 2), [...pair(), { kind: "end" }],
    [pair()[0], pair()[0], { kind: "end" }], [{ kind: "end" }, ...pair().slice(0, 2)]]) {
    assert.throws(() => judge(records));
  }
  for (const samples of [undefined, 200, 999, 1001, "1000"]) {
    const records = pair();
    records[0].samples = samples;
    assert.throws(() => judge(records));
  }
});

test("neither malformed data nor a failure or skipped measurement can qualify", () => {
  for (const key of ["pid_p50_us", "rt_p50_us"]) {
    for (const value of [NaN, Infinity, -Infinity, -1, null, "100", undefined]) {
      const records = pair();
      records[0][key] = value;
      assert.throws(() => judge(records));
    }
  }
  for (const change of [{ kind: "task" }, { arm: "other" }, { workload: "K6" }, { name: "echo" },
    { hung: true }, { unobserved: true }, { fail: "failed" }, { skip: "not measured" },
    { orphans: 1 }, { incomplete: 1 }, { lost: 1 }, { rt_p50_us: 1 }]) {
    const records = pair();
    Object.assign(records[0], change);
    assert.throws(() => judge(records));
  }
  assert.throws(() => judge([null, pair()[1], { kind: "end" }]));
  assert.throws(() => parseRecords("not JSON\n"));
});

test("the Rust default fields and the Node minimal records preserve the same result", () => {
  const records = pair();
  for (const value of records) Object.assign(value, { ms: 0, hung: false, orphans: 0, incomplete: 0, lost: 0, unobserved: false });
  Object.assign(records[2], { workload: "", name: "", arm: "" });
  const wire = records.map((value) => JSON.stringify(value)).join("\n") + "\n";
  assert.deepEqual(judge(parseRecords(wire)), judge(pair()));
});

test("K4 refuses distribution artifacts from another source or with different binary bytes", () => {
  const source = { head: "1".repeat(40), tree: "2".repeat(40), omniTree: "3".repeat(40) };
  const files = { addon: { sha256: "a".repeat(64) }, supervisor: { sha256: "b".repeat(64) } };
  const proof = { id: "linux-x64-gnu", host: { os: "linux", cpu: "x64" },
    source: { headSHA: source.head, treeHash: source.tree, omniTreeHash: source.omniTree },
    sha256: { "hugr_omni.node": files.addon.sha256, "hugr-omni-supervisor": files.supervisor.sha256 } };
  assert.doesNotThrow(() => verifyArtifact(proof, source, files));
  for (const key of ["headSHA", "treeHash", "omniTreeHash"]) {
    assert.throws(() => verifyArtifact({ ...proof, source: { ...proof.source, [key]: "4".repeat(40) } }, source, files));
  }
  for (const key of ["addon", "supervisor"]) {
    assert.throws(() => verifyArtifact(proof, source, { ...files, [key]: { sha256: "c".repeat(64) } }));
  }
  assert.throws(() => verifyArtifact({ ...proof, sha256: {} }, source, files));
  assert.throws(() => verifyArtifact({ ...proof, id: "linux-arm64-gnu" }, source, files));
});

test("native target selection refuses an unknown target or a different OS or CPU", () => {
  assert.deepEqual(artifactTarget("darwin-arm64", "darwin", "arm64"),
    { id: "darwin-arm64", host: { os: "darwin", cpu: "arm64" }, suffix: "" });
  assert.equal(artifactTarget("win32-arm64-msvc", "win32", "arm64").suffix, ".exe");
  assert.throws(() => artifactTarget("constructor", "linux", "x64"), /unsupported/);
  assert.throws(() => artifactTarget("win32-arm64-msvc", "win32", "x64"), /executing host/);
  assert.throws(() => artifactTarget("darwin-arm64", "linux", "arm64"), /executing host/);
});

test("Windows ARM64 proof binds installed executable hashes to the native build and exact source", () => {
  const source = { head: "1".repeat(40), tree: "2".repeat(40), omniTree: "3".repeat(40) };
  const files = { addon: { sha256: "a".repeat(64) }, supervisor: { sha256: "b".repeat(64) }, service: { sha256: "c".repeat(64) },
    conpty: { sha256: "d".repeat(64) }, openConsole: { sha256: "e".repeat(64) }, conptyLicense: { sha256: "f".repeat(64) } };
  const proof = { id: "win32-arm64-msvc", host: { os: "win32", cpu: "arm64" },
    source: { headSHA: source.head, treeHash: source.tree, omniTreeHash: source.omniTree },
    checks: { vendorConpty: { scope: "windows-distribution", cpu: "arm64", version: "1.25.261109001" } },
    sha256: { "hugr_omni.node": files.addon.sha256, "hugr-omni-supervisor.exe": files.supervisor.sha256,
      "hugr-omni-service.exe": files.service.sha256, "conpty.dll": files.conpty.sha256,
      "OpenConsole.exe": files.openConsole.sha256, "LICENSE-Microsoft-ConPTY.txt": files.conptyLicense.sha256 } };
  const packed = { id: proof.id, identity: { ...proof.host, runtime: "node" }, sha256: { ...proof.sha256 },
    source: proof.source, vendorConpty: proof.checks.vendorConpty };
  assert.doesNotThrow(() => verifyArtifact(proof, source, files, proof.id, packed));
  assert.throws(() => verifyArtifact(proof, source, files, proof.id, null), /invalid installed package receipt/);
  assert.throws(() => verifyArtifact(proof, source, files, proof.id, { ...packed, source: {} }), /installed package source/);
  assert.throws(() => verifyArtifact(proof, source, files, proof.id, { ...packed, vendorConpty: {} }), /provenance/);
  assert.throws(() => verifyArtifact(proof, source, { ...files, conpty: undefined }, proof.id, packed), /conpty\.dll differs/);
  packed.sha256["hugr-omni-service.exe"] = "e".repeat(64);
  assert.throws(() => verifyArtifact(proof, source, files, proof.id, packed), /installed package receipt/);
  assert.throws(() => verifyArtifact(proof, source, { ...files, service: undefined }, proof.id), /build-artifacts receipt/);
});

test("K4 v2 distinguishes informational timings, missing data and strict positive margin", async () => {
  const { verdict } = await import("./k4-ci.mjs");
  const diag = ["rust", "node"].map((name) => ({ name, result: { pass: false } }));
  const agents = (phase) => ["rust", "node"].flatMap((language) => ["series", "parallel"].map((mode) => ({
    phase, language, mode, pass: true, result: { pass: true, metrics: Array.from({ length: 22 },
      () => ({ pass: true, marginNs: 1 })) },
  })));
  for (const phase of ["official", "margin"]) {
    const all = agents(phase);
    assert.equal(verdict(phase, diag, all), "pass");
    assert.equal(verdict(phase, [{ name: "rust", error: "malformed" }, diag[1]], all), "error");
    assert.throws(() => verdict(phase, diag, all.slice(1)));
    assert.throws(() => verdict(phase, diag, [all[0], ...all.slice(0, 3)]));
    all[2].result.metrics[21].marginNs = 0;
    assert.equal(verdict(phase, diag, all), phase === "margin" ? "fail" : "pass");
    all[2].result.metrics[21].marginNs = -1;
    assert.equal(verdict(phase, diag, all), "fail");
    all[2].result.metrics.pop();
    assert.equal(verdict(phase, diag, all), "error");
  }
});
