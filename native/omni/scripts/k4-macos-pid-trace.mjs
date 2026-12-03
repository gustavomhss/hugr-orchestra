// Short diagnostic workload for the scratch macOS phase trace. It produces no K4 result.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const [fixture, mode, ...extra] = process.argv.slice(2);
assert.equal(process.platform, "darwin");
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert(process.env.HUGR_OMNI_MAC_PID_TRACE, "set the trace directory");
assert(process.env.HUGR_OMNI_ADDON && process.env.HUGR_OMNI_SUPERVISOR, "set both instrumented artifacts");
assert(fixture && ["successive", "settled"].includes(mode) && extra.length === 0,
  "usage: node scripts/k4-macos-pid-trace.mjs OMNI_FIXTURE successive|settled");
const { spawn } = createRequire(import.meta.url)("../bindings/node/index.js");
const program = resolve(fixture);
const samples = [];
for (let i = 0; i < 49; i++) {
  const start = process.hrtime.bigint();
  const child = spawn(program, ["exit=0"]);
  const elapsed = process.hrtime.bigint() - start;
  const status = await child.wait();
  assert(status.success && status.exitCode === 0, `fixture failed for child ${child.pid}`);
  if (i < 48) samples.push({ pid: child.pid, nanos: Number(elapsed) });
  // In this control the previous tree is fully stopped before the next timed spawn.
  if (mode === "settled") await child.stop({ graceMs: 0 });
}
const rows = readFileSync(join(process.env.HUGR_OMNI_MAC_PID_TRACE, `host-${process.pid}.tsv`), "utf8");
const ready = rows.split("\n").map((line) => line.split("\t")).filter(([, phase]) => phase === "host_ready");
assert.deepEqual(ready.map((row) => Number(row[4])), samples.map(({ pid }) => pid), "incomplete host timing points");
console.log(JSON.stringify({ role: "diagnostic", mode, arch: process.arch, node: process.version, hostPid: process.pid, samples }));
