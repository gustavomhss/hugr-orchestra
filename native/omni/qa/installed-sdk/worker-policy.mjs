// Node-only installed-package regression: a default Worker must retain the main Env's explicit supervisor.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { chmodSync, copyFileSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { assertAlive, assertGone, identity, register, witness } from "./identity.mjs";

assert.equal(process.env.GITHUB_ACTIONS, "true", "installed Worker policy runs only on GitHub Actions");
assert.equal(process.platform, "linux");
assert(!process.versions.bun && !globalThis.Deno, "this receipt qualifies the Node Worker harness only");
const settingsPath = isMainThread ? process.argv[2] : workerData.settingsPath;
const mode = isMainThread ? process.argv[3] : workerData.mode;
assert(["before-start", "after-start"].includes(mode));
const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
assert.equal(realpathSync(process.execPath), settings.runtimePath);
assert.equal(realpathSync(createRequire(import.meta.url).resolve("hugr-fabric")), settings.files.main.path);
assert.equal(hash(settings.files.main.path), settings.files.main.sha256);
for (const key of Object.keys(process.env)) assert(!key.startsWith("HUGR_FABRIC_"), `native override leaked: ${key}`);
const { default: fabric } = await import("hugr-fabric");

async function bounded(promise, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} exceeded 5 seconds`)), 5_000);
    })]);
  } finally { clearTimeout(timer); }
}

async function hold(role) {
  const child = fabric.spawn(settings.runtimePath, ["-e", "console.log('WORKER_POLICY_READY'); setInterval(() => {}, 1000);"],
    { timeoutMs: 20_000, graceMs: 100 });
  const member = identity(child.pid);
  register(settings.registry, `${mode}-${role}`, member);
  const ready = (async () => {
    for await (const line of child.lines()) {
      assert(!line.lostBefore);
      if (line.stream === "stdout" && line.text === "WORKER_POLICY_READY") return;
    }
    throw new Error("worker policy child exited before readiness");
  })();
  try { await bounded(ready, "worker policy readiness"); }
  catch (error) { await bounded(child.stop(), "failed readiness cleanup"); throw error; }
  assertAlive([member]);
  return { child, member, stopped: false };
}

async function message(worker, expected) {
  const [value] = await bounded(once(worker, "message"), `Worker ${expected}`);
  assert.equal(value.stage, expected);
  return value;
}

if (!isMainThread) {
  let held;
  try {
    // This loads the installed package's default in a new Env, with no explicit path in this Worker.
    fabric.configure({});
    parentPort.postMessage({ stage: "loaded" });
    assert.equal((await bounded(once(parentPort, "message"), "spawn command"))[0], "spawn");
    held = await hold("worker-child");
    parentPort.postMessage({ stage: "running", member: held.member });
    assert.equal((await bounded(once(parentPort, "message"), "stop command"))[0], "stop");
    const exit = await bounded(held.child.stop(), "Worker child stop");
    const after = assertGone([held.member]);
    held.stopped = true;
    assert.equal(exit.reason, "killed");
    parentPort.postMessage({ stage: "stopped", exit, after });
  } finally {
    if (held && !held.stopped) await bounded(held.child.stop(), "Worker failure cleanup");
    parentPort.close();
  }
} else {
  register(settings.registry, `${mode}-worker-policy-host`, identity(process.pid));
  const qa = dirname(settingsPath);
  const custom = join(qa, `explicit-supervisor-${mode}`);
  copyFileSync(settings.files.supervisor.path, custom);
  chmodSync(custom, 0o700);
  assert.notEqual(realpathSync(custom), settings.files.supervisor.path);
  assert.equal(hash(custom), settings.files.supervisor.sha256);
  const result = { name: `explicit-supervisor-${mode}`, status: "running", runtime: "node",
    customSupervisor: { path: realpathSync(custom), sha256: hash(custom) }, packageSupervisor: settings.files.supervisor };
  const observer = await witness(settings.python.path, join(qa, "fixture.py"), settings.registry);
  let main;
  let worker;
  let workerExited = false;
  let workerError;
  function supervisor(member) {
    const root = assertAlive([member])[0];
    const native = identity(root.parentPid);
    assert(native, "supervisor parent is absent");
    assertAlive([native]);
    assert.equal(native.parentPid, process.pid, "supervisor is not owned by this fresh Node host");
    const executable = realpathSync(`/proc/${native.pid}/exe`);
    const sha256 = hash(`/proc/${native.pid}/exe`);
    assert.equal(executable, realpathSync(custom), "Worker default displaced the explicit supervisor executable");
    assert.equal(sha256, settings.files.supervisor.sha256, "executing supervisor differs from the installed binary");
    assertAlive([native]);
    register(settings.registry, `${mode}-supervisor`, native);
    return { identity: native, executable, sha256 };
  }
  try {
    fabric.configure({ supervisor: custom });
    if (mode === "after-start") main = await hold("main-child");
    worker = new Worker(new URL(import.meta.url), { workerData: { settingsPath, mode } });
    worker.on("error", (error) => { workerError = error; });
    const exited = new Promise((resolve) => worker.once("exit", (code) => { workerExited = true; resolve(code); }));
    await message(worker, "loaded");
    const running = message(worker, "running");
    worker.postMessage("spawn");
    const fromWorker = await running;
    const workerSupervisor = supervisor(fromWorker.member);
    if (!main) main = await hold("main-child");
    const mainSupervisor = supervisor(main.member);
    assert.equal(mainSupervisor.identity.pid, workerSupervisor.identity.pid, "JS environments did not share one supervisor");
    assert.equal(mainSupervisor.identity.birth, workerSupervisor.identity.birth);
    const members = [main.member, fromWorker.member];
    const pins = await observer.ask("pin", members);
    assert.equal(pins.states.length, 2);
    assert(pins.states.every((state) => !state.exited));
    const mainExit = await bounded(main.child.stop(), "main child stop");
    const mainAfter = assertGone([main.member]);
    main.stopped = true;
    assert.equal(mainExit.reason, "killed");
    const stopped = message(worker, "stopped");
    worker.postMessage("stop");
    const workerStop = await stopped;
    const after = assertGone(members);
    const gone = await observer.ask("state", members);
    assert.equal(gone.states.length, 2);
    assert(gone.states.every((state) => state.exited));
    assert.equal(await bounded(exited, "Worker exit"), 0);
    assert.equal(workerError, undefined);
    Object.assign(result, { status: "pass", mainSupervisor, workerSupervisor, members, pidfdsBefore: pins.states,
      mainExit, mainAfter, workerStop, after, pidfdsAfter: gone.states, outsideSentinelAlive: true });
  } catch (error) {
    result.status = "failed";
    result.error = error.stack ?? error.message;
    process.exitCode = 1;
  } finally {
    try {
      if (main && !main.stopped) await bounded(main.child.stop(), "main failure cleanup");
      if (worker && !workerExited) await bounded(worker.terminate(), "Worker failure cleanup");
      await observer.ask("cleanup");
      result.cleanup = result.status === "pass" ? "pass" : "unconfirmed";
    } catch (error) {
      result.cleanup = "unconfirmed";
      result.status = "failed";
      result.cleanupError = error.stack ?? error.message;
      process.exitCode = 1;
    }
    try { await observer.close(); }
    catch (error) {
      result.cleanup = "unconfirmed";
      result.status = "failed";
      result.witnessCloseError = error.stack ?? error.message;
      process.exitCode = 1;
    }
    writeFileSync(join(qa, `worker-${mode}.json`), JSON.stringify(result, null, 2) + "\n");
    process.stdout.write("FABRIC_INSTALLED_WORKER_POLICY=" + JSON.stringify(result) + "\n");
  }
}
