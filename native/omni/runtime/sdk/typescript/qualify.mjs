// c1_4f_ts_parity. Exercise the relocated candidate from an independent consumer.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const windows = process.platform === "win32";
const exe = name => windows ? name + ".exe" : name;
async function consumer() {
  const { run, pipe, spawn, connect, FabricError } = await import("hugr-fabric");
  const fixture = resolve(exe("omni-fixture"));
  await assert.rejects(run(fixture, ["hang"], { timeoutMs: -1 }), { code: "INVALID_ARGUMENT" });
  await assert.rejects(pipe([]), { code: "INVALID_ARGUMENT" });
  const aborted = AbortSignal.abort();
  await assert.rejects(run(fixture, ["hang"], { signal: aborted }), { code: "ABORTED" });
  let bytes;
  try {
    bytes = await run(fixture, ["out=\\x00\\xff", "err=detail", "exit=7"], { text: false });
  } catch (error) {
    if (!(error instanceof FabricError) || error.code !== "INCOMPATIBLE_ABI") throw error;
    await assert.rejects(pipe([{ command: fixture, args: ["hang"] }]), { code: "INCOMPATIBLE_ABI" });
    console.log(JSON.stringify({ case: "c1_4f_ts_parity", negotiation: "refused", parity: "unqualified" }));
    if (process.env.FABRIC_REQUIRE_V1 === "1") throw error;
    return;
  }
  assert.deepEqual([...bytes.stdout], [0, 255]);
  assert.equal(bytes.exitCode, 7);
  assert.equal(bytes.success, false);
  assert.equal(bytes.reason, "exit");
  assert.equal(Buffer.from(bytes.stderr).toString(), "detail");
  await assert.rejects(run(resolve("missing-program")), { code: "NOT_FOUND" });
  await assert.rejects(connect("unbound"), { code: "BINDING_REQUIRED" });
  const { agent } = await import("./agent.mjs");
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
  console.log(JSON.stringify({ case: "c1_4j_installed", calls }));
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
  const controller = new AbortController();
  const pending = run(fixture, ["hang"], { signal: controller.signal });
  controller.abort();
  try {
    assert.equal((await pending).reason, "aborted");
  } catch (error) {
    assert.ok(error instanceof FabricError);
    assert.equal(error.code, "ABORTED");
  }
  let ticks = 0;
  const timer = setInterval(() => { ticks++; }, 10);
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
  console.log(JSON.stringify({ case: "c1_4f_ts_parity", negotiation: "accepted", parity: "J1/J4", ticks }));
}

async function install() {
  const { stage } = await import("./stage.mjs");
  const args = process.argv.slice(2);
  assert.equal(args[0], "--profile");
  const profile = resolve(args[1]);
  const temp = mkdtempSync(join(tmpdir(), "Fabric TS "));
  try {
    const dest = join(temp, "node_modules", "hugr-fabric");
    mkdirSync(join(temp, "node_modules"));
    stage(profile, dest);
    const fixture = exe("omni-fixture");
    copyFileSync(join(profile, fixture), join(temp, fixture));
    copyFileSync(fileURLToPath(import.meta.url), join(temp, "consumer.mjs"));
    copyFileSync(new URL("../agent/index.mjs", import.meta.url), join(temp, "agent.mjs"));
    const env = { ...process.env };
    if (args.includes("--require-complete")) env.FABRIC_REQUIRE_V1 = "1";
    for (const key of ["HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR", "NODE_PATH", "NODE_OPTIONS"]) delete env[key];
    const host = args.includes("--host") ? args[args.indexOf("--host") + 1] : "node";
    assert.ok(["node", "bun", "deno"].includes(host), "Unsupported host");
    const command = host === "node" ? process.execPath : host;
    const flags = host === "deno" ? ["run", "--node-modules-dir=manual", "--allow-read", "--allow-env", "--allow-ffi"] : [];
    const result = spawnSync(command, [...flags, "consumer.mjs", "--installed"], {
      cwd: temp, env, stdio: "inherit", timeout: 60_000, windowsHide: true,
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    assert.equal(result.status, 0);
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (process.argv[2] === "--installed") await consumer();
else await install();
