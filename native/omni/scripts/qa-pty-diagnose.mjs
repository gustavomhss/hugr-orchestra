#!/usr/bin/env node
// Adapter for qa-pty-diagnose.py. Diagnostic bytes only; no workload or product changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createInterface } from "node:readline";

assert.equal(process.env.GITHUB_ACTIONS, "true", "PTY diagnosis is GitHub Actions only");
assert.equal(process.platform, "linux");
assert.equal(process.arch, "x64");
assert.equal(process.argv.length, 3, "adapter requires its generated config path");
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
const fabric = createRequire(import.meta.url)(join(config.root, "bindings/node/index.js"));
const emit = (value) => process.stdout.write(JSON.stringify(value) + "\n");
const child = fabric.spawn(config.program, config.args, {
  cwd: config.cwd, env: config.env, pty: { cols: 100, rows: 30 }, text: false,
});
emit({ type: "ready", pid: child.pid, transport: "fabric", node: process.version });
const input = createInterface({ input: process.stdin });
const timer = setTimeout(() => {
  emit({ type: "error", error: "adapter exceeded 95 seconds" });
  process.exit(2);
}, 95_000);

const output = (async () => {
  for await (const item of child.output) {
    assert(typeof item.data !== "string", "raw PTY output must be bytes");
    const lostBefore = item.lostBefore ?? 0;
    emit({ type: "data", hex: Buffer.from(item.data).toString("hex"), lostBefore });
    assert.equal(lostBefore, 0, "raw PTY capture lost output bytes");
  }
  emit({ type: "eof" });
})();
const exited = child.wait().then((result) => {
  emit({ type: "exit", code: result.exitCode ?? -1, signal: result.signal ?? null, result });
});
const commands = (async () => {
  for await (const line of input) {
    const command = JSON.parse(line);
    if (command.op === "stop") return;
    assert.equal(command.op, "write");
    assert.match(command.hex, /^(?:[a-f0-9]{2})*$/);
    const data = Buffer.from(command.hex, "hex");
    await child.write(data);
    emit({ type: "ack", id: command.id, bytes: data.length });
  }
})();

try {
  await Promise.race([commands, Promise.all([exited, output])]);
} catch (error) {
  emit({ type: "error", error: error.stack ?? String(error) });
  process.exitCode = 1;
} finally {
  input.close();
  let cleanup;
  try {
    await Promise.race([child.stop({ graceMs: 1000 }), new Promise((_, reject) => {
      cleanup = setTimeout(() => reject(new Error("Fabric cleanup exceeded four seconds")), 4000);
    })]);
  } catch (error) {
    emit({ type: "error", error: error.message });
    process.exitCode = 1;
  }
  clearTimeout(cleanup);
  clearTimeout(timer);
  process.stdout.write("", () => process.exit(process.exitCode ?? 0));
}
