// Loader policy controls run on Linux using a simulated platform and native addon. These are not Windows/macOS
// runtime or ABI qualification: installed SDK cases and native target runs provide those separate receipts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { posix, win32 } from "node:path";
import test from "node:test";
import { Script } from "node:vm";
import { PLATFORMS } from "../npm/pack.mjs";
import { nativePackageName } from "../npm-names.cjs";
import { makeSpawnWithOutput } from "../preclaimed.cjs";

const source = readFileSync(new URL("../index.js", import.meta.url), "utf8");

function loader(id = "win32-x64-msvc", { env = {}, installed = true, checkout = false, failFirstLoad = false } = {}) {
  const platform = PLATFORMS[id];
  const paths = platform.os === "win32" ? win32 : posix;
  const project = platform.os === "win32" ? "C:\\consumer with spaces" : "/consumer with spaces";
  const nodeDir = paths.join(project, "node_modules", "hugr-fabric");
  const packageName = id === "win32-x64-msvc" ? "@gmhs/hugr-fabric-win32-x64-msvc" : `hugr-fabric-${id}`;
  const addon = paths.join(project, "node_modules", packageName, "hugr-fabric.node");
  const supervisor = paths.join(paths.dirname(addon), `hugr-fabric-supervisor${platform.os === "win32" ? ".exe" : ""}`);
  const built = paths.join(project, "target", "debug", platform.lib);
  const loaded = [];
  const configured = [];
  const defaults = [];
  const lookups = [];
  const require = (name) => {
    if (name === "./npm-names.cjs") return { nativePackageName };
    if (name === "./preclaimed.cjs") return { makeSpawnWithOutput };
    if (name === "node:path") return paths;
    if (name === "node:fs") return {
      existsSync: (path) => checkout && path === built,
      readFileSync: (path) => {
        assert.equal(path, "/usr/bin/ldd");
        return platform.libc === "musl" ? "musl" : "GNU C Library";
      },
    };
    throw new Error(`unexpected require: ${name}`);
  };
  require.resolve = (name) => {
    lookups.push(name);
    assert.equal(name, packageName);
    if (!installed) throw new Error("platform package not installed");
    return addon;
  };
  const module = { exports: {} };
  const process = { platform: platform.os, arch: platform.cpu, env: { ...env }, dlopen: (target, path) => {
    loaded.push(path);
    if (failFirstLoad && loaded.length === 1) throw new Error("controlled addon load failure");
    target.exports = { setup() {}, configure: (path) => configured.push(path), configureDefault: (path) => defaults.push(path) };
  } };
  new Script(source, { filename: "bindings/node/index.js" }).runInNewContext({ require, module, process, __dirname: nodeDir, Buffer });
  return { api: module.exports, addon, supervisor, built, loaded, configured, defaults, lookups, paths };
}

for (const id of Object.keys(PLATFORMS)) {
  test(`H2 loader policy simulation: installed ${id} selects its packaged supervisor`, () => {
    const host = loader(id);
    host.api.configure({});
    assert.deepEqual(host.loaded, [host.addon]);
    assert.deepEqual(host.configured, []);
    assert.deepEqual(host.defaults, [host.supervisor]);
  });
}

test("H2 loader policy simulation: configured supervisor wins over environment and installed package", () => {
  const host = loader("win32-x64-msvc", { env: { HUGR_FABRIC_SUPERVISOR: "C:\\from-env\\supervisor.exe" } });
  const wanted = "C:\\configured\\supervisor.exe";
  host.api.configure({ supervisor: wanted });
  assert.deepEqual(host.loaded, [host.addon]);
  assert.deepEqual(host.configured, [wanted]);
  assert.deepEqual(host.defaults, []);
});

test("H2 loader policy simulation: environment supervisor wins over installed package", () => {
  const wanted = "C:\\from-env\\supervisor.exe";
  const host = loader("win32-x64-msvc", { env: { HUGR_FABRIC_SUPERVISOR: wanted } });
  host.api.configure({});
  assert.deepEqual(host.configured, [wanted]);
  assert.deepEqual(host.defaults, []);
});

for (const from of ["configure", "environment"]) {
  test(`H2 loader policy simulation: ${from} addon grants no automatic sibling or installed-package trust`, () => {
    const addon = "C:\\shared extraction\\hugr-fabric.node";
    const host = loader("win32-x64-msvc", { env: from === "environment" ? { HUGR_FABRIC_ADDON: addon } : {} });
    host.api.configure(from === "configure" ? { addon } : {});
    assert.deepEqual(host.loaded, [addon]);
    assert.deepEqual(host.lookups, []);
    assert.deepEqual(host.configured, []);
    assert.deepEqual(host.defaults, []);
  });
}

test("H2 loader policy simulation: a custom addon still accepts an explicit supervisor", () => {
  const host = loader();
  const addon = "C:\\custom\\addon.node";
  const supervisor = "C:\\custom\\supervisor.exe";
  host.api.configure({ addon, supervisor });
  assert.deepEqual(host.loaded, [addon]);
  assert.deepEqual(host.configured, [supervisor]);
  assert.deepEqual(host.defaults, []);
});

test("H2 loader policy simulation: a checkout addon is not an installed platform package", () => {
  const host = loader("win32-x64-msvc", { installed: false, checkout: true });
  host.api.configure({});
  assert.deepEqual(host.loaded, [host.built]);
  assert.deepEqual(host.configured, []);
  assert.deepEqual(host.defaults, []);
});

test("H2 loader policy simulation: a failed package load cannot lend its supervisor to a later custom addon", () => {
  const host = loader("win32-x64-msvc", { failFirstLoad: true });
  assert.throws(() => host.api.configure({}), /controlled addon load failure/);
  const addon = "C:\\later explicit\\addon.node";
  host.api.configure({ addon });
  assert.deepEqual(host.loaded, [host.addon, addon]);
  assert.deepEqual(host.configured, []);
  assert.deepEqual(host.defaults, []);
});
