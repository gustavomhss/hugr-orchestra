#!/usr/bin/env node
// A separate, held PTY proves which console executable the staged package selected.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnPty } from "../qa/node/arm.mjs";

const [fixtureArg, outputArg] = process.argv.slice(2);
assert(process.argv.length === 4 && fixtureArg && outputArg,
  "usage: node scripts/conpty-installed-probe.mjs <fixture> <output JSON>");
assert.equal(process.platform, "win32");
assert.equal(process.env.GITHUB_ACTIONS, "true");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(outputArg);
const supervisor = process.env.HUGR_QA_SUPERVISOR;
const addon = process.env.HUGR_QA_ADDON;
assert(supervisor && isAbsolute(supervisor), "an absolute HUGR_QA_SUPERVISOR is required");
assert(addon && isAbsolute(addon), "an absolute HUGR_QA_ADDON is required");
const packageDir = dirname(supervisor);
const paths = {
  supervisor,
  addon,
  conpty: join(packageDir, "conpty.dll"),
  openConsole: join(packageDir, "OpenConsole.exe"),
  fixture: resolve(fixtureArg),
};

function tool(program, args, timeout = 12_000) {
  const result = spawnSync(program, args, {
    cwd: root, encoding: "utf8", timeout, maxBuffer: 64 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, program + " failed: " + result.stderr.trim());
  return result.stdout.trim();
}

function powershell(script) {
  const json = tool("pwsh.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script]);
  return JSON.parse(json);
}

function identity(file) {
  const path = realpathSync.native(file);
  const sha256 = createHash("sha256").update(readFileSync(path)).digest("hex");
  return { path, sha256 };
}

function identities() {
  return Object.fromEntries(Object.entries(paths).map(([key, file]) => [key, identity(file)]));
}

const samePath = (a, b) => realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase();

function observe(fixturePid) {
  assert(Number.isSafeInteger(fixturePid) && fixturePid > 0);
  return powershell([
    "$ErrorActionPreference = 'Stop'",
    "function Find-Process([uint32]$Number) { Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $Number) }",
    "function Describe-Process($Row) {",
    "  if ($null -eq $Row) { return $null }",
    "  $p = Get-Process -Id $Row.ProcessId",
    "  $created = $Row.CreationDate.ToFileTimeUtc()",
    "  $live = !$p.HasExited -and [Math]::Abs($p.StartTime.ToFileTimeUtc() - $created) -lt 10",
    "  return @{ pid = $Row.ProcessId; parentPid = $Row.ParentProcessId; image = $Row.ExecutablePath;",
    "    created = [string]$created; live = $live }",
    "}",
    ("$fixture = Find-Process " + fixturePid),
    "if ($null -eq $fixture) { throw 'the PTY fixture ended before observation' }",
    "$owner = Find-Process $fixture.ParentProcessId",
    "if ($null -eq $owner) { throw 'the PTY fixture owner ended before observation' }",
    "$consoles = @(Get-CimInstance Win32_Process -Filter (\"Name = 'OpenConsole.exe' AND ParentProcessId = \" + $owner.ProcessId))",
    ("$node = Find-Process " + process.pid),
    "@{ fixture = (Describe-Process $fixture); supervisor = (Describe-Process $owner);",
    "   node = (Describe-Process $node); consoles = @($consoles | ForEach-Object { Describe-Process $_ });",
    "   architecture = [string][System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture } |",
    "   ConvertTo-Json -Depth 5 -Compress",
  ].join("\n"));
}

function consoleEnded(consoleProcess) {
  const { pid, created } = consoleProcess;
  assert(Number.isSafeInteger(pid) && pid > 0 && /^\d+$/u.test(created));
  return powershell([
    "$ErrorActionPreference = 'Stop'",
    ("$p = Get-Process -Id " + pid + " -ErrorAction SilentlyContinue"),
    ("$created = [long]'" + created + "'"),
    "if ($null -ne $p -and !$p.HasExited -and [Math]::Abs($p.StartTime.ToFileTimeUtc() - $created) -lt 10) {",
    "  Wait-Process -InputObject $p -Timeout 5",
    "}",
    "@{ ended = ($null -eq $p -or $p.HasExited -or [Math]::Abs($p.StartTime.ToFileTimeUtc() - $created) -ge 10) } |",
    "   ConvertTo-Json -Compress",
  ].join("\n")).ended;
}

const receipt = {
  schema: "hugr-omni-windows-conpty-image-probe-v1",
  qualifying: false,
  source: tool("git", ["rev-parse", "HEAD"]),
  node: { version: process.version, arch: process.arch, executable: process.execPath, pid: process.pid },
  identityBefore: identities(),
  pass: false,
};
const watchdog = setTimeout(() => {
  console.error("ConPTY image probe exceeded its outer deadline");
  process.exit(124);
}, 50_000);
let proc;
try {
  const omni = createRequire(import.meta.url)("../bindings/node/index.js");
  omni.configure({ supervisor, addon });
  proc = spawnPty(
    { program: paths.fixture, args: ["prompt=OMNI_CONPTY_READY", "exit=0"], cwd: root, env: {} },
    { now: () => Date.now(), root: () => {} },
  );
  assert(proc, "the PTY fixture did not start");
  await proc.expect("OMNI_CONPTY_READY", 10_000);
  const observed = observe(proc.pid);
  receipt.observed = observed;
  assert.equal(observed.architecture.toLowerCase(), process.arch, "pwsh architecture differs from Node");
  assert(observed.node?.live && observed.supervisor?.live && observed.fixture?.live, "the full PTY chain must be alive");
  assert.equal(observed.node.pid, process.pid);
  assert.equal(observed.supervisor.parentPid, process.pid);
  assert.equal(observed.fixture.parentPid, observed.supervisor.pid);
  assert(samePath(observed.node.image, process.execPath), "the Node host image differs");
  assert(samePath(observed.supervisor.image, paths.supervisor), "the supervisor image differs from the staged package");
  assert(samePath(observed.fixture.image, paths.fixture), "the observed fixture image differs");
  const selected = observed.consoles.filter((row) => row.live && row.image
    && row.parentPid === observed.supervisor.pid && samePath(row.image, paths.openConsole));
  assert.equal(selected.length, 1, "expected one live OpenConsole.exe from the exact staged package");
  receipt.selected = selected[0];
  await proc.write("confirm\r");
  await proc.expect("GOT confirm", 5_000);
  receipt.fixtureExitCode = await proc.wait(10_000);
  assert.equal(receipt.fixtureExitCode, 0);
  receipt.consoleEnded = consoleEnded(receipt.selected);
  assert.equal(receipt.consoleEnded, true, "the selected OpenConsole.exe stayed alive after fixture exit");
  receipt.identityAfter = identities();
  assert.deepEqual(receipt.identityAfter, receipt.identityBefore, "the staged input identity changed");
  receipt.pass = true;
} catch (error) {
  receipt.error = error.message;
  process.exitCode = 1;
} finally {
  try {
    if (proc && receipt.fixtureExitCode !== 0) await proc.stop(500);
  } catch (error) {
    receipt.cleanupError = error.message;
  }
  clearTimeout(watchdog);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  console.log("OMNI_WINDOWS_CONPTY_IMAGE=" + JSON.stringify(receipt));
}
