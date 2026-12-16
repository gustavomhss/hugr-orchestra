// Qualify the npm archive in a fresh, relocated consumer, with no checkout fallback.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { candidate, install } from "./pack.mjs";
import { digest, supervisor } from "./stage.mjs";

const { values } = parseArgs({ options: {
  profile: { type: "string" }, host: { type: "string", default: "node" },
  executable: { type: "string" },
  "require-complete": { type: "boolean" }, // v1 is mandatory for every qualification.
  reuse: { type: "boolean" }, "observer-dir": { type: "string" },
} });
const { host } = values;
assert.ok(["node", "bun", "deno"].includes(host), "Unsupported host");
assert.ok(values.profile, "--profile must name a Cargo build directory");
const windows = process.platform === "win32";
const profile = resolve(values.profile);
const out = values["observer-dir"];
const archive = candidate(profile, values.reuse ?? (out ? "if-present" : false));
const observer = new URL("observer.mjs", import.meta.url);

function executable() {
  if (values.executable !== undefined) {
    assert.ok(isAbsolute(values.executable), "--executable must be an absolute runtime path");
    return values.executable;
  }
  if (host === "node") return process.execPath;
  if (!windows) return host;
  // npm may supply a Windows cmd shim. Dispatch only the runtime executable.
  for (const dir of process.env.PATH.split(delimiter)) {
    const names = host === "bun"
      ? ["../bun/bin/bun.exe", "../@oven/bun-windows-" + process.arch + "/bin/bun.exe"]
      : ["../deno/deno.exe", "../deno/bin/deno.exe", "../@deno/win32-" + process.arch + "/deno.exe"];
    for (const name of [host + ".exe", ...names]) {
      const path = resolve(dir, name);
      if (existsSync(path)) return path;
    }
  }
  throw new Error("Missing native " + host + ".exe on PATH");
}

function qualify() {
  const temp = mkdtempSync(join(tmpdir(), "Fabric TS "));
  try {
    const previous = candidate(profile, values.reuse, true);
    const original = join(temp, "original");
    install(previous, original);
    const incoming = join(temp, "incoming");
    const { installMs } = install(archive, incoming);
    const cwd = join(temp, "new location");
    renameSync(original, cwd);
    const fixture = windows ? "omni-fixture.exe" : "omni-fixture";
    copyFileSync(join(profile, fixture), join(cwd, fixture));
    copyFileSync(new URL("consumer.mjs", import.meta.url), join(cwd, "consumer.mjs"));
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      !/^(npm_|HUGR_FABRIC_|NODE_PATH$|NODE_OPTIONS$|BUN_INSTALL$|DENO_DIR$)/i.test(key)));
    env.DENO_DIR = join(temp, "deno");
    env.BUN_INSTALL_CACHE_DIR = join(temp, "bun");
    const flags = host === "deno"
      ? ["run", "--cached-only", "--node-modules-dir=manual", "--allow-read", "--allow-env", "--allow-ffi", "--allow-sys"]
      : host === "bun" ? ["--no-install"] : [];
    const command = executable();
    function run(...args) {
      const result = spawnSync(command, [...flags, "consumer.mjs", ...args], {
        cwd, env, stdio: "inherit", timeout: 75_000, windowsHide: true,
      });
      assert.ifError(result.error);
      assert.equal(result.signal, null);
      assert.equal(result.status, 0);
    }
    const modules = join(cwd, "node_modules");
    const retired = join(temp, "retired");
    run("--smoke");
    renameSync(modules, retired);
    renameSync(join(incoming, "node_modules"), modules);
    run();
    for (const name of ["fabric.node", supervisor]) {
      const file = join(modules, "hugr-fabric", name);
      const saved = join(temp, name);
      renameSync(file, saved);
      copyFileSync(join(cwd, fixture), file);
      run("--mixed");
      rmSync(file);
      renameSync(saved, file);
      assert.equal(digest(file), archive.info.hashes[name]);
    }
    renameSync(modules, join(incoming, "node_modules"));
    renameSync(retired, modules);
    run("--smoke");
    console.log(JSON.stringify({ case: "c1_npm_installed", host, executable: command, target: archive.info.target,
      revision: process.env.HUGR_PROOF_HEAD ?? process.env.GITHUB_SHA,
      ...archive.info.archive, installMs, relocated: true, offline: true,
      previous: previous.info.archive, previousSource: "same_native_candidate",
      cases: ["upgrade", "rollback", "mixed_supervisor", "mixed_addon"] }));
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (out) {
  const dir = resolve(out);
  install(archive, dir);
  copyFileSync(observer, join(dir, "observer.mjs"));
} else {
  qualify();
}
