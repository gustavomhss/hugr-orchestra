#!/usr/bin/env node
// Existing full QA against staged native binaries, followed by the real orphan-injection control.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { artifactTarget, stagedArtifact, verifyArtifact } from "./k4-ci.mjs";
import { checked, identities, inputs, outputFiles, source, workloadPins } from "./qa-ci/identity.mjs";
import { qualify } from "./qa-ci/qualification.mjs";

const FULL_BOUND_MS = 45 * 60_000;

function runPhase(name, root, out, qa, env, pinned, plans, host) {
  const negative = name === "negative";
  const dir = join(out, name);
  const args = [negative ? "--quick" : "--full", "--no-k4", "--lang", "rust,ts", ...(negative ? ["--inject-orphan"] : [])];
  const quickMinutes = host.os === "win32" ? 18 : 6;
  const boundMs = negative ? (quickMinutes + 6) * 60_000 : FULL_BOUND_MS;
  const phase = { name, qualifying: !negative, command: qa, args, boundMs, outputRoot: dir,
    started: new Date().toISOString(), pass: false };
  const streams = [];
  let created = false;
  const start = performance.now();
  console.log("qa-ci: starting " + name + " (existing measured budget " + (negative ? quickMinutes : 30) + " minutes)");
  try {
    assert(!existsSync(dir), "a previous phase cannot be overwritten: " + dir);
    mkdirSync(dir);
    created = true;
    for (const stream of ["stdout", "stderr"]) streams.push(openSync(join(dir, stream + ".log"), "wx"));
    const result = spawnSync(qa, args, { cwd: root, env: { ...env, HUGR_QA_PHASE_OUT: dir },
      timeout: boundMs, killSignal: "SIGKILL", stdio: ["ignore", ...streams] });
    phase.status = result.status;
    phase.signal = result.signal;
    if (result.error) phase.executionError = result.error.message;
  } catch (error) {
    phase.executionError = error.message;
  } finally {
    for (const stream of streams) {
      try {
        closeSync(stream);
      } catch (error) {
        phase.executionError ??= error.message;
      }
    }
    phase.elapsedMs = performance.now() - start;
    phase.finished = new Date().toISOString();
  }
  try {
    if (created) phase.outputs = outputFiles(dir);
    assert(!phase.executionError && phase.signal === null, "QA did not finish normally: " + (phase.executionError ?? phase.signal));
    const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
    phase.qualification = qualify(report, phase.status, pinned, plans, negative, host);
    phase.pass = true;
  } catch (error) {
    phase.error = error.message;
  }
  console.log("qa-ci: " + name + " " + (phase.pass ? "PASS" : "FAIL") + (phase.error ? ": " + phase.error : ""));
  return phase;
}

function main() {
  const native = artifactTarget();
  const windows = native.host.os === "win32";
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const target = resolve(root, process.env.CARGO_TARGET_DIR ?? "target");
  const out = resolve(root, process.env.HUGR_QA_CI_OUT ?? "qa/out/qa-ci");
  const receiptPath = join(out, "receipt.json");
  assert(!existsSync(receiptPath), "a previous QA receipt cannot be overwritten");
  mkdirSync(out, { recursive: true });
  const receipt = { schema: "hugr-fabric-full-qa-ci-v1", status: "error", started: new Date().toISOString(),
    scope: native.id + " full QA-A..E and K1/K2/K3/K5/K6/K7, Rust and Node; K4 is measured separately",
    target: native.id, k8: windows ? "PENDING_QA_AND_SEPARATE_K4" : "N/A",
    hosts: { rust: "QA executable with the core statically linked; staged npm supervisor",
      node: "staged npm addon/supervisor through the checkout JS binding; clean installation is qualified separately" },
    scheduling: { sequential: true, retries: 0, measuredBudgetsMinutes: { full: 30, negativeQuick: windows ? 18 : 6 } },
    github: { repository: process.env.GITHUB_REPOSITORY, runId: process.env.GITHUB_RUN_ID,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT, job: process.env.GITHUB_JOB, sha: process.env.GITHUB_SHA }, phases: [] };
  writeFileSync(receiptPath, JSON.stringify({ ...receipt, status: "running" }, null, 2) + "\n", { flag: "wx" });
  try {
    assert.equal(process.env.GITHUB_ACTIONS, "true", "full QA qualification runs only on GitHub Actions");
    assert(Number(process.versions.node.split(".")[0]) >= 22, "QA requires Node 22+");
    assert.equal(process.argv.length, 2, "usage: node scripts/qa-ci.mjs");
    assert.equal(realpathSync(checked("node", ["-p", "process.execPath"], root)), realpathSync(process.execPath), "QA Node differs from the wrapper runtime");
    receipt.source = source(root);
    receipt.host = { platform: process.platform, arch: process.arch, kernel: release(), availableCpus: availableParallelism(),
      cpus: cpus().map(({ model, speed }) => ({ model, speedMHz: speed })), node: process.version, rustc: checked("rustc", ["-vV"], root) };
    const { artifactProof, ...staged } = stagedArtifact(root, native);
    const binaries = { qa: join(target, "release/fabric-qa" + native.suffix),
      fixture: join(target, "release/omni-fixture" + native.suffix), node: process.execPath, ...staged };
    const paths = inputs(root, binaries, artifactProof);
    receipt.identityBefore = identities(paths);
    receipt.artifact = JSON.parse(readFileSync(artifactProof, "utf8"));
    if (binaries.packedProof) receipt.packedArtifact = JSON.parse(readFileSync(binaries.packedProof, "utf8"));
    verifyArtifact(receipt.artifact, receipt.source, receipt.identityBefore, native.id, receipt.packedArtifact);
    const plans = { agent: JSON.parse(readFileSync(join(root, "qa/workloads/agent.json"), "utf8")),
      shells: JSON.parse(readFileSync(join(root, "qa/workloads/shells.json"), "utf8")).shells };
    mkdirSync(join(root, "qa/.cache"), { recursive: true });
    const cache = mkdtempSync(join(root, "qa/.cache/qualification-"));
    const runnerEnvironment = { HUGR_QA_CACHE: cache, HUGR_QA_SUPERVISOR: binaries.supervisor, HUGR_QA_ADDON: binaries.addon };
    receipt.runnerEnvironment = runnerEnvironment;
    const env = { ...process.env, ...runnerEnvironment };
    for (const name of ["full", "negative"]) {
      const phase = runPhase(name, root, out, binaries.qa, env, receipt.source, plans, native.host);
      receipt.phases.push(phase);
      phase.identityAfter = identities(paths);
      phase.sourceAfter = source(root);
      assert.deepEqual(phase.identityAfter, receipt.identityBefore, "QA source or measured binary changed during " + name);
      assert.deepEqual(phase.sourceAfter, receipt.source, "source identity changed during " + name);
      assert(!phase.executionError && phase.signal === null && [0, 1].includes(phase.status), "QA setup, crash or external timeout prevented qualification; later phases are not run");
      phase.workloads = workloadPins(root, cache);
      if (name === "negative") assert.deepEqual(phase.workloads, receipt.phases[0].workloads, "workload pins changed between full and negative control");
    }
    receipt.status = receipt.phases.length === 2 && receipt.phases.every((phase) => phase.pass) ? "pass" : "fail";
  } catch (error) {
    receipt.error = error.message;
  } finally {
    if (windows) receipt.k8 = receipt.status === "pass" ? "PENDING_SEPARATE_K4" : "NOT_QUALIFIED_QA_FAILED";
    receipt.finished = new Date().toISOString();
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
    console.log("FABRIC_FULL_QA_RECEIPT=" + JSON.stringify(receipt));
    process.exitCode = receipt.status === "pass" ? 0 : 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
