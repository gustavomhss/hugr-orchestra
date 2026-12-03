#!/usr/bin/env node
// Isolate root-PID retention by held JS Child objects. All children here use pipes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const [fixtureArg, outputArg] = process.argv.slice(2);
assert(process.argv.length === 4 && fixtureArg && outputArg,
  "usage: node --expose-gc scripts/conpty-node-retention-probe.mjs <fixture> <receipt JSON>");
assert(process.platform === "win32" && process.arch === "arm64" && process.env.GITHUB_ACTIONS === "true");
assert.equal(typeof global.gc, "function");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const supervisor = process.env.HUGR_QA_SUPERVISOR;
const addon = process.env.HUGR_QA_ADDON;
assert(supervisor && isAbsolute(supervisor), "an absolute HUGR_QA_SUPERVISOR is required");
assert(addon && isAbsolute(addon), "an absolute HUGR_QA_ADDON is required");
const fixture = realpathSync.native(resolve(fixtureArg));
const output = resolve(outputArg);
const dir = dirname(supervisor);
const files = { fixture, supervisor, addon, conpty: join(dir, "conpty.dll"), openConsole: join(dir, "OpenConsole.exe") };
const fixtureCount = 5;

function tool(program, args) {
  const launched = spawnSync(program, args, {
    cwd: root, encoding: "utf8", timeout: 5000, maxBuffer: 64 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  if (launched.error) throw launched.error;
  assert.equal(launched.status, 0, program + " failed: " + launched.stderr.trim());
  return launched.stdout.trim();
}

function identities() {
  return Object.fromEntries(Object.entries(files).map(([name, file]) => {
    const path = realpathSync.native(file);
    return [name, { path, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") }];
  }));
}

const receipt = {
  schema: "hugr-omni-windows-node-retention-probe-v1",
  qualifying: false,
  source: tool("git", ["rev-parse", "HEAD"]),
  node: { version: process.version, arch: process.arch, executable: process.execPath, pid: process.pid },
  identityBefore: identities(),
  baseline: [],
  recovery: [],
  pass: false,
};
let supervisorIdentity;
function sample() {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    ("$candidates = @(Get-CimInstance Win32_Process -Filter \"ParentProcessId = " + process.pid
      + " AND Name = 'hugr-omni-supervisor.exe'\")"),
    "if ($candidates.Count -ne 1) { throw 'expected exactly one supervisor of this Node host' }",
    "$r = $candidates[0]",
    "$p = Get-Process -Id $r.ProcessId",
    "$created = $r.CreationDate.ToFileTimeUtc()",
    "if ($p.HasExited -or [Math]::Abs($p.StartTime.ToFileTimeUtc() - $created) -ge 10) { throw 'supervisor identity drifted' }",
    "@{ pid = $r.ProcessId; parentPid = $r.ParentProcessId; image = $r.ExecutablePath;",
    "   created = [string]$created; handles = $p.HandleCount;",
    "   architecture = [string][System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture } |",
    "   ConvertTo-Json -Compress",
  ].join("\n");
  const args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script];
  const { handles, ...identity } = JSON.parse(tool("pwsh.exe", args));
  assert.equal(identity.architecture.toLowerCase(), process.arch, "the handle observer must be native");
  assert.equal(identity.parentPid, process.pid);
  assert.equal(realpathSync.native(identity.image).toLowerCase(), receipt.identityBefore.supervisor.path.toLowerCase());
  assert(Number.isSafeInteger(handles) && handles > 0);
  supervisorIdentity ??= identity;
  assert.deepEqual(identity, supervisorIdentity, "the supervisor must persist through every sample");
  receipt.supervisor = supervisorIdentity;
  return { at: new Date().toISOString(), handles };
}

async function expectReady(child) {
  let seen = "";
  for await (const chunk of child.output) {
    assert.equal(chunk.lostBefore ?? 0, 0);
    seen += typeof chunk.data === "string" ? chunk.data : Buffer.from(chunk.data).toString();
    if (seen.includes("PID 1 ")) return;
    assert(seen.length < 4096, "the fixture produced too much output before its marker");
  }
  throw new Error("the fixture ended before its PID marker");
}

async function stopOne(omni) {
  const child = omni.spawn(fixture, ["tree=1", "hang"]);
  try {
    await expectReady(child);
    await child.stop({ graceMs: 100 });
    assert.deepEqual(await child.processes(), [], "the stopped child still has live members");
    return child;
  } catch (error) {
    await child.stop({ graceMs: 0 });
    throw error;
  }
}

async function holdStopped(omni, retained, registry) {
  for (let i = 0; i < fixtureCount; ++i) {
    const child = await stopOne(omni);
    registry.register(child, child.pid);
    retained.push(child);
  }
}

function writeReceipt() {
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  console.log("OMNI_WINDOWS_NODE_RETENTION=" + JSON.stringify(receipt));
}

const watchdog = setTimeout(() => {
  receipt.error = "the diagnostic exceeded its outer deadline";
  writeReceipt();
  process.exit(124);
}, 45_000);
const finalized = new Set();
const registry = new FinalizationRegistry((pid) => finalized.add(pid));
const retained = [];
try {
  const omni = createRequire(import.meta.url)("../bindings/node/index.js");
  omni.configure({ supervisor, addon });
  assert.equal((await omni.run(fixture, ["exit=0"])).success, true);
  for (let stable = 0; receipt.baseline.length < 12 && stable < 3;) {
    const reading = sample();
    stable = receipt.baseline.at(-1)?.handles === reading.handles ? stable + 1 : 1;
    receipt.baseline.push(reading);
    if (stable === 3) receipt.baselineHandles = reading.handles;
  }
  assert(receipt.baselineHandles, "three consecutive observations must agree on the baseline");

  await holdStopped(omni, retained, registry);
  global.gc();
  await nextTurn();
  receipt.held = sample();
  receipt.heldPids = retained.map((child) => child.pid);
  receipt.heldDelta = receipt.held.handles - receipt.baselineHandles;
  assert.equal(finalized.size, 0, "a still strongly referenced child was finalized");

  retained.length = 0;
  const deadline = Date.now() + 12_000;
  do {
    global.gc();
    await nextTurn();
    const reading = { ...sample(), finalized: [...finalized] };
    receipt.recovery.push(reading);
    if (reading.handles === receipt.baselineHandles && finalized.size === fixtureCount) break;
  } while (Date.now() < deadline);
  assert.deepEqual([...finalized].sort((a, b) => a - b), [...receipt.heldPids].sort((a, b) => a - b));
  assert.equal(receipt.recovery.at(-1)?.handles, receipt.baselineHandles, "the handle count did not recover");
  assert.equal(receipt.heldDelta, fixtureCount, "the stopped references did not account for exactly five handles");
  receipt.identityAfter = identities();
  assert.deepEqual(receipt.identityAfter, receipt.identityBefore);
  receipt.pass = true;
} catch (error) {
  receipt.error = error.message;
  process.exitCode = 1;
} finally {
  clearTimeout(watchdog);
  writeReceipt();
}
