#!/usr/bin/env node
// Separate trace of the existing Rust K4 runner. Traced timings never qualify the KPI.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, createReadStream, createWriteStream, existsSync, mkdirSync,
  readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, loadavg, release } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { parseRecords, verifyArtifact } from "./k4-ci.mjs";

const BOUND_MS = 180_000;
const MAX_BUFFER = 4 * 1024 * 1024;
const SAMPLES = 200; // Existing Mode::Quick.samples(); Rust does not consume HUGR_QA_SIZES.
const WARM = 30;
const TRACE = [
  "clone", "clone3", "fork", "vfork", "execve", "execveat", "wait4", "waitid", "exit", "exit_group",
  "getsid", "getpgid", "setsid", "setpgid", "getpid", "gettid", "pidfd_open", "pidfd_send_signal",
  "openat", "openat2", "read", "readv", "pread64", "write", "writev", "close", "getdents64",
  "newfstatat", "statx", "readlink", "readlinkat", "sendmsg", "recvmsg", "sendto", "recvfrom",
  "socketpair", "pipe2", "dup2", "dup3", "poll", "ppoll", "epoll_wait", "epoll_pwait", "futex",
  "rt_sigaction", "rt_sigprocmask", "kill", "tgkill", "mmap", "mprotect", "munmap", "prctl",
];
// No decoded buffers: inherited environment may be present in IPC or /proc reads.
const RAW = ["read", "readv", "pread64", "write", "writev", "sendmsg", "recvmsg", "sendto", "recvfrom"];
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

function checked(command, args, root) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", timeout: 10_000,
    killSignal: "SIGKILL", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"] });
  assert(!result.error && result.status === 0,
    command + " " + args.join(" ") + ": " + (result.error?.message ?? result.stderr ?? result.signal));
  return result.stdout.trim();
}

function source(root) {
  const git = (...args) => checked("git", args, root);
  const prefix = git("rev-parse", "--show-prefix").replace(/\/$/, "");
  assert.equal(git("status", "--porcelain", "--untracked-files=no", "--", "."), "",
    "diagnosis requires the unchanged tracked Omni source used for qualification");
  const head = git("rev-parse", "HEAD");
  if (process.env.HUGR_PROOF_HEAD) assert.equal(head, process.env.HUGR_PROOF_HEAD);
  return { head, tree: git("rev-parse", "HEAD^{tree}"),
    omniTree: git("rev-parse", prefix ? "HEAD:" + prefix : "HEAD^{tree}"), prefix };
}

function identity(paths) {
  return Object.fromEntries(Object.entries(paths).map(([name, path]) => {
    const real = realpathSync(path);
    const stat = statSync(real);
    assert(stat.isFile(), name + " must be a regular file");
    return [name, { path: real, bytes: stat.size, sha256: hash(real) }];
  }));
}

function snapshot() {
  return { time: new Date().toISOString(), loadAverage: loadavg(),
    procLoadAverage: readFileSync("/proc/loadavg", "utf8").trim(),
    procCpu: readFileSync("/proc/stat", "utf8").split("\n")[0] };
}

function executable(name) {
  for (const entry of (process.env.PATH ?? "").split(delimiter)) {
    if (!entry) continue;
    const path = join(entry, name);
    try {
      accessSync(path, constants.X_OK);
      if (statSync(path).isFile()) return realpathSync(path);
    } catch (error) {
      if (!["ENOENT", "ENOTDIR", "EACCES"].includes(error.code)) throw error;
    }
  }
  throw new Error(name + " is unavailable; install the strace package in the Linux Actions runner");
}

function inputs(qualification, root, directory) {
  assert.equal(qualification.schema, "hugr-omni-k4-ci-v2", "unrecognized qualification receipt");
  assert.equal(qualification.phase, "official");
  assert(["pass", "fail", "error"].includes(qualification.status), "qualification has no final status");
  assert(Array.isArray(qualification.runs) && qualification.runs.length > 0, "no existing K4 run to diagnose");
  assert.equal(qualification.samplesPerArm, 1000);
  assert.equal(qualification.warmupPerArm, WARM);
  assert.deepEqual(source(root), qualification.source, "qualification belongs to different source");
  for (const key of ["repository", "runId", "runAttempt", "job", "sha"]) {
    const env = { repository: "GITHUB_REPOSITORY", runId: "GITHUB_RUN_ID", runAttempt: "GITHUB_RUN_ATTEMPT",
      job: "GITHUB_JOB", sha: "GITHUB_SHA" }[key];
    assert.equal(qualification.github?.[key], process.env[env], "qualification belongs to a different Actions context");
  }
  const before = qualification.identityBefore;
  assert(before && qualification.identityAfter, "qualification has no complete before/after identity");
  assert.deepEqual(before, qualification.identityAfter, "qualification identities changed");
  for (const key of ["qa", "fixture", "supervisor", "addon", "node", "artifactProof", "qa/src/setup.rs"]) {
    assert(before[key]?.path && /^[a-f0-9]{64}$/.test(before[key]?.sha256 ?? ""), "missing identity: " + key);
  }
  const paths = Object.fromEntries(Object.entries(before).map(([key, value]) => [key, value.path]));
  assert.deepEqual(identity(paths), before, "qualification inputs are no longer present with the same hashes");
  assert.equal(realpathSync(process.execPath), before.node.path, "diagnostic Node differs from qualification");
  verifyArtifact(JSON.parse(readFileSync(before.artifactProof.path, "utf8")), qualification.source, before);
  const rust = qualification.runs.filter((run) => run.name === "rust");
  assert.equal(rust.length, 1, "the receipt must identify exactly one Rust invocation");
  assert.equal(realpathSync(rust[0].command), before.qa.path);
  assert.deepEqual(rust[0].args, ["runner", "K4", "omni"]);
  const env = qualification.runnerEnvironment;
  assert(env && Object.values(env).every((value) => typeof value === "string"), "missing runner environment");
  assert.equal(realpathSync(env.HUGR_QA_ROOT), root);
  for (const [name, key] of [["HUGR_QA_FIXTURE", "fixture"], ["HUGR_OMNI_SUPERVISOR", "supervisor"],
    ["HUGR_OMNI_ADDON", "addon"]]) assert.equal(realpathSync(env[name]), before[key].path);
  assert.equal(env.HUGR_QA_MODE, "full");
  assert.equal(env.HUGR_QA_INJECT_ORPHAN, "0");
  assert.equal(env.HUGR_QA_TASK_ENV, "{}");
  assert.equal(env.HUGR_QA_BOUND_MS, String(BOUND_MS));
  assert.deepEqual(JSON.parse(env.HUGR_QA_SIZES), { samples: 1000, k4Warm: WARM });
  for (const run of qualification.runs) {
    for (const key of ["stdoutFile", "stderrFile"]) {
      assert.equal(typeof run[key], "string");
      assert.equal(basename(run[key]), run[key], "qualification log must be beside its receipt");
      paths["qualification/" + run[key]] = join(directory, run[key]);
    }
  }
  return { paths, command: rust[0].command, args: rust[0].args, env };
}

function observations(stdout) {
  const records = parseRecords(stdout);
  assert.equal(records.length, 3, "diagnostic run must complete both arms and one end marker");
  assert.equal(records[2].kind, "end");
  assert.deepEqual(records.slice(0, 2).map((record) => record.arm).sort(), ["omni", "std"]);
  for (const record of records.slice(0, 2)) {
    assert.equal(record.kind, "k4");
    assert.equal(record.workload, "K4");
    assert.equal(record.name, "spawn-exit");
    assert.equal(record.samples, SAMPLES, "diagnostic mode did not produce the existing quick sample count");
    for (const key of ["pid_p50_us", "rt_p50_us"]) {
      assert(Number.isFinite(record[key]) && record[key] >= 0, "incomplete diagnostic metric: " + key);
    }
  }
  return records; // No judge, threshold or qualification verdict is applied to traced measurements.
}

async function compressTrace(path) {
  assert(statSync(path).size > 0, "strace produced no trace");
  const rawHash = createHash("sha256");
  let bytes = 0;
  const meter = new Transform({ transform(chunk, _encoding, next) {
    rawHash.update(chunk); bytes += chunk.length; next(null, chunk);
  } });
  const gzip = path + ".gz";
  await pipeline(createReadStream(path), meter, createGzip({ level: 6 }),
    createWriteStream(gzip, { flags: "wx" }), { signal: AbortSignal.timeout(30_000) });
  const retained = identity({ gzip }).gzip;
  unlinkSync(path);
  return { raw: { file: basename(path), bytes, sha256: rawHash.digest("hex") }, gzip: retained, rawRetained: false };
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, "true", "K4 diagnosis runs only on GitHub Actions");
  assert.equal(process.platform, "linux", "K4 diagnosis is Linux only");
  assert.equal(process.arch, "x64", "the existing K4 receipt measures linux-x64-gnu");
  assert(Number(process.versions.node.split(".")[0]) >= 22);
  assert.equal(process.argv.length, 2, "usage: node scripts/k4-diagnose.mjs");
  const script = fileURLToPath(import.meta.url);
  const root = realpathSync(resolve(dirname(script), ".."));
  const directory = resolve(root, process.env.HUGR_K4_OUT ?? "qa/out/k4-ci");
  const qualificationPath = join(directory, "receipt.json");
  const out = join(directory, "diagnostic");
  mkdirSync(out, { recursive: true });
  assert(!existsSync(join(out, "receipt.json")), "refusing to overwrite an earlier diagnosis");
  const receipt = { schema: "hugr-omni-k4-diagnostic-v1", status: "diagnostic-only", outcome: "not-run",
    qualifying: false, started: new Date().toISOString(), runnerBoundMs: BOUND_MS, maxBufferBytes: MAX_BUFFER,
    scope: "Rust QA executable with statically linked core and the exact staged npm supervisor; ptrace changes timing",
    timingWarning: "Traced measurements never qualify K4 and are not compared with its thresholds",
    sampleMode: { mode: "quick", samplesPerArm: SAMPLES, warmupPerArm: WARM,
      basis: "qa/src/setup.rs Mode::Quick.samples() and K4_WARM; HUGR_QA_SIZES is not consumed by Rust" },
    privacy: "No -v; read/write/IPC arguments are raw pointers and sizes, never decoded buffers; exec environment stays summarized",
    interpretation: "Raw-call fds may be hexadecimal; correlate with decoded openat/socketpair. CLONE_THREAD identifies threads; clone/vfork plus execve locate posix_spawn, not a libc function probe.",
    retention: "diagnostic/ is inside the existing K4 artifact directory; compressed trace and original runner stdout/stderr are retained",
    errors: [] };
  let paths;
  const tracePath = join(out, "rust.strace.log");
  try {
    assert(existsSync(qualificationPath), "no completed K4 receipt is present");
    const qualification = JSON.parse(readFileSync(qualificationPath, "utf8"));
    const input = inputs(qualification, root, directory);
    receipt.qualification = { path: realpathSync(qualificationPath), status: qualification.status,
      source: qualification.source, github: qualification.github, receiptSha256: hash(qualificationPath) };
    receipt.sourceBefore = source(root);
    const tracer = executable("strace");
    paths = { ...input.paths, "qualification/receipt.json": qualificationPath, diagnosticScript: script, strace: tracer };
    receipt.identityBefore = identity(paths);
    const version = checked(tracer, ["--version"], root);
    const help = checked(tracer, ["--help"], root);
    writeFileSync(join(out, "strace.version.txt"), version + "\n", { flag: "wx" });
    writeFileSync(join(out, "strace.help.txt"), help + "\n", { flag: "wx" });
    assert(help.includes("--kill-on-exit") && help.includes("raw="), "strace lacks required safe tracing options");
    receipt.tracer = { path: tracer, version,
      documentation: "https://github.com/strace/strace/blob/v6.8/doc/strace.1.in",
      cleanup: "--kill-on-exit sets PTRACE_O_EXITKILL for all tracees; wrapper kills only its tracer on timeout" };
    const overrides = { HUGR_QA_MODE: "quick", HUGR_QA_SIZES: JSON.stringify({ samples: SAMPLES, k4Warm: WARM }) };
    const runnerEnvironment = { ...input.env, ...overrides };
    receipt.environmentOverrides = overrides;
    receipt.runnerEnvironment = runnerEnvironment; // Only the original QA envelope; never dump process.env.
    receipt.host = { platform: process.platform, arch: process.arch, kernel: release(), node: process.version,
      availableCpus: availableParallelism(), cpus: cpus().map(({ model, speed }) => ({ model, speedMHz: speed })) };
    const args = ["-f", "-qq", "-ttt", "-T", "-yy", "-s", "64", "--kill-on-exit",
      "-e", "trace=" + TRACE.join(","), "-e", "raw=" + RAW.join(","), "-o", tracePath, "--", input.command, ...input.args];
    assert(!existsSync(tracePath) && !existsSync(tracePath + ".gz"), "refusing to overwrite a trace");
    receipt.invocation = { command: tracer, args, runner: input.command, runnerArgs: input.args, cwd: root };
    receipt.before = snapshot();
    const started = performance.now();
    const result = spawnSync(tracer, args, { cwd: root, env: { ...process.env, ...runnerEnvironment },
      timeout: BOUND_MS, killSignal: "SIGKILL", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"] });
    receipt.after = snapshot();
    receipt.elapsedMs = performance.now() - started;
    writeFileSync(join(out, "rust.stdout.jsonl"), result.stdout ?? Buffer.alloc(0), { flag: "wx" });
    writeFileSync(join(out, "rust.stderr.log"), result.stderr ?? Buffer.alloc(0), { flag: "wx" });
    receipt.process = { exitCode: result.status, signal: result.signal,
      error: result.error ? { code: result.error.code, message: result.error.message } : null };
    if (result.error) throw result.error;
    assert.equal(result.status, 0, "traced runner failed; inspect original stderr and trace");
    receipt.records = observations((result.stdout ?? Buffer.alloc(0)).toString("utf8"));
    receipt.outcome = "completed";
  } catch (error) {
    receipt.outcome = "error";
    receipt.errors.push(error.message);
  } finally {
    if (existsSync(tracePath)) {
      try { receipt.trace = await compressTrace(tracePath); }
      catch (error) { receipt.outcome = "error"; receipt.errors.push("trace retention: " + error.message); }
    }
    if (paths) {
      try {
        receipt.identityAfter = identity(paths);
        receipt.sourceAfter = source(root);
        assert.deepEqual(receipt.identityAfter, receipt.identityBefore, "an input or original qualification output changed");
        assert.deepEqual(receipt.sourceAfter, receipt.sourceBefore, "source changed during diagnosis");
      } catch (error) { receipt.outcome = "error"; receipt.errors.push("identity: " + error.message); }
    }
    const outputs = ["rust.stdout.jsonl", "rust.stderr.log", "strace.version.txt", "strace.help.txt"]
      .map((name) => [name, join(out, name)]).filter(([, path]) => existsSync(path));
    receipt.outputs = identity(Object.fromEntries(outputs));
    receipt.finished = new Date().toISOString();
    writeFileSync(join(out, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
    console.log("OMNI_K4_DIAGNOSTIC=" + JSON.stringify(receipt));
    process.exitCode = receipt.outcome === "completed" ? 0 : 1;
  }
}

await main();

