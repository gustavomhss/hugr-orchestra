// Disposable Intel series diagnostic only. Import before consumer("omni") starts
// running children: backend("omni") configures the same addon and supervisor.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { snapshot } from "../k4-isolation.mjs";
import { backend, describe, tasks } from "../lean-impact/workload.mjs";

const executors = { node: backend("node"), omni: backend("omni") };
const now = process.hrtime.bigint;

// Cumulative host and caller counters. Host busy time includes the children and
// supervisor, so the difference from caller CPU alone isn't an external load.
function counters() {
  return { host: snapshot(), elapsedNs: Number(now() - origin),
    callerCpuUs: process.cpuUsage(), callerResourceUsage: process.resourceUsage() };
}
const origin = now();

export async function observe(reference, save) {
  const { filter } = await import(pathToFileURL("lean/dist/core/index.js").href);
  assert.equal(tasks.length, 4);
  for (const [i, task] of tasks.entries()) assert.deepEqual(reference[i].argv, task);

  async function consume(execute, argv) {
    const begin = now();
    const raw = await execute(argv);
    const returned = now();
    const result = filter({ source: "shell", command: argv.join(" "), output: raw.stdout.toString("utf8"),
      termination: { kind: "exited", code: raw.code }, completeness: "complete", presentation: "unknown" });
    const shown = result.replacement === undefined ? raw.stdout : Buffer.from(result.replacement);
    const value = { ...raw, shown, status: result.status, profile: result.profile ?? null };
    const end = now();
    return { value, executeNs: Number(returned - begin), filterNs: Number(end - returned) };
  }

  async function series(execute) {
    const begin = now();
    const response = [];
    for (const task of tasks) response.push(await consume(execute, task));
    const totalNs = Number(now() - begin);
    // As in consumer.mjs, hashes and parity checks follow the timed interval.
    const commands = response.map(({ value, executeNs, filterNs }, i) => {
      assert.deepEqual(describe(value), reference[i].output);
      assert.equal(value.status, reference[i].status);
      assert.equal(value.profile, reference[i].profile);
      return { executeNs, filterNs };
    });
    return { totalNs, commands };
  }

  // One warmup block, ten measured blocks. Every pair is persisted, in order.
  for (let firstPair = -10; firstPair < 100; firstPair += 10) {
    const before = counters();
    const lastPair = firstPair + 9;
    for (let pair = firstPair; pair <= lastPair; pair++) {
      const order = pair % 2 ? ["omni", "node"] : ["node", "omni"];
      const row = { pair, order };
      for (const arm of order) row[arm] = await series(executors[arm]);
      row.matched = true;
      if (pair === lastPair) row.block = { firstPair, lastPair, before, after: counters() };
      save(row);
    }
  }
}
