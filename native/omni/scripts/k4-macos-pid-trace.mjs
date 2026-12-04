// One nonqualifying 48-pair launch trace per host language. The original K4 is untouched.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadavg, release } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { artifactTarget, stagedArtifact, verifyArtifact } from "./k4-ci.mjs";
import { checked, identities, source } from "./qa-ci/identity.mjs";

const base = "d2ba7be2a7022038f112aa99ae3d1a701f1a7c5e";
const count = 48;
const root = fileURLToPath(new URL("../", import.meta.url));
const script = fileURLToPath(import.meta.url);
const json = (path) => JSON.parse(readFileSync(path, "utf8"));

async function nodeWorker(fixture) {
  const omni = createRequire(import.meta.url)("../bindings/node/index.js");
  async function once(arm) {
    const start = process.hrtime.bigint();
    const child = arm === "omni" ? omni.spawn(fixture, ["exit=0"]) : spawn(fixture, ["exit=0"], { stdio: ["ignore", "pipe", "pipe"] });
    const nanos = Number(process.hrtime.bigint() - start);
    const status = arm === "omni" ? await child.wait() : await new Promise((ok, fail) => {
      child.once("error", fail);
      child.once("exit", (code, signal) => ok({ exitCode: code, success: code === 0 && signal === null }));
    });
    assert(status.success && status.exitCode === 0, `fixture did not exit successfully (${arm})`);
    return { nanos, pid: child.pid };
  }
  const samples = [];
  for (let i = 0; i < count; i++) {
    const first = await once(i % 2 ? "std" : "omni");
    const second = await once(i % 2 ? "omni" : "std");
    const [native, standard] = i % 2 ? [second, first] : [first, second];
    samples.push({ omniNs: native.nanos, stdNs: standard.nanos, pid: native.pid });
  }
  await once("omni"); // Flush the caller trace after the captured pairs.
  console.log("MAC_PID_PHASE=" + JSON.stringify({ pid: process.pid, samples }));
}

function trace(path) {
  const [header, ...lines] = readFileSync(path, "utf8").trimEnd().split("\n");
  assert.equal(header, "pid\tphase\tnanos\trequest\tvalue");
  return lines.map((line) => {
    const [, phase, nanos, request, value] = line.split("\t");
    return { phase, nanos: Number(nanos), request: Number(request), value: Number(value) };
  });
}

async function supervisorTrace(out) {
  const start = Date.now();
  while (Date.now() - start < 15_000) {
    const files = readdirSync(out).filter((file) => /^supervisor-\d+\.tsv$/.test(file));
    assert(files.length <= 1, "multiple supervisors served one trace");
    if (files.length && readFileSync(join(out, files[0]), "utf8").split("sup_reply_enqueue").length > count) {
      return trace(join(out, files[0]));
    }
    await delay(100);
  }
  throw new Error("supervisor did not retain the complete phase trace");
}

function breakdown(host, sup, samples, binding) {
  const markers = (rows, phase) => rows.filter((row) => row.phase === phase);
  const requests = markers(host, "host_frame_begin");
  const ready = markers(host, "host_ready");
  const returned = markers(host, "host_reply");
  assert.equal(samples.length, count);
  assert.equal(requests.length, count);
  assert.equal(ready.length, count);
  return samples.map((sample, i) => {
    const request = requests[i].request;
    const pid = ready[i].value;
    assert.equal(sample.pid ?? pid, pid);
    assert.equal(returned[i].value, pid);
    const hostTime = (phase) => markers(host, phase)[i].nanos;
    const byRequest = (rows, phase, expectedPid) => {
      const [item] = rows.filter((row) => row.phase === phase && row.request === request);
      assert(item && (expectedPid === undefined || item.value === expectedPid), `${phase} mismatch on request ${request}`);
      return item.nanos;
    };
    const received = byRequest(sup, "sup_spawn_request");
    const validated = byRequest(sup, "sup_prepared");
    const enqueued = byRequest(sup, "sup_reply_enqueue", pid);
    const accepted = byRequest(host, "host_accept", pid);
    const posixBegin = sup.find((row) => row.phase === "sup_posix_spawn_begin" && row.nanos >= validated);
    const posixEnd = sup.find((row) => row.phase === "sup_posix_spawn_end" && row.nanos >= posixBegin?.nanos && row.value === pid);
    const flush = sup.find((row) => row.phase === "sup_flush_begin" && row.nanos >= enqueued && row.value);
    assert(posixEnd?.nanos <= enqueued && flush?.nanos <= accepted, `incomplete native span for ${pid}`);
    const core = ready[i].nanos - hostTime("host_begin");
    return { request, pid, ...sample, core, pairedOverhead: sample.omniNs - sample.stdNs,
      clientPrepare: hostTime("host_prepared") - hostTime("host_begin"),
      clientFrame: hostTime("host_send_begin") - hostTime("host_prepared"),
      ipcToSupervisor: received - hostTime("host_send_begin"),
      supervisorValidation: validated - received, supervisorActions: posixBegin.nanos - validated,
      posixSpawn: posixEnd.nanos - posixBegin.nanos, supervisorAfterSpawn: enqueued - posixEnd.nanos,
      supervisorReplyQueue: flush.nanos - enqueued, ipcToHost: accepted - flush.nanos,
      unblockCaller: returned[i].nanos - accepted, readerStartup: hostTime("host_readers_started") - returned[i].nanos,
      clientFinalize: ready[i].nanos - hostTime("host_readers_started"),
      outsideCore: sample.omniNs - core, ...(binding && { jsEnv: binding[i].envNs, nativeBindingOutsideCore: binding[i].nativeNs - core }) };
  });
}

function medians(rows) {
  // Keep the first eight paired rows in the evidence for startup analysis.
  const steady = rows.slice(8);
  return Object.fromEntries(Object.keys(steady[0]).filter((key) => key !== "request" && key !== "pid").map((key) => {
    const sorted = steady.map((r) => r[key]).sort((a, b) => a - b);
    return [key, (sorted[19] + sorted[20]) / 2000];
  }));
}

async function runGroup(lang, command, args, env, out) {
  mkdirSync(out);
  const beforeLoad = loadavg();
  const result = spawnSync(command, args, { cwd: root, env: { ...env, HUGR_OMNI_MAC_PID_TRACE: out },
    encoding: "utf8", input: "", timeout: 120_000, maxBuffer: 1024 * 1024 });
  const afterLoad = loadavg();
  writeFileSync(join(out, "runner.stdout"), result.stdout ?? "");
  writeFileSync(join(out, "runner.stderr"), result.stderr ?? "");
  assert(!result.error && result.status === 0 && result.signal === null, `${lang}: ${result.error ?? result.stderr}`);
  const data = result.stdout.split("\n").filter((line) => line.startsWith("MAC_PID_PHASE="));
  assert.equal(data.length, 1);
  const { pid, samples } = JSON.parse(data[0].slice("MAC_PID_PHASE=".length));
  const host = trace(join(out, `host-${pid}.tsv`));
  const sup = await supervisorTrace(out);
  const binding = lang === "node" ? json(join(out, `binding-${pid}.json`)) : undefined;
  const spans = breakdown(host, sup, samples, binding);
  writeFileSync(join(out, "pairs.json"), JSON.stringify(spans, null, 2) + "\n");
  return { lang, pairs: spans.length, firstEightRetained: true, beforeLoad, afterLoad, medianUs: medians(spans) };
}

async function parent(fixtureArg, qaArg, outArg) {
  assert(fixtureArg && qaArg && outArg, "expected fixture, QA host and fresh output directory");
  const fixture = resolve(fixtureArg);
  const qa = resolve(qaArg);
  const out = resolve(outArg);
  assert(!existsSync(out), "trace directory must be fresh");
  mkdirSync(out, { recursive: true });
  const receipt = { qualifying: false, base, git: source(root), target: process.arch, node: process.version, kernel: release(), groups: [] };
  try {
    checked("git", ["merge-base", "--is-ancestor", base, receipt.git.head], root);
    const native = artifactTarget(process.env.HUGR_PROOF_ID ?? `darwin-${process.arch}`);
    const { artifactProof, packedProof, ...staged } = stagedArtifact(root, native);
    const paths = { ...staged, artifactProof, node: process.execPath, fixture, qa, ...(packedProof ? { packedProof } : {}) };
    receipt.inputs = identities(paths);
    verifyArtifact(json(artifactProof), receipt.git, receipt.inputs, native.id, packedProof && json(packedProof));
    const env = { ...process.env, HUGR_OMNI_ADDON: staged.addon, HUGR_OMNI_SUPERVISOR: staged.supervisor,
      HUGR_QA_ROOT: root, HUGR_QA_FIXTURE: fixture, HUGR_QA_CACHE: join(out, "cache"), HUGR_QA_MODE: "full",
      HUGR_QA_RUN: `mac-pid-control-${process.pid}`, HUGR_QA_INJECT_ORPHAN: "0", HUGR_QA_TASK_ENV: "{}" };
    const launches = [["rust", qa, ["runner", "mac-pid-phase", "omni"]], ["node", process.execPath, [script, "--worker", fixture]]];
    for (const [lang, command, args] of launches) {
      try { receipt.groups.push(await runGroup(lang, command, args, env, join(out, lang))); }
      catch (error) { receipt.groups.push({ lang, error: error.message }); }
    }
    assert.deepEqual(identities(paths), receipt.inputs, "trace executable identity changed");
    assert.deepEqual(source(root), receipt.git, "trace checkout changed");
    assert(receipt.groups.every(({ pairs }) => pairs === count), "incomplete paired phase observations");
    receipt.outcome = "evidence-collected";
  } catch (error) {
    receipt.outcome = "error";
    receipt.error = error.message;
    process.exitCode = 1;
  } finally {
    const path = join(out, "receipt.json");
    writeFileSync(path, JSON.stringify(receipt, null, 2) + "\n");
    console.log("OMNI_MAC_PID_PHASE=" + JSON.stringify({ path, outcome: receipt.outcome, groups: receipt.groups }));
  }
}

assert.equal(process.platform, "darwin");
assert.equal(process.env.GITHUB_ACTIONS, "true");
const [first, second, third, ...extra] = process.argv.slice(2);
assert(!extra.length);
if (first === "--worker") await nodeWorker(second);
else await parent(first, second, third);
