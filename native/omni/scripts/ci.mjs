#!/usr/bin/env node
// The CI gate: one step list for every OS, run the same way by GitHub Actions (.github/workflows/ci.yml) and by hand.
//
//   node scripts/ci.mjs            the fast gate (every push to main and bundle/*): static checks, clippy, the Rust suite
//                                  with the contract, the contract, idioms and hardening (WP-H) through the TS binding on
//                                  Node 22, and the contract and hardening on Bun
//   node scripts/ci.mjs --release  adds what only a release needs: the musl supervisor, Node 24, the rest of Bun, Deno, every
//                                  docs block run for real, K4 on a release build and the npm packages (K9)
//   --release --source-only       runs the source steps for native qualification, whose workflow owns K4 and K9
//
// A v* tag or RELEASE=1 means --release. TEST_FILTER is passed to `cargo test`. Full manual runs collect independent
// consumer and workspace failures together. Prerequisite failures always stop the gate immediately.
import { workspaceTests } from "../runtime/qa/evidence/process-cut.mjs";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const os = { linux: "linux", darwin: "darwin", win32: "windows" }[process.platform];
const release = process.argv.includes("--release") || process.env.RELEASE === "1" || /^v/.test(process.env.CI_COMMIT_TAG ?? "");
const sourceOnly = process.argv.includes("--source-only");
if (sourceOnly && (!release || (os !== "darwin" && os !== "windows"))) {
  console.error("--source-only requires the macOS or Windows release source gate");
  process.exit(1);
}
const target = process.env.CARGO_TARGET_DIR ?? "target";
const filter = (process.env.TEST_FILTER ?? "").split(" ").filter(Boolean);
const lint = ["linux"];
/** The skills and their references: their code blocks go through readme-check like the docs. */
const skillDocs = () =>
  readdirSync("skills").sort().flatMap((s) => [
    `skills/${s}/SKILL.md`,
    ...(readdirSync(`skills/${s}`).includes("references") ? readdirSync(`skills/${s}/references`).sort().map((r) => `skills/${s}/references/${r}`) : []),
  ]);
const npx = (...a) => ["npx", "-y", ...a];
const bun = (...args) => npx(sourceOnly ? "bun@1.4.5" : "bun@1", ...args);
const deno = (...args) => npx(sourceOnly ? "deno@2.9.6" : "deno@2", ...args);
// The direct Bun suites do not call test/support.mjs. Windows checkout tests must explicitly select the built supervisor.
const checkoutSupervisor = () => os === "windows" && !process.env.HUGR_FABRIC_SUPERVISOR
  ? { HUGR_FABRIC_SUPERVISOR: resolve(target, "debug", "hugr-fabric-supervisor.exe") }
  : {};
const tsc = (p) => npx("-p", "typescript@5", "tsc", "-p", p);

function host() {
  return spawnSync("rustc", ["-vV"], { encoding: "utf8" }).stdout.match(/^host: (.+)$/m)[1];
}

const qualification = process.env.GITHUB_EVENT_NAME === "workflow_dispatch" && !filter.length;
function consumers(profile) {
  const opts = ["--profile", join(target, profile), "--require-complete", "--reuse"];
  return [
    { name: "Fabric Rust host " + profile, cmd: ["cargo", "build", "--locked", "-p", "fabric-runtime-abi",
      "--example", "rust_host", ...(profile === "release" ? ["--release"] : [])] },
    { name: "installed Fabric consumers " + profile, collect: qualification, cmd: ["node", "runtime/qa/qualification/installed.mjs", profile] },
    ...["bun", "deno"].map(runtime => ({
      name: "installed Fabric " + runtime + " " + profile, collect: qualification,
      cmd: npx("-p", runtime === "bun" ? "bun@1" : "deno@2", "node", "runtime/sdk/typescript/qualify.mjs",
        "--host", runtime, ...opts),
    })),
  ];
}

function prepareProtobuf() {
  const installed = () => spawnSync("protoc", ["--version"], { stdio: "inherit" }).status === 0;
  if (installed()) return null;
  const [program, ...args] = {
    linux: ["sudo", "apt-get", "install", "-y", "protobuf-compiler"],
    darwin: ["brew", "install", "protobuf"],
    windows: ["choco", "install", "protoc", "-y", "--no-progress"],
  }[os];
  const setup = spawnSync(program, args, { stdio: "inherit", env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: "1" } });
  return setup.status === 0 && installed() ? null : "protoc is required to qualify the isolated provider";
}

// Each step: a name, a command (array, run without a shell) or a function, the OSes it runs on, and whether only a
// release runs it.
const steps = [
  // Static checks: the same on every OS, so only Linux runs them.
  { name: "file-size guard", on: lint, cmd: ["python3", "scripts/file-size-guard.py"] },
  { name: "file-size guard (own tests)", on: lint, cmd: ["python3", "scripts/test_file_size_guard.py"] },
  { name: "plan sections", on: lint, cmd: ["python3", "scripts/plan-sections-check.py"] },
  { name: "rustfmt", on: lint, cmd: ["cargo", "fmt", "--all", "--", "--check"] },
  { name: "surface checks (own tests)", on: lint, cmd: ["node", "--test", "scripts/surface-check/surface.test.mjs", "scripts/guarantees-check/check.test.mjs", "scripts/skill-check/check.test.mjs"] },
  { name: "K4 receipt controls", on: lint, cmd: ["node", "--test", "scripts/k4-ci.test.mjs"] },
  { name: "service docs receipt controls", on: lint, cmd: ["node", "--test", "scripts/readme-check/service.test.mjs"] },
  { name: "session cgroup oracle controls", on: lint, cmd: ["python3", "qa/session-proof/support_test.py"] },
  { name: "installed loader policy controls (simulated platforms)", on: lint, cmd: ["node", "--test", "bindings/node/test/loader-policy.mjs"] },
  { name: "surface parity", on: lint, cmd: ["node", "scripts/surface-check/parity.mjs"] },
  { name: "binding surface", on: lint, cmd: ["node", "scripts/surface-check/binding.mjs"] },
  { name: "guarantees ledger", on: lint, cmd: ["node", "scripts/guarantees-check/check.mjs"] },
  { name: "docs blocks (static)", on: lint, cmd: ["node", "scripts/readme-check/check.mjs", "--static"] },
  { name: "skills", on: lint, cmd: ["node", "scripts/skill-check/check.mjs"] },
  { name: "skill blocks (static)", on: lint, cmd: () => ["node", "scripts/readme-check/check.mjs", "--static", ...skillDocs()] },
  { name: "Fabric contracts (types)", on: lint, cmd: tsc("contracts/tsconfig.json") },
  { name: "Fabric contracts", cmd: ["node", "--experimental-strip-types", "--test", "contracts/v1.test.mjs"] },
  { name: "Fabric runtime ABI catalog", cmd: ["node", "--test", "runtime/abi/catalog/catalog.test.mjs"] },
  { name: "tsc", on: lint, cmd: tsc("bindings/node/tsconfig.json") },
  { name: "tsc (tests)", on: lint, cmd: tsc("bindings/node/test/tsconfig.json") },
  { name: "service CLI", on: lint, cmd: ["node", "--test", "bindings/node/cli/test/args.test.cjs", "bindings/node/cli/test/client.test.cjs", "bindings/node/cli/test/install.test.cjs", "bindings/node/cli/test/shell.test.cjs", "bindings/node/cli/test/sessions.test.cjs", "bindings/node/cli/test/shell-guard.test.cjs"] },
  // The separate QA workspace can drift from the core; compile it before the longer runtime suites.
  { name: "K4 existing QA runner", on: lint, release: true, cmd: ["cargo", "build", "--locked", "--release", "--manifest-path", "qa/Cargo.toml", "--target-dir", resolve(target)] },
  { name: "clippy", cmd: ["cargo", "clippy", "--workspace", "--all-targets", "--", "-D", "warnings"] },

  // The suite on this OS.
  { name: "build", cmd: ["cargo", "build", "--workspace", "--bins"] },
  { name: "build addon", cmd: ["cargo", "build", "-p", "hugr-fabric-node"] },
  { name: "Fabric recovery evidence controls", cmd: ["node", "--test", "runtime/qa/evidence/controls.test.mjs", "runtime/sdk/agent/agent.test.mjs"] },
  { name: "Fabric native provider", cmd: ["cargo", "build", "--locked", "-p", "fabric-runtime-abi", "-p", "fabric-runtime-typescript"] },
  ...consumers("debug"),
  // The teeth of the docs-block checker. Its run cases need the workspace binaries and the addon built above, and network
  // once for TypeScript; the lint lane already fetches TypeScript, so Linux only.
  { name: "readme-check teeth", on: lint, cmd: ["node", "--test", "scripts/readme-check/check.test.mjs"] },
  { name: "cargo test", collect: qualification, run: () => workspaceTests("cargo", ["test", "--workspace", "--no-fail-fast", "--", ...filter], filter.length > 0) },
  { name: "TS runner teeth", cmd: ["node", "bindings/node/test/teeth.mjs"] },
  { name: "TS contract (node 22)", cmd: ["node", "bindings/node/test/contract.mjs"] },
  { name: "TS idioms (node 22)", cmd: ["node", "bindings/node/test/idioms.mjs"] },
  { name: "TS hardening (node 22)", cmd: ["node", "bindings/node/test/hardening.mjs"] },
  // Bun runs Orchestra (the TUI's server runs in a Bun Worker): its contract and the WP-H hardening are fast-gate steps.
  { name: "TS contract (bun)", cmd: bun("bindings/node/test/contract.mjs") },
  { name: "TS hardening (bun)", cmd: bun("bindings/node/test/hardening.mjs") },
  { name: "tree identity (bun)", cmd: bun("test", "bindings/node/test/tree-identity.test.ts"), env: checkoutSupervisor },

  { name: "quarantine (bun Windows)", on: ["windows"], cmd: bun("test", "bindings/node/test/quarantine-windows.test.ts"), env: checkoutSupervisor },
  { name: "selective stop (bun Windows)", on: ["windows"], cmd: bun("test", "bindings/node/test/selective-stop-windows.test.ts"), env: checkoutSupervisor },

  // Isolate the unpublished cryptographic provider from ordinary builds.
  ...(qualification ? [
    { name: "Fabric release candidates", cmd: ["cargo", "build", "--locked", "--release",
      "-p", "fabric-runtime-cli", "-p", "omni-fixture", "-p", "fabric-supervisor",
      "-p", "fabric-runtime-abi", "-p", "fabric-runtime-typescript"] },
    ...consumers("release"),
    { name: "Fabric CLI origin continuity", collect: qualification, on: ["linux", "windows"], cmd: ["node", "runtime/qa/qualification/continuity.mjs"] },
    { name: "Fabric LIB1 protobuf compiler", run: prepareProtobuf },
    { name: "Fabric LIB1 isolated provider",
      cmd: ["cargo", "test", "--locked", "--manifest-path", "runtime/transport/link/qualification/Cargo.toml",
        "--target-dir", resolve(target, "link-qualification")] },
  ] : []),

  // Release only.
  { name: "musl executables", on: ["linux"], release: true, cmd: ["cargo", "build", "--release", "-p", "fabric-supervisor", "-p", "fabric-service", "--target", "x86_64-unknown-linux-musl"] },
  { name: "musl supervisor is static", on: ["linux"], release: true, run: () => {
    const elf = spawnSync("readelf", ["-l", join(target, "x86_64-unknown-linux-musl/release/hugr-fabric-supervisor")], { encoding: "utf8" });
    return elf.status === 0 && !elf.stdout.includes("INTERP") ? null : "the supervisor is dynamically linked (or readelf failed)";
  } },
  { name: "supervisor suite (musl)", on: ["linux"], release: true, cmd: ["cargo", "test", "-p", "fabric-supervisor", "--no-fail-fast"],
    env: () => ({ HUGR_FABRIC_SUPERVISOR: join(process.cwd(), target, "x86_64-unknown-linux-musl/release/hugr-fabric-supervisor") }) },
  ...["contract", "idioms"].flatMap((t) => [
    { name: `TS ${t} (node 24)`, release: true, cmd: npx("node@24", `bindings/node/test/${t}.mjs`) },
    ...(t === "contract" ? [] : [{ name: `TS ${t} (bun)`, release: true, cmd: bun(`bindings/node/test/${t}.mjs`) }]),
    { name: `TS ${t} (deno)`, release: true, cmd: deno("run", "-A", `bindings/node/test/${t}.mjs`) },
  ]),
  { name: "release workspace binaries", release: true, cmd: ["cargo", "build", "--release", "--workspace", "--bins"] },
  { name: "transport latency regression (echo supervisor)", release: true, cmd: ["cargo", "test", "--release", "-p", "hugr-fabric", "--no-fail-fast", "--", "k4"] },
  ...(sourceOnly ? [] : packageSteps()),
  { name: "docs blocks (run, service commands require their exact receipt)", release: true, cmd: ["node", "scripts/readme-check/check.mjs"],
    env: () => os === "linux" ? { HUGR_SERVICE_DOCS_RECEIPT: resolve("dist/npm/proofs/linux-x64-gnu-docs.json") } : {} },
  { name: "skill blocks (run)", release: true, cmd: () => ["node", "scripts/readme-check/check.mjs", ...skillDocs()] },
];

// K9: the npm package of this OS, built as it ships and installed clean with npm, Bun and Deno.
function packageSteps() {
  const macTarget = () => host().startsWith("aarch64") ? "darwin-arm64" : "darwin-x64";
  const windowsTarget = () => host().startsWith("aarch64") ? "win32-arm64-msvc" : "win32-x64-msvc";
  const verify = (rt) => ({ name: `K9 verify (${rt})`, release: true, cmd: ["node", "bindings/node/npm/verify.mjs", os === "darwin" ? "dist/tarballs" : "dist/npm/tarballs", rt],
    env: () => ({ HUGR_BUN: process.env.HUGR_BUN ?? "npx -y bun@1", HUGR_DENO: process.env.HUGR_DENO ?? "npx -y deno@2",
      ...(os === "linux" && rt === "node" ? { HUGR_SERVICE_PROOF: "1", HUGR_DOCS_PROOF: "1",
        HUGR_SERVICE_DOCS_RECEIPT: resolve("dist/npm/proofs/linux-x64-gnu-docs.json") } : {}) }) });
  return [
    // Linux: built against glibc 2.17 with zig, and the floor checked.
    { name: "K9 zig", on: ["linux"], release: true, run: () => {
      // Probe cargo-zigbuild directly: --version belongs to its top-level CLI.
      for (const [probe, c] of [
        [["zig", "version"], ["pip", "install", "--break-system-packages", "-q", "ziglang"]],
        [["cargo-zigbuild", "--version"], ["cargo", "install", "--locked", "-q", "cargo-zigbuild"]],
      ]) {
        if (spawnSync(probe[0], probe.slice(1)).status === 0) continue;
        if (spawnSync(c[0], c.slice(1), { stdio: "inherit" }).status !== 0) return `${c.join(" ")} failed`;
      }
      return null;
    } },
    { name: "K9 build and ABI receipt", on: ["linux"], release: true, cmd: ["node", "scripts/build-artifacts.mjs", "linux-x64-gnu"] },
    { name: "K4 real spawn and exit with shipped binaries (Rust and Node)", on: ["linux"], release: true, cmd: ["node", "scripts/k4-ci.mjs"] },
    { name: "K9 artifact mutation controls", on: ["linux"], release: true, cmd: ["node", "--test", "scripts/artifacts.node-smoke.mjs"], env: () => ({ HUGR_PROOF_REAL: "true" }) },
    { name: "K9 pack", on: ["linux"], release: true, cmd: ["node", "bindings/node/npm/pack.mjs", "dist/npm", "linux-x64-gnu"] },
    { name: "K9 build", on: ["darwin"], release: true, cmd: () => ["cargo", "build", "--release", "-p", "hugr-fabric-node", "-p", "fabric-supervisor", "-p", "fabric-service", "--target", host()] },
    { name: "K9 pack", on: ["darwin"], release: true, cmd: () => ["node", "bindings/node/npm/pack.mjs", "dist", macTarget()] },
    { name: "K9 build", on: ["windows"], release: true, cmd: () => ["node", "scripts/build-artifacts.mjs", windowsTarget()] },
    { name: "K9 pack", on: ["windows"], release: true, cmd: () => ["node", "bindings/node/npm/pack.mjs", "dist/npm", windowsTarget()] },
    ...["node", "bun", "deno"].map(verify),
  ];
}

const plan = steps.filter((s) => (!s.on || s.on.includes(os)) && (!s.release || release));
console.log(`ci: ${plan.length} steps on ${os}${release ? " (release)" : ""}`);
const times = [];
const failures = [];
for (const s of plan) {
  console.log(`\n=== ${s.name}`);
  const t0 = Date.now();
  let failure = null;
  if (s.run) failure = s.run();
  else {
    const cmd = typeof s.cmd === "function" ? s.cmd() : s.cmd;
    // npx is a .cmd script on Windows, which Node starts only through a shell; its arguments here have no spaces.
    const shell = os === "windows" && cmd[0] === "npx";
    const r = spawnSync(cmd[0], cmd.slice(1), { stdio: "inherit", shell, env: { ...process.env, ...s.env?.() } });
    if (r.status !== 0) failure = `exit ${r.status ?? r.signal ?? r.error?.message}`;
  }
  times.push([s.name, (Date.now() - t0) / 1000]);
  if (failure) {
    failures.push(s.name);
    console.error(`\nci: FAILED at "${s.name}": ${failure}`);
    if (s.collect) continue;
    report();
    process.exit(1);
  }
}
report();
if (failures.length) {
  console.error("ci: failed steps: " + failures.join(", "));
  process.exit(1);
}
console.log("\nci: green");

function report() {
  const total = times.reduce((a, [, t]) => a + t, 0);
  console.log("\n--- step times");
  for (const [n, t] of times) console.log(`${t.toFixed(1).padStart(7)} s  ${n}`);
  console.log(`${total.toFixed(1).padStart(7)} s  total`);
}
