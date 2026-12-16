// Copied into the K9 clean consumer. The only product import is its installed package.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, watch, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { assertAlive, assertGone, identity, register, sessionMembers, witness } from "./identity.mjs";

assert.equal(process.env.GITHUB_ACTIONS, "true", "installed SDK acceptance runs only on GitHub Actions");
assert.equal(process.platform, "linux", "the independent installed SDK oracle is Linux only");
const settings = JSON.parse(readFileSync(process.argv[2], "utf8"));
const runtime = globalThis.Deno ? "deno" : process.versions.bun ? "bun" : "node";
assert.equal(runtime, settings.runtime);
assert.equal(realpathSync(process.execPath), settings.runtimePath);
assert.equal(realpathSync(process.cwd()), settings.project);
const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
assert.equal(hash(process.execPath), settings.runtimeSha256);
for (const key of Object.keys(process.env)) assert(!key.startsWith("HUGR_FABRIC_"), `native override leaked: ${key}`);
assert.equal(process.env.NODE_PATH, undefined, "NODE_PATH can redirect the installed import");
const installed = realpathSync(createRequire(import.meta.url).resolve("hugr-fabric"));
assert.equal(installed, settings.files.main.path, "SDK resolution escaped the K9 consumer");
const requireInstalled = createRequire(installed);
const { nativePackageName } = requireInstalled("./npm-names.cjs");
const addon = realpathSync(requireInstalled.resolve(nativePackageName(settings.id)));
assert.equal(addon, settings.files.addon.path);
for (const file of Object.values(settings.files)) assert.equal(hash(file.path), file.sha256, `installed file changed: ${file.path}`);
const { default: fabric } = await import("hugr-fabric");
register(settings.registry, "acceptance-host", identity(process.pid));
const fixture = join(dirname(process.argv[2]), "fixture.py");
const observer = await witness(settings.python.path, fixture, settings.registry);
const receipt = { status: "running", runtime, runtimePath: realpathSync(process.execPath),
  runtimeVersion: globalThis.Deno ? Deno.version.deno : process.versions.bun ?? process.versions.node,
  runtimeSha256: hash(process.execPath), installed, addon, sentinel: observer.sentinel, cases: [] };

async function bounded(promise, milliseconds, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} exceeded ${milliseconds} ms`)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}

function readyFile(file) {
  return new Promise((resolve, reject) => {
    const watcher = watch(dirname(file), check);
    const timer = setTimeout(() => finish(new Error("tree readiness marker was not written")), 5_000);
    function finish(error, value) {
      clearTimeout(timer);
      watcher.close();
      if (error) reject(error);
      else resolve(value);
    }
    function check() {
      try {
        if (existsSync(file)) finish(null, JSON.parse(readFileSync(file, "utf8")));
      } catch (error) { finish(error); }
    }
    watcher.on("error", finish);
    check();
  });
}

function collect(child) {
  const lines = [];
  const waiting = new Set();
  let ended = false;
  let failure;
  const done = (async () => {
    for await (const line of child.lines()) {
      assert(!line.lostBefore, "stream lost bytes before an observed line");
      lines.push(line);
      for (const notify of [...waiting]) notify();
    }
    ended = true;
    for (const notify of [...waiting]) notify();
  })();
  done.catch((error) => { failure = error; for (const notify of [...waiting]) notify(); });
  return {
    lines, done,
    async line(prefix, stream, from = 0) {
      let notify;
      try {
        return await bounded(new Promise((resolve, reject) => {
          notify = () => {
            const found = lines.find((line, index) => index >= from && line.stream === stream && line.text.startsWith(prefix));
            if (failure) reject(failure);
            else if (found) resolve(found.text.slice(prefix.length));
            else if (ended) reject(new Error(`stream ended before ${prefix}`));
          };
          waiting.add(notify);
          notify();
        }), 5_000, `stream marker ${prefix}`);
      } finally { waiting.delete(notify); }
    },
  };
}

async function pin(marker, count, child) {
  const members = marker.members;
  assert.equal(members.length, count);
  assert.equal(new Set(members.map((member) => member.pid)).size, count);
  if (child) assert.equal(members[0].pid, child.pid);
  const session = members[0].pid;
  for (let index = 0; index < members.length; index++) {
    assert.equal(members[index].sessionId, session, "workload escaped the SDK POSIX session");
    assert(members[index].uids.every((uid) => uid === process.getuid()), "fixture user changed");
    if (index) assert.equal(members[index].parentPid, members[index - 1].pid, "fixture is not a three-generation tree");
  }
  assert.notEqual(observer.sentinel.sessionId, session, "sentinel is inside the SDK tree");
  assertAlive(members);
  const native = sessionMembers(session);
  assert.deepEqual(native.map((member) => `${member.pid}:${member.birth}`).sort(),
    members.map((member) => `${member.pid}:${member.birth}`).sort(), "OS session membership differs from ready identities");
  const pinned = await observer.ask("pin", members);
  assert.equal(pinned.states.length, count);
  assert(pinned.states.every((state) => !state.exited), "absence oracle passed while fixture was alive");
  let sdk;
  if (child) {
    sdk = await bounded(child.processes(), 5_000, "live SDK membership");
    assert.deepEqual(sdk.map((member) => member.pid).sort((a, b) => a - b), members.map((member) => member.pid).sort((a, b) => a - b));
  }
  return { members, native, pidfdsBefore: pinned.states, sdk };
}

async function gone(before, child) {
  // No post-stop grace period or cleanup precedes either independent absence assertion.
  const native = assertGone(before.members);
  const pinned = await observer.ask("state", before.members);
  assert.equal(pinned.states.length, before.members.length);
  assert(pinned.states.every((state) => state.exited), "SDK completed before a pinned process exited");
  if (child) assert.deepEqual(await bounded(child.processes(), 5_000, "empty SDK membership"), []);
  return { native, pidfdsAfter: pinned.states, outsideSentinelAlive: true };
}

async function scenario(name, execute) {
  const start = performance.now();
  try {
    receipt.cases.push({ name, status: "pass", ...await execute(), milliseconds: performance.now() - start });
  } catch (error) {
    receipt.cases.push({ name, status: "failed", error: error.stack ?? error.message, milliseconds: performance.now() - start });
    throw error;
  } finally { writeFileSync(settings.result, JSON.stringify(receipt, null, 2) + "\n"); }
}

try {
  await scenario("finite-output-and-nonzero", async () => {
    const results = [];
    for (const code of [0, 7]) {
      const result = await bounded(fabric.run(settings.python.path, [fixture, "finite", String(code)], { timeoutMs: 5_000 }), 8_000, "finite run");
      assert.equal(result.reason, "exit");
      assert.equal(result.exitCode, code);
      assert.equal(result.signal, null);
      assert.equal(result.success, code === 0);
      assert.equal(result.stdout, "installed stdout\n");
      assert.equal(result.stderr, "installed stderr\n");
      results.push(result);
    }
    return { results };
  });

  await scenario("typed-startup-errors", async () => {
    const missing = join(settings.project, "no-such-installed-sdk-command");
    assert(!existsSync(missing));
    const errors = [];
    const expected = (error) => {
      assert(error instanceof Error && error instanceof fabric.FabricError);
      assert.equal(error.code, "NOT_FOUND");
      errors.push({ name: error.name, code: error.code, message: error.message });
      return true;
    };
    assert.throws(() => fabric.spawn(missing), expected, "spawn must throw synchronously");
    await assert.rejects(fabric.run(missing), expected, "run must reject with the typed startup error");
    return { errors };
  });

  await scenario("timeout-tree-absence", async () => {
    const markerPath = join(dirname(process.argv[2]), "timeout-ready.json");
    const controller = new AbortController();
    const start = performance.now();
    const pending = fabric.run(settings.python.path, [fixture, "tree", settings.registry, markerPath],
      { timeoutMs: 8_000, graceMs: 100, signal: controller.signal });
    let settled = false;
    pending.finally(() => { settled = true; }).catch(() => {});
    try {
      const marker = await readyFile(markerPath);
      assert.equal(marker.event, "tree-ready");
      const before = await pin(marker, 3);
      const result = await bounded(pending, 12_000, "whole-tree timeout");
      const after = await gone(before);
      const elapsed = performance.now() - start;
      assert(elapsed >= 7_900 && elapsed < 13_000, `timeout outside its bounded observation: ${elapsed}`);
      assert.equal(result.reason, "timeout");
      assert.equal(result.success, false);
      assert.equal(result.stderr, "FABRIC_TREE_STDERR\n");
      assert.deepEqual(JSON.parse(result.stdout.trim().replace(/^FABRIC_READY /, "")), marker);
      return { before, after, result, elapsed };
    } finally {
      if (!settled) { controller.abort(); await bounded(pending.catch(() => null), 10_000, "failed timeout-case shutdown"); }
    }
  });

  await scenario("streaming-stop-tree-absence", async () => {
    const child = fabric.spawn(settings.python.path, [fixture, "tree", settings.registry], { timeoutMs: 15_000, graceMs: 100 });
    const stream = collect(child);
    const marker = JSON.parse(await stream.line("FABRIC_READY ", "stdout"));
    assert.equal(marker.event, "tree-ready");
    await stream.line("FABRIC_TREE_STDERR", "stderr");
    const before = await pin(marker, 3, child);
    const exit = await bounded(child.stop(), 5_000, "streamed tree stop");
    const after = await gone(before, child);
    assert.equal(exit.reason, "killed");
    assert.equal(exit.success, false);
    await bounded(stream.done, 5_000, "stream EOF after stop");
    assert.deepEqual(child.droppedBytes, { stdout: 0, stderr: 0 });
    return { before, after, exit, lines: stream.lines };
  });

  await scenario("pty-input-resize-and-absence", async () => {
    const child = fabric.spawn(settings.python.path, [fixture, "tty", settings.registry],
      { pty: { cols: 91, rows: 29 }, timeoutMs: 15_000, graceMs: 100 });
    const stream = collect(child);
    const marker = JSON.parse(await stream.line("FABRIC_READY ", "pty"));
    assert.equal(marker.event, "pty-ready");
    assert.deepEqual(marker.tty, [true, true, true]);
    assert.equal(marker.cols, 91);
    assert.equal(marker.rows, 29);
    const before = await pin(marker, 1, child);
    await child.write("ping-installed-sdk\n");
    assert.equal(await stream.line("FABRIC_PONG ", "pty"), "installed-sdk");
    const resize = await bounded((async () => {
      const from = stream.lines.length;
      child.resize(103, 37);
      // Resize queues a supervisor request; a later stdin write is not its completion barrier.
      const resizeEvent = JSON.parse(await stream.line("FABRIC_RESIZED ", "pty", from));
      assert.deepEqual(resizeEvent, { signal: "SIGWINCH", cols: 103, rows: 37 });
      await child.write("size\n");
      const resized = JSON.parse(await stream.line("FABRIC_SIZE ", "pty", from));
      assert.deepEqual(resized, { cols: 103, rows: 37 });
      return { resizeEvent, resized };
    })(), 5_000, "PTY resize event and size confirmation");
    const exit = await bounded(child.stop(), 5_000, "PTY stop");
    const after = await gone(before, child);
    assert.equal(exit.reason, "killed");
    assert.equal(exit.success, false);
    await bounded(stream.done, 5_000, "PTY EOF after stop");
    assert(stream.lines.every((line) => line.stream === "pty"));
    assert.deepEqual(child.droppedBytes, { stdout: 0, stderr: 0 });
    return { before, after, initial: { cols: marker.cols, rows: marker.rows, tty: marker.tty }, ...resize, exit, lines: stream.lines };
  });
  receipt.status = "pass";
} catch (error) {
  receipt.status = "failed";
  receipt.error = error.stack ?? error.message;
  process.exitCode = 1;
} finally {
  try {
    await observer.ask("cleanup");
    receipt.cleanup = receipt.status === "pass" ? "pass" : "unconfirmed";
    receipt.cleanupScope = "pidfd-pinned ready identities";
  } catch (error) {
    receipt.cleanup = "failed";
    receipt.status = "failed";
    receipt.cleanupError = error.stack ?? error.message;
    process.exitCode = 1;
  }
  try { await observer.close(); }
  catch (error) {
    receipt.cleanup = "failed";
    receipt.status = "failed";
    receipt.witnessCloseError = error.stack ?? error.message;
    process.exitCode = 1;
  }
  writeFileSync(settings.result, JSON.stringify(receipt, null, 2) + "\n");
  process.stdout.write("FABRIC_INSTALLED_SDK_COMMON=" + JSON.stringify(receipt) + "\n");
}
