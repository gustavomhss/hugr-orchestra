// K4 agent workload. The parent pins the repositories, computes reference bytes,
// verifies staged binaries and enforces a hard deadline for the entire runner.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute } from "node:path";
import { hrtime } from "node:process";

const now = hrtime.bigint;
// The parent binds each cell to its exact count in the frozen sizing reports.
const counts = [1_000, 2_000, 4_000, 8_000, 10_000, 12_000, 16_000, 24_000, 48_000, 64_000];
assert.equal(process.argv.length, 3, "usage: node qa/node/k4-agent.mjs <config.json>");
const { phase, mode, commands, expected, samples = 1000 } = JSON.parse(readFileSync(process.argv[2], "utf8"));
assert(counts.includes(samples), "invalid K4 sample count");
const pairs = 30 + samples;
assert(["control", "margin", "official"].includes(phase));
assert(["series", "parallel"].includes(mode));
assert.equal(process.env.GIT_OPTIONAL_LOCKS, "0");
assert(Array.isArray(commands) && commands.length === 10);
assert(Array.isArray(expected) && expected.length === 10);
const workload = JSON.parse(readFileSync(new URL("../workloads/agent.json", import.meta.url), "utf8"));
const git = workload.commands.filter((command) => command.program === "git");
assert.equal(git.length, 5);
for (const [i, command] of commands.entries()) {
  assert(isAbsolute(command.program) && isAbsolute(command.cwd));
  assert.equal(command.program, commands[0].program);
  assert.deepEqual(command.args, git[i % git.length].args);
}
const bytes = (values) => {
  assert(Array.isArray(values) && values.every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
  return Buffer.from(values);
};
const reference = expected.map(({ code, stdout, stderr }) => {
  assert.equal(code, 0);
  return { stdout: bytes(stdout), stderr: bytes(stderr) };
});

// A control process never loads or calls the native addon.
const omni = phase === "control" ? null : createRequire(import.meta.url)("../../bindings/node/index.js");
if (omni) {
  assert(isAbsolute(process.env.HUGR_OMNI_ADDON));
  assert(isAbsolute(process.env.HUGR_OMNI_SUPERVISOR));
}

async function readPipe(pipe) {
  const chunks = [];
  for await (const chunk of pipe) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function stdResult(child) {
  const [[code, signal], stdout, stderr] = await Promise.all([
    once(child, "exit"), readPipe(child.stdout), readPipe(child.stderr),
  ]);
  return { code, signal, stdout, stderr };
}

async function readOutput(child) {
  const chunks = { stdout: [], stderr: [] };
  for await (const { stream, data, lostBefore } of child.output) {
    if ((lostBefore ?? 0) !== 0) throw new Error("K4 lost output on " + stream);
    chunks[stream].push(data);
  }
  return { stdout: Buffer.concat(chunks.stdout), stderr: Buffer.concat(chunks.stderr) };
}

async function omniResult(child) {
  const [status, output] = await Promise.all([child.wait(), readOutput(child)]);
  return { code: status.exitCode, signal: status.signal, status, child, ...output };
}

// A one-shot, measured stall in the negative control's PID delivery path.
// This never runs inside a regular sample or waits for the child to do anything.
function stall() {
  const start = now();
  const deadline = start + 20_000_000n;
  let end;
  do {
    end = now();
  } while (end < deadline);
  return Number(end - start);
}

async function batch(pair, arm) {
  const useOmni = phase !== "control" && arm === "probe";
  const inject = phase === "control" && pair === pairs && arm === "probe";
  let injectedNs;
  const pidNs = [];
  const results = [];
  const begin = now();
  for (const [i, { program, args, cwd }] of commands.entries()) {
    const started = now();
    const child = useOmni
      ? omni.spawn(program, args, { cwd, text: false })
      : spawn(program, args, { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    if (inject && i === 4) injectedNs = stall();
    const pid = child.pid;
    pidNs.push(Number(now() - started));
    assert(Number.isSafeInteger(pid) && pid > 0, "K4 did not receive a valid PID");
    const result = useOmni ? omniResult(child) : stdResult(child);
    results.push(mode === "series" ? await result : result);
  }
  const outputs = mode === "parallel" ? await Promise.all(results) : results;
  const totalNs = Number(now() - begin);

  for (const [i, result] of outputs.entries()) {
    const tag = `K4 ${phase}/${mode} pair ${pair} ${arm} command ${i}`;
    assert.equal(result.signal, null, tag + " signal");
    assert.equal(result.code, 0, tag + " exit code");
    if (useOmni) {
      assert.equal(result.status.reason, "exit", tag + " exit reason");
      assert.equal(result.status.success, true, tag + " success");
      const dropped = result.child.droppedBytes;
      assert(dropped.stdout === 0 && dropped.stderr === 0, tag + " dropped output");
    }
    assert(result.stdout.equals(reference[i].stdout), tag + " stdout mismatch");
    assert(result.stderr.equals(reference[i].stderr), tag + " stderr mismatch");
  }
  return { phase, mode, pair, arm, totalNs, pidNs, matched: true, injectedNs };
}

async function emit(row) {
  if (!process.stdout.write(JSON.stringify(row) + "\n")) await once(process.stdout, "drain");
}

for (let pair = 0; pair < pairs + Number(phase === "control"); pair++) {
  for (const arm of pair % 2 === 0 ? ["probe", "std"] : ["std", "probe"]) {
    await emit(await batch(pair, arm));
  }
}
await emit({ end: true });
