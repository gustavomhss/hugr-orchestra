// A single control per hosted VM. Preparation and interval evaluation live on other hosts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import { resolve } from "node:path";
import { agentRuns, sources } from "../k4-agent.mjs";

const env = process.env;
const { HUGR_PROOF_ID: target, LANGUAGE_ID: language, MODE_ID: mode, GITHUB_SHA: head,
  GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, K4_KIND: kind } = env;
const [stage] = process.argv.slice(2);
const cell = [target, language, mode].join("-");
const native = kind === "control";
const bin = target.startsWith("win32-") ? "omni-qa.exe" : "omni-qa";
const folder = native ? "qa/out/control" : "qa/out/volume";
const digest = data => createHash("sha256").update(data).digest("hex");
const hash = path => digest(readFileSync(path));
const text = path => readFileSync(path, "utf8");
const json = path => JSON.parse(text(path));
const save = (path, object) => writeFileSync(path, JSON.stringify(object, null, 2) + "\n", {flag:"wx"});
const list = [...sources, "scripts/k4-v4/lane.mjs"];
if (!native) list.push("scripts/k4-v4/fixture.mjs", "scripts/k4-v4/volume.mjs");
const origin = {kind, cell, target, language, mode, head, run, attempt};
assert.equal(env.GITHUB_REPOSITORY, "gustavomhss/hugr-orchestra");
assert.equal(env.HOST_KIND, "github-hosted");
assert.equal(attempt, "1");
assert.equal(process.version, "v22.23.5");
assert.equal(execFileSync("git", ["rev-parse", "HEAD"], {encoding:"utf8"}).trim(), head);
assert(["rust", "node"].includes(language) && ["series", "parallel"].includes(mode));
assert(native || (kind === "volume" && cell === "darwin-x64-rust-series"));
const sourcesLF = Object.fromEntries(list.map(file => [file, digest(text(file).replaceAll("\r\n", "\n"))]));

async function plan() {
  const {capacity} = await import("./capacity.mjs");
  const report = capacity();
  assert(report.allFit);
  const entry = report.cells.find(c => c.cell === cell);
  assert(entry?.fits);
  const binary = hash("target/release/" + bin);
  assert.equal(text("target/release/head").trim(), head);
  // GNU sha256sum also uses * for binary mode on Windows.
  const sum = text("target/release/SHA256SUMS").trim();
  assert([binary + "  " + bin, binary + " *" + bin].includes(sum));
  const manifest = { origin, sourcesLF, binary, samples: entry.pairs, design: report.design,
    protocol: hash("docs/k4-v4.md"), node: "v22.23.5" };
  mkdirSync("plan");
  save("plan/capacity.json", report);
  save("plan/manifest.json", manifest);
  appendFileSync(env.GITHUB_OUTPUT, "manifest=" + hash("plan/manifest.json") + "\n");
  console.log({origin, entry});
}

function verify() {
  assert.equal(hash("plan/manifest.json"), env.MANIFEST_HASH);
  const manifest = json("plan/manifest.json");
  assert.deepEqual(manifest.origin, origin);
  assert.deepEqual(manifest.sourcesLF, sourcesLF);
  return manifest;
}

async function collect() {
  const {binary, samples} = verify();
  const rust = resolve("target/release", bin);
  assert.equal(hash(rust), binary);
  const id = process.platform + "-" + process.arch + ({linux:"-gnu",darwin:"",win32:"-msvc"}[process.platform]);
  assert.equal(id, target);
  const tracked = execFileSync("git", ["ls-files", "-t", "--full-name", ":/"], {encoding:"utf8",maxBuffer:16*1024**2});
  assert.deepEqual(tracked.split("\n").filter(l => l.startsWith("H ")).sort(), list.map(p=>"H native/omni/"+p).sort());
  const cpu = [...new Set(cpus().map(c => c.model))];
  assert(cpu.length && cpu.every(Boolean));
  const host = {cpu, kernel:release(), image:env.ImageOS, version:env.ImageVersion, node:hash(process.execPath)};
  if (target === "darwin-x64") {
    const read = key => execFileSync("/usr/sbin/sysctl", ["-in", key], {encoding:"utf8"}).trim();
    assert.equal(host.node,"25cc84c694014b6c97991915ce3916c331344d7f8f15f73544ae59c05b0778db");
    assert.equal(read("hw.machine"), "x86_64");
    assert(/^Intel/i.test(read("machdep.cpu.brand_string")));
    for (const key of ["sysctl.proc_translated","hw.optional.arm64"]) assert(["","0"].includes(read(key)));
  }
  if (native) {
    mkdirSync(folder, {recursive:true});
    const runs = await agentRuns("control", {rust, node:process.execPath}, env, folder, [language], [mode], samples);
    assert.equal(runs.length, 1);
  } else {
    assert.equal(samples, 48000);
    execFileSync(process.execPath, ["scripts/k4-v4/volume.mjs"], {stdio:"inherit"});
  }
  const result = hash(folder + "/control-" + language + "-" + mode + ".result.json");
  save(folder + "/identity.json", {origin, host, result, manifest:env.MANIFEST_HASH});
  appendFileSync(env.GITHUB_OUTPUT, "identity=" + hash(folder + "/identity.json") + "\n");
}

async function audit() {
  const {samples, binary, design, protocol} = verify();
  const {capacity} = await import("./capacity.mjs");
  const report = capacity();
  assert.deepEqual(json("plan/capacity.json"), report);
  assert.equal(report.design, design);
  assert.equal(hash("docs/k4-v4.md"), protocol);
  assert.equal(report.cells.find(c => c.cell === cell).pairs, samples);
  assert.equal(hash(folder + "/identity.json"), env.IDENTITY_HASH);
  const identity = json(folder + "/identity.json");
  assert.deepEqual(identity.origin, origin);
  assert.equal(identity.manifest, env.MANIFEST_HASH);
  assert.equal(hash(folder + "/control-" + language + "-" + mode + ".result.json"), identity.result);
  const {replay} = await import("./replay.mjs");
  const result = replay(folder, language, mode, "control", samples);
  if (native) {
    assert.equal(result.run.synthetic, undefined);
    assert.equal(result.run.binaryHash, language === "rust" ? binary : identity.host.node);
  } else {
    assert.equal(result.run.synthetic, true);
    const volume = json(folder + "/volume.json");
    assert.equal(volume.hash, identity.result);
    assert.equal(volume.records, 96063);
    save("plan/volume.json", volume);
  }
  const config = json(folder + "/control-" + language + "-" + mode + ".json");
  const parity = digest(JSON.stringify(config.expected));
  save("plan/audit.json", {identity, parity, eligibleForCalibration:native && result.pass, result});
  console.log({kind, cell, samples, status:result.status, negative:result.negative.pass});
  assert(result.pass, "K4 control or negative did not pass");
}

if (stage === "prepare") await plan();
else if (stage === "collect") await collect();
else if (stage === "audit") await audit();
else throw new Error("unknown K4 step");
