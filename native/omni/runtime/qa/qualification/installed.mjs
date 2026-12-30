// Collect the entire installed matrix on one candidate, including failures.
// Rust workspace tests remain a separate gate.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { platform, arch } from "node:process";

const variant = process.argv[2] ?? "debug";
if (!["debug", "release"].includes(variant)) throw new Error("unknown profile");
const profile = resolve(process.env.CARGO_TARGET_DIR ?? "target", variant);
const env = { ...process.env, FABRIC_QA_PROFILE: profile };
const windows = platform === "win32";
const exe = name => windows ? name + ".exe" : name;
const library = name => windows ? name + ".dll" : "lib" + name + (platform === "darwin" ? ".dylib" : ".so");
const candidates = [exe("fabric"), exe("hugr-fabric-supervisor"), exe("omni-fixture"),
  library("fabric_runtime_abi"), library("fabric_runtime_typescript")];

async function inventory() {
  const entries = {};
  for (const name of candidates) {
    const hasher = createHash("sha256");
    let bytes = 0;
    for await (const chunk of createReadStream(resolve(profile, name))) {
      hasher.update(chunk);
      bytes += chunk.byteLength;
    }
    if (!bytes) throw new Error("empty candidate " + name);
    entries[name] = { bytes, sha256: hasher.digest("hex") };
  }
  return entries;
}

const before = await inventory();
const complete = ["--profile", profile, "--require-complete"];
const consumers = [
  ["C", process.execPath, ["runtime/qa/consumers/installed.mjs"]],
  ["Python", windows ? "python" : "python3", ["-I", "runtime/sdk/python/qualify.py", ...complete]],
  ["Rust", process.execPath, ["runtime/sdk/rust/qualify.mjs", ...complete]],
  ["Node", process.execPath, ["runtime/sdk/typescript/qualify.mjs", ...complete]],
  ["CLI", process.execPath, ["--test", "runtime/qa/qualification/cli.test.mjs"]],
];
const results = [];
for (const [name, file, args] of consumers) {
  console.log("\n=== installed " + name);
  const start = performance.now();
  const result = spawnSync(file, args, { env, stdio: "inherit", timeout: name === "Rust" ? 360_000 : 240_000 });
  const failure = result.error?.message ?? result.signal ?? (result.status === 0 ? null : "exit " + result.status);
  results.push({ name, durationMs: Math.ceil(performance.now() - start), failure });
}
const unchanged = JSON.stringify(before) === JSON.stringify(await inventory());
const passed = unchanged && results.every(r => r.failure === null);
console.log("FABRIC_INSTALLED_RECEIPT=" + JSON.stringify({
  case: "c1_4k_installed_matrix", scope: "installed consumer checks",
  run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT,
  sha: process.env.GITHUB_SHA, platform, arch, variant, artifacts: before, unchanged, results, passed,
}));
if (!passed) process.exitCode = 1;
