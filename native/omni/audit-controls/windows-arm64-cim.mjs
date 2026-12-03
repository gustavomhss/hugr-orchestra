// Diagnostic only. Keep the QA Win32_Process query, tool bound and sentinel lifetime intact.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { release } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const QUERY_BOUND_MS = 30_000;
const SENTINEL_LIFE_MS = 15_000;
const MARKER_BOUND_MS = 5_000;
const FILETIME_EPOCH = 116_444_736_000_000_000n;
const STAMP = 200_000n;
const PROBE_FLAG = "OMNI_CIM_PHASE ";
const SCRIPT = `
$ErrorActionPreference = 'Stop'
function Mark([string]$phase) {
  [Console]::Error.WriteLine('OMNI_CIM_PHASE ' + $phase)
  [Console]::Error.Flush()
}
Mark ('boot ' + $PSVersionTable.PSVersion.ToString() + ' ' + [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE'))
Mark 'module-import-start'
Import-Module CimCmdlets -ErrorAction Stop
Mark 'module-import-end'
Mark 'query-start'
$first = $true
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,Name |
  ForEach-Object {
    if ($first) { Mark 'first-row'; $first = $false }
    '{0} {1} {2} {3}' -f $_.ProcessId, $_.ParentProcessId,
      $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 }), $_.Name
  }
Mark 'query-and-format-end'
`;

function observeLines(stream, visit) {
  let rest = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) visit(line);
    if (rest.length > 65_536) rest = ""; // Never retain an unbounded incomplete diagnostic line.
  });
  stream.on("end", () => { if (rest) visit(rest); });
}

function executable(path) {
  const bytes = readFileSync(path);
  const header = bytes.readUInt32LE(0x3c);
  assert(bytes.readUInt32LE(header) === 0x4550, "expected a PE image");
  return { path, machine: "0x" + bytes.readUInt16LE(header + 4).toString(16),
    sha256: createHash("sha256").update(bytes).digest("hex") };
}

function waitForMarker(child) {
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error("sentinel marker timed out")), MARKER_BOUND_MS);
    child.once("error", () => finish(new Error("sentinel failed to start")));
    child.once("exit", () => finish(new Error("sentinel exited before the marker")));
    observeLines(child.stdout, (line) => { if (line === "READY") finish(); });
  });
}

function readSnapshot(shell, fixture, sentinel, earliest, latest, markerAt) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const out = { status: "starting", phaseMarks: [], rows: 0, sentinel: null };
  const process = spawn(shell.path, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", SCRIPT],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  observeLines(process.stdout, (line) => {
    const match = /^(\d+) (\d+) (\d+) (.+)$/.exec(line);
    if (!match) return;
    out.rows++;
    if (Number(match[1]) !== sentinel.pid) return;
    if (out.sentinel) {
      out.sentinel.duplicate = true;
      return;
    }
    const ageMs = Math.round(performance.now() - markerAt);
    const created = BigInt(match[3]);
    out.sentinel = { pid: sentinel.pid, parentPid: Number(match[2]), created: match[3],
      executableMatches: match[4].toLowerCase() === basename(fixture).toLowerCase(),
      creationTimeMatches: created >= earliest && created <= latest,
      ageMs, alive: sentinel.exitCode === null && sentinel.signalCode === null };
  });
  observeLines(process.stderr, (line) => {
    if (!line.startsWith(PROBE_FLAG)) return;
    const phase = line.slice(PROBE_FLAG.length);
    const boot = /^boot ([0-9.]+) (ARM64|AMD64|x86|ARM)?$/.exec(phase);
    if (boot) {
      out.runtime = { version: boot[1], reportedArchitecture: boot[2] ?? null };
      out.phaseMarks.push({ phase: "boot", elapsedMs: elapsed() });
    } else if (["module-import-start", "module-import-end", "query-start", "first-row", "query-and-format-end"].includes(phase)) {
      out.phaseMarks.push({ phase, elapsedMs: elapsed() });
    }
  });
  return new Promise((resolve) => {
    let ended = false;
    let cleanup;
    const finish = (status) => {
      if (ended) return;
      ended = true;
      clearTimeout(deadline);
      clearTimeout(cleanup);
      out.status = status;
      out.elapsedMs = elapsed();
      resolve(out);
    };
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      process.kill();
      cleanup = setTimeout(() => finish("timeout"), 1000); // Reap only; the qualification of the observation stopped.
    }, QUERY_BOUND_MS);
    process.once("error", (error) => {
      out.launchError = error.code ?? "unknown";
      finish("launch-error");
    });
    process.once("close", (code, signal) => {
      out.exitCode = code;
      out.signal = signal;
      finish(timedOut ? "timeout" : code === 0 ? "exited" : "nonzero-exit");
    });
  });
}

async function probe(kind, shellPath, fixture) {
  let sentinel;
  try {
    const shell = executable(shellPath);
    const earliest = BigInt(Date.now()) * 10_000n + FILETIME_EPOCH - STAMP;
    sentinel = spawn(fixture, ["ready", "sleep=" + SENTINEL_LIFE_MS],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    await waitForMarker(sentinel);
    const markerAt = performance.now();
    const latest = BigInt(Date.now()) * 10_000n + FILETIME_EPOCH + 10_000n;
    const observation = await readSnapshot(shell, fixture, sentinel, earliest, latest, markerAt);
    const row = observation.sentinel;
    const sentinelVerified = !!row && !row.duplicate && row.parentPid === process.pid && row.executableMatches
      && row.creationTimeMatches && row.alive && row.ageMs < SENTINEL_LIFE_MS;
    const complete = observation.status === "exited" && observation.runtime
      && observation.phaseMarks.some((mark) => mark.phase === "query-and-format-end");
    return { kind, shell, observation, sentinelVerified, usable: !!complete && sentinelVerified };
  } catch (error) {
    return { kind, shellPath, usable: false, error: error.message };
  } finally {
    if (sentinel && sentinel.exitCode === null && sentinel.signalCode === null) sentinel.kill();
  }
}

assert(process.env.GITHUB_ACTIONS === "true" && process.platform === "win32" && process.arch === "arm64",
  "the diagnostic needs a native Windows ARM64 GitHub Actions runner");
assert(process.argv.length <= 4, "usage: node audit-controls/windows-arm64-cim.mjs [fixture] [receipt]");
const fixture = resolve(process.argv[2] ?? "target/release/omni-fixture.exe");
const destination = resolve(process.argv[3] ?? join(process.env.RUNNER_TEMP, "omni-arm64-cim-control.json"));
const fixtureIdentity = executable(fixture);
assert.equal(fixtureIdentity.machine, "0xaa64", "the sentinel must be a native ARM64 fixture");
const receipt = { schema: "hugr-omni-windows-arm64-cim-control-v1", qualifying: false,
  productionSource: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  github: { repository: process.env.GITHUB_REPOSITORY, run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT,
    job: process.env.GITHUB_JOB }, image: { os: process.env.ImageOS, version: process.env.ImageVersion, windows: release() },
  fixture: fixtureIdentity, queryBoundMs: QUERY_BOUND_MS, sentinelLifeMs: SENTINEL_LIFE_MS,
  concurrency: "sequential, a freshly started sentinel for each shell; only the first probe could start with cold WMI", probes: [] };
for (const [kind, path] of [
  ["windows-powershell", join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")],
  ["powershell-7", join(process.env.ProgramFiles, "PowerShell", "7", "pwsh.exe")],
]) {
  receipt.probes.push(await probe(kind, path, fixture));
}
mkdirSync(dirname(destination), { recursive: true });
const json = JSON.stringify(receipt, null, 2) + "\n";
writeFileSync(destination, json, { flag: "wx" });
process.stdout.write(json);
process.exitCode = Number(!receipt.probes.every((probe) => probe.usable));
