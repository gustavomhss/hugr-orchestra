// Run the existing Rust core, contract and runner controls against the staged supervisor.
import assert from "node:assert/strict";
import { join } from "node:path";
import { realpathSync } from "node:fs";
import { environment, execute, fileIdentity, hash, inspectNative, success } from "./environment.mjs";
import { judgeRust, requiredSuites, rustInventory } from "./validation.mjs";

export function qualifyRust(ctx, receipt, out) {
  const env = { ...environment(), HUGR_FABRIC_SUPERVISOR: ctx.paths.supervisor };
  const command = (name, executable, args, boundMs = 900_000) => {
    const result = execute(ctx.root, out, name, executable, args, env, boundMs);
    receipt.preparation.push({ name, ...result.record });
    success(result.record);
    return result.stdout;
  };
  const version = command("rust-version", "rustc", ["-vV"], 30_000);
  assert(version.split(/\r?\n/).includes("host: " + ctx.triple), "Rust host is not the native CPU/libc");
  const sysroot = command("rust-sysroot", "rustc", ["--print", "sysroot"], 30_000).trim();
  receipt.runtime = { name: "rust", version: version.trim(), os: ctx.host.os, cpu: ctx.host.cpu,
    libc: ctx.host.libc, ...fileIdentity(join(sysroot, "bin/rustc")) };
  const fixtureBuild = command("build-fixture", "cargo", ["build", "--locked", "--target", ctx.triple,
    "-p", "omni-fixture", "--message-format=json"]);
  const fixture = artifacts(fixtureBuild).filter((item) => item.target.name === "omni-fixture" && item.target.kind.includes("bin"));
  assert.equal(fixture.length, 1, "fixture build must identify exactly one executable");
  assert.equal(realpathSync(fixture[0].executable), realpathSync(ctx.fixturePath), "fixture is outside the expected native target/profile");
  receipt.fixture = { ...fileIdentity(ctx.fixturePath), binary: inspectNative(ctx.fixturePath, ctx.platform, { executable: true }) };
  const built = command("build-tests", "cargo", ["test", "--locked", "--target", ctx.triple, "-p", "hugr-fabric",
    "--lib", "--test", "contract", "--test", "teeth", "--no-run", "--message-format=json"]);
  const executables = artifacts(built).filter((item) => item.profile.test);
  assert.equal(executables.length, 3, "must build core, contract and teeth exactly once");
  const selected = Object.fromEntries(executables.map((item) => [
    item.target.kind.includes("lib") && item.target.name === "hugr_fabric" ? "core" : item.target.name, item.executable,
  ]));
  assert.deepEqual(Object.keys(selected).sort(), [...requiredSuites("rust")].sort(), "missing/extra Rust executable");
  for (const name of requiredSuites("rust")) {
    const executable = realpathSync(selected[name]);
    const binary = { ...fileIdentity(executable), binary: inspectNative(executable, ctx.platform, { executable: true }) };
    const listed = execute(ctx.root, out, name + "-list", executable, ["--list", "--color", "never"], env, 30_000);
    const suite = { name, binary, listing: listed.record, execution: null, result: null };
    receipt.suites.push(suite);
    success(listed.record);
    const names = rustInventory(listed.stdout);
    const run = execute(ctx.root, out, name, executable, ["--nocapture", "--color", "never"], env, 600_000);
    suite.execution = run.record;
    success(run.record);
    suite.result = judgeRust(name, run.stdout, names, ctx.inventory.rust);
    assert.equal(hash(executable), binary.sha256, "test executable changed during qualification");
    suite.binary.sha256After = hash(executable);
  }
  receipt.runtime.sha256After = hash(receipt.runtime.path);
}

function artifacts(stdout) {
  return stdout.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line))
    .filter((item) => item.reason === "compiler-artifact" && typeof item.executable === "string");
}
