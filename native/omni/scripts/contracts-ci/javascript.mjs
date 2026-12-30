// Execute the unchanged source runners with the exact shipped addon/supervisor.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { environment, execute, fileIdentity, hash, inspectNative, success } from "./environment.mjs";
import { judgeJavaScript, requiredSuites } from "./validation.mjs";

export function qualifyJavaScript(ctx, receipt, out) {
  const mode = receipt.mode;
  const executable = mode === "node" ? process.execPath : process.env[{ node24: "HUGR_NODE24", bun: "HUGR_BUN", deno: "HUGR_DENO" }[mode]];
  assert(typeof executable === "string" && isAbsolute(executable), "runtime must be a prepared absolute executable");
  const runtime = realpathSync(executable);
  const prefix = mode === "deno" ? ["run", "--allow-all"] : [];
  const alias = mkdtempSync(join(tmpdir(), "fabric-contracts-"));
  try {
    mkdirSync(join(alias, "debug"));
    const addon = join(alias, "debug/libhugr_fabric_node.so");
    copyFileSync(ctx.paths.addon, addon);
    assert.equal(hash(addon), ctx.artifact.sha256["hugr_fabric.node"]);
    const env = { ...environment(), CARGO_TARGET_DIR: alias, HUGR_FABRIC_ADDON: addon,
      HUGR_FABRIC_SUPERVISOR: ctx.paths.supervisor, HUGR_FABRIC_FIXTURE: ctx.fixturePath };
    receipt.selectedEnvironment = { CARGO_TARGET_DIR: alias, HUGR_FABRIC_ADDON: addon,
      HUGR_FABRIC_SUPERVISOR: ctx.paths.supervisor, HUGR_FABRIC_FIXTURE: ctx.fixturePath };
    receipt.fixture = { ...fileIdentity(ctx.fixturePath), binary: inspectNative(ctx.fixturePath, ctx.platform, { executable: true }) };
    const probe = join(out, "runtime-identity.cjs");
    writeFileSync(probe, "const process=require('node:process');const deno=globalThis.Deno;console.log(JSON.stringify({name:deno?'deno':process.versions.bun?'bun':'node',os:process.platform,cpu:process.arch,version:deno?deno.version.deno:process.versions.bun||process.versions.node,execPath:deno?deno.execPath():process.execPath}));\n");
    const identity = execute(ctx.root, out, "runtime-identity", runtime, [...prefix, probe], env, 30_000);
    receipt.preparation.push({ name: "runtime-identity", ...identity.record });
    success(identity.record);
    const actual = JSON.parse(identity.stdout.trim());
    assert.equal(actual.name, mode === "node24" ? "node" : mode);
    assert.deepEqual([actual.os, actual.cpu], ["linux", ctx.platform.cpu]);
    assert.equal(realpathSync(actual.execPath), runtime, "executing runtime differs from the prepared binary");
    if (mode === "node" || mode === "node24") assert.equal(Number(actual.version.split(".")[0]), mode === "node24" ? 24 : 22);
    if (mode === "bun") assert.equal(actual.version, "1.4.5");
    if (mode === "deno") assert.equal(actual.version, "2.9.6");
    receipt.runtime = { ...actual, libc: ctx.host.libc, ...fileIdentity(runtime), binary: inspectNative(runtime, ctx.platform, { executable: true }) };
    receipt.addonAlias = { sha256: hash(addon), purpose: "The unchanged H4 configure-host resolves CARGO_TARGET_DIR/debug; these are the staged release bytes." };
    for (const name of requiredSuites(mode)) {
      const run = execute(ctx.root, out, name, runtime,
        [...prefix, join(ctx.root, "bindings/node/test", name + ".mjs")], env, 300_000);
      const suite = { name, execution: run.record, result: null };
      receipt.suites.push(suite);
      success(run.record);
      suite.result = judgeJavaScript(name, mode, run.stdout, ctx.inventory.ts);
    }
    assert.equal(hash(addon), receipt.addonAlias.sha256, "aliased release addon changed");
    receipt.addonAlias.sha256After = hash(addon);
    receipt.runtime.sha256After = hash(runtime);
  } finally {
    rmSync(alias, { recursive: true, force: true });
  }
}
