// Negative controls for qualification receipts; never launches Fabric, a runtime or a compiler.
import assert from "node:assert/strict";
import test from "node:test";
import {
  judgeContract, judgeJavaScript, judgeMatrix, judgeRust, LEDGER, LEDGER_PARENT, requiredModes, requiredSuites, rustInventory,
} from "./contracts-ci/validation.mjs";

const inventory = { files: 3, ids: ["C-RUN-01.a", "C-TS-02.b"] };
const sha = (digit) => digit.repeat(64);
const clone = (value) => structuredClone(value);
const contract = (runtime = "ts-node") => inventory.ids.map((id) => "ok      " + id + " (1 ms)\n").join("")
  + "contract: 2 passed, 0 pending, 0 failed (2 scenarios run on linux/" + runtime + "; 3 files, 1 for other OSes or languages)\n";
const mini = (suite, count, runtime = "node") => Array.from({ length: count }, (_, index) => "ok      case " + index + "\n").join("")
  + suite + ": " + count + " passed, 0 failed (" + count + " tests on linux/ts-" + runtime + ")\n";
const rust = (names, ignored = []) => names.map((name) => "test " + name + " ... " + (ignored.includes(name) ? "ignored" : "ok") + "\n").join("")
  + "test result: ok. " + (names.length - ignored.length) + " passed; 0 failed; " + ignored.length
  + " ignored; 0 measured; 0 filtered out; finished in 0.10s\n";

test("contract requires the complete eligible inventory, independent of file order", () => {
  assert.equal(judgeContract(contract(), "ts-node", inventory).passed, 2);
  assert.equal(judgeJavaScript("contract", "node24", contract(), inventory).passed, 2);
  for (const runtime of ["ts-bun", "ts-deno", "rust"]) assert.equal(judgeContract(contract(runtime), runtime, inventory).passed, 2);
});

for (const [name, mutate] of [
  ["zero cases", (text) => text.replace("2 passed", "0 passed")],
  ["pending", (text) => text.replace("0 pending", "1 pending")],
  ["failure", (text) => text.replace("0 failed", "1 failed")],
  ["wrong runtime", (text) => text.replace("ts-node", "ts-bun")],
  ["wrong OS", (text) => text.replace("linux/", "darwin/")],
  ["wrong inventory", (text) => text.replace("3 files", "4 files")],
  ["wrong excluded count", (text) => text.replace("1 for other", "2 for other")],
  ["missing scenario", (text) => text.replace(/^ok.*\n/, "")],
  ["duplicate scenario", (text) => text.replace("C-TS-02.b (", "C-RUN-01.a (")],
  ["extra scenario", (text) => "ok      C-EXTRA-01 (0 ms)\n" + text],
  ["duplicate summary", (text) => text + text.split("\n").at(-2) + "\n"],
]) test("contract rejects " + name, () => assert.throws(() => judgeContract(mutate(contract()), "ts-node", inventory)));

test("empty inventory cannot produce a passing contract", () => {
  assert.throws(() => judgeContract(contract(), "ts-node", { files: 3, ids: [] }));
});

test("mini suites require their real baseline count and unique case results", () => {
  for (const [suite, count] of [["teeth", 29], ["idioms", 19], ["hardening", 11]]) {
    const text = mini(suite, count);
    assert.equal(judgeJavaScript(suite, "node", text, inventory).passed, count);
    assert.throws(() => judgeJavaScript(suite, "node", text.replace("0 failed", "1 failed"), inventory));
    assert.throws(() => judgeJavaScript(suite, "node", mini(suite, count - 1), inventory));
    assert.throws(() => judgeJavaScript(suite, "node", text.replace(/^ok.*\n/, ""), inventory));
    assert.throws(() => judgeJavaScript(suite, "node", text.replace("case 1\n", "case 0\n"), inventory));
    assert.throws(() => judgeJavaScript(suite, "node", text.replace("ts-node", "ts-bun"), inventory));
    assert.throws(() => judgeJavaScript(suite, "node", text + text.split("\n").at(-2) + "\n", inventory));
  }
});

test("Rust inventory rejects zero, duplicates, benchmarks and incomplete listing", () => {
  assert.deepEqual(rustInventory("one: test\ntwo: test\n\n2 tests, 0 benchmarks\n"), ["one", "two"]);
  for (const text of ["0 tests, 0 benchmarks\n", "one: test\none: test\n2 tests, 0 benchmarks\n",
    "one: test\n1 test, 1 benchmark\n", "one: test\n2 tests, 0 benchmarks\n", "one: test\n"]) {
    assert.throws(() => rustInventory(text));
  }
});

test("Rust core only admits the isolated ledger helper alongside its passing asserting parent", () => {
  const names = [LEDGER, LEDGER_PARENT, "ordinary"];
  const text = rust(names, [LEDGER]);
  const result = judgeRust("core", text, names, inventory);
  assert.equal(result.passed, 2);
  assert.deepEqual(result.ignoredHelpers, [{ name: LEDGER, executedAndAssertedBy: LEDGER_PARENT }]);
  assert.throws(() => judgeRust("core", text.replace(LEDGER_PARENT + " ... ok", LEDGER_PARENT + " ... FAILED"), names, inventory));
  assert.throws(() => judgeRust("core", rust(names, ["ordinary"]), names, inventory));
  assert.throws(() => judgeRust("core", rust([LEDGER, "ordinary"], [LEDGER]), [LEDGER, "ordinary"], inventory));
  assert.throws(() => judgeRust("teeth", text, names, inventory));
  assert.throws(() => judgeRust("core", text.replace("0 filtered out", "1 filtered out"), names, inventory));
  assert.throws(() => judgeRust("core", text.replace("2 passed", "1 passed"), names, inventory));
});

test("Rust contract accepts libtest's inline prefix but still requires every scenario", () => {
  const text = "running 1 test\ntest contract ... " + contract("rust") + "ok\n\n"
    + "test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 1s\n";
  const result = judgeRust("contract", text, ["contract"], inventory);
  assert.equal(result.contract.passed, 2);
  assert.throws(() => judgeRust("contract", text.replace("0 pending", "1 pending"), ["contract"], inventory));
  assert.throws(() => judgeRust("teeth", rust(["one"], ["one"]), ["one"], inventory));
});

function receipts(id = "linux-arm64-gnu") {
  const [, cpu, abi] = id.split("-");
  const libc = abi === "gnu" ? "glibc" : "musl";
  const source = { head: "a".repeat(40), tree: "b".repeat(40), omniTree: "c".repeat(40), prefix: "native/omni" };
  return requiredModes(id).map((mode) => ({
    schema: "hugr-fabric-linux-contracts-v1", id, mode, status: "pass", source, sourceAfter: clone(source),
    actions: { repository: "example/fabric", runId: "123", attempt: "1", job: "packages" },
    inputs: { file: "inputs.json", sha256: sha("1"), count: 300 },
    artifact: { buildReceiptSha256: sha("2"), sha256: {
      "hugr_fabric.node": sha("3"), "hugr-fabric-supervisor": sha("4"), "hugr-fabric-service": sha("5"),
    }, binaries: {} },
    fixture: { sha256: sha("6") }, host: { os: "linux", cpu, libc },
    runtime: { name: mode === "node24" ? "node" : mode, os: "linux", cpu, libc,
      version: mode === "rust" ? "rustc 1.98.0\nhost: " + (cpu === "x64" ? "x86_64" : "aarch64") + "-unknown-linux-" + abi
        : { node: "22.0.0", node24: "24.0.0", bun: "1.4.5", deno: "2.9.6" }[mode],
      path: "/guest/bin/" + mode, bytes: 100, mode: 0o755, sha256: sha("7"), sha256After: sha("7") },
    addonAlias: { sha256: sha("3"), sha256After: sha("3") },
    suites: requiredSuites(mode).map((name) => ({ name,
      execution: { status: 0, signal: null, error: null },
      result: { passed: 1, failed: 0, pending: 0, skipped: 0 },
    })),
  }));
}

test("every Linux target requires Node 22, Node 24, Bun and Rust; GNU also requires Deno", () => {
  for (const id of ["linux-x64-gnu", "linux-arm64-gnu", "linux-x64-musl", "linux-arm64-musl"]) {
    const rows = receipts(id);
    const result = judgeMatrix(id, rows);
    assert.equal(result.status, "pass");
    assert.deepEqual(result.modes, requiredModes(id));
    assert.equal(result.suiteCount, id.endsWith("gnu") ? 14 : 12);
    for (let index = 0; index < rows.length; index++) {
      assert.throws(() => judgeMatrix(id, rows.filter((_, i) => i !== index)), "a missing runtime qualified");
      for (let suite = 0; suite < rows[index].suites.length; suite++) {
        const missing = clone(rows);
        missing[index].suites.splice(suite, 1);
        assert.throws(() => judgeMatrix(id, missing), "a missing suite qualified");
      }
    }
  }
});

for (const [name, mutate] of [
  ["duplicate runtime", (rows) => { rows[4] = clone(rows[3]); }],
  ["unfinished runtime", (rows) => { rows[2].status = "running"; }],
  ["failed runtime", (rows) => { rows[2].status = "fail"; }],
  ["wrong target", (rows) => { rows[2].id = "linux-arm64-musl"; }],
  ["mixed source", (rows) => { rows[2].source.head = "d".repeat(40); }],
  ["invalid source", (rows) => { rows.forEach((row) => { row.source.head = ""; }); }],
  ["mixed inputs", (rows) => { rows[2].inputs.sha256 = sha("8"); }],
  ["empty inputs", (rows) => { rows.forEach((row) => { row.inputs.count = 0; }); }],
  ["mixed addon", (rows) => { rows[2].artifact.sha256["hugr_fabric.node"] = sha("8"); }],
  ["missing artifact hash", (rows) => { rows.forEach((row) => { delete row.artifact.sha256["hugr-fabric-service"]; }); }],
  ["mixed fixture", (rows) => { rows[2].fixture.sha256 = sha("8"); }],
  ["different Actions run", (rows) => { rows[2].actions.runId = "456"; }],
  ["different attempt", (rows) => { rows[2].actions.attempt = "2"; }],
  ["missing Actions job", (rows) => { rows.forEach((row) => { delete row.actions.job; }); }],
  ["wrong CPU", (rows) => { rows[2].host.cpu = "x64"; }],
  ["wrong libc", (rows) => { rows[2].runtime.libc = "musl"; }],
  ["changed runtime", (rows) => { rows[2].runtime.sha256After = sha("8"); }],
  ["Node 24 labeled Node 22", (rows) => { rows[1].runtime.version = "24.0.0"; }],
  ["Node 22 labeled Node 24", (rows) => { rows[2].runtime.version = "22.0.0"; }],
  ["wrong Bun pin", (rows) => { rows[3].runtime.version = "1.4.4"; }],
  ["wrong Deno pin", (rows) => { rows[4].runtime.version = "2.9.5"; }],
  ["wrong Rust host", (rows) => { rows[0].runtime.version = "host: x86_64-unknown-linux-gnu"; }],
  ["changed addon alias", (rows) => { rows[1].addonAlias.sha256After = sha("8"); }],
  ["wrong addon alias", (rows) => { rows[1].addonAlias = { sha256: sha("8"), sha256After: sha("8") }; }],
  ["duplicate suite", (rows) => { rows[1].suites[1] = clone(rows[1].suites[0]); }],
  ["reordered suites", (rows) => { rows[1].suites.reverse(); }],
  ["nonzero exit", (rows) => { rows[1].suites[0].execution.status = 1; }],
  ["timeout", (rows) => { rows[1].suites[0].execution.error = "ETIMEDOUT"; }],
  ["signal", (rows) => { rows[1].suites[0].execution.signal = "SIGKILL"; }],
  ["zero cases", (rows) => { rows[1].suites[0].result.passed = 0; }],
  ["pending cases", (rows) => { rows[1].suites[0].result.pending = 1; }],
  ["skipped cases", (rows) => { rows[1].suites[0].result.skipped = 1; }],
  ["failed cases", (rows) => { rows[1].suites[0].result.failed = 1; }],
  ["source changed during execution", (rows) => { rows[1].sourceAfter.tree = "d".repeat(40); }],
]) test("matrix rejects " + name, () => {
  const rows = clone(receipts());
  mutate(rows);
  assert.throws(() => judgeMatrix("linux-arm64-gnu", rows));
});

test("musl cannot count a Deno receipt as applicable coverage", () => {
  const rows = receipts("linux-arm64-musl");
  rows.push({ ...clone(rows[3]), mode: "deno" });
  assert.throws(() => judgeMatrix("linux-arm64-musl", rows));
  assert.throws(() => requiredModes("darwin-arm64"));
  assert.throws(() => requiredSuites("unknown"));
});
