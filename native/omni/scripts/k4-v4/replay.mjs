// Offline, one VM per invocation. The caller authenticates the job, binaries, source
// and artifact, and supplies the planned sample count independently of the files.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join, posix, win32 } from "node:path";
import { judgeAgent } from "../k4-agent-judge.mjs";
import { settled } from "../k4-isolation.mjs";
import { judge } from "./precision.mjs";

const warm = 30;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const workload = new URL("../../qa/workloads/agent.json", import.meta.url);
const tasks = JSON.parse(readFileSync(workload, "utf8")).commands.filter(c => c.program === "git");

function checkConfig(run, config) {
  assert.deepEqual([config.phase, config.mode, config.samples], [run.phase, run.mode, run.samples]);
  assert.deepEqual(run.commits, { semver: "3e64fdbfce78bfbd2eb97bdbdc50ce4d62c9831b",
    commander: "bd4ae263f6966183f3c9e8b105fb5ae3c568c047" });
  const path = posix.isAbsolute(run.git) ? posix : win32;
  assert(path.isAbsolute(run.git) && path.isAbsolute(run.command));
  assert.equal(run.args.length, 2);
  if (run.language === "rust") assert.equal(run.args[0], "k4-agent");
  else assert.equal(path.basename(run.args[0]), "k4-agent.mjs");
  assert.equal(path.basename(run.args[1]), run.name + ".json");
  const { commands, expected } = config;
  assert.equal(tasks.length, 5);
  assert(Array.isArray(commands) && commands.length === 10 && Array.isArray(expected) && expected.length === 10);
  const base = path.dirname(commands[0].cwd);
  assert(path.isAbsolute(base));
  for (const [i, task] of [...tasks, ...tasks].entries()) {
    assert.deepEqual(commands[i], { program: run.git, cwd: path.join(base, task.cwd), args: task.args });
    const { code, stdout, stderr } = expected[i];
    assert.equal(code, 0);
    assert.deepEqual(stderr, []);
    assert(Array.isArray(stdout) && stdout.every(x => Number.isInteger(x) && x >= 0 && x <= 255));
    assert.equal(stdout.length === 0, task.args[0] === "status");
  }
  assert.deepEqual(expected.slice(0, 5), expected.slice(5), "inconsistent QA-E reference bytes");
}

function timestamp(text) {
  const ms = Date.parse(text);
  assert(Number.isSafeInteger(ms) && new Date(ms).toISOString() === text, "invalid K4 timestamp");
  return ms;
}

function checkTimeline(run, rows) {
  assert(settled(run.setup), "K4 setup not isolated");
  for (const snap of [run.before, run.after]) {
    assert(Array.isArray(snap.usage) && snap.usage.length === run.setup[0].idle.length);
    assert(Number.isInteger(snap.available) && snap.available > 0);
    assert(Array.isArray(snap.load) && snap.load.length === 3 && snap.load.every(Number.isFinite));
    for (const cpu of snap.usage) {
      for (const key of ["user", "nice", "sys", "idle", "irq"]) {
        assert(Number.isSafeInteger(cpu[key]) && cpu[key] >= 0, "invalid K4 CPU counter");
      }
    }
  }
  const start = timestamp(run.started), stop = timestamp(run.finished);
  const before = timestamp(run.before.time), after = timestamp(run.after.time);
  assert(start <= before && before < after && after <= stop, "incorrect K4 time order");
  // The child runs both arms sequentially, including warmups and the extra
  // pair. PID intervals are already included. Timestamps have ms resolution.
  let sum = 0;
  for (let i = 0; i < rows.length - 1; i++) sum += rows[i].totalNs;
  assert(Number.isSafeInteger(sum) && sum <= (after - before + 1) * 1e6, "K4 batches exceed wall time");
  const setupMs = run.setup.at(-1).ms - run.setup[0].ms;
  assert(Math.abs(before - start - setupMs) <= 1000, "K4 idle history does not match setup duration");
  assert(setupMs + sum / 1e6 <= stop - start + 1, "K4 setup and batches exceed elapsed time");
}

function columns(rows, samples) {
  const measured = rows.slice(2 * warm, 2 * (warm + samples));
  const a = measured.filter(row => row.arm === "std");
  const b = measured.filter(row => row.arm === "probe");
  return Array.from({ length: 11 }, (_, index) => {
    const read = row => index ? row.pidNs[index - 1] : row.totalNs;
    return { name: index ? "pid[" + (index - 1) + "]" : "total", kind: index ? "pid" : "total",
      standard: a.map(read), probe: b.map(read) };
  });
}

function checkPoints(metrics, original) {
  assert.equal(metrics.length, 22);
  assert.deepEqual(metrics.map(m => [m.name, m.ref, m.test, m.point]),
    original.map(m => [m.name, m.standardNs, m.probeNs, 20 * (m.probeNs - m.limitNs)]),
    "interval point differs from original verdict");
}

function negativeControl(data, samples, metrics, original) {
  const { injectedNs } = original;
  assert(original.isolated && original.position === 4 && injectedNs >= 20_000_000);
  // Identical draws for every column. Recompute both affected columns and
  // verify the exact translation of every band, not just the point estimate.
  const changed = data.filter(c => c.name === "total" || c.name === "pid[4]");
  const shifted = judge(changed.map(c => ({ ...c, probe: c.probe.map(x => x + injectedNs) })), samples, "control");
  const shift = injectedNs * 20;
  const delayed = metrics.map(m => {
    const d = shifted.find(x => x.name === m.name);
    if (!d) return m;
    assert.equal(d.ref, m.ref);
    assert.equal(d.test, m.test + injectedNs);
    for (const k of ["point", "low", "high"]) assert.equal(d[k], m[k] + shift);
    assert.deepEqual(d.bands, m.bands.map(b => ({ ...b, lo: b.lo + shift, hi: b.hi + shift })));
    return d;
  });
  checkPoints(delayed, original.metrics);
  const pass = original.pass && shifted.every(d => d.status === "excess") &&
    delayed.every(m => shifted.includes(m) || m.status === "pass");
  return { injectedNs, metrics: delayed, pass };
}

export function replay(folder, language, mode, phase, samples) {
  assert(["node", "rust"].includes(language) && ["parallel", "series"].includes(mode));
  assert(["control", "margin", "official"].includes(phase) && Number.isSafeInteger(samples));
  assert(lstatSync(folder).isDirectory());
  const name = [phase, language, mode].join("-");
  function read(suffix, hash) {
    const file = join(folder, name + suffix);
    assert(lstatSync(file).isFile(), "expected regular K4 file");
    const bytes = readFileSync(file);
    if (hash !== undefined) assert.equal(sha(bytes), hash, "K4 digest mismatch: " + suffix);
    return bytes.toString("utf8");
  }
  const run = JSON.parse(read(".result.json"));
  assert.deepEqual([run.name, run.language, run.mode, run.phase, run.samples, run.status, run.error],
    [name, language, mode, phase, samples, 0, undefined]);
  for (const hash of [run.binaryHash, run.gitHash, run.rawHash, run.configHash]) assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(read(".stderr.log"), "", "unexpected K4 stderr");
  checkConfig(run, JSON.parse(read(".json", run.configHash)));
  const lines = read(".jsonl", run.rawHash).split(/\r?\n/);
  assert.equal(lines.pop(), "", "unterminated K4 output");
  const rows = lines.map(line => {
    const row = JSON.parse(line);
    assert.equal(JSON.stringify(row), line, "ambiguous K4 record");
    return row;
  });
  const result = judgeAgent(rows, phase, mode, samples);
  assert.deepEqual(result, run.result, "K4 verdict differs from raw observations");
  assert.equal(run.pass, result.pass && (phase !== "margin" || result.metrics.every(m => m.marginNs > 0)));
  checkTimeline(run, rows);
  const data = columns(rows, samples);
  const metrics = judge(data, samples, phase);
  checkPoints(metrics, result.metrics);
  const negative = phase === "control" ? negativeControl(data, samples, metrics, result.negative) : null;
  const pass = run.pass && metrics.every(m => m.status === "pass") && (negative === null || negative.pass);
  const status = pass ? "pass" : metrics.some(m => m.status === "excess") ? "excess" : "inconclusive";
  return { run, metrics, negative, status, pass };
}
