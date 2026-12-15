// Diagnostic counterpart of lean-impact/fresh.mjs. No hooks or prestarted supervisor.
import { createRequire } from "node:module";
import { backend, cli, describe, tasks } from "../lean-impact/workload.mjs";

const arm = process.argv[2];
const require = createRequire(new URL("../lean-impact/workload.mjs", import.meta.url));
const now = process.hrtime.bigint;
const calls = [];
function timed(argv, input) {
  const start = now();
  const pending = execute(argv, input);
  const returned = now();
  calls.push({ start, returned });
  return pending;
}

const start = now();
// The same CommonJS module is then a cache hit in backend(). The second interval
// includes that lookup, path resolution, dlopen, setup and native configure.
if (arm === "omni") require("../../bindings/node/index.js");
const loaded = now();
const execute = backend(arm);
const ready = now();
const result = await cli(timed, tasks[2]);
const finished = now();
const output = describe(result);
const described = now();

// Partition at the second call so we can return the original promises unmodified.
// rgNs includes building the filter's argv. cliNs includes its result assertions.
// Call times are subsets, not PID timestamps or standalone supervisor timings.
if (calls.length !== 2) throw new Error("Expected one search and one Lean filter");
const [rg, filter] = calls;
process.stdout.write(JSON.stringify({
  importNs: Number(loaded - start),
  configureNs: Number(ready - loaded),
  rgNs: Number(filter.start - ready),
  rgCallNs: Number(rg.returned - rg.start),
  cliNs: Number(finished - filter.start),
  cliCallNs: Number(filter.returned - filter.start),
  describeNs: Number(described - finished),
  output,
}));
