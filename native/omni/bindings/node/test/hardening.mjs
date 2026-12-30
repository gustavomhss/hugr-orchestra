// WP-H, the hardening of the TS binding: a terminated Worker leaves no tree and no crash (H1), configure() and the
// environment JS sees (H4, H8), and output a fast consumer never loses (H7). With no framework, like `idioms.mjs`.
//
//   node bindings/node/test/hardening.mjs     (or bun / deno run -A); needs `cargo build --workspace --bins`

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { spawn as launch } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runTests, test } from "./mini.mjs";
import { parseMarker } from "./markers.mjs";
import { OS } from "./runner/os.mjs";
import { binaries, hostCommand, loadApi, root } from "./support.mjs";

const { fixture } = binaries();
const { run, spawn, spawnWithOutput, configure, FabricError } = loadApi();
const here = dirname(fileURLToPath(import.meta.url));
const MIB = 1 << 20;

/** Runs `script` under this runtime to its end (at most `ms`): `{ code, signal, out, err }`. */
function host(script, args, ms = 30_000) {
  const [command, argv] = hostCommand(join(here, script), args);
  return new Promise((resolve, reject) => {
    const proc = launch(command, argv, { stdio: ["ignore", "pipe", "pipe"] });
    let [out, err] = ["", ""];
    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error(`${script} ${args.join(" ")} did not end within ${ms} ms: ${err.trim().split("\n").at(-1)}; stdout=${JSON.stringify(out)}`));
    }, ms);
    proc.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, out, err });
    });
  });
}

for (const [mode, what] of [["live", "with a live tree"], ["idle", "with nothing running"]]) {
  test(`H1: terminating a Worker that loaded the library (${what}) neither crashes the host nor leaves its tree`, async () => {
    const end = await host("worker-host.mjs", [mode]);
    assert.doesNotMatch(end.err, /panicked|fatal runtime error|Abort/i, end.err);
    assert.deepEqual([end.code, end.signal], [0, null], `the host ended as ${JSON.stringify([end.code, end.signal])}: ${end.err}`);
    if (mode === "idle") return assert.match(end.out, /^HOST-TERMINATED none$/m, end.out);
    const pids = parseMarker(end.out, "TERMINATED", 2);
    assert.ok(Array.isArray(pids), `no HOST-TERMINATED line with the tree's pids: ${end.out} ${end.err}`);
    // Asked by the host while it still ran: the Worker's teardown stopped its tree before terminate() resolved.
    assert.match(end.out, /^HOST-STATES dead dead$/m, `the terminated Worker's tree outlived it: ${end.out}`);
  });
}

test("N1: terminating a Worker with a pending run stops only its resistant tree before the main host exits", async () => {
  // An anti-hang watchdog for the whole host, not a claim that Node's whole termination takes at most 5 s.
  const end = await host("worker-host.mjs", ["pending-run"], 10_000);
  assert.doesNotMatch(end.err, /panicked|fatal runtime error|Abort/i, `${end.err}\n${end.out}`);
  assert.deepEqual([end.code, end.signal], [0, null], `the host ended as ${JSON.stringify([end.code, end.signal])}: ${end.err}\n${end.out}`);
  const workerPids = parseMarker(end.out, "RUN-PENDING", 2);
  const mainPids = parseMarker(end.out, "MAIN-PENDING", 2);
  assert.ok(Array.isArray(workerPids), `no two actual worker fixture pids: ${end.out}`);
  assert.ok(Array.isArray(mainPids), `no two actual main fixture pids: ${end.out}`);
  assert.equal(new Set([...workerPids, ...mainPids]).size, 4, `the Envs must own different fixture trees: ${end.out}`);
  assert.match(end.out, /^HOST-WORKER-BEFORE alive alive$/m, end.out);
  assert.match(end.out, /^HOST-MAIN-BEFORE alive alive$/m, end.out);
  assert.deepEqual(parseMarker(end.out, "TERMINATED", 2), workerPids, end.out);
  assert.match(end.out, /^HOST-STATES dead dead$/m, `pending run tree survived worker teardown: ${end.out}`);
  assert.match(end.out, /^HOST-MAIN-STATES alive alive$/m, `worker teardown cancelled another Env: ${end.out}`);
  assert.match(end.out, /^HOST-PENDING true true$/m, end.out);
  assert.match(end.out, /^HOST-MAIN-CLEANUP dead dead$/m, end.out);
  assert.match(end.out, /^HOST-WORKER-TERMINATE-MS \d+$/m, end.out);
});

/** The JSON line of `configure-host.mjs <which>`. */
async function configured(which) {
  const end = await host("configure-host.mjs", [which]);
  assert.deepEqual([end.code, end.signal], [0, null], end.err);
  return JSON.parse(end.out.trim().split("\n").at(-1)).outcomes;
}

test("H4: configure() paths win, a loaded addon cannot change, and configure() after spawn() is INVALID_ARGUMENT", async () => {
  const [load, other, spawned, late, bad] = await configured("order");
  assert.deepEqual(load, ["configure", "ok"]);
  assert.deepEqual(other.slice(0, 2), ["configure other addon", "INVALID_ARGUMENT"]);
  assert.match(other[2], /already loaded/);
  // The configured supervisor, not HUGR_FABRIC_SUPERVISOR (which names a real one), is what spawn() tried to start.
  assert.deepEqual(spawned.slice(0, 2), ["spawn", "IO"]);
  assert.match(spawned[2], /fabric-wph/);
  assert.deepEqual(late.slice(0, 2), ["configure after spawn", "INVALID_ARGUMENT"]);
  assert.match(late[2], /before the first run\(\) or spawn\(\)/);
  assert.deepEqual(bad.slice(0, 2), ["configure bad field", "INVALID_ARGUMENT"]);
  assert.match(bad[2], /supervisor is 5/);
});

test("H4: an explicit addon that is missing fails loudly; nothing falls back to this checkout's build", async () => {
  const [missing] = await configured("no-fallback");
  assert.equal(missing[0], "configure missing addon");
  assert.notEqual(missing[1], "ok", "a missing explicit addon loaded something");
  assert.match(missing[2], /fabric-wph/);
  const [fromEnv] = await configured("env-addon");
  assert.notEqual(fromEnv[1], "ok", "HUGR_FABRIC_ADDON set through process.env was not the addon tried");
  assert.match(fromEnv[2], /from-env/);
});

test("H4: a variable set through process.env at run time reaches the child; inheritEnv: false still starts clean", async () => {
  const outcomes = Object.fromEntries(await configured("env-run"));
  assert.equal(outcomes.inherited, 'FABRIC_WPH_LATE="set-at-run-time"\n');
  assert.equal(outcomes.clean, "FABRIC_WPH_LATE unset\n");
});

test("H4: process.env in this process, overridden and removed by env", async () => {
  process.env.FABRIC_WPH_HERE = "here";
  process.env.FABRIC_WPH_GONE = "gone";
  const got = await run(fixture, ["getenv=FABRIC_WPH_HERE", "getenv=FABRIC_WPH_GONE", "getenv=FABRIC_WPH_SET"], { env: { FABRIC_WPH_GONE: null, FABRIC_WPH_SET: "set" } });
  assert.equal(got.stdout, 'FABRIC_WPH_HERE="here"\nFABRIC_WPH_GONE unset\nFABRIC_WPH_SET="set"\n');
});

test("H8: one PATH reaches the child, however env spells it (Windows compares names ignoring case)", async () => {
  const spelled = OS === "windows" ? "path" : "PATH";
  const got = await run(fixture, ["getenv=PATH"], { env: { [spelled]: process.env.PATH ?? "" } });
  const lines = got.stdout.trim().split("\n");
  assert.equal(lines.length, OS === "windows" ? 1 : lines.filter((l) => /^PATH=/i.test(l)).length, got.stdout);
  if (OS === "windows") assert.match(lines[0], /^path=/, "env's own spelling is the one that reaches the child");
});

test("configure() is refused here too: this process has already spawned", () => {
  assert.throws(() => configure({ supervisor: "/elsewhere" }), (e) => e instanceof FabricError && e.code === "INVALID_ARGUMENT");
});

/** Blocks the event loop for `ms` (the stimulus: a consumer that falls behind). */
function stall(ms) {
  const until = performance.now() + ms;
  while (performance.now() < until);
}

/** 64 MiB of the fixture's alphabet; `onFirst` runs at the first chunk. Returns what arrived and every `lostBefore`. */
async function flood(options, onFirst) {
  const total = 64 * MIB;
  const child = spawn(fixture, [`bytes=stdout:${total}`], { ...options, text: false });
  let [got, first] = [0, true];
  const lost = [];
  let exact = true;
  for await (const chunk of child.output) {
    if (first) [first] = [false, onFirst(child)];
    if (chunk.lostBefore) lost.push(chunk.lostBefore);
    for (let i = 0; i < chunk.data.length && exact && lost.length === 0; i++) exact = chunk.data[i] === 97 + ((got + i) % 26);
    got += chunk.data.length;
  }
  assert.equal((await child.wait()).success, true);
  return { total, got, lost, exact, dropped: child.droppedBytes.stdout };
}

test("H7: with backpressure, a consumer that blocks the event loop for 200 ms gets all 64 MiB, byte-exact, no gap", async () => {
  const r = await flood({ backpressure: true }, () => stall(200));
  assert.deepEqual([r.got, r.lost, r.dropped, r.exact], [r.total, [], 0, true]);
});

test("H7: without backpressure, whatever a consumer that falls behind loses is reported as lostBefore", async () => {
  // Whether anything is dropped depends on how fast the child writes on this runner (on Linux CI nothing was), so the
  // assertion is the accounting, not the loss: what arrived plus what was reported lost is the whole, and the data
  // before the first gap is exact. Loss being reported at all is C-IO-03's scenario.
  const r = await flood({}, () => stall(2_000));
  assert.equal(r.got + r.lost.reduce((a, b) => a + b, 0), r.total, "what arrived plus what was reported lost is not the whole");
  assert.equal(r.dropped, r.lost.reduce((a, b) => a + b, 0), "droppedBytes and the lostBefore marks disagree");
  assert.ok(r.exact, "the bytes before the first gap are not the fixture's");
});

// A physical marker after >1 MiB of stderr, another only after BOTH streams have finished writing.
// The child holds its pipes on stdin until we explicitly finish; root exit cannot explain a pre-read gap.
const prefix = Math.ceil(2 * MIB / 26) * 26;
const totals = { stdout: 24 * MIB, stderr: 33 * MIB };
function writingFixture() {
  const dir = mkdtempSync(join(tmpdir(), "fabric-preclaim-"));
  const ready = join(dir, "ready"), written = join(dir, "written");
  const args = [
    `bytes=stderr:${prefix}`, `pidlog=${ready}`, `bytes=stderr:${totals.stderr - prefix}`,
    `bytes=stdout:${totals.stdout}`, `pidlog=${written}`, "cat",
  ];
  return { dir, ready, written, args };
}

async function until(condition, diagnostic) {
  const deadline = performance.now() + 20_000;
  while (!condition()) {
    assert.ok(performance.now() < deadline, diagnostic);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function marker(path, child) {
  await until(() => {
    if (!existsSync(path)) return false;
    const value = readFileSync(path, "utf8");
    if (!value.endsWith("\n")) return false;
    assert.equal(Number(value.trim()), child.pid);
    return true;
  }, "physical writer marker never arrived");
}

async function accounted(child, expected) {
  await until(() => {
    const current = child.droppedBytes;
    return current.stdout === expected.stdout && current.stderr === expected.stderr;
  }, "native readers never accounted for all dropped bytes");
}

async function confirmedStop(child, dir) {
  if (child) {
    await child.stop({ graceMs: 0 });
    assert.deepEqual(await child.processes(), []);
  }
  rmSync(dir, { recursive: true, force: true });
}

async function readExact(child, output, expected, release) {
  const got = { stdout: 0, stderr: 0 };
  for await (const chunk of output) {
    assert.ok(chunk.stream === "stdout" || chunk.stream === "stderr");
    assert.equal(chunk.lostBefore ?? 0, 0);
    assert.ok(chunk.data instanceof Uint8Array);
    const offset = got[chunk.stream];
    for (let i = 0; i < chunk.data.length; i++)
      if (chunk.data[i] !== 97 + ((offset + i) % 26)) assert.fail(`${chunk.stream} byte ${offset + i}`);
    got[chunk.stream] += chunk.data.length;
    if (release && got.stdout === expected.stdout && got.stderr === expected.stderr) {
      await release();
      release = undefined;
    }
  }
  assert.deepEqual(got, expected);
  assert.deepEqual(child.droppedBytes, { stdout: 0, stderr: 0 });
}

test("preclaimed: both streams are byte-exact after the writer starts before our first read", async () => {
  const f = writingFixture();
  let child;
  try {
    const pair = await spawnWithOutput(fixture, f.args, { stdin: "pipe" });
    child = pair.child;
    const output = pair.output;
    assert.equal(output[Symbol.asyncIterator](), output);
    assert.throws(() => child.output[Symbol.asyncIterator](), { code: "INVALID_ARGUMENT" });
    assert.throws(() => child.lines()[Symbol.asyncIterator](), { code: "INVALID_ARGUMENT" });
    await marker(f.ready, child);
    // More than the unclaimed budget was physically produced before any next(); let the slow consumer remain silent.
    stall(200);
    assert.equal(existsSync(f.written), false);
    assert.deepEqual(child.droppedBytes, { stdout: 0, stderr: 0 });
    await readExact(child, output, totals, async () => {
      await marker(f.written, child);
      await child.closeStdin();
    });
    assert.equal((await child.wait()).success, true);
  } finally {
    await confirmedStop(child, f.dir);
  }
});

test("preclaimed: ordinary spawn still uses the no-consumer budget, with real ordered gaps", async () => {
  const f = writingFixture();
  let child;
  try {
    child = spawn(fixture, f.args, { stdin: "pipe", text: false, backpressure: true });
    await marker(f.written, child);
    const dropped = { stdout: totals.stdout - MIB, stderr: totals.stderr - MIB };
    await accounted(child, dropped);
    assert.deepEqual(child.droppedBytes, dropped);
    await child.closeStdin();
    const got = { stdout: 0, stderr: 0 }, lost = { stdout: 0, stderr: 0 };
    for await (const chunk of child.output) {
      assert.ok(chunk.stream === "stdout" || chunk.stream === "stderr");
      got[chunk.stream] += chunk.data.length;
      lost[chunk.stream] += chunk.lostBefore ?? 0;
    }
    assert.deepEqual(got, { stdout: MIB, stderr: MIB });
    assert.deepEqual(lost, dropped);
    assert.equal((await child.wait()).success, true);
  } finally {
    await confirmedStop(child, f.dir);
  }
});

test("preclaimed: returning before the first next releases the writer, permanently", async () => {
  const f = writingFixture();
  let child;
  try {
    const pair = await spawnWithOutput(fixture, f.args, { stdin: "pipe" });
    child = pair.child;
    await marker(f.ready, child);
    assert.equal((await pair.output.return()).done, true);
    await marker(f.written, child);
    await child.closeStdin();
    assert.equal((await child.wait()).success, true);
    await accounted(child, totals);
    assert.deepEqual(child.droppedBytes, totals);
    assert.equal((await pair.output.next()).done, true);
    assert.throws(() => child.output[Symbol.asyncIterator](), { code: "INVALID_ARGUMENT" });
  } finally {
    await confirmedStop(child, f.dir);
  }
});

for (const method of ["stop", "abort"]) {
  test(`preclaimed: ${method} settles a writer with no first next`, async () => {
    const f = writingFixture();
    const controller = new AbortController();
    let child;
    try {
      const pair = await spawnWithOutput(fixture, f.args, { stdin: "pipe", signal: controller.signal });
      child = pair.child;
      await marker(f.ready, child);
      assert.equal(existsSync(f.written), false);
      if (method === "abort") {
        controller.abort();
        assert.equal((await child.wait()).reason, "aborted");
      } else {
        assert.equal((await child.stop({ graceMs: 0 })).reason, "killed");
      }
      await pair.output.return();
    } finally {
      await confirmedStop(child, f.dir);
    }
  });
}

test("preclaimed: the exact small fast-exit output remains readable after root exit", async () => {
  const expected = { stdout: 2 * MIB, stderr: 3 * MIB };
  const pair = await spawnWithOutput(fixture, [`bytes=stdout:${expected.stdout}`, `bytes=stderr:${expected.stderr}`]);
  try {
    assert.equal((await pair.child.wait()).success, true);
    await readExact(pair.child, pair.output, expected);
  } finally {
    await pair.child.stop({ graceMs: 0 });
    assert.deepEqual(await pair.child.processes(), []);
  }
});

test("preclaimed: terminal, text, false backpressure and pre-abort refuse before the child is created", async () => {
  const f = writingFixture();
  const controller = new AbortController();
  controller.abort();
  try {
    for (const options of [{ pty: true }, { text: true }, { backpressure: false }, { signal: controller.signal }]) {
      await assert.rejects(spawnWithOutput(fixture, [`pidlog=${f.ready}`], options), FabricError);
      assert.equal(existsSync(f.ready), false);
    }
  } finally {
    rmSync(f.dir, { recursive: true, force: true });
  }
});

test("preclaimed: wrapper construction failure rolls back the real native child before rejection", async () => {
  const { makeSpawnWithOutput } = createRequire(import.meta.url)("../preclaimed.cjs");
  const lib = { win32: "hugr_fabric_node.dll", darwin: "libhugr_fabric_node.dylib" }[process.platform] ?? "libhugr_fabric_node.so";
  const native = { exports: {} };
  process.dlopen(native, process.env.HUGR_FABRIC_ADDON ?? join(process.env.CARGO_TARGET_DIR ?? join(root, "target"), "debug", lib));
  native.exports.setup(FabricError);
  native.exports.configure(process.env.HUGR_FABRIC_SUPERVISOR);
  const f = writingFixture();
  const witness = new Error("forced wrapper construction failure");
  let child;
  const broken = makeSpawnWithOutput({
    load: () => native.exports,
    start: (method, ...args) => native.exports[method](...args),
    PipeChild: class {
      constructor(kid) {
        child = kid;
        const deadline = performance.now() + 10_000;
        while (!existsSync(f.ready) && performance.now() < deadline);
        assert.ok(existsSync(f.ready), "actual child never reached its launch marker");
        throw witness;
      }
    },
    items: () => assert.fail("construction never completed"),
    refused: (message) => new FabricError("INVALID_ARGUMENT", message),
  });
  try {
    await assert.rejects(broken(fixture, [`pidlog=${f.ready}`, "hang"], { inheritEnv: false }), (e) => e === witness);
    assert.ok(child.pid > 0);
    assert.equal((await child.exited()).reason, "killed");
    assert.deepEqual(await child.processes(), []);
  } finally {
    if (child) {
      await child.stop(0);
      assert.deepEqual(await child.processes(), []);
    }
    rmSync(f.dir, { recursive: true, force: true });
  }
});

await runTests("hardening", 60_000);
