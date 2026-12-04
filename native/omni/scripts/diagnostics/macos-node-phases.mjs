// Scratch diagnostic on GitHub macOS ARM64, with the unchanged K4 fixture and public spawn calls.
import assert from "node:assert/strict";
import { ChildProcess, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadavg, release } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const BASE = "1abd2024c9d27f1060c5c887996e29eaf668f8e7";
const WARMUP = 30;
const PAIRS = 48;
const COUNT = WARMUP + PAIRS; // Must match the native scratch tape's completion count.
const now = () => Number(process.hrtime.bigint());
const ownScript = fileURLToPath(import.meta.url);
const scratchRoot = fileURLToPath(new URL("../../", import.meta.url));
const traceKey = Symbol.for("hugr.omni.scratch.spawn-phase");

function calibrate(native) {
  const brackets = [];
  for (let i = 0; i < 64; i++) {
    const left = now();
    const nativeTime = native.macSpawnTraceClock();
    const right = now();
    assert([left, nativeTime, right].every(Number.isSafeInteger), "clock readings require exact nanoseconds");
    brackets.push({ lower: nativeTime - right, upper: nativeTime - left, width: right - left });
  }
  brackets.sort((a, b) => a.width - b.width);
  return brackets[0];
}

function interceptStdlib(readMarkers) {
  // Use the actual ProcessWrap instance that Node creates during the first warmup.
  // ProcessWrap::Spawn includes the native option conversion and uv_spawn together.
  const call = ChildProcess.prototype.spawn;
  let installed = false;
  ChildProcess.prototype.spawn = function tracedSpawn(options) {
    if (!installed) {
      const prototype = Object.getPrototypeOf(this._handle);
      const original = prototype.spawn;
      assert.equal(typeof original, "function");
      prototype.spawn = function tracedProcessWrap(nativeOptions) {
        const marks = readMarkers();
        marks.processWrapBegin = now();
        const result = Reflect.apply(original, this, [nativeOptions]);
        marks.processWrapEnd = now();
        return result;
      };
      installed = true;
    }
    readMarkers().childProcessBegin = now();
    return Reflect.apply(call, this, [options]);
  };
}

async function observe(child, arm, result) {
  let timer;
  try {
    const timeout = new Promise((_, fail) => {
      timer = setTimeout(() => fail(new Error(`fixture timed out in ${arm}`)), 5000);
    });
    const status = await Promise.race([result, timeout]);
    const done = now();
    assert(status.success && status.exitCode === 0, `fixture failed in ${arm}`);
    return done;
  } catch (error) {
    if (arm === "stdio") child.kill("SIGKILL");
    else await child.stop().catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function sampleWorker(mode, binding, addon, supervisor, fixture) {
  const traced = mode === "traced";
  assert(traced || mode === "baseline", "invalid worker mode");
  let marks;
  if (traced) {
    globalThis[traceKey] = (phase) => { if (marks) marks[phase] = now(); };
    interceptStdlib(() => marks);
  }
  const omni = createRequire(import.meta.url)(binding);
  let native;
  const dlopen = process.dlopen;
  if (traced) {
    process.dlopen = function capture(module, ...args) {
      const result = Reflect.apply(dlopen, this, [module, ...args]);
      native = module.exports;
      return result;
    };
  }
  try { omni.configure({ addon, supervisor }); }
  finally { process.dlopen = dlopen; }
  const beforeClock = traced ? calibrate(native) : null;

  async function launch(arm) {
    marks = traced ? {} : undefined;
    const start = now();
    const child = arm === "omni"
      ? omni.spawn(fixture, ["exit=0"])
      : spawn(fixture, ["exit=0"], { stdio: ["ignore", "pipe", "pipe"] });
    const returned = now();
    const result = arm === "omni" ? child.wait() : new Promise((ok, fail) => {
      child.once("error", fail);
      child.once("exit", (code, signal) => ok({ exitCode: code, success: code === 0 && signal === null }));
    });
    const finished = await observe(child, arm, result);
    assert(Number.isSafeInteger(child.pid) && child.pid > 0, `missing ${arm} PID`);
    return { pid: child.pid, start, returned, finished, marks };
  }

  const pairs = [];
  for (let i = 0; i < COUNT; i++) {
    const first = await launch(i % 2 === 0 ? "omni" : "stdio");
    const second = await launch(i % 2 === 0 ? "stdio" : "omni");
    const [omni, stdio] = i % 2 === 0 ? [first, second] : [second, first];
    pairs.push({ omni, stdio });
  }
  const afterClock = traced ? calibrate(native) : null;
  if (traced) native.macSpawnTraceFinish();
  console.log(JSON.stringify({ pid: process.pid, pairs, beforeClock, afterClock }));
}

function loadTape(path) {
  const [header, ...lines] = readFileSync(path, "utf8").trimEnd().split("\n");
  assert.equal(header, "pid\tphase\tnanos\trequest\tvalue");
  let tapePid;
  const rows = lines.map((line) => {
    const [pid, phase, stamp, request, value] = line.split("\t");
    tapePid ??= pid;
    assert.equal(pid, tapePid, "a tape contains multiple process identities");
    const row = { phase, stamp: Number(stamp), request: Number(request), value: Number(value) };
    assert([row.stamp, row.request, row.value].every(Number.isSafeInteger), "corrupt phase row");
    return row;
  });
  assert(rows.length && rows.every((row, i) => i === 0 || row.stamp >= rows[i - 1].stamp), "unordered tape");
  return rows;
}

function indexTape(tape) {
  const marks = new Map();
  for (const row of tape) {
    if (!marks.has(row.phase)) marks.set(row.phase, []);
    marks.get(row.phase).push(row);
  }
  return (phase) => {
    const found = marks.get(phase);
    assert(found?.length, `missing phase marker ${phase}`);
    return found;
  };
}

function namedSpans(points, tolerance = {}) {
  const result = {};
  for (let i = 1; i < points.length; i++) {
    const [name, end] = points[i];
    const start = points[i - 1][1];
    assert(Number.isSafeInteger(start) && Number.isSafeInteger(end), `missing boundary for ${name}`);
    const span = end - start;
    assert(span >= -(tolerance[name] ?? 0), `out-of-order phase ${name} (${span} ns)`);
    result[name] = span;
  }
  assert.equal(Object.values(result).reduce((a, b) => a + b, 0), points.at(-1)[1] - points[0][1]);
  return result;
}

function correlate(data, host, sup) {
  const caller = indexTape(host);
  const supervisor = indexTape(sup);
  const low = Math.max(data.beforeClock.lower, data.afterClock.lower);
  const high = Math.min(data.beforeClock.upper, data.afterClock.upper);
  assert(low <= high && high - low <= 2_000, `unreconciled clocks (${low} through ${high} ns)`);
  const offset = Math.floor((low + high) / 2);
  const uncertainty = Math.ceil((high - low) / 2);
  const clock = { offset, uncertainty, before: data.beforeClock, after: data.afterClock };
  const sequencedPhases = ["napi_enter", "napi_env_begin", "napi_env_end", "napi_decoded", "host_command_begin",
    "host_command_owned", "host_begin", "host_prepared", "host_frame_begin", "host_send_begin", "host_send_end",
    "host_accept", "host_reply", "host_readers_started", "host_ready", "napi_exit"];
  const byCallerIndex = Object.fromEntries(sequencedPhases.map((name) => {
    const found = caller(name);
    assert.equal(found.length, COUNT, `incomplete ${name} tape`);
    return [name, found];
  }));
  const byRequest = (marks, name, request) => {
    const found = marks(name).filter((row) => row.request === request);
    assert.equal(found.length, 1, `${name} has invalid correlation for request ${request}`);
    return found[0];
  };
  const inWindow = (marks, name, low, high) => marks(name).filter((row) => low <= row.stamp && row.stamp <= high);

  const pairs = data.pairs.map(({ omni, stdio }, i) => {
    const at = (name) => byCallerIndex[name][i].stamp;
    const req = byCallerIndex.host_frame_begin[i].request;
    const request = byRequest(supervisor, "sup_spawn_request", req);
    const prepared = byRequest(supervisor, "sup_prepared", req);
    const enqueued = byRequest(supervisor, "sup_reply_enqueue", req);
    const accepted = byRequest(caller, "host_accept", req);
    assert(req > 0 && (i === 0 || byCallerIndex.host_frame_begin[i - 1].request < req));
    for (const row of [accepted, enqueued, byCallerIndex.host_reply[i], byCallerIndex.host_ready[i], byCallerIndex.host_readers_started[i]]) {
      assert.equal(row.value, omni.pid, `PID mismatch for ${row.phase} on request ${req}`);
    }
    assert.equal(byCallerIndex.host_send_begin[i].request, req);
    assert.equal(byCallerIndex.host_send_end[i].request, req);

    const posixBegins = inWindow(supervisor, "sup_posix_spawn_begin", prepared.stamp, enqueued.stamp);
    const posixEnds = inWindow(supervisor, "sup_posix_spawn_end", prepared.stamp, enqueued.stamp);
    assert.equal(posixBegins.length, 1, `ambiguous posix_spawn begin for ${req}`);
    assert.equal(posixEnds.length, 1, `ambiguous posix_spawn end for ${req}`);
    assert.equal(posixEnds[0].value, omni.pid);
    const sent = at("host_send_begin");
    const readEnd = inWindow(supervisor, "sup_receive_end", sent, request.stamp).at(-1);
    const receive = inWindow(supervisor, "sup_receive_begin", 0, readEnd?.stamp).at(-1);
    const flush = inWindow(supervisor, "sup_flush_begin", enqueued.stamp, accepted.stamp).find((row) => row.value === 1);
    assert(receive && readEnd && flush, `incomplete supervisor I/O landmarks for ${req}`);
    // The nonblocking read call can begin before the sender enters the kernel. Count only their critical-path overlap.
    const readStart = Math.max(receive.stamp, sent);
    const wake = inWindow(supervisor, "sup_wake", sent, readStart).filter((row) => row.value === 1).at(-1);
    const js = (name) => omni.marks[name] + offset;
    const omniSpans = namedSpans([
      ["start", omni.start + offset], ["jsBeforeEnvironment", js("js_env_begin")],
      ["jsEnvironment", js("js_env_end")], ["jsAfterEnvironment", js("js_napi_begin")],
      ["napiEntry", at("napi_enter")], ["napiBeforeEnvironment", at("napi_env_begin")],
      ["napiEnvironment", at("napi_env_end")], ["napiOptionsAfterEnvironment", at("napi_decoded")],
      ["bindingDispatch", at("host_command_begin")], ["commandRequestClone", at("host_command_owned")],
      ["commandDispatch", at("host_begin")], ["corePrepare", at("host_prepared")],
      ["coreBeforeFrame", at("host_frame_begin")], ["coreFrameAndQueue", at("host_send_begin")],
      ["outboundIpcAndSchedule", wake?.stamp ?? readStart], ["supervisorBeforeRead", readStart],
      ["supervisorReceive", readEnd.stamp], ["supervisorDecode", request.stamp],
      ["supervisorValidation", prepared.stamp], ["supervisorActions", posixBegins[0].stamp],
      ["supervisorPosixSpawn", posixEnds[0].stamp], ["supervisorInstallTree", enqueued.stamp],
      ["supervisorQueueReply", flush.stamp], ["inboundIpcAndScheduling", accepted.stamp],
      ["unblockCaller", at("host_reply")], ["coreReaderSetup", at("host_readers_started")],
      ["coreFinalize", at("host_ready")], ["bindingFinalize", at("napi_exit")],
      ["napiReturn", js("js_napi_end")], ["jsChildWrapper", omni.returned + offset],
    ], { napiEntry: uncertainty, napiReturn: uncertainty });
    const stdSpans = namedSpans([
      ["start", stdio.start], ["stdNormalizeEnvAndArgs", stdio.marks.childProcessBegin],
      ["stdPrepareStdio", stdio.marks.processWrapBegin], ["stdNativeProcessWrapAndLibuv", stdio.marks.processWrapEnd],
      ["stdFinalize", stdio.returned],
    ]);
    const possibleCopyCost = omniSpans.jsEnvironment + omniSpans.napiEnvironment + omniSpans.commandRequestClone;
    const pidGap = (omni.returned - omni.start) - (stdio.returned - stdio.start);
    assert.equal(pidGap, Object.values(omniSpans).reduce((a, b) => a + b) - Object.values(stdSpans).reduce((a, b) => a + b));
    return { index: i, request: req, omniPid: omni.pid, stdPid: stdio.pid, pidGap, possibleCopyCost, omniSpans, stdSpans,
      senderCall: at("host_send_end") - at("host_send_begin"), senderQueued: byCallerIndex.host_send_end[i].value === 1,
      supervisorWakeCorrelated: Boolean(wake), supervisorReadOverlappedSend: receive.stamp < sent };
  });
  return { clock, pairs: pairs.slice(WARMUP) };
}

function identity(path) {
  return { path, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") };
}

function median(rows) {
  const sorted = [...rows].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]; // Same upper-middle convention as the Node K4 summary.
}

function totals(data) {
  const pairs = data.pairs.slice(WARMUP);
  const times = (arm, marker) => pairs.map((p) => p[arm][marker] - p[arm].start);
  const [omni, stdio] = [times("omni", "returned"), times("stdio", "returned")];
  return { omniPidNs: median(omni), stdPidNs: median(stdio),
    differenceOfPidMediansNs: median(omni) - median(stdio), pairedPidDifferenceMedianNs: median(omni.map((v, i) => v - stdio[i])),
    omniRoundTripNs: median(times("omni", "finished")), stdRoundTripNs: median(times("stdio", "finished")) };
}

function spans(data, field) {
  return Object.fromEntries(Object.keys(data[0][field]).map((phase) => {
    const values = data.map((row) => row[field][phase]);
    return [phase, { medianNs: median(values), meanNs: values.reduce((a, b) => a + b, 0) / values.length }];
  }));
}

function runWorker(mode, args, tapeDir) {
  const result = spawnSync(process.execPath, [ownScript, "--worker", mode, ...args], { timeout: 30_000,
    env: { ...process.env, HUGR_OMNI_MAC_PID_TRACE: tapeDir }, encoding: "utf8", maxBuffer: 1024 * 1024 });
  // Stderr can include a native argument error. Keep only the process outcome in the diagnostic.
  if (result.error || result.status !== 0) {
    throw new Error(`${mode} worker failed (${result.error?.code ?? result.signal ?? result.status})`);
  }
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.pairs.length, COUNT);
  return parsed;
}

async function publishedSupervisorTape(dir) {
  const until = Date.now() + 5000;
  while (Date.now() < until) {
    const files = readdirSync(dir).filter((name) => /^supervisor-\d+\.tsv$/.test(name));
    assert(files.length <= 1, "unexpected supervisor replacement during measurement");
    if (files.length === 1) return loadTape(join(dir, files[0]));
    await delay(25);
  }
  throw new Error("supervisor did not write its completed phase tape");
}

async function collect(input) {
  assert.equal(input.length, 7, "provide baseline wrapper, baseline addon/supervisor, traced addon/supervisor, fixture and fresh output directory");
  const files = input.slice(0, 6).map((path) => realpathSync(path));
  const [baselineBinding, baselineAddon, baselineSupervisor, tracedAddon, tracedSupervisor, fixture] = files;
  const tracedBinding = realpathSync(join(scratchRoot, "bindings/node/index.js"));
  const out = resolve(input[6]);
  assert(!existsSync(out), "use a fresh diagnostic output directory");
  mkdirSync(out, { recursive: true });
  const tapeDir = join(out, "tapes");
  mkdirSync(tapeDir);
  const paths = [...files, tracedBinding, ownScript, process.execPath];
  const inputs = paths.map(identity);
  const originalWrapper = spawnSync("git", ["show", `${BASE}:native/omni/bindings/node/index.js`], { cwd: scratchRoot });
  assert.equal(originalWrapper.status, 0, "frozen baseline source must be present");
  assert.equal(createHash("sha256").update(originalWrapper.stdout).digest("hex"), inputs[0].sha256, "baseline wrapper differs from frozen source");
  const scratchHead = spawnSync("git", ["rev-parse", "HEAD"], { cwd: scratchRoot, encoding: "utf8" });
  assert.equal(scratchHead.status, 0, "scratch checkout identity unavailable");
  const receipt = { schema: "hugr-omni-macos-node-spawn-phase-v1", qualifying: false, expectedBase: BASE, scratchHead: scratchHead.stdout.trim(),
    warmupPairs: WARMUP, samplePairs: PAIRS, inputs, node: process.version, kernel: release(), arch: process.arch,
    github: { run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT }, beforeLoad: loadavg() };
  try {
    const baseline = runWorker("baseline", [baselineBinding, baselineAddon, baselineSupervisor, fixture], tapeDir);
    writeFileSync(join(out, "baseline.json"), JSON.stringify(baseline));
    assert.deepEqual(readdirSync(tapeDir), [], "unmodified baseline unexpectedly produced native instrumentation");
    const traced = runWorker("traced", [tracedBinding, tracedAddon, tracedSupervisor, fixture], tapeDir);
    writeFileSync(join(out, "traced.json"), JSON.stringify(traced));
    const host = loadTape(join(tapeDir, `host-${traced.pid}.tsv`));
    const sup = await publishedSupervisorTape(tapeDir);
    const observed = correlate(traced, host, sup);
    writeFileSync(join(out, "pairs.json"), JSON.stringify(observed, null, 2) + "\n");
    receipt.baseline = totals(baseline);
    receipt.traced = totals(traced);
    receipt.clocks = observed.clock;
    receipt.omniSpans = spans(observed.pairs, "omniSpans");
    receipt.stdSpans = spans(observed.pairs, "stdSpans");
    receipt.copyStagesUpperBoundMedianNs = median(observed.pairs.map((row) => row.possibleCopyCost));
    receipt.copyStagesInterpretation = "Gross JS environment, N-API environment, and core request clone time. Any practical savings are smaller.";
    receipt.stdNativeSpanInterpretation = "Includes native option conversion and libuv spawn. It does not isolate the stdlib POSIX syscall.";
    receipt.wakeCorrelations = observed.pairs.filter((row) => row.supervisorWakeCorrelated).length;
    assert.deepEqual(paths.map(identity), inputs, "measurement inputs changed");
    receipt.outcome = "observed";
  } catch (error) {
    receipt.outcome = "error";
    receipt.error = error.message;
    throw error;
  } finally {
    receipt.afterLoad = loadavg();
    writeFileSync(join(out, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  }
  console.log("OMNI_MAC_NODE_PHASE=" + JSON.stringify({ outcome: receipt.outcome, baseline: receipt.baseline,
    traced: receipt.traced, copyStagesUpperBoundMedianNs: receipt.copyStagesUpperBoundMedianNs }));
}

assert.equal(process.env.GITHUB_ACTIONS, "true", "the diagnostic runs on hosted GitHub Actions");
assert.equal(process.platform, "darwin");
assert.equal(process.arch, "arm64");
const input = process.argv.slice(2);
if (input[0] === "--worker") await sampleWorker(...input.slice(1));
else await collect(input);
