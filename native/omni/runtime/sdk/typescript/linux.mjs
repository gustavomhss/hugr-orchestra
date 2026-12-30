// K9 uses the contract job's native guests. Only the Rust guest builds and packs.
// Runtime guests share its files, never its tools or their executable paths.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { validateBinaries } from "../../../bindings/node/npm/pack.mjs";
import { environment, execute, hash, success } from "../../../scripts/contracts-ci/environment.mjs";
import { requiredModes } from "../../../scripts/contracts-ci/validation.mjs";
import { candidate } from "./pack.mjs";
import { supervisor, target } from "./stage.mjs";

const addon = "libfabric_runtime_typescript.so";
const fixture = "omni-fixture";
const profileIn = directory => join(directory, "rust", "typescript");

function build(ctx) {
  const musl = ctx.platform.libc === "musl";
  const output = join(ctx.target, "k9", ctx.id);
  return {
    output: join(output, ctx.triple, "release", addon),
    args: [musl ? "build" : "zigbuild", "--release", "--locked", "-p", "fabric-runtime-typescript",
      "--target", musl ? ctx.triple : ctx.triple + ".2.17", "--target-dir", output],
    // Never pass dynamic CRT flags to the static supervisor or the Rust SDK.
    flags: musl ? { RUSTFLAGS: "-C target-feature=-crt-static" } : {},
  };
}

function command(ctx, receipt, out, name, tool, args, flags = {}) {
  const result = execute(ctx.root, out, name, tool, args, { ...environment(), ...flags },
    name === "k9-build" ? 900_000 : 450_000);
  receipt.preparation.push({ name, ...result.record, flags });
  success(result.record);
  return result.stdout;
}

function evidence(receipt, out, name, args, flags = {}) {
  const matches = receipt.preparation.filter(item => item.name === name);
  assert.equal(matches.length, 1, name + " missing or duplicated");
  const [item] = matches;
  success(item);
  assert.deepEqual(item.args, args);
  assert.deepEqual(item.flags, flags);
  assert.equal(item.stdout.file, name + ".stdout.log");
  const file = join(out, item.stdout.file);
  assert.equal(hash(file), item.stdout.sha256);
  return readFileSync(file, "utf8");
}

function binaries(ctx, profile) {
  assert.equal(target, ["linux", ctx.platform.cpu, ctx.platform.libc].join("-"));
  assert.equal(hash(join(profile, fixture)), hash(ctx.fixturePath));
  assert.equal(hash(join(profile, supervisor)), ctx.artifact.sha256[supervisor]);
  return validateBinaries(ctx.id, join(profile, addon), join(profile, supervisor));
}

function packages(ctx, profile, reuse) {
  const native = binaries(ctx, profile);
  const current = candidate(profile, reuse).info;
  const previous = candidate(profile, reuse, true).info;
  assert.deepEqual(current.hashes, previous.hashes);
  assert.notEqual(current.archive.sha256, previous.archive.sha256);
  assert.notEqual(current.manifest.version, previous.manifest.version);
  return {
    target, native, hashes: current.hashes,
    current: { version: current.manifest.version, ...current.archive },
    previous: { version: previous.manifest.version, ...previous.archive },
  };
}

function floor(symbols) {
  const versions = symbols.match(/GLIBC_[0-9.]+/g) ?? [];
  assert.ok(versions.includes("GLIBC_2.17"));
  for (const version of versions) {
    const [major, minor, patch = 0] = version.slice(6).split(".").map(Number);
    assert.ok(major === 2 && (minor < 17 || (minor === 17 && patch === 0)), version);
  }
  return "GLIBC_2.17";
}

function argsFor(ctx, receipt, profile) {
  return [join(ctx.root, "runtime/sdk/typescript/qualify.mjs"), "--profile", profile,
    "--host", receipt.runtime.name, "--executable", receipt.runtime.path, "--reuse", "--require-complete"];
}

function judge(ctx, receipt, stdout, artifacts) {
  const rows = stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  function one(name) {
    const found = rows.filter(item => item.case === name);
    assert.equal(found.length, 1, "expected one " + name);
    return found[0];
  }
  const archives = rows.filter(item => item.case === "c1_npm_candidate");
  assert.deepEqual(archives.map(item => item.variant), ["candidate", "previous"]);
  const { current, previous, hashes } = artifacts;
  for (const [i, expected] of [current, previous].entries()) {
    const { target: actual, version, bytes, sha256, revision, hashes: files } = archives[i];
    assert.deepEqual({ version, bytes, sha256 }, expected);
    assert.deepEqual(files, hashes);
    assert.equal(actual, target);
    assert.equal(revision, ctx.source.head);
  }
  const installed = one("c1_npm_installed");
  assert.equal(installed.host, receipt.runtime.name);
  assert.equal(installed.executable, receipt.runtime.path);
  assert.equal(installed.revision, ctx.source.head);
  assert.equal(installed.target, target);
  assert.equal(installed.offline, true);
  assert.equal(installed.relocated, true);
  assert.equal(installed.previousSource, "same_native_candidate");
  assert.deepEqual(installed.cases, ["upgrade", "rollback", "mixed_supervisor", "mixed_addon"]);
  assert.equal(installed.sha256, current.sha256);
  assert.equal(installed.bytes, current.bytes);
  assert.deepEqual(installed.previous, { sha256: previous.sha256, bytes: previous.bytes });
  const first = one("c1_j1_first");
  assert.ok(Number.isFinite(first.decisionsMs) && first.decisionsMs >= 0 && first.decisionsMs <= 30_000);
  const agent = one("c1_4j_installed");
  assert.deepEqual(agent.calls.map(call => call.action), ["run", "run", "pipe"]);
  const parity = one("c1_4f_ts_parity");
  assert.equal(parity.negotiation, "accepted");
  assert.equal(parity.parity, "J1/J4");
  assert.equal(parity.concurrent, 8);
  assert.equal(parity.latencies.length, parity.concurrent);
  assert.ok(parity.latencies.every(ms => Number.isFinite(ms) && ms >= 0));
  assert.ok(parity.ticks > 0);
  return { mode: receipt.mode, version: receipt.runtime.version, executableSha256: receipt.runtime.sha256,
    installed, first, parity };
}

export function qualifyTypeScript(ctx, receipt, out) {
  const profile = profileIn(dirname(out));
  assert.equal(hash(receipt.runtime.path), receipt.runtime.sha256);
  if (receipt.mode === "rust") {
    const { output, args, flags } = build(ctx);
    command(ctx, receipt, out, "k9-build", "cargo", args, flags);
    mkdirSync(profile);
    copyFileSync(output, join(profile, addon));
    copyFileSync(ctx.paths.supervisor, join(profile, supervisor));
    copyFileSync(ctx.fixturePath, join(profile, fixture));
    if (ctx.platform.libc === "glibc") {
      floor(command(ctx, receipt, out, "k9-symbols", "objdump", ["-T", join(profile, addon)]));
    }
    receipt.typeScript = packages(ctx, profile, false);
  } else {
    const artifacts = packages(ctx, profile, true);
    const stdout = command(ctx, receipt, out, "k9-installed", process.execPath, argsFor(ctx, receipt, profile));
    receipt.typeScript = judge(ctx, receipt, stdout, artifacts);
  }
  assert.equal(hash(receipt.runtime.path), receipt.runtime.sha256, "K9 runtime changed");
}

export function verifyTypeScript(ctx, receipts, directory) {
  const profile = profileIn(directory);
  const artifacts = packages(ctx, profile, true);
  const [producer, ...hosts] = receipts;
  assert.deepEqual(receipts.map(row => row.mode), requiredModes(ctx.id));
  assert.deepEqual(producer.typeScript, artifacts);
  const { args, flags } = build(ctx);
  evidence(producer, join(directory, "rust"), "k9-build", args, flags);
  const glibcFloor = ctx.platform.libc === "glibc"
    ? floor(evidence(producer, join(directory, "rust"), "k9-symbols", ["-T", join(profile, addon)]))
    : null;
  const consumers = hosts.map(receipt => {
    const stdout = evidence(receipt, join(directory, receipt.mode), "k9-installed", argsFor(ctx, receipt, profile));
    const facts = judge(ctx, receipt, stdout, artifacts);
    assert.deepEqual(receipt.typeScript, facts);
    return facts;
  });
  return { status: "pass", artifacts, glibcFloor, consumers };
}
