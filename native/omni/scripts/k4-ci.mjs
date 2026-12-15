#!/usr/bin/env node
// Native release K4: invoke the existing QA measurements, then judge their records. No benchmark lives here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, loadavg, release } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { admit } from "./k4-v3-admission.mjs";
import { agentRuns, sources } from "./k4-agent.mjs";

const SAMPLES = 1000;
const WARM = 30;
const TARGETS = {
  "linux-x64-gnu": { os: "linux", cpu: "x64" },
  "darwin-x64": { os: "darwin", cpu: "x64" },
  "darwin-arm64": { os: "darwin", cpu: "arm64" },
  "win32-x64-msvc": { os: "win32", cpu: "x64" },
  "win32-arm64-msvc": { os: "win32", cpu: "arm64" },
};
const DEFAULT_TARGET = "linux-x64-gnu";
const CRITERION = { ratio: 1.25, additionalUs: 300, operator: "OR", metrics: ["pid_p50_us", "rt_p50_us"] };
const CONPTY_FILES = {
  conpty: "conpty.dll",
  openConsole: "OpenConsole.exe",
  conptyLicense: "LICENSE-Microsoft-ConPTY.txt",
};

/** Reject incomplete, malformed or failed runs before applying the existing QA K4 criterion to both metrics. */
export function judge(records) {
  assert(Array.isArray(records) && records.length === 3, "K4 requires two measurements and one end marker");
  for (const record of records) {
    assert(record && typeof record === "object" && !Array.isArray(record), "a K4 record must be an object");
    for (const key of ["hung", "unobserved"]) {
      assert(record[key] === undefined || record[key] === false, `${key} must be absent or false`);
    }
    for (const key of ["orphans", "incomplete", "lost", "ms"]) {
      assert(record[key] === undefined || record[key] === 0, `${key} must be absent or zero`);
    }
    for (const key of ["fail", "skip"]) assert(!(key in record), `a ${key} record cannot qualify K4`);
  }
  const end = records[2];
  assert.equal(end.kind, "end", "the end marker must be last");
  for (const key of ["workload", "name", "arm"]) {
    assert(end[key] === undefined || end[key] === "", `the end marker cannot contain ${key}`);
  }
  for (const key of ["samples", ...CRITERION.metrics]) assert(!(key in end), `the end marker cannot contain ${key}`);
  const arms = new Map();
  for (const record of records.slice(0, 2)) {
    assert.equal(record.kind, "k4", "only K4 measurements may precede the end marker");
    assert.equal(record.workload, "K4");
    assert.equal(record.name, "spawn-exit");
    assert(["omni", "std"].includes(record.arm), "K4 requires omni and std arms");
    assert(!arms.has(record.arm), `duplicate ${record.arm} arm`);
    assert.equal(record.samples, SAMPLES, "K4 requires 1000 measured samples per arm");
    for (const key of CRITERION.metrics) {
      assert(typeof record[key] === "number" && Number.isFinite(record[key]) && record[key] >= 0, `${key} must be finite and nonnegative`);
    }
    assert(record.rt_p50_us >= record.pid_p50_us, "exit cannot precede the PID measurement");
    arms.set(record.arm, record);
  }
  assert(arms.has("omni") && arms.has("std"), "both K4 arms must be present");
  const metrics = Object.fromEntries(CRITERION.metrics.map((key) => {
    const omni = arms.get("omni")[key];
    const std = arms.get("std")[key];
    // This is the predicate in qa/src/report/kpis.rs: <= 1.25x std OR <= +300 us. Neither target is relaxed.
    const limit = Math.max(CRITERION.ratio * std, std + CRITERION.additionalUs);
    return [key, { omniUs: omni, stdUs: std, limitUs: limit, additionalUs: omni - std, ratio: std > 0 ? omni / std : null, pass: omni <= limit }];
  }));
  return { pass: Object.values(metrics).every((metric) => metric.pass), metrics };
}

export function parseRecords(stdout) {
  assert.equal(typeof stdout, "string", "runner stdout must be text");
  return stdout.split(/\r?\n/).filter((line) => line.trim() !== "").map((line) => JSON.parse(line));
}

/** Require one of the supported targets on its native host. */
export function artifactTarget(id = process.env.HUGR_PROOF_ID ?? DEFAULT_TARGET, os = process.platform, cpu = process.arch) {
  assert(Object.hasOwn(TARGETS, id), "unsupported qualification target: " + id);
  const host = TARGETS[id];
  assert.deepEqual({ os, cpu }, host, "qualification target does not match the executing host");
  const suffix = os === "win32" ? ".exe" : "";
  return { id, host, suffix };
}

export function stagedArtifact(root, target) {
  const directory = join(root, "dist/omni", target.id);
  const packedProof = process.env.HUGR_PROOF_K9_RECEIPT;
  return {
    artifactProof: join(directory, "proof.json"),
    addon: join(directory, "hugr_omni.node"),
    supervisor: join(directory, "hugr-omni-supervisor" + target.suffix),
    service: join(directory, "hugr-omni-service" + target.suffix),
    ...(target.host.os === "win32" ? Object.fromEntries(
      Object.entries(CONPTY_FILES).map(([key, name]) => [key, join(directory, name)]),
    ) : {}),
    ...(packedProof ? { packedProof: resolve(packedProof) } : {}),
  };
}

/** Bind the measured binary bytes to the native build and, when provided, the installed package receipt. */
export function verifyArtifact(proof, source, files, id = DEFAULT_TARGET, packed) {
  assert(Object.hasOwn(TARGETS, id), "unsupported qualification target: " + id);
  const host = TARGETS[id];
  const suffix = host.os === "win32" ? ".exe" : "";
  assert.equal(proof.id, id, "unexpected target in the distribution artifact");
  assert.deepEqual(proof.host, host, "artifact build host does not match this lane");
  assert.deepEqual(proof.source, { headSHA: source.head, treeHash: source.tree, omniTreeHash: source.omniTree }, "artifact source does not match the checked-out source");
  if (packed !== undefined) {
    assert(packed && typeof packed === "object", "invalid installed package receipt");
    assert.equal(packed.id, id, "installed package target does not match the build");
    assert.deepEqual({ os: packed.identity?.os, cpu: packed.identity?.cpu }, host, "installed runtime host does not match the build");
  }
  const required = [["hugr_omni.node", "addon"], ["hugr-omni-supervisor" + suffix, "supervisor"]];
  // Older Linux diagnostic receipts did not identify the service binary.
  if (files.service || packed || id !== DEFAULT_TARGET) required.push(["hugr-omni-service" + suffix, "service"]);
  if (host.os === "win32") {
    const vendor = proof.checks?.vendorConpty;
    assert(vendor?.scope === "windows-distribution" && vendor.cpu === host.cpu, "artifact does not identify the packaged Microsoft ConPTY");
    required.push(...Object.entries(CONPTY_FILES).map(([key, name]) => [name, key]));
    if (packed) {
      assert.deepEqual(packed.source, proof.source, "installed package source does not match the staged build");
      assert.deepEqual(packed.vendorConpty, vendor, "installed ConPTY provenance does not match the staged build");
    }
  }
  for (const [name, key] of required) {
    assert.match(proof.sha256?.[name] ?? "", /^[a-f0-9]{64}$/, `${name} has no valid artifact hash`);
    assert.equal(files[key]?.sha256, proof.sha256[name], `${name} differs from the build-artifacts receipt`);
    if (packed) assert.equal(packed.sha256?.[name], files[key].sha256, `${name} differs from the installed package receipt`);
  }
}

const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

function checked(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 10_000, maxBuffer: 1024 * 1024 });
  assert(!result.error && result.status === 0, `${command} ${args.join(" ")}: ${result.error?.message ?? result.stderr ?? result.signal}`);
  return result.stdout.trim();
}

function source(root) {
  const git = (...args) => checked("git", args, root);
  const prefix = git("rev-parse", "--show-prefix").replace(/\/$/, "");
  const dirty = git("status", "--porcelain", "--untracked-files=no", "--", ".");
  assert.equal(dirty, "", "K4 qualification requires an unchanged tracked Omni source tree");
  const head = git("rev-parse", "HEAD");
  if (process.env.HUGR_PROOF_HEAD) assert.equal(head, process.env.HUGR_PROOF_HEAD, "the requested source must be checked out");
  return { head, tree: git("rev-parse", "HEAD^{tree}"), omniTree: git("rev-parse", prefix ? `HEAD:${prefix}` : "HEAD^{tree}"), prefix };
}

function snapshot() {
  const snapshot = { time: new Date().toISOString(), loadAverage: loadavg() };
  if (process.platform === "linux") {
    snapshot.procLoadAverage = readFileSync("/proc/loadavg", "utf8").trim();
    snapshot.procCpu = readFileSync("/proc/stat", "utf8").split("\n")[0];
  }
  return snapshot;
}

function identity(paths) {
  return Object.fromEntries(Object.entries(paths).map(([name, path]) => {
    const real = realpathSync(path);
    const stat = statSync(real);
    assert(stat.isFile(), `${name} must be a regular file`);
    return [name, { path: real, bytes: stat.size, sha256: hash(real) }];
  }));
}

function measure(name, command, args, root, env, out, boundMs) {
  const before = snapshot();
  const started = performance.now();
  // Synchronous and sequential: this wrapper never overlaps a runner with another benchmark, build or check.
  const result = spawnSync(command, args, { cwd: root, env, encoding: "utf8", timeout: boundMs,
    killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const after = snapshot();
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  writeFileSync(join(out, `${name}.stdout.jsonl`), stdout);
  writeFileSync(join(out, `${name}.stderr.log`), stderr);
  const run = { name, command, args, elapsedMs: performance.now() - started, before, after,
    status: result.status, signal: result.signal, stdoutFile: `${name}.stdout.jsonl`, stderrFile: `${name}.stderr.log` };
  try {
    assert(!result.error, result.error?.message);
    assert.equal(result.status, 0, `${name} runner failed: ${stderr.trim()} ${result.signal ?? ""}`);
    run.records = parseRecords(stdout);
    run.result = judge(run.records);
  } catch (error) {
    run.error = error.message;
  }
  return run;
}

/** An invalid diagnostic blocks the run. A valid trivial-child timing is informational only. */
export function verdict(phase, runs, agents) {
  assert(["margin", "official"].includes(phase));
  assert.deepEqual(runs.map((run) => run.name), ["rust", "node"]);
  assert.deepEqual(agents.map((run) => [run.phase, run.language, run.mode]),
    ["rust", "node"].flatMap((lang) => ["series", "parallel"].map((mode) => [phase, lang, mode])));
  if (runs.some((run) => run.error || typeof run.result?.pass !== "boolean") ||
      agents.some((run) => run.error || !Array.isArray(run.result?.metrics) || run.result.metrics.length !== 22)) return "error";
  const pass = agents.every((run) => run.pass === true && run.result.pass === true &&
    run.result.metrics.every((metric) => metric.pass === true && Number.isFinite(metric.marginNs) &&
      (phase === "official" ? metric.marginNs >= 0 : metric.marginNs > 0)));
  return pass ? "pass" : "fail";
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, "true", "K4 qualification runs only on GitHub Actions");
  const native = artifactTarget();
  // The existing full QA cap applies the Windows factor of three.
  const boundMs = native.host.os === "win32" ? 540_000 : 180_000;
  assert(Number(process.versions.node.split(".")[0]) >= 22, "the QA TS runner requires Node 22+");
  assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1", "no retries");
  const phase = process.argv[2] === "--margin" ? "margin" : "official";
  assert.equal(process.argv.length, phase === "margin" ? 3 : 2, "usage: node scripts/k4-ci.mjs [--margin]");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const target = resolve(root, process.env.CARGO_TARGET_DIR ?? "target");
  const out = resolve(root, process.env.HUGR_K4_OUT ?? (phase === "margin" ? "qa/out/k4-margin" : "qa/out/k4-ci"));
  assert(!existsSync(join(out, "receipt.json")), "refusing to replace K4 evidence");
  mkdirSync(out, { recursive: true });
  const receipt = { schema: "hugr-omni-k4-ci-v2", phase, status: "error", started: new Date().toISOString(),
    scope: native.id + " agent batches with staged npm supervisor/addon",
    target: native.id, criterion: { ranks: [500, 950], width: 10, totalAdditionalNs: 3_000_000,
      pidRatio: 1.25, pidAdditionalNs: 300_000, operator: "OR", protocol: "docs/k4-agent.md" },
    diagnostic: { criterion: CRITERION, qualifyingTimings: false },
    hosts: { rust: "QA executable with the core statically linked; staged npm supervisor",
      node: "staged npm addon/supervisor via the checkout JS binding; clean installation qualified separately" },
    samplesPerArm: SAMPLES, warmupPerArm: WARM, runnerBoundMs: boundMs,
    scheduling: { sequential: true, retries: 0, quietness: "Before each agent invocation, record CPU availability until setup settles. No sampling or exclusions during measurement." },
    github: { repository: process.env.GITHUB_REPOSITORY, runId: process.env.GITHUB_RUN_ID,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT, job: process.env.GITHUB_JOB, sha: process.env.GITHUB_SHA }, runs: [] };
  try {
    receipt.source = source(root);
    receipt.host = { platform: process.platform, arch: process.arch, kernel: release(), availableCpus: availableParallelism(),
      cpus: cpus().map(({ model, speed }) => ({ model, speedMHz: speed })),
      node: process.version, napi: process.versions.napi, rustc: checked("rustc", ["-vV"], root) };
    const binaries = { qa: join(target, "release/omni-qa" + native.suffix),
      fixture: join(target, "release/omni-fixture" + native.suffix), node: process.execPath, ...stagedArtifact(root, native) };
    const measuredSources = [...sources, "scripts/k4-ci.mjs", "qa/Cargo.toml", "qa/Cargo.lock", "qa/src/rust/perf.rs", "qa/src/setup.rs",
      "qa/src/record.rs", "qa/src/report/kpis.rs", "qa/node/perf.mjs", "qa/node/qa.mjs", "qa/node/runner.mjs", "bindings/node/index.js"];
    const paths = { ...binaries, ...Object.fromEntries(measuredSources.map((path) => [path, join(root, path)])) };
    receipt.identityBefore = identity(paths);
    const current = Object.fromEntries(["node", "qa", "addon", "supervisor"].map((name) =>
      [name, receipt.identityBefore[name].sha256]));
    receipt.admission = admit(process.env.HUGR_K4_TECH_EVIDENCE, process.env.HUGR_K4_LEAN_EVIDENCE,
      receipt.source.head, phase, { target: native.id, ...current });
    receipt.artifact = JSON.parse(readFileSync(binaries.artifactProof, "utf8"));
    if (binaries.packedProof) receipt.packedArtifact = JSON.parse(readFileSync(binaries.packedProof, "utf8"));
    verifyArtifact(receipt.artifact, receipt.source, receipt.identityBefore, native.id, receipt.packedArtifact);
    const cache = join(out, "cache");
    mkdirSync(cache, { recursive: true });
    const runnerEnvironment = { HUGR_OMNI_SUPERVISOR: binaries.supervisor, HUGR_OMNI_ADDON: binaries.addon,
      HUGR_QA_ROOT: root, HUGR_QA_FIXTURE: binaries.fixture, HUGR_QA_CACHE: cache, HUGR_QA_MODE: "full",
      HUGR_QA_RUN: `k4-${randomBytes(16).toString("hex")}`, HUGR_QA_INJECT_ORPHAN: "0", HUGR_QA_TASK_ENV: "{}",
      HUGR_QA_SIZES: JSON.stringify({ samples: SAMPLES, k4Warm: WARM }), HUGR_QA_BOUND_MS: String(boundMs) };
    const env = { ...process.env, ...runnerEnvironment };
    receipt.runnerEnvironment = runnerEnvironment;
    receipt.runs.push(measure("rust", binaries.qa, ["runner", "K4", "omni"], root, env, out, boundMs));
    receipt.runs.push(measure("node", binaries.node, [join(root, "qa/node/qa.mjs"), "K4", "omni"], root, env, out, boundMs));
    receipt.agentRuns = await agentRuns(phase, { rust: binaries.qa, node: binaries.node }, env, out, ["rust", "node"], ["series", "parallel"]);
    receipt.identityAfter = identity(paths);
    assert.deepEqual(receipt.identityAfter, receipt.identityBefore, "a measured binary or source changed during K4");
    assert.deepEqual(source(root), receipt.source, "the source identity changed during K4");
    receipt.status = verdict(phase, receipt.runs, receipt.agentRuns);
  } catch (error) {
    receipt.error = error.message;
  } finally {
    receipt.finished = new Date().toISOString();
    writeFileSync(join(out, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
    console.log("OMNI_K4_RECEIPT=" + JSON.stringify(receipt));
    process.exitCode = receipt.status === "pass" ? 0 : 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
