// OMN04: qualify the exact K9 clean-installed package, with independent Linux process oracles.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nativePackageName } from "../bindings/node/npm-names.cjs";

assert.equal(process.env.GITHUB_ACTIONS, "true", "installed SDK proof runs only on GitHub Actions");
assert.equal(process.platform, "linux", "installed SDK proof has Linux-only independent oracles");
const [projectArg, runtime, runtimeArg, packageProofArg, proofArg] = process.argv.slice(2);
assert(projectArg && ["node", "bun", "deno"].includes(runtime) && runtimeArg && packageProofArg && proofArg,
  "usage: sdk-ci.mjs <installed-project> <node|bun|deno> <runtime-executable> <k9-receipt> <sdk-receipt>");
const proofPath = resolve(proofArg);
const project = realpathSync(projectArg);
const source = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const qa = join(project, "fabric-installed-sdk");
const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const bytesHash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sourceHead = process.env.HUGR_PROOF_HEAD;
assert(/^[0-9a-f]{40}$/.test(sourceHead ?? ""), "HUGR_PROOF_HEAD must identify the exact checked-out source");
const receipt = { schema: "hugr-fabric-installed-sdk-v1", status: "running", sourceHead,
  platform: "linux", runtime, scope: "packed SDK in the existing K9 clean consumer", cases: [],
  actions: { repository: process.env.GITHUB_REPOSITORY, runId: process.env.GITHUB_RUN_ID,
    attempt: process.env.GITHUB_RUN_ATTEMPT, job: process.env.GITHUB_JOB } };
const env = { ...process.env };
for (const key of Object.keys(env)) if (key.startsWith("HUGR_FABRIC_") || ["NODE_PATH", "CARGO_TARGET_DIR"].includes(key)) delete env[key];
const registry = join(qa, "identities.jsonl");
let fixture;
let python;
try {
  const packageProof = JSON.parse(readFileSync(packageProofArg, "utf8"));
  assert.equal(packageProof.identity.runtime, runtime);
  assert.equal(packageProof.identity.os, "linux");
  const runtimePath = realpathSync(runtimeArg);
  assert.equal(realpathSync(packageProof.identity.execPath), runtimePath, "SDK proof must reuse the runtime identified by K9");
  assert.equal(hash(runtimePath), packageProof.runtimeSha256, "runtime changed after K9");
  const main = realpathSync(createRequire(join(project, "package.json")).resolve("hugr-fabric"));
  const addon = realpathSync(createRequire(main).resolve(nativePackageName(packageProof.id)));
  const paths = { main, declarations: join(dirname(main), "index.d.ts"), package: join(dirname(main), "package.json"),
    packageNames: join(dirname(main), "npm-names.cjs"), preclaimed: join(dirname(main), "preclaimed.cjs"),
    addon, supervisor: join(dirname(addon), "hugr-fabric-supervisor"), service: join(dirname(addon), "hugr-fabric-service") };
  const files = Object.fromEntries(Object.entries(paths).map(([name, path]) => {
    const actual = realpathSync(path);
    const local = relative(project, actual);
    assert(!isAbsolute(local) && local.startsWith("node_modules/"), `installed file escaped the clean consumer: ${actual}`);
    return [name, { path: actual, sha256: hash(actual) }];
  }));
  for (const [name, key] of [["addon", "hugr_fabric.node"], ["supervisor", "hugr-fabric-supervisor"], ["service", "hugr-fabric-service"]]) {
    assert.equal(files[name].sha256, packageProof.sha256[key], `installed ${name} changed after K9`);
  }
  for (const [name, key] of [["main", "index.js"], ["declarations", "index.d.ts"], ["package", "package.json"], ["packageNames", "npm-names.cjs"], ["preclaimed", "preclaimed.cjs"]]) {
    assert.equal(files[name].sha256, packageProof.mainFiles?.[key], `installed ${key} changed after K9`);
  }
  const version = JSON.parse(readFileSync(paths.package, "utf8")).version;
  receipt.package = { id: packageProof.id, version, tarballs: packageProof.tarballs,
    k9ReceiptSha256: hash(packageProofArg), builtOnce: true, installedConsumer: true, files };
  receipt.runtimeIdentity = { ...packageProof.identity, execPath: runtimePath, sha256: hash(runtimePath) };
  mkdirSync(qa, { mode: 0o700 });
  writeFileSync(registry, "", { mode: 0o600 });
  const qaHashes = {};
  for (const name of ["acceptance.mjs", "identity.mjs", "fixture.py", "worker-policy.mjs"]) {
    const original = join(source, "qa/installed-sdk", name);
    const copied = join(qa, name);
    copyFileSync(original, copied);
    qaHashes[name] = hash(original);
    assert.equal(hash(copied), qaHashes[name]);
  }
  receipt.harness = { files: qaHashes, runnerSha256: hash(fileURLToPath(import.meta.url)) };
  fixture = join(qa, "fixture.py");
  python = JSON.parse(execFileSync("python3", ["-c",
    "import json,os,sys; print(json.dumps({'path':os.path.realpath(sys.executable),'version':sys.version}))"],
  { cwd: project, env, encoding: "utf8", timeout: 10_000 }));
  python.sha256 = hash(python.path);
  receipt.qaPython = python;
  const guide = realpathSync(process.env.HUGR_SDK_GUIDE ?? resolve(source, "docs/guides/fabric-candidate.md"));
  const text = readFileSync(guide, "utf8");
  const examples = ["run-git.mjs", "own-process.mjs"].map((name) => {
    const marker = `<!-- fabric-installed-example: ${name} -->`;
    assert.equal(text.split(marker).length, 2, `guide needs one exact marker: ${marker}`);
    const at = text.indexOf(marker);
    const block = /^\r?\n(?:\r?\n)?```js\r?\n([\s\S]*?\r?\n)```(?:\r?\n|$)/.exec(text.slice(at + marker.length));
    assert(block, `${name}: marker must immediately precede one complete js fence`);
    const code = block[1];
    assert.match(code, /^import fabric from ["']hugr-fabric["'];$/m, `${name}: example must import the installed package`);
    assert.doesNotMatch(code, /bindings\/node|HUGR_FABRIC_|\bfabric\.configure\s*\(/, `${name}: source or native override in installed example`);
    const path = join(project, name);
    writeFileSync(path, code); // Exact bytes between the guide's fences; no import rewriting.
    const sha256 = bytesHash(code);
    assert.equal(hash(path), sha256);
    return { name, path, marker, line: text.slice(0, at).split("\n").length, sha256 };
  });
  receipt.guide = { source: "docs/guides/fabric-candidate.md", sourceHead, sha256: hash(guide),
    status: runtime === "node" ? "running" : "not_applicable",
    ...(runtime !== "node" && { reason: "The exact examples document Node and invoke process.execPath with Node's -e CLI." }),
    examples: examples.map((example) => ({ ...example, status: "not_run" })) };
  const settings = { project, runtime, runtimePath, runtimeSha256: hash(runtimePath), id: packageProof.id,
    files, python, registry, result: join(qa, "common-result.json") };
  const settingsPath = join(qa, "settings.json");
  writeFileSync(settingsPath, JSON.stringify(settings), { mode: 0o600 });
  const args = [...(runtime === "deno" ? ["run", "--allow-all"] : []), join(qa, "acceptance.mjs"), settingsPath];
  try {
    const stdout = execFileSync(runtimePath, args, { cwd: project, env, encoding: "utf8", timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });
    process.stdout.write(stdout);
  } finally {
    if (existsSync(settings.result)) {
      receipt.common = JSON.parse(readFileSync(settings.result, "utf8"));
      receipt.cases = receipt.common.cases;
    }
  }
  assert.equal(receipt.common?.status, "pass", "common acceptance did not produce a passing receipt");
  assert.equal(receipt.common.cleanup, "pass");
  assert.equal(receipt.cases.length, 5, "incomplete installed SDK coverage");
  assert(receipt.cases.every((item) => item.status === "pass"));
  assert.equal(receipt.common.runtimeSha256, receipt.runtimeIdentity.sha256);
  assert.equal(receipt.common.runtimeVersion, packageProof.identity.version);
  receipt.workerPolicy = { status: runtime === "node" ? "running" : "not_applicable", cases: [],
    ...(runtime !== "node" && { reason: "These two controls use Node's Worker harness; no Bun or Deno Worker claim is made." }) };
  if (runtime === "node") {
    for (const mode of ["before-start", "after-start"]) {
      const resultPath = join(qa, `worker-${mode}.json`);
      try {
        const stdout = execFileSync(runtimePath, [join(qa, "worker-policy.mjs"), settingsPath, mode],
          { cwd: project, env, encoding: "utf8", timeout: 30_000, maxBuffer: 1024 * 1024 });
        process.stdout.write(stdout);
      } finally {
        if (existsSync(resultPath)) receipt.workerPolicy.cases.push(JSON.parse(readFileSync(resultPath, "utf8")));
      }
      assert.equal(receipt.workerPolicy.cases.at(-1)?.status, "pass", `installed Worker policy failed: ${mode}`);
    }
    assert.equal(receipt.workerPolicy.cases.length, 2);
    receipt.workerPolicy.status = "pass";
  }
  if (runtime === "node") {
    for (const example of receipt.guide.examples) {
      const start = performance.now();
      const stdout = execFileSync(runtimePath, [example.path], { cwd: project, env, encoding: "utf8", timeout: 20_000, maxBuffer: 1024 * 1024 });
      if (example.name === "run-git.mjs") {
        assert.match(stdout, /^\{ success: true, reason: 'exit', exitCode: 0 \}\r?\n/, "verbatim run guide did not report success");
      } else {
        assert.match(stdout, /^stdout READY$/m, "verbatim stream guide did not observe readiness");
        assert.match(stdout, /Supervised processes:[\s\S]*parentPid:/, "verbatim guide did not inspect a supervised process");
        assert.match(stdout, /^Stopped: killed$/m, "verbatim guide did not stop its process");
      }
      Object.assign(example, { status: "pass", stdout, milliseconds: performance.now() - start });
    }
    receipt.guide.status = "pass";
  } else {
    for (const example of receipt.guide.examples) example.status = "not_applicable";
  }
  receipt.status = "pass";
} catch (error) {
  receipt.status = "failed";
  receipt.error = error.stack ?? error.message;
  if (error.stdout) process.stdout.write(error.stdout);
  if (error.stderr) process.stderr.write(error.stderr);
  process.exitCode = 1;
} finally {
  try {
    if (python && fixture && existsSync(registry)) {
      const known = JSON.parse(execFileSync(python.path, [fixture, "cleanup", registry],
        { cwd: project, env, encoding: "utf8", timeout: 15_000, maxBuffer: 1024 * 1024 }));
      assert.equal(known.status, "pass");
      receipt.cleanup = { status: receipt.status === "pass" ? "pass" : "unconfirmed", scope: "registered QA identities",
        registeredStatus: known.status, members: known.members,
        ...(receipt.status !== "pass" && { reason: "Incomplete execution can leave a generation that never reached its registration/readiness marker." }) };
    } else receipt.cleanup = { status: "not_started" };
  } catch (error) {
    receipt.cleanup = { status: "failed", error: error.stack ?? error.message };
    receipt.status = "failed";
    process.exitCode = 1;
  }
  writeFileSync(proofPath, JSON.stringify(receipt, null, 2) + "\n");
  process.stdout.write("FABRIC_INSTALLED_SDK_RECEIPT=" + JSON.stringify(receipt) + "\n");
}
