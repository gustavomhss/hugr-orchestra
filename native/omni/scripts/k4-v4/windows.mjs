// Diagnostic only. Every arm gets a fresh caller through the same Node backend.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { backend, tasks } from "../lean-impact/workload.mjs";

const script = new URL("./windows-child.mjs", import.meta.url);
const now = process.hrtime.bigint;

export async function observe(reference, save) {
  assert.equal(process.platform, "win32");
  assert.deepEqual(reference[2].argv, tasks[2]);
  const execute = backend("node");
  for (let pair = -10; pair < 100; pair++) {
    const order = pair % 2 === 0 ? ["node", "omni"] : ["omni", "node"];
    const row = { pair, order };
    for (const arm of order) {
      const start = now();
      const child = await execute([process.execPath, fileURLToPath(script), arm], undefined, process.cwd());
      assert.equal(child.code, 0, child.stderr.toString());
      assert.equal(child.stderr.length, 0);
      const totalNs = Number(now() - start);
      const stages = JSON.parse(child.stdout);
      assert.deepEqual(stages.output, reference[2].output);
      const { importNs, configureNs, rgNs, rgCallNs, cliNs, cliCallNs, describeNs } = stages;
      // Durations only. No assumption that the two clocks share an epoch.
      // Includes host launch, ESM imports, serialization, pipes, exit and parent.
      const residualNs = totalNs - importNs - configureNs - rgNs - cliNs - describeNs;
      for (const ns of [totalNs, importNs, configureNs, rgNs, rgCallNs, cliNs, cliCallNs, describeNs, residualNs]) {
        assert(Number.isSafeInteger(ns) && ns >= 0);
      }
      assert(rgCallNs <= rgNs && cliCallNs <= cliNs);
      row[arm] = { totalNs, ...stages, residualNs };
    }
    save(row);
  }
}
