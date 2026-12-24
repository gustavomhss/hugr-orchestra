// c1_4f_ts_parity. Exercise the relocated candidate from an independent consumer.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import process from "node:process";
import { Buffer } from "node:buffer";

const windows = process.platform === "win32";
const exe = name => windows ? name + ".exe" : name;
async function consumer() {
  const started = performance.now();
  const { run, pipe, spawn, connect, FabricError } = await import("hugr-fabric");
  const importMs = performance.now() - started;
  const fixture = resolve(exe("omni-fixture"));
  if (process.argv.includes("--mixed")) {
    assert.equal(existsSync("unexpected-pid"), false);
    await assert.rejects(run(fixture, ["pidlog=unexpected-pid"]), { code: "INCOMPATIBLE_ABI" });
    assert.equal(existsSync("unexpected-pid"), false);
    return;
  }
  if (process.argv.includes("--smoke")) {
    const result = await run(fixture, ["out=ready"]);
    assert.ok(result.success);
    assert.equal(result.stdout, "ready");
    return;
  }
  await assert.rejects(run(fixture, ["hang"], { timeoutMs: -1 }), { code: "INVALID_ARGUMENT" });
  await assert.rejects(pipe([]), { code: "INVALID_ARGUMENT" });
  const aborted = AbortSignal.abort();
  await assert.rejects(run(fixture, ["hang"], { signal: aborted }), { code: "ABORTED" });
  const start = performance.now();
  const bytes = await run(fixture, ["out=\\x00\\xff", "err=detail", "exit=7"], { text: false });
  const firstMs = performance.now() - start;
  assert.deepEqual([...bytes.stdout], [0, 255]);
  assert.equal(bytes.exitCode, 7);
  assert.equal(bytes.success, false);
  assert.equal(bytes.reason, "exit");
  assert.equal(Buffer.from(bytes.stderr).toString(), "detail");
  await assert.rejects(run(resolve("missing-program")), { code: "NOT_FOUND" });
  await assert.rejects(connect("unbound"), { code: "BINDING_REQUIRED" });
  const passed = await run(fixture, ["out=ready"]);
  assert.equal(passed.success, true);
  assert.equal(passed.stdout, "ready");
  assert.ok(performance.now() - started <= 30_000, "first J1 decisions exceeded 30 seconds");
  console.log(JSON.stringify({ case: "c1_j1_first", importMs, firstMs, decisionsMs: performance.now() - started }));
  const { agent } = await import("hugr-fabric/agent");
  const calls = [];
  const assistant = agent({ run, pipe }, { bytesPerStream: 4, measure: item => calls.push(item) });
  const summary = await assistant.run(fixture, ["out=abcdef", "err=bad", "exit=7"]);
  assert.deepEqual(summary, {
    state: "finished", success: false, reason: "exit", exitCode: 7,
    stdout: { text: "abcd", omittedBytes: 2 }, stderr: { text: "bad" },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].bytes, Buffer.byteLength(JSON.stringify(summary)));
  const missing = await assistant.run(resolve("missing-program"));
  assert.equal(missing.state, "not_started");
  assert.equal(missing.code, "NOT_FOUND");
  const failed = await assistant.pipe([
    { command: fixture, args: ["err=detail", "exit=7"] },
    { command: fixture, args: ["cat"] },
  ]);
  assert.equal(failed.success, false);
  assert.deepEqual(failed.stages.map(stage => stage.exitCode), [7, 0]);
  assert.equal(failed.failure.position, 1);
  assert.deepEqual(failed.failure.stderr, { text: "deta", omittedBytes: 2 });
  assert.deepEqual(calls.map(c => c.action), ["run", "run", "pipe"]);
  // Only fixed public fixture values. Measure the exact serialized answers offline.
  const answers = [summary, missing, failed].map(answer => JSON.stringify(answer));
  assert.deepEqual(answers.map(answer => Buffer.byteLength(answer)), calls.map(c => c.bytes));
  console.log(JSON.stringify({ case: "c1_4j_installed", calls, answers }));
  const child = spawn(fixture, ["cat"], { stdin: "pipe", text: false });
  try {
    await child.write(Uint8Array.of(1, 0, 255));
    await child.closeStdin();
    const seen = [];
    for await (const chunk of child.chunks()) {
      assert.equal(chunk.stream, "stdout");
      seen.push(...chunk.data);
    }
    assert.deepEqual(seen, [1, 0, 255]);
    assert.equal((await child.wait()).success, true);
  } finally {
    await child.dispose();
  }
  const args = ["", "a b", "::", "$HOME", "*"];
  assert.deepEqual(JSON.parse((await run(fixture, ["argv", ...args])).stdout), args);
  const input = Uint8Array.from([0, 2, 128, 255]);
  const piped = await pipe([
    { command: fixture, args: ["cat", "err=detail", "exit=7"] },
    { command: fixture, args: ["cat"] },
  ], { input, text: false });
  assert.equal(piped.success, false);
  assert.equal(piped.integrity, "complete");
  assert.deepEqual(piped.stages.map(s => s.exit?.exitCode), [7, 0]);
  assert.deepEqual([...piped.stdout], [...input]);
  assert.equal(Buffer.from(piped.stages[0].stderr).toString(), "detail");
  await assert.rejects(run(fixture, ["err=abcdef", "hang"], { maxOutputBytes: 2, graceMs: 0 }), error => {
    assert.equal(error.code, "OUTPUT_LIMIT");
    assert.equal(error.result.stderr, "ab");
    return true;
  });
  const p7 = await pipe([
    { command: fixture, args: ["out=report"] },
    { command: fixture, args: ["cat", "bytes=stderr:65537", "exit=2"] },
    { command: fixture, args: ["cat"] },
  ]);
  assert.equal(p7.reason, "failure");
  assert.equal(p7.cleanup, "confirmed");
  assert.equal(p7.stdout, "report");
  assert.deepEqual(p7.stages.map(stage => stage.exit?.exitCode), [0, 2, 0]);
  assert.equal(p7.stages[1].lostBefore, 1n);
  assert.equal(p7.stages[1].stderr.length, 65536);
  const controller = new AbortController();
  const pending = run(fixture, ["hang"], { signal: controller.signal });
  controller.abort();
  try {
    assert.equal((await pending).reason, "aborted");
  } catch (error) {
    assert.ok(error instanceof FabricError);
    assert.equal(error.code, "ABORTED");
  }
  const concurrent = 8;
  const rss = process.memoryUsage().rss;
  const loadStart = performance.now();
  const latencies = await Promise.all(Array.from({ length: concurrent }, async (_, i) => {
    const t = performance.now();
    const result = await run(fixture, ["out=job-" + i, "bytes=stderr:65536"]);
    assert.equal(result.stdout, "job-" + i);
    assert.equal(result.stderr.length, 65536);
    assert.ok(result.success);
    return performance.now() - t;
  }));
  const elapsedMs = performance.now() - loadStart;
  let ticks = 0;
  let lastTick = performance.now();
  let maxGapMs = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    maxGapMs = Math.max(maxGapMs, now - lastTick);
    lastTick = now;
    ticks++;
  }, 10);
  try {
    const slow = run(fixture, ["out=marker", "hang"], { timeoutMs: 2000, graceMs: 0 });
    const flood = run(fixture, ["bytes=stdout:8388608"], { text: false });
    const [deadline, bulk] = await Promise.all([slow, flood]);
    assert.equal(bulk.stdout.length, 8388608);
    assert.equal(deadline.reason, "timeout");
    assert.equal(deadline.stdout, "marker");
    assert.ok(ticks > 0);
  } finally {
    clearInterval(timer);
  }
  console.log(JSON.stringify({ case: "c1_4f_ts_parity", negotiation: "accepted", parity: "J1/J4",
    concurrent, latencies, elapsedMs, ticks, maxGapMs, rssBefore: rss, rssAfter: process.memoryUsage().rss }));
}

await consumer();
