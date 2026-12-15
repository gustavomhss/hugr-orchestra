import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { cpus, release } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { backend, cli, describe, failure, gitPath, inputs, rgPath, sha, supervisor, tasks } from "./workload.mjs";

const lean = "4c1558e93c9f50858676545c84636342a61fa7fa";
const read = (name) => readFileSync(name);
const git = (...args) => execFileSync(gitPath, args, { encoding: "utf8" }).trim();
assert.equal(git("-C", "lean", "rev-parse", "HEAD"), lean);
assert.equal(git("rev-parse", "HEAD"), process.env.GITHUB_SHA);
assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1");
const suffix = { darwin: "", linux: "-gnu", win32: "-msvc" }[process.platform];
const target = process.platform + "-" + process.arch + suffix;
const packageName = (target === "win32-x64-msvc" ? "@gmhs/" : "") + "hugr-omni-" + target;
assert.equal(process.version, "v22.23.5");
if (inputs) {
  assert.equal(target, process.env.LEAN_TARGET);
  assert.equal(inputs.target, target);
  assert.equal(inputs.name, packageName);
  assert.equal(sha(read(gitPath)), inputs.gitSha256);
  assert.equal(sha(read(rgPath)), inputs.rg.binary);
} else assert.equal(target, "linux-x64-gnu");
const lockFile = read("native/omni/docs/evidence/releases/0.1.0/scoped-release-lock.json");
assert.equal(sha(lockFile), "38de83d447d52c5dd93d2a886ecc893ed9af4eea4e757d9b4c6bf0a568d82c75");
const lock = JSON.parse(lockFile);
const hashes = {};
for (const [name, base, paths] of [
  ["hugr-omni", "native/omni/bindings/node/", ["index.js", "npm-names.cjs"]],
  [packageName, "bin/", ["hugr-omni.node", supervisor]],
]) {
  const pkg = lock.packages.find((p) => p.name === name);
  if (inputs && name === packageName) assert.equal(pkg.sha256, inputs.tarball);
  for (const path of paths) {
    hashes[path] = sha(read(base + path));
    assert.equal(hashes[path], pkg.files.find((f) => f.path === path).sha256);
  }
}

const { filter } = await import(pathToFileURL("lean/dist/core/index.js").href);
const executors = { node: backend("node"), omni: backend("omni") };
async function consume(execute, argv) {
  const raw = await execute(argv);
  const result = filter({ source: "shell", command: argv.join(" "), output: raw.stdout.toString("utf8"),
    termination: { kind: "exited", code: raw.code }, completeness: "complete", presentation: "unknown" });
  const shown = result.replacement === undefined ? raw.stdout : Buffer.from(result.replacement);
  return { ...raw, shown, status: result.status, profile: result.profile ?? null };
}

const reference = [];
for (const [i, task] of [...tasks, failure].entries()) {
  console.log("Checking", task.join(" "));
  const expected = await consume(executors.node, task);
  const actual = await consume(executors.omni, task);
  assert.deepEqual(actual, expected);
  assert.notEqual(expected.status, "failed_open");
  if (task === failure) {
    assert.equal(expected.code, 128);
    assert.match(expected.stderr.toString(), /missing-HuGR-real-host-ref/);
    assert.equal(expected.status, "passthrough");
    assert.deepEqual(expected.shown, expected.stdout);
  } else {
    assert.equal(expected.code, 0);
    assert.equal(expected.stderr.length, 0);
    assert(expected.stdout.length > 0);
  }
  if (i === 0 || i === 2) {
    assert.equal(expected.status, "reduced", task.join(" ") + " did not reduce");
    assert.equal(expected.profile, i === 0 ? "git-status" : "rg");
    assert(expected.shown.length > 0 && expected.shown.length < expected.stdout.length);
  }
  if (i === 0 || i === 1) assert.match(expected.shown.toString(), /README\.md/);
  if (i === 2) assert.match(expected.shown.toString(), /readonly/);
  const output = describe(expected);
  for (const run of Object.values(executors)) {
    const view = await cli(run, task);
    if (i === 0 || i === 2 || task === failure) assert.deepEqual(describe(view), output);
    else assert.deepEqual(describe(view), describe(await cli(executors.node, task)));
  }
  reference.push({ argv: task, status: expected.status, profile: expected.profile, output });
}

async function measured(scenario, arm) {
  const run = executors[arm];
  const start = process.hrtime.bigint();
  let response;
  if (scenario === "fresh-search-cli") {
    const child = await executors.node([process.execPath, fileURLToPath(new URL("./fresh.mjs", import.meta.url)), arm], undefined, process.cwd());
    assert.equal(child.code, 0, child.stderr.toString());
    assert.equal(child.stderr.length, 0);
    response = child.stdout;
  } else if (scenario === "parallel") {
    response = await Promise.all(tasks.map((task) => consume(run, task)));
  } else {
    response = [];
    for (const task of tasks) response.push(await consume(run, task));
  }
  const duration = Number(process.hrtime.bigint() - start);
  if (scenario === "fresh-search-cli") {
    assert.deepEqual(JSON.parse(response), reference[2].output);
  } else {
    for (const [i, value] of response.entries()) {
      assert.deepEqual(describe(value), reference[i].output);
      assert.equal(value.status, reference[i].status);
      assert.equal(value.profile, reference[i].profile);
    }
  }
  return duration;
}

function summarize(rows) {
  const sorted = (xs) => xs.sort((a, b) => a - b);
  const a = sorted(rows.map((row) => row.node));
  const b = sorted(rows.map((row) => row.omni));
  const deltas = sorted(rows.map((row) => row.omni - row.node));
  const result = {};
  for (const p of [50, 95]) {
    const i = Math.ceil(p * rows.length / 100) - 1;
    result["p" + p] = { nodeNs: a[i], omniNs: b[i], differenceNs: b[i] - a[i],
      pairedDeltaNs: deltas[i] };
  }
  return result;
}

const results = {};
const scenarios = ["series", "parallel", "fresh-search-cli"];
for (const name of scenarios) results[name] = { warm: [], pairs: [] };
for (let i = -6; i < 100; i++) {
  for (let j = 0; j < scenarios.length; j++) {
    const name = scenarios[(j + i + 6) % scenarios.length];
    const order = i % 2 === 0 ? ["node", "omni"] : ["omni", "node"];
    const row = { pair: i, order };
    for (const arm of order) row[arm] = await measured(name, arm);
    results[name][i < 0 ? "warm" : "pairs"].push(row);
    appendFileSync("progress.jsonl", JSON.stringify({ name, ...row }) + "\n");
  }
}
for (const [name, data] of Object.entries(results)) {
  assert.equal(data.pairs.length, 100);
  data.summary = summarize(data.pairs);
  console.log(name, JSON.stringify(data.summary));
}
const report = { target, inputs, diagnosticOnly: true, run: process.env.GITHUB_RUN_ID, source: process.env.GITHUB_SHA,
  attempt: process.env.GITHUB_RUN_ATTEMPT, lean, leanVersion: JSON.parse(read("lean/package.json")).version,
  core: sha(read("lean/dist/core/index.js")), cli: sha(read("lean/dist/cli/index.js")),
  lock: sha(lockFile), hashes, node: process.version, cpu: cpus()[0].model, threads: cpus().length,
  kernel: release(), git: git("--version"), rg: execFileSync(rgPath, ["--version"], { encoding: "utf8" }).split("\n")[0],
  reference, results };
writeFileSync("lean-impact.json", JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
