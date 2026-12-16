"use strict";
const assert = require("node:assert/strict");
const { spawn, execFile } = require("node:child_process");
const { once } = require("node:events");
const { existsSync, mkdirSync, readFileSync, realpathSync, statSync, watch, writeFileSync } = require("node:fs");
const net = require("node:net");
const { join } = require("node:path");
const { createInterface } = require("node:readline");
const { after, test } = require("node:test");
const { promisify } = require("node:util");

assert.equal(process.env.FABRIC_SERVICE_CI, "1", "run via scripts/service-ci.mjs on Actions");
const cli = process.env.FABRIC_TEST_CLI;
const binary = process.env.FABRIC_TEST_SERVICE;
const testRoot = process.env.FABRIC_TEST_ROOT;
assert(testRoot, "the acceptance fixtures need a private test root");
const phases = [];
const execute = promisify(execFile);

async function command(file, args) {
  return execute(file, args, { timeout: 10_000, maxBuffer: 1024 * 1024 });
}

async function fabric(state, args) {
  const result = await command(cli, [...args, "--state-dir", state, "--json"]);
  return JSON.parse(result.stdout);
}

async function firstLine(child) {
  const reader = createInterface({ input: child.stdout });
  try {
    const [line] = await once(reader, "line", { signal: AbortSignal.timeout(10_000) });
    return line;
  } finally {
    reader.close();
  }
}

async function fixture() {
  const child = spawn(process.execPath, ["-e",
    "process.stdout.write('fixture-ready\\n');process.stdin.resume();"],
  { stdio: ["pipe", "pipe", "pipe"] });
  assert.equal(await firstLine(child), "fixture-ready");
  return child;
}

async function waitExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await once(child, "exit", { signal: AbortSignal.timeout(10_000) });
}

async function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGKILL");
  await waitExit(child);
}

function alive(child) {
  assert.equal(child.exitCode, null, "independent fixture exited");
  assert.equal(child.signalCode, null, "independent fixture received a terminating signal");
  process.kill(child.pid, 0);
}

async function daemon(state) {
  const child = spawn(binary, ["serve", "--state-dir", state], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (data) => { stderr += data; });
  try {
    const ready = JSON.parse(await firstLine(child));
    assert.equal(ready.event, "ready");
    assert.equal(ready.pid, child.pid);
    assert.equal(ready.socket, join(state, "service.sock"));
    return child;
  } catch (error) {
    await terminate(child);
    throw new Error("Daemon readiness failed: " + stderr, { cause: error });
  }
}

function request(state, message) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(join(state, "service.sock"));
    let buffer = "";
    socket.setTimeout(5_000, () => socket.destroy(new Error("service response timeout")));
    socket.once("error", reject);
    socket.once("connect", () => socket.write(JSON.stringify(message) + "\n"));
    socket.on("data", (data) => {
      buffer += data.toString("utf8");
      if (!buffer.includes("\n")) return;
      socket.end();
      try { resolve(JSON.parse(buffer.split("\n")[0])); } catch (error) { reject(error); }
    });
    socket.once("end", () => {
      if (!buffer.includes("\n")) reject(new Error("service ended without a complete response"));
    });
  });
}

function observed(list, child) {
  const item = list.processes.find((entry) => entry.pid === child.pid);
  assert(item, "independently launched fixture must be in the inventory");
  assert.equal(item.mode, "observed");
  assert.equal(item.capabilities.observation, true);
  assert.equal(item.capabilities.treeStop, false);
  assert.equal(item.capabilities.stdio, false);
  assert.equal(typeof item.birth, "string");
  assert.equal(list.coverage.scope, "current-user");
  assert.equal(list.coverage.managed, 0);
  return item;
}

function waitForSocket(state) {
  const socket = join(state, "service.sock");
  if (existsSync(socket)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const watcher = watch(state);
    const deadline = setTimeout(() => finish(new Error("installed service did not bind its socket")), 10_000);
    function finish(error) {
      clearTimeout(deadline);
      watcher.close();
      if (error) reject(error); else resolve();
    }
    watcher.on("error", finish);
    watcher.on("change", () => { if (existsSync(socket)) finish(); });
    if (existsSync(socket)) finish();
  });
}

test("installed daemon discovers external processes and signals only the identified process", { timeout: 40_000 }, async () => {
  const state = join(testRoot, "daemon state");
  const sentinel = await fixture();
  const target = await fixture();
  let service;
  try {
    service = await daemon(state);
    const status = await fabric(state, ["status"]);
    assert.equal(status.service.pid, service.pid);
    assert.equal(status.sample.stale, false);
    const list = await fabric(state, ["ps"]);
    const retained = observed(list, sentinel);
    const disposable = observed(list, target);
    const invalid = await request(state, { v: 2, op: "unknown-operation" });
    assert.equal(invalid.ok, false);
    assert.equal(typeof invalid.error.code, "string");
    const differentBirth = retained.birth + "-stale";
    const stale = await request(state, { v: 2, op: "signal", identity: { pid: sentinel.pid, birth: differentBirth }, signal: "term" });
    assert.equal(stale.ok, false);
    alive(sentinel);
    assert.equal(disposable.capabilities.signal, "pidfd");
    const sent = await fabric(state, ["signal", disposable.pid + ":" + disposable.birth]);
    assert.equal(sent.outcome, "signal-sent");
    assert.equal(sent.scope, "individual");
    await waitExit(target);
    alive(sentinel);
    service.kill("SIGTERM");
    await waitExit(service);
    alive(sentinel);
    service = await daemon(state);
    const restarted = await fabric(state, ["status"]);
    assert.equal(restarted.service.pid, service.pid);
    alive(sentinel);
    phases.push({ name: "daemon", inventory: "external-observed", identityMismatchRejected: true,
      individualSignal: true, daemonRestart: true, independentProcessSurvived: true });
  } finally {
    await terminate(service);
    await terminate(target);
    await terminate(sentinel);
  }
});

test("real systemd user install and uninstall preserve independent processes and data", { timeout: 40_000 }, async () => {
  const state = join(testRoot, "installed state");
  mkdirSync(state, { mode: 0o700 });
  const kept = join(state, "user-note.txt");
  writeFileSync(kept, "keep this data\n");
  const sentinel = await fixture();
  const unit = join(process.env.HOME, ".config/systemd/user/hugr-fabric.service");
  let installed = false;
  try {
    const ready = waitForSocket(state);
    await fabric(state, ["install"]);
    installed = true;
    await ready;
    assert.equal((await command("systemctl", ["--user", "is-enabled", "hugr-fabric.service"])).stdout.trim(), "enabled");
    assert.equal((await command("systemctl", ["--user", "is-active", "hugr-fabric.service"])).stdout.trim(), "active");
    const status = await fabric(state, ["status"]);
    assert.equal(realpathSync("/proc/" + status.service.pid + "/exe"), binary, "systemd must launch the exact installed path, including literal $ and %");
    assert.equal(statSync(state).mode & 0o777, 0o700);
    assert.equal(statSync(join(state, "service.sock")).mode & 0o777, 0o600);
    observed(await fabric(state, ["ps"]), sentinel);
    await fabric(state, ["install"]);
    alive(sentinel);
    await fabric(state, ["uninstall"]);
    installed = false;
    await assert.rejects(command("systemctl", ["--user", "is-active", "hugr-fabric.service"]),
      (error) => /^(inactive|unknown)$/.test(error.stdout.trim()), "uninstall must stop the actual service");
    assert.equal(existsSync(unit), false);
    assert.equal(existsSync(join(state, "install.json")), false);
    assert.equal(readFileSync(kept, "utf8"), "keep this data\n");
    alive(sentinel);
    phases.push({ name: "systemd", install: true, repeatInstall: true, uninstall: true,
      privateSocket: true, independentProcessSurvived: true, existingDataPreserved: true });
  } finally {
    if (installed) await fabric(state, ["uninstall"]);
    await terminate(sentinel);
  }
});

after(() => {
  writeFileSync(process.env.FABRIC_TEST_RECEIPT, JSON.stringify({ phases }, null, 2) + "\n");
});
