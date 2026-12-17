#!/usr/bin/env node
// Linux contract qualification. Composes existing runners; does not replace installed SDK or full workload QA.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { context, fileIdentity, hash, inputManifest, json, sourceIdentity, success, writeJson } from "./contracts-ci/environment.mjs";
import { qualifyJavaScript } from "./contracts-ci/javascript.mjs";
import { qualifyTypeScript, verifyTypeScript } from "../runtime/sdk/typescript/linux.mjs";
import { musl } from "../runtime/qa/consumers/musl.mjs";
import { qualifyRust } from "./contracts-ci/rust.mjs";
import { judgeJavaScript, judgeMatrix, judgeRust, requiredModes, rustInventory } from "./contracts-ci/validation.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [id, mode, ...extra] = process.argv.slice(2);
assert(id && mode && extra.length === 0, "usage: contracts-ci.mjs <linux-target> <rust|node|node24|bun|deno|verify>");
assert(mode === "verify" || requiredModes(id).includes(mode), "runtime is not applicable to this target");
const directory = join(root, "qa/out/contracts", id);
const out = join(directory, mode);
const destination = join(out, "receipt.json");
assert(!existsSync(destination), "a contract receipt already exists; do not overwrite or retry a qualification");
mkdirSync(out, { recursive: true });
const receipt = { schema: "hugr-fabric-linux-contracts-v1", status: "running", id, mode,
  started: new Date().toISOString(), scope: mode === "rust" ? "Native debug Rust core/contract/teeth with the shipped release supervisor"
    : mode === "verify" ? "Complete Linux target contract receipts; installed SDK and workload KPIs remain separate"
    : "Unchanged checkout JS harness and binding, with exact staged release addon/supervisor; not a clean installed consumer",
  actions: { repository: process.env.GITHUB_REPOSITORY, runId: process.env.GITHUB_RUN_ID,
    attempt: process.env.GITHUB_RUN_ATTEMPT, job: process.env.GITHUB_JOB, workflowSHA: process.env.GITHUB_SHA },
  preparation: [], suites: [] };
try {
  const ctx = context(root, id);
  receipt.source = ctx.source;
  receipt.host = ctx.host;
  receipt.artifact = ctx.artifact;
  receipt.inventory = ctx.inventory;
  const inputs = inputManifest(root);
  const manifestPath = join(directory, "inputs.json");
  if (existsSync(manifestPath)) assert.equal(hash(manifestPath), inputs.sha256, "different inputs in this target's receipts");
  else writeFileSync(manifestPath, inputs.text);
  receipt.inputs = { file: "inputs.json", sha256: inputs.sha256, count: inputs.files.length };
  if (mode === "verify") verify(ctx, receipt, directory);
  else if (mode === "rust") {
    qualifyRust(ctx, receipt, out);
    if (ctx.platform.libc === "musl") {
      musl(ctx, out);
      receipt.nativeConsumers = nativeConsumers(ctx, out);
    }
  }
  else qualifyJavaScript(ctx, receipt, out);
  if (mode !== "verify") qualifyTypeScript(ctx, receipt, out);
  receipt.sourceAfter = sourceIdentity(root);
  assert.deepEqual(receipt.sourceAfter, receipt.source, "source changed during qualification");
  assert.equal(inputManifest(root).sha256, receipt.inputs.sha256, "inputs changed during qualification");
  assert.deepEqual(context(root, id).artifact, receipt.artifact, "staged binaries changed during qualification");
  if (mode !== "verify") {
    assert.equal(hash(receipt.fixture.path), receipt.fixture.sha256, "fixture changed during qualification");
    assert.equal(receipt.runtime.sha256After, receipt.runtime.sha256, "runtime changed during qualification");
  }
  receipt.status = "pass";
} catch (error) {
  receipt.status = "fail";
  receipt.error = error.stack ?? String(error);
  process.exitCode = 1;
} finally {
  receipt.finished = new Date().toISOString();
  writeJson(destination, receipt);
  console.log("FABRIC_CONTRACT_RECEIPT=" + JSON.stringify(receipt));
}

function captured(dir, record, channel) {
  const entry = record[channel];
  assert.equal(basename(entry.file), entry.file, "log file escapes its runtime directory");
  const path = join(dir, entry.file);
  assert.equal(hash(path), entry.sha256, "runner output changed");
  return readFileSync(path, "utf8");
}

function nativeConsumers(ctx, dir) {
  const path = join(dir, "native-consumers.json");
  const facts = json(path);
  assert.equal(facts.triple, ctx.triple);
  assert.equal(facts.supervisor.sha256, hash(ctx.paths.supervisor));
  assert.match(facts.archive.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(facts.consumers.map(c => c.name), ["source", "c-client", "sdk", "abort", "with-c", "with-rust", "transitive"]);
  const { installed } = facts;
  assert.equal(installed.passed, true);
  assert.equal(installed.triple, ctx.triple);
  assert.equal(installed.rejectedCorruptArchive, true);
  assert.equal(installed.components["libfabric_runtime_abi.a"].sha256, facts.archive.sha256);
  assert.equal(installed.components["hugr-fabric-supervisor"].sha256, facts.supervisor.sha256);
  assert.equal(installed.packages.length, 2);
  assert.equal(installed.consumers.length, 2);
  assert.notEqual(installed.packages[0].version, installed.packages[1].version);
  for (const [i, pkg] of installed.packages.entries()) {
    assert.equal(installed.consumers[i].version, pkg.version);
    assert.match(pkg.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(pkg.bytes) && pkg.bytes > 0);
  }
  const evidence = { "native-consumers.json": hash(path), "supervisor.elf.txt": hash(join(dir, "supervisor.elf.txt")) };
  for (const name of ["provider.map", "provider.symbols.txt"]) evidence[name] = hash(join(dir, name));
  for (const { name, sha256, bytes } of facts.consumers) {
    assert.match(sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(bytes) && bytes > 0);
    if (name !== "c-client") evidence[name + ".lock"] = hash(join(dir, name + ".lock"));
    for (const suffix of [".map", ".elf.txt", ".symbols.txt"]) {
      evidence[name + suffix] = hash(join(dir, name + suffix));
    }
  }
  return evidence;
}

function verify(ctx, result, directory) {
  const receipts = requiredModes(ctx.id).map((runtime) => {
    const dir = join(directory, runtime);
    const file = join(dir, "receipt.json");
    const receipt = json(file);
    assert.equal(receipt.mode, runtime);
    assert.deepEqual(receipt.source, ctx.source);
    assert.deepEqual(receipt.inputs, result.inputs);
    assert.deepEqual(receipt.inventory, ctx.inventory);
    assert.deepEqual(receipt.artifact, ctx.artifact);
    assert.equal(hash(ctx.fixturePath), receipt.fixture.sha256);
    if (runtime === "rust" && ctx.platform.libc === "musl") {
      assert.deepEqual(receipt.nativeConsumers, nativeConsumers(ctx, dir), "native consumer evidence changed");
    }
    for (const command of receipt.preparation) {
      success(command);
      captured(dir, command, "stdout");
      captured(dir, command, "stderr");
    }
    if (runtime !== "rust") {
      const probes = receipt.preparation.filter((command) => command.name === "runtime-identity");
      assert.equal(probes.length, 1, "runtime identity probe missing/duplicated");
      const identity = JSON.parse(captured(dir, probes[0], "stdout").trim());
      assert.deepEqual(identity, Object.fromEntries(["name", "os", "cpu", "version", "execPath"]
        .map((key) => [key, receipt.runtime[key]])), "runtime receipt differs from its probe");
    }
    for (const suite of receipt.suites) {
      success(suite.execution);
      const stdout = captured(dir, suite.execution, "stdout");
      captured(dir, suite.execution, "stderr");
      if (runtime === "rust") {
        success(suite.listing);
        const names = rustInventory(captured(dir, suite.listing, "stdout"));
        captured(dir, suite.listing, "stderr");
        assert.equal(hash(suite.binary.path), suite.binary.sha256, "Rust executable differs from the qualification");
        assert.equal(suite.binary.sha256After, suite.binary.sha256);
        assert.deepEqual(judgeRust(suite.name, stdout, names, ctx.inventory.rust), suite.result);
      } else assert.deepEqual(judgeJavaScript(suite.name, runtime, stdout, ctx.inventory.ts), suite.result);
    }
    result.preparation.push({ runtime, receipt: { file: runtime + "/receipt.json", sha256: hash(file) } });
    return receipt;
  });
  result.matrix = judgeMatrix(ctx.id, receipts);
  result.typeScript = verifyTypeScript(ctx, receipts, directory);
  result.fixture = fileIdentity(ctx.fixturePath);
  result.deno = ctx.id.endsWith("-musl") ? { status: "not_applicable", reason: "Deno has no native musl package in this matrix." } : { status: "pass" };
  result.crossGuestRuntimeVerification = "Each runtime was hashed before and after its own run; verify rejudges preserved logs without reopening runtime paths from another guest.";
}
