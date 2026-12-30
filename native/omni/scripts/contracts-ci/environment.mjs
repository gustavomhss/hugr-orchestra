// Provenance and bounded command capture shared by the Linux contract lanes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { machine, release } from "node:os";
import { basename, join, resolve } from "node:path";
import { inspect, PLATFORMS, validateBinaries } from "../../bindings/node/npm/pack.mjs";
import { Scenario } from "../../bindings/node/test/runner/scenario.mjs";

export const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const json = (file) => JSON.parse(readFileSync(file, "utf8"));
export const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n");

export function fileIdentity(file) {
  const path = realpathSync(file);
  const stat = statSync(path);
  assert(stat.isFile(), "expected a regular file: " + path);
  return { path, bytes: stat.size, sha256: hash(path), mode: stat.mode & 0o777 };
}

function read(command, args, root) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", timeout: 10_000, maxBuffer: 8 * 1024 * 1024 });
  assert(!result.error && result.status === 0 && result.signal === null,
    command + ": " + (result.error?.message ?? result.stderr ?? result.signal));
  return result.stdout.trim();
}

export function sourceIdentity(root) {
  const git = (...args) => read("git", args, root);
  assert.equal(git("status", "--porcelain", "--untracked-files=no", "--", "."), "", "tracked Fabric source changed");
  const prefix = git("rev-parse", "--show-prefix").replace(/\/$/, "");
  const head = git("rev-parse", "HEAD");
  assert.match(process.env.HUGR_PROOF_HEAD ?? "", /^[a-f0-9]{40}$/, "HUGR_PROOF_HEAD is required");
  assert.equal(head, process.env.HUGR_PROOF_HEAD, "checkout differs from the requested source");
  return { head, tree: git("rev-parse", "HEAD^{tree}"), omniTree: git("rev-parse", prefix ? "HEAD:" + prefix : "HEAD^{tree}"), prefix };
}

export function inputManifest(root) {
  const paths = read("git", ["ls-files", "-z", "--", "Cargo.toml", "Cargo.lock", "rust-toolchain.toml", ".cargo",
    "crates", "runtime", "conformance", "bindings/node", "scripts/contracts-ci.mjs", "scripts/contracts-ci", "scripts/contracts-ci.test.mjs"], root)
    .split("\0").filter(Boolean).sort();
  assert(paths.length > 0, "empty input manifest");
  const files = paths.map((path) => ({ path, sha256: hash(join(root, path)) }));
  const text = JSON.stringify(files, null, 2) + "\n";
  return { files, text, sha256: digest(text) };
}

export function context(root, id) {
  assert.equal(process.env.GITHUB_ACTIONS, "true", "contract qualification runs only on GitHub Actions");
  assert.equal(process.env.HUGR_PROOF_ID, id, "HUGR_PROOF_ID differs from the target");
  const platform = PLATFORMS[id];
  assert(platform && platform.os === "linux", "Linux target required");
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, platform.cpu);
  assert.equal(machine(), platform.cpu === "x64" ? "x86_64" : "aarch64", "native CPU required");
  const libc = process.report.getReport().header.glibcVersionRuntime ? "glibc" : "musl";
  assert.equal(libc, platform.libc, "the wrapper must run on the target libc");
  assert.doesNotMatch(readFileSync("/proc/self/maps", "utf8"), /libgcompat|qemu/i, "compatibility/emulation is not qualification");
  const source = sourceIdentity(root);
  const staged = join(root, "dist", "omni", id);
  const proofPath = join(staged, "proof.json");
  const proof = json(proofPath);
  assert.equal(proof.id, id);
  assert.deepEqual(proof.source, { headSHA: source.head, treeHash: source.tree, omniTreeHash: source.omniTree });
  const paths = { addon: join(staged, "hugr_fabric.node"), supervisor: join(staged, "hugr-fabric-supervisor"), service: join(staged, "hugr-fabric-service") };
  const binaries = validateBinaries(id, paths.addon, paths.supervisor, paths.service);
  for (const path of Object.values(paths)) assert.equal(hash(path), proof.sha256[basename(path)], "staged binary differs from build proof");
  const pending = readFileSync(join(root, "conformance/pending.txt"), "utf8")
    .split(/\r?\n/).map((line) => line.split("#")[0].trim()).filter(Boolean);
  assert.deepEqual(pending, [], "a release contract ledger cannot contain pending items");
  const names = readdirSync(join(root, "conformance/scenarios")).filter((name) => name.endsWith(".json")).sort();
  const scenarios = names.map((name) => new Scenario(readFileSync(join(root, "conformance/scenarios", name), "utf8"), name.slice(0, -5)));
  const inventory = Object.fromEntries(["rust", "ts"].map((lang) => [lang, {
    files: names.length, ids: scenarios.filter((scenario) => scenario.applies("linux", lang)).map((scenario) => scenario.json.id),
  }]));
  assert(inventory.rust.ids.length > 0 && inventory.ts.ids.length > 0, "no applicable scenarios");
  const target = resolve(root, process.env.CARGO_TARGET_DIR ?? "target");
  return { root, id, platform, source, paths, inventory, target, triple: platform.addon,
    fixturePath: join(target, platform.addon, "debug/omni-fixture"),
    artifact: { buildReceiptSha256: hash(proofPath), sha256: proof.sha256, binaries },
    host: { os: process.platform, cpu: process.arch, libc, kernel: release(), uid: process.getuid(), euid: process.geteuid() } };
}

export function environment() {
  const env = { ...process.env, CARGO_TERM_COLOR: "never" };
  for (const key of Object.keys(env)) {
    if (key.startsWith("HUGR_FABRIC_") || ["NODE_PATH", "TEST_FILTER", "RUST_TEST_THREADS", "RUST_TEST_NOCAPTURE",
      "CARGO_BUILD_TARGET", "RUSTFLAGS", "CARGO_ENCODED_RUSTFLAGS"].includes(key)) delete env[key];
  }
  return env;
}

/** Save stdout/stderr even on timeout, signal or nonzero exit, before the caller judges the result. */
export function execute(root, out, name, command, args, env, boundMs) {
  mkdirSync(out, { recursive: true });
  console.log("$ " + [command, ...args].join(" "));
  const started = new Date().toISOString();
  const before = performance.now();
  const result = spawnSync(command, args, { cwd: root, env, encoding: "utf8", timeout: boundMs, killSignal: "SIGKILL", maxBuffer: 32 * 1024 * 1024 });
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  writeFileSync(join(out, name + ".stdout.log"), stdout);
  writeFileSync(join(out, name + ".stderr.log"), stderr);
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  return { stdout, stderr, record: { command, args, started, elapsedMs: performance.now() - before, boundMs,
    status: result.status, signal: result.signal, error: result.error?.message ?? null,
    stdout: { file: name + ".stdout.log", sha256: digest(stdout) },
    stderr: { file: name + ".stderr.log", sha256: digest(stderr) } } };
}

export function success(record) {
  assert.equal(record.error, null, "command execution error");
  assert.equal(record.signal, null, "command terminated by signal");
  assert.equal(record.status, 0, "command failed");
}

export function inspectNative(file, platform, { executable = false } = {}) {
  const binary = inspect(file);
  assert.deepEqual({ format: binary.format, cpu: binary.cpu }, { format: "elf", cpu: platform.cpu });
  if (platform.libc === "musl") {
    assert(!binary.needed.includes("libc.so.6"), "glibc binary cannot qualify musl");
    assert(binary.static || binary.needed.some((name) => /^libc\.musl-|^libc\.so$/.test(name)), "musl identity missing");
  } else assert(binary.needed.includes("libc.so.6"), "glibc identity missing");
  if (executable) assert(statSync(file).mode & 0o111, "binary is not executable");
  return binary;
}
