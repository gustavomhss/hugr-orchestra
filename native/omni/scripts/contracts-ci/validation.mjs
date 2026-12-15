// Fail-closed judging of the existing runners; no contract scenario or product behavior is implemented here.
import assert from "node:assert/strict";

export const LEDGER = "client::tests::ledger::ledger";
export const LEDGER_PARENT = "client::tests::ledger::every_error_path_returns_fds_threads_and_processes";
const MINI_COUNTS = { teeth: 29, idioms: 19, hardening: 11 };
const escape = (text) => text.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");
const sha256 = (value) => assert.match(value, /^[a-f0-9]{64}$/, "missing/invalid SHA-256");

export function requiredModes(id) {
  assert.match(id, /^linux-(?:x64|arm64)-(?:gnu|musl)$/, "unsupported contract target");
  return ["rust", "node", "node24", "bun", ...(id.endsWith("-gnu") ? ["deno"] : [])];
}

export function requiredSuites(mode) {
  const suites = {
    rust: ["core", "contract", "teeth"],
    node: ["teeth", "contract", "idioms", "hardening"],
    node24: ["contract", "idioms"],
    bun: ["contract", "idioms", "hardening"],
    deno: ["contract", "idioms"],
  }[mode];
  assert(suites, "unsupported contract runtime");
  return suites;
}

function one(matches, what) {
  assert.equal(matches.length, 1, "expected exactly one " + what);
  return matches[0];
}

/** Match every eligible scenario, including the first line when libtest has printed its prefix without a newline. */
export function judgeContract(stdout, language, inventory) {
  const text = stdout.replace(/^test contract \.\.\. (?=ok {6}|contract:)/gm, "");
  const row = one([...text.matchAll(/^contract: (\d+) passed, (\d+) pending, (\d+) failed \((\d+) scenarios run on linux\/([\w-]+); (\d+) files, (\d+) for other OSes or languages\)$/gm)], "contract summary");
  const [passed, pending, failed, ran, files, other] = [row[1], row[2], row[3], row[4], row[6], row[7]].map(Number);
  assert.equal(row[5], language, "wrong contract language/runtime");
  assert(inventory.ids.length > 0, "empty scenario inventory");
  assert.deepEqual([passed, pending, failed, ran, files, other],
    [inventory.ids.length, 0, 0, inventory.ids.length, inventory.files, inventory.files - inventory.ids.length],
    "incomplete or unsuccessful contract");
  const ids = [...text.matchAll(/^ok {6}(\S+) \(\d+ ms\)$/gm)].map((match) => match[1]);
  assert.deepEqual(ids.sort(), [...inventory.ids].sort(), "missing, duplicate or extra executed scenario");
  return { passed, pending, failed, skipped: 0, scenarios: ids, files, other };
}

export function judgeJavaScript(suite, mode, stdout, inventory) {
  const runtime = mode === "node24" ? "node" : mode;
  if (suite === "contract") return judgeContract(stdout, "ts-" + runtime, inventory);
  const expected = MINI_COUNTS[suite];
  assert(expected, "unknown mini suite");
  const row = one([...stdout.matchAll(new RegExp("^" + suite + ": (\\d+) passed, (\\d+) failed \\((\\d+) tests on linux/ts-(\\w+)\\)$", "gm"))], suite + " summary");
  assert.deepEqual([Number(row[1]), Number(row[2]), Number(row[3]), row[4]],
    [expected, 0, expected, runtime], "incomplete or unsuccessful " + suite);
  const cases = [...stdout.matchAll(/^ok {6}(.+)$/gm)].map((match) => match[1]);
  assert.equal(cases.length, expected, "missing " + suite + " case results");
  assert.equal(new Set(cases).size, expected, "duplicate " + suite + " case results");
  return { passed: expected, pending: 0, failed: 0, skipped: 0, cases };
}

export function rustInventory(stdout) {
  const names = [...stdout.matchAll(/^(.+): test$/gm)].map((match) => match[1]);
  const sum = one([...stdout.matchAll(/^(\d+) tests?, (\d+) benchmarks?$/gm)], "Rust list summary");
  assert(names.length > 0, "empty Rust test inventory");
  assert.deepEqual([Number(sum[1]), Number(sum[2]), new Set(names).size], [names.length, 0, names.length]);
  return names;
}

export function judgeRust(suite, stdout, names, inventory) {
  assert(names.length > 0 && new Set(names).size === names.length, "empty/duplicate Rust test list");
  const row = one([...stdout.matchAll(/^test result: ok\. (\d+) passed; (\d+) failed; (\d+) ignored; (\d+) measured; (\d+) filtered out; finished in .+$/gm)], "Rust test result");
  const counts = row.slice(1, 6).map(Number);
  const ignored = [...stdout.matchAll(/^test (.+) \.\.\. ignored(?:,.*)?$/gm)].map((match) => match[1]);
  const helper = suite === "core" ? [LEDGER] : [];
  assert.deepEqual(ignored, helper, "an unqualified Rust test was ignored");
  assert.deepEqual(counts, [names.length - helper.length, 0, helper.length, 0, 0], "incomplete Rust execution");
  assert(counts[0] > 0, "zero Rust tests passed");
  if (suite === "core") {
    assert(names.includes(LEDGER) && names.includes(LEDGER_PARENT), "ledger and asserting parent must both exist");
    assert.match(stdout, new RegExp("test " + escape(LEDGER_PARENT) + " \\.\\.\\. ok(?:\\r?\\n|$)"),
      "the ledger helper's parent did not pass");
  }
  const result = { passed: counts[0], failed: 0, pending: 0, skipped: 0, tests: names,
    ignoredHelpers: helper.map((name) => ({ name, executedAndAssertedBy: LEDGER_PARENT })) };
  if (suite === "contract") result.contract = judgeContract(stdout, "rust", inventory);
  return result;
}

/** Receipt verification rejects a missing suite/runtime even when all the supplied rows say PASS. */
export function judgeMatrix(id, receipts) {
  const modes = requiredModes(id);
  assert.equal(receipts.length, modes.length, "missing or extra contract runtime receipts");
  assert.deepEqual(receipts.map((receipt) => receipt.mode).sort(), [...modes].sort(), "missing/duplicate runtime");
  const first = receipts[0];
  for (const receipt of receipts) {
    assert.equal(receipt.schema, "hugr-fabric-linux-contracts-v1");
    assert.equal(receipt.id, id);
    assert.equal(receipt.status, "pass", "runtime qualification did not finish");
    assert.deepEqual(receipt.source, first.source, "mixed source identities");
    for (const field of ["head", "tree", "omniTree"]) assert.match(receipt.source[field], /^[a-f0-9]{40}$/);
    assert.deepEqual(receipt.inputs, first.inputs, "mixed harness identities");
    sha256(receipt.inputs.sha256);
    assert(Number.isInteger(receipt.inputs.count) && receipt.inputs.count > 0, "empty harness identity");
    assert.deepEqual(receipt.artifact, first.artifact, "mixed staged binaries");
    sha256(receipt.artifact.buildReceiptSha256);
    for (const file of ["hugr_fabric.node", "hugr-fabric-supervisor", "hugr-fabric-service"]) sha256(receipt.artifact.sha256[file]);
    sha256(receipt.fixture.sha256);
    assert.equal(receipt.fixture.sha256, first.fixture.sha256, "mixed fixture binaries");
    for (const field of ["repository", "runId", "attempt", "job"]) {
      assert(typeof receipt.actions[field] === "string" && receipt.actions[field].length > 0, "missing Actions identity");
      assert.equal(receipt.actions[field], first.actions[field], "mixed Actions run/job");
    }
    const [, cpu, abi] = id.split("-");
    const host = { os: "linux", cpu, libc: abi === "gnu" ? "glibc" : "musl" };
    for (const [key, value] of Object.entries(host)) assert.equal(receipt.host[key], value, "wrong host " + key);
    judgeRuntime(id, receipt.mode, receipt.runtime);
    if (receipt.mode !== "rust") {
      assert.equal(receipt.addonAlias.sha256, receipt.artifact.sha256["hugr_fabric.node"], "alias is not the staged release addon");
      assert.equal(receipt.addonAlias.sha256After, receipt.addonAlias.sha256, "addon alias changed");
    }
    assert.deepEqual(receipt.suites.map((suite) => suite.name), requiredSuites(receipt.mode), "missing/duplicate/out-of-order suite");
    for (const suite of receipt.suites) {
      assert.equal(suite.execution.status, 0, "nonzero suite exit");
      assert.equal(suite.execution.signal, null, "suite terminated by a signal");
      assert.equal(suite.execution.error, null, "suite execution error");
      assert(suite.result.passed > 0, "zero cases");
      for (const field of ["failed", "pending", "skipped"]) assert.equal(suite.result[field], 0, field);
    }
    assert.deepEqual(receipt.sourceAfter, receipt.source, "source changed during a run");
    assert.equal(receipt.runtime.sha256After, receipt.runtime.sha256, "runtime changed during a run");
  }
  return { status: "pass", modes, suiteCount: receipts.reduce((total, receipt) => total + receipt.suites.length, 0) };
}

/** Versions and target identity are checked independently of PASS labels and runtime file locations. */
export function judgeRuntime(id, mode, runtime) {
  const [, cpu, abi] = id.split("-");
  assert.equal(runtime.name, mode === "node24" ? "node" : mode, "wrong runtime");
  assert.deepEqual([runtime.os, runtime.cpu, runtime.libc], ["linux", cpu, abi === "gnu" ? "glibc" : "musl"]);
  assert(runtime.path.startsWith("/") && runtime.bytes > 0 && (runtime.mode & 0o111), "runtime file identity missing");
  sha256(runtime.sha256);
  assert.equal(runtime.sha256After, runtime.sha256, "runtime changed during a run");
  if (mode === "node" || mode === "node24") {
    assert.match(runtime.version, /^\d+\.\d+\.\d+$/);
    assert.equal(Number(runtime.version.split(".")[0]), mode === "node24" ? 24 : 22, "wrong Node major");
  } else if (mode === "bun") assert.equal(runtime.version, "1.4.5");
  else if (mode === "deno") assert.equal(runtime.version, "2.9.6");
  else {
    const triple = (cpu === "x64" ? "x86_64" : "aarch64") + "-unknown-linux-" + abi;
    assert(runtime.version.split(/\r?\n/).includes("host: " + triple), "wrong Rust host");
  }
}
