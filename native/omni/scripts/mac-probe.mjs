// Intel macOS diagnostic only. No release verdict or discarded batches.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { appendFileSync, mkdirSync, realpathSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { cpus, loadavg, release } from "node:os";
import { join } from "node:path";
import { hrtime } from "node:process";
import { prepareInputs } from "./k4-agent-inputs.mjs";

const now = hrtime.bigint;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const root = process.cwd();
const dir = join(root, "qa/out/probe");
const log = join(dir, "mac.jsonl");
const meta = join(dir, "mac.json");
assert.equal(process.platform, "darwin");
assert.equal(process.arch, "x64");
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1");
mkdirSync(dir, { recursive: true });
writeFileSync(log, "", { flag: "wx" });

const original = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
const isolated = {
  ...original, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_0: "grep.threads", GIT_CONFIG_VALUE_0: "1",
  GIT_CONFIG_KEY_1: "index.threads", GIT_CONFIG_VALUE_1: "1",
};
const setup = {
  schema: "omni-mac-probe-v1", diagnosticOnly: true, source: process.env.GITHUB_SHA,
  run: process.env.GITHUB_RUN_ID, job: process.env.GITHUB_JOB, attempt: process.env.GITHUB_RUN_ATTEMPT,
  started: new Date().toISOString(), node: process.version, kernel: release(),
  processors: cpus().map((c) => c.model), status: "incomplete", profiles: [],
  batchesPerModeAndProfile: 48, completed: 0,
  hostCounterUnits: { userCPUTime: "us", systemCPUTime: "us", voluntaryContextSwitches: "count",
    involuntaryContextSwitches: "count", cpuTicks: "aggregate logical CPU ms" },
};
const save = () => writeFileSync(meta, JSON.stringify(setup, null, 2) + "\n");
save();

function profile(name, base, env) {
  const { git, commands, commits, expected } = prepareInputs(root, base, env);
  const reference = expected.map((r) => ({ stdout: Buffer.from(r.stdout), stderr: Buffer.from(r.stderr) }));
  setup.profiles.push({
    name, git, gitSha256: hash(readFileSync(git)), commits, base: realpathSync(base), dev: statSync(base).dev,
    config: name === "original" ? "inherited" : "no system/global, grep.threads=1, index.threads=1",
    commands, outputHashes: reference.map((r) => ({ stdout: hash(r.stdout), stderr: hash(r.stderr) })),
  });
  return { name, commands, reference, env };
}

function ticks() {
  const sums = { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
  for (const cpu of cpus()) for (const key of Object.keys(sums)) sums[key] += cpu.times[key];
  return sums;
}
function delta(a, b, keys = Object.keys(a)) {
  return Object.fromEntries(keys.map((key) => [key, b[key] - a[key]]));
}

async function drain(pipe) {
  const chunks = [];
  for await (const chunk of pipe) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function collect(child, index, offsetNs, pidNs, start) {
  const [exit, stdout, stderr] = await Promise.all([
    once(child, "exit").then(([code, signal]) => ({ code, signal, exitNs: Number(now() - start) })),
    drain(child.stdout), drain(child.stderr),
  ]);
  const doneNs = Number(now() - start);
  return { index, offsetNs, pidNs, ...exit, doneNs, stdout, stderr };
}

async function batch(input, mode, round, slot) {
  const started = new Date().toISOString();
  const load = loadavg();
  const before = ticks();
  const usage = process.resourceUsage();
  const results = [];
  const start = now();
  for (const [index, { program, args, cwd }] of input.commands.entries()) {
    const begin = now();
    const child = spawn(program, args, { cwd, env: input.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const pid = child.pid;
    const pidNs = Number(now() - begin);
    assert(Number.isSafeInteger(pid) && pid > 0);
    const result = collect(child, index, Number(begin - start), pidNs, begin);
    results.push(mode === "series" ? await result : result);
  }
  const outputs = mode === "series" ? results : await Promise.all(results);
  const totalNs = Number(now() - start);
  const host = delta(usage, process.resourceUsage(), ["userCPUTime", "systemCPUTime",
    "voluntaryContextSwitches", "involuntaryContextSwitches", "minorPageFault", "majorPageFault", "fsRead", "fsWrite"]);
  const cpuTicks = delta(before, ticks());
  const commands = outputs.map(({ stdout, stderr, ...timing }) => {
    const expected = input.reference[timing.index];
    return { ...timing, matched: stdout.equals(expected.stdout) && stderr.equals(expected.stderr),
      stdoutBytes: stdout.length, stderrBytes: stderr.length };
  });
  const row = { profile: input.name, mode, round, slot, started, load, totalNs, host, cpuTicks, commands };
  appendFileSync(log, JSON.stringify(row) + "\n");
  assert(commands.every((r) => r.matched && r.code === 0 && r.signal === null), "unexpected Git result");
  setup.completed++;
}

try {
  const inputs = [
    profile("original", process.env.RUNNER_TEMP, original),
    profile("isolated", process.env.RUNNER_TEMP, isolated),
  ];
  if (process.env.K4_RAM) {
    inputs.push(profile("ram", process.env.K4_RAM, isolated));
    assert.notEqual(setup.profiles[0].dev, setup.profiles[2].dev, "RAM checkout must be on a separate device");
  }
  for (const item of inputs.slice(1)) {
    assert.deepEqual(item.reference, inputs[0].reference);
    assert.deepEqual(item.commands.map((c) => [c.program, c.args]), inputs[0].commands.map((c) => [c.program, c.args]));
  }
  const orders = inputs.length === 3
    ? [[0, 1, 2], [2, 1, 0], [1, 2, 0], [0, 2, 1], [2, 0, 1], [1, 0, 2]]
    : [[0, 1], [1, 0]];
  setup.orders = orders;
  setup.measureStart = new Date().toISOString();
  save();
  // Both modes see every ordering with equal frequency, including as the first mode.
  for (let round = 0; round < 48; round++) {
    const modes = (round % 2) ? ["parallel", "series"] : ["series", "parallel"];
    for (const [wave, mode] of modes.entries()) {
      const order = orders[(Math.floor(round / 2) + wave) % orders.length];
      for (const [slot, id] of order.entries()) await batch(inputs[id], mode, round, slot);
    }
  }
  assert.equal(setup.completed, 96 * inputs.length);
  setup.status = "complete";
} catch (error) {
  setup.error = String(error);
  throw error;
} finally {
  setup.finished = new Date().toISOString();
  setup.rawSha256 = hash(readFileSync(log));
  save();
}
