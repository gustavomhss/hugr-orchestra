// One native A or B collection per VM. Only the independent audit evaluates intervals.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import { join, resolve } from "node:path";
import { agentRuns, sources } from "../k4-agent.mjs";
import { admit } from "./admission.mjs";

const env = process.env;
const { HUGR_PROOF_ID: target, LANGUAGE_ID: language, MODE_ID: mode, K4_REPLICA: replica,
  GITHUB_SHA: head, HUGR_PROOF_HEAD: candidate, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt } = env;
const origin = { target, replica, language, mode, head, candidate, run, attempt };
const root = resolve("native/omni");
// The agent process changes its working directory to native/omni, so use absolute paths.
const folder = resolve("wire");
const prefix = join(folder, ["margin", language, mode].join("-"));
const idPath = join(folder, "identity.json");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const hash = path => sha(readFileSync(path));
const json = path => JSON.parse(readFileSync(path, "utf8"));
const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
const lock = join(root, "docs/evidence/releases/0.1.0/scoped-release-lock.json");
const exe = target?.startsWith("win32-") ? ".exe" : "";
const paths = { node: process.execPath, qa: join(root, "target/release/omni-qa" + exe),
  addon: resolve("bin/hugr-omni.node"), supervisor: resolve("bin/hugr-omni-supervisor" + exe) };
const binaries = () => Object.fromEntries(Object.entries(paths).map(([k, p]) => [k, hash(p)]));
const textHash = path => sha(readFileSync(path, "utf8").replaceAll("\r\n", "\n"));

function context() {
  assert.equal(env.GITHUB_ACTIONS, "true");
  assert.equal(env.GITHUB_REPOSITORY, "gustavomhss/hugr-orchestra");
  assert.equal(attempt, "1");
  assert.match(run, /^[1-9]\d*$/);
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.equal(candidate, "02fc3df5f3203a32ce2f207ee336da068722d997");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), head);
  assert(["darwin-arm64", "darwin-x64", "linux-x64-gnu", "win32-x64-msvc", "win32-arm64-msvc"].includes(target));
  assert(["A", "B"].includes(replica) && ["node", "rust"].includes(language) && ["series", "parallel"].includes(mode));
  assert.equal(process.version, "v22.23.5");
  const files = [...sources, "scripts/k4-v4/admission.mjs", "scripts/k4-v4/tech-margin.mjs",
    "scripts/k4-v4/replay.mjs", "scripts/k4-v4/precision.mjs"];
  return Object.fromEntries(files.map(p => [p, textHash(join(root, p))]));
}

function nativeHost(node) {
  const hosted = env.HOST_KIND ?? env.RUNNER_ENVIRONMENT;
  assert.equal(hosted, "github-hosted");
  const { platform, arch } = process;
  assert.deepEqual([platform, arch], target.split("-").slice(0, 2));
  const processors = cpus();
  const cpu = [...new Set(processors.map(c => c.model.trim()))];
  assert(cpu.length && cpu.every(Boolean) && processors.length >= 2);
  const host = { hosted, platform, arch, cpu, threads: processors.length, kernel: release(),
    image: env.ImageOS, version: env.ImageVersion, node, nodeVersion: process.version };
  assert(host.image && host.version);
  if (target === "darwin-x64") {
    const read = key => execFileSync("/usr/sbin/sysctl", ["-in", key], { encoding: "utf8" }).trim();
    assert.equal(read("hw.machine"), "x86_64");
    assert(/^Intel/i.test(read("machdep.cpu.brand_string")));
    for (const key of ["sysctl.proc_translated", "hw.optional.arm64"]) assert(["", "0"].includes(read(key)));
  }
  return host;
}

function lockedFiles() {
  const name = (target === "win32-x64-msvc" ? "@gmhs/" : "") + "hugr-omni-" + target;
  assert.equal(textHash(lock), "38de83d447d52c5dd93d2a886ecc893ed9af4eea4e757d9b4c6bf0a568d82c75");
  const { packages } = json(lock);
  const main = packages.find(p => p.name === "hugr-omni");
  const native = packages.find(p => p.name === name);
  const files = Object.fromEntries(native.files.map(f => [f.path, f.sha256]));
  for (const file of ["index.js", "npm-names.cjs"]) {
    files["bindings/node/" + file] = main.files.find(f => f.path === file).sha256;
  }
  return { name, tarball: native.sha256, files };
}

function checkInstalled() {
  const { files } = lockedFiles();
  for (const [file, expected] of Object.entries(files)) {
    const path = join(file.startsWith("bindings/") ? root : "bin", file);
    assert(lstatSync(path).isFile());
    assert.equal(hash(path), expected, "release lock mismatch " + file);
  }
}

function admissionFor(identity) {
  const { samples, bindings } = identity.admission;
  assert(Number.isSafeInteger(samples) && samples > 0);
  for (const key of ["node", "qa", "addon", "supervisor"]) {
    assert.match(bindings[key], /^[0-9a-f]{64}$/);
    assert.equal(identity.binaries[key], bindings[key], "calibration mismatch " + key);
  }
  const { name, tarball, files } = lockedFiles();
  const input = identity.inputs;
  assert.deepEqual([input.target, input.name, input.tarball, input.gitSha256], [target, name, tarball, bindings.git]);
  assert.equal(identity.binaries.addon, files["hugr-omni.node"]);
  assert.equal(identity.binaries.supervisor, files["hugr-omni-supervisor" + exe]);
  assert.equal(identity.host.node, bindings.node);
  return samples;
}

function checkRun(identity, item) {
  const { bindings, samples } = identity.admission;
  assert.deepEqual([item.synthetic, item.phase, item.language, item.mode, item.samples, item.status, item.error],
    [undefined, "margin", language, mode, samples, 0, undefined]);
  assert.equal(item.binaryHash, language === "rust" ? bindings.qa : bindings.node);
  assert.equal(item.gitHash, bindings.git);
  assert.equal(sha(JSON.stringify(item.commits)), bindings.commits);
  assert.equal(hash(prefix + ".json"), item.configHash);
  const parity = sha(JSON.stringify(json(prefix + ".json").expected));
  assert.equal(parity, bindings.reference, "QA-E outputs differ from calibration");
  return parity;
}

async function collect() {
  mkdirSync(folder);
  const identity = { ...origin };
  try {
    identity.sources = context();
    identity.binaries = binaries();
    identity.host = nativeHost(identity.binaries.node);
    identity.inputs = json("inputs.json");
    identity.admission = admit(target, identity.binaries);
    const samples = admissionFor(identity);
    checkInstalled();
    assert.equal(hash(identity.inputs.gitPath), identity.admission.bindings.git);
    const childEnv = { ...env, HUGR_OMNI_ADDON: paths.addon, HUGR_OMNI_SUPERVISOR: paths.supervisor };
    const runs = await agentRuns("margin", { rust: paths.qa, node: paths.node }, childEnv,
      folder, [language], [mode], samples);
    assert.equal(runs.length, 1);
    identity.result = hash(prefix + ".result.json");
    assert.deepEqual(json(prefix + ".result.json"), runs[0]);
    assert.deepEqual(binaries(), identity.binaries);
    assert.deepEqual(context(), identity.sources);
    checkInstalled();
    identity.parity = checkRun(identity, runs[0]);
    // A complete but nonpassing point result must still reach the independent replay.
  } catch (error) {
    identity.error = error.message;
    throw error;
  } finally {
    save(idPath, identity);
    appendFileSync(env.GITHUB_OUTPUT, "identity=" + hash(idPath) + "\n");
  }
}

async function audit() {
  const report = {};
  try {
    const sources = context();
    assert(lstatSync(idPath).isFile());
    assert.equal(hash(idPath), env.IDENTITY_HASH);
    const identity = report.identity = json(idPath);
    for (const [key, expected] of Object.entries(origin)) assert.equal(identity[key], expected, key);
    assert.equal(identity.error, undefined);
    assert.deepEqual(identity.sources, sources);
    assert.deepEqual(identity.admission, admit(target, identity.binaries));
    const samples = admissionFor(identity);
    const { host } = identity;
    assert.deepEqual([host.platform, host.arch], target.split("-").slice(0, 2));
    assert(host.hosted === "github-hosted" && host.image && host.version && host.nodeVersion === "v22.23.5");
    assert.equal(hash(prefix + ".result.json"), identity.result);
    const { replay } = await import("./replay.mjs");
    const result = report.result = replay(folder, language, mode, "margin", samples);
    assert.equal(identity.parity, checkRun(identity, result.run));
    assert.equal(result.run.before.usage.length, host.threads);
    assert.equal(result.metrics.length, 22);
    assert.equal(result.pass, result.run.pass && result.metrics.every(m => m.status === "pass" && m.high < 0));
    console.log({ target, replica, language, mode, samples, status: result.status });
  } catch (error) {
    report.error = error.message;
    throw error;
  } finally {
    save("audit.json", report);
  }
  assert(report.result.pass, "strict positive margin was not demonstrated");
}

assert.equal(process.argv.length, 3);
if (process.argv[2] === "collect") await collect();
else if (process.argv[2] === "audit") await audit();
else throw new Error("expected collect or audit");
