// Hosted scratch control. Only the public spawn API starts real processes.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.platform, "darwin");
assert.equal(process.arch, "arm64");

const input = isMainThread ? process.argv.slice(2) : workerData;
assert.equal(input.length, 4);
const [binding, addon, supervisor] = input.slice(0, 3).map((path) => resolve(path));
const capability = input[3];
assert(["packed", "legacy"].includes(capability));

const omni = createRequire(import.meta.url)(binding);
const routes = [];
const dlopen = process.dlopen;
process.dlopen = function capture(module, ...args) {
  const result = Reflect.apply(dlopen, this, [module, ...args]);
  const native = module.exports;
  assert.equal(typeof native.spawnPackedEnv === "function", capability === "packed");
  module.exports = Object.create(native);
  for (const key of ["spawn", "spawnPackedEnv"]) {
    if (typeof native[key] !== "function") continue;
    Object.defineProperty(module.exports, key, { value: (...args) => {
      routes.push(key === "spawnPackedEnv" ? "packed" : "legacy");
      return Reflect.apply(native[key], native, args);
    } });
  }
  return result;
};
try {
  omni.configure({ addon, supervisor });
} finally {
  process.dlopen = dlopen;
}

const key = "OMNI_ENV_CONTROL";
const actualRoute = capability === "packed" ? "packed" : "legacy";
const read = async (keys, options, route = actualRoute, changeArgs) => {
  const before = routes.length;
  const args = ["-e",
    "process.stdout.write(JSON.stringify(process.argv.slice(1).map(key => Object.hasOwn(process.env, key) ? process.env[key] : null)))", ...keys];
  changeArgs?.(args);
  const child = omni.spawn(process.execPath, args, options);
  const chunks = [];
  for await (const chunk of child.output) {
    assert.equal(chunk.lostBefore ?? 0, 0);
    chunks.push(chunk.data);
  }
  assert.equal((await child.wait()).exitCode, 0);
  assert.deepEqual(routes.slice(before), [route]);
  return JSON.parse(chunks.join(""));
};

const original = process.env;
const initial = original[key];
try {
  if (!isMainThread) {
    assert.equal(initial, "worker-only");
    assert.deepEqual(await read([key]), [initial]);
  }
  original[key] = isMainThread ? "parent=雪🐾" : "worker=雪🐾";
  assert.deepEqual(await read([key]), [original[key]]);
  original[key] += "=fresh";
  assert.deepEqual(await read([key]), [original[key]]);
  assert.deepEqual(await read([key], { cwd: process.cwd() }, "legacy"), [original[key]]);
  assert.deepEqual(await read([key], { env: { [key]: "override" } }, "legacy"), ["override"]);
  assert.deepEqual(await read([key], { env: { [key]: null } }, "legacy"), [null]);
  assert.deepEqual(await read([key], { inheritEnv: false }, "legacy"), [null]);

  const optionReads = [];
  const option = {
    get inheritEnv() { optionReads.push("inheritEnv"); return undefined; },
    get env() { optionReads.push("env"); return undefined; },
    get cwd() { optionReads.push("cwd"); return undefined; },
    get signal() { optionReads.push("signal"); return undefined; },
  };
  assert.deepEqual(await read([key], option, "legacy"), [original[key]]);
  assert.deepEqual(optionReads, ["inheritEnv", "env", "inheritEnv", "env", "cwd", "signal", "signal"]);

  const inherited = "OMNI_ENV_CONTROL_INHERITED";
  const installInherited = () => Object.defineProperty(Object.prototype, inherited, {
    configurable: true, enumerable: true, value: "during-spawn",
  });
  const checkInherited = async (options, changeArgs) => {
    try {
      assert.deepEqual(await read([key, inherited], options, "legacy", changeArgs), [original[key], "during-spawn"]);
    } finally {
      delete Object.prototype[inherited];
    }
  };
  await checkInherited({ get cwd() { installInherited(); return undefined; } });
  await checkInherited(undefined, (args) => {
    Object.defineProperty(args, 2, { get() { installInherited(); return key; } });
  });
  Object.defineProperty(Object.prototype, "cwd", {
    configurable: true, get() { installInherited(); return undefined; },
  });
  try {
    await checkInherited();
  } finally {
    delete Object.prototype.cwd;
  }

  let environmentReads = 0;
  process.env = new Proxy({ ...original }, {
    get(target, name) {
      if (name === key) ++environmentReads;
      return Reflect.get(target, name);
    },
  });
  assert.deepEqual(await read([key]), [original[key]]);
  assert.equal(environmentReads, 1);

  const unusual = { ...original, ["__proto__"]: "ignored", ["bad=name"]: "ignored", "": "ignored", ["bad\0name"]: "ignored" };
  Object.defineProperty(unusual, "OMNI_NON_ENUM", { value: "ignored" });
  process.env = unusual;
  assert.deepEqual(await read([key, "__proto__", "bad", "", "OMNI_NON_ENUM"], undefined, "legacy"), [original[key], null, null, null, null]);

  const numeric = { ...original, 1: "one", 2: "two" };
  process.env = new Proxy(numeric, {
    ownKeys(target) {
      return ["2", "1", ...Reflect.ownKeys(target).filter((name) => name !== "1" && name !== "2")];
    },
  });
  // The legacy Node 22 addon does not pass array-index property names to the child.
  assert.deepEqual(await read(["1", "2"], undefined, "legacy"), [null, null]);

  process.env = { ...original, ["OMNI_\ud800"]: "lossy", ["OMNI_\ufffd"]: "replacement" };
  assert.deepEqual(await read(["OMNI_\ufffd"], undefined, "legacy"), ["replacement"]);
  const before = routes.length;
  assert.throws(() => omni.spawn(process.execPath, [], { env: "invalid" }), (error) => error.code === "INVALID_ARGUMENT");
  process.env = { ...original, [key]: "bad\0value" };
  assert.throws(() => omni.spawn(process.execPath, [], undefined), (error) => error.code === "INVALID_ARGUMENT");
  assert.deepEqual(routes.slice(before), ["legacy", "legacy"]);
} finally {
  process.env = original;
  if (initial === undefined) delete original[key]; else original[key] = initial;
}

if (!isMainThread) {
  parentPort.postMessage({ worker: true, packed: routes.filter((x) => x === "packed").length });
} else {
  const receipt = await new Promise((ok, fail) => {
    const worker = new Worker(import.meta.filename, { workerData: input, env: { ...original, [key]: "worker-only" } });
    let result;
    worker.once("message", (message) => { result = message; });
    worker.once("error", fail);
    worker.once("exit", (code) => {
      if (code === 0 && result?.worker) ok(result);
      else fail(new Error(`Worker did not finish the environment control (exit ${code})`));
    });
  });
  assert.equal(original[key], initial);
  const packed = routes.filter((x) => x === "packed").length;
  assert.equal(packed, capability === "packed" ? 3 : 0);
  assert.equal(receipt.packed, capability === "packed" ? 4 : 0);
  console.log("OMNI_DARWIN_ENV=" + JSON.stringify({ capability, packed, worker: receipt.worker, legacy: routes.length - packed }));
}
