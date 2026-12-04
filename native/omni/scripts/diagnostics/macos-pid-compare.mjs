// Hosted macOS spawn timing diagnostic with no release verdict.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute } from "node:path";

const warmupPairs = 8;
const measuredPairs = 48;
const waitLimitMs = 10_000;

assert(process.platform === "darwin" && process.env.GITHUB_ACTIONS === "true", "Expected a hosted macOS runner");
assert.equal(process.argv.length, 4, "Expected the absolute fixture and Node binding paths");
const [fixture, binding] = process.argv.slice(2);
for (const path of [fixture, binding, process.env.HUGR_OMNI_SUPERVISOR, process.env.HUGR_OMNI_ADDON]) {
  assert(path && isAbsolute(path) && statSync(path).isFile(), "Expected all four absolute input paths");
}
const omni = createRequire(import.meta.url)(binding);

async function bounded(wait) {
  let timer;
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("macOS spawn diagnostic exceeded the per-child deadline")), waitLimitMs);
  });
  try {
    return await Promise.race([wait, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function measure(useOmni) {
  const start = performance.now();
  const child = useOmni ? omni.spawn(fixture, ["exit=0"]) : spawn(fixture, ["exit=0"], { stdio: ["ignore", "pipe", "pipe"] });
  const havePid = performance.now();
  const finished = useOmni ? child.wait() : new Promise((resolve, reject) => {
    child.once("error", reject).once("exit", (code, signal) => resolve({ code, signal }));
  });
  const status = await bounded(finished);
  const haveExit = performance.now();
  assert(
    useOmni ? status.success === true && status.exitCode === 0 : status.code === 0 && status.signal === null,
    "Fixture exited unsuccessfully",
  );
  return {
    pidNs: Math.round((havePid - start) * 1_000_000),
    roundTripNs: Math.round((haveExit - start) * 1_000_000),
  };
}

const samples = [];
for (let pair = 0; pair < warmupPairs + measuredPairs; pair++) {
  const omniFirst = pair % 2 === 0;
  const first = await measure(omniFirst);
  const second = await measure(!omniFirst);
  if (pair >= warmupPairs) {
    const [omniResult, stdResult] = omniFirst ? [first, second] : [second, first];
    samples.push({
      omniPidNs: omniResult.pidNs,
      stdPidNs: stdResult.pidNs,
      omniRoundTripNs: omniResult.roundTripNs,
      stdRoundTripNs: stdResult.roundTripNs,
    });
  }
}
console.log(JSON.stringify({ qualifying: false, language: "node", warmupPairs, samples }));
