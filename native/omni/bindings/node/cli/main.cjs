#!/usr/bin/env node
"use strict";
const { setTimeout } = require("node:timers/promises");
const { query } = require("./client.cjs");
const { resolveStateDir, resolveConfigHome } = require("./paths.cjs");
const { serviceBinary } = require("./resolve.cjs");

const HELP = `HuGR - Fabric — automatic discovery and Linux work sessions

Usage: hugr-fabric <command> [--state-dir /absolute/path] [--json]

  install                 Activate the current user's background service
  uninstall               Remove that service; leave observed processes running
  status                  Show service health and actual coverage
  ps                      List automatically discovered processes and identities
  doctor                  Check package, platform, and service health
  daemon                  Run the service in the foreground
  sessions enable --shell bash
                          Enable automatic sessions for new Bash terminals
  sessions disable        Remove Bash integration; leave live sessions running
  sessions status         Show startup configuration and native session health
  sessions list           List verified managed sessions
  sessions stop <id>       Stop one session and its remaining cgroup members
  signal <pid:birth>       Send TERM to one Linux process identity
    --force               Send KILL instead (never a tree-wide operation)

No command prefix or agent adapter is needed after enabling Bash sessions.
Only supported new sessions own their descendants. Other processes remain
observed; discovery does not capture their output or exit codes.
Linux uses systemd user services. macOS launchd support is experimental.
Windows service activation is unavailable. Node 22 or newer is required.
`;

function parseArgs(argv) {
  const parsed = { command: undefined, json: false, force: false, help: false, stateDir: undefined, identity: undefined, action: undefined, shell: undefined, sessionId: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") { parsed.json = true; continue; }
    if (arg === "--force") { parsed.force = true; continue; }
    if (arg === "--shell") {
      if (parsed.shell !== undefined || !argv[i + 1] || argv[i + 1].startsWith("-")) throw invalid("--shell requires one supported shell name.");
      parsed.shell = argv[++i];
      continue;
    }
    if (arg === "--help" || arg === "-h") { parsed.help = true; continue; }
    if (arg === "--state-dir") {
      if (parsed.stateDir !== undefined || !argv[i + 1] || argv[i + 1].startsWith("--")) throw invalid("--state-dir requires one absolute path.");
      parsed.stateDir = argv[++i];
      continue;
    }
    if (arg.startsWith("-")) throw invalid(`Unknown option: ${arg}. Run hugr-fabric --help.`);
    if (!parsed.command) { parsed.command = arg; continue; }
    if (parsed.command === "sessions" && !parsed.action) { parsed.action = arg; continue; }
    if (parsed.command === "sessions" && parsed.action === "stop" && !parsed.sessionId) { parsed.sessionId = arg; continue; }
    if (parsed.command === "signal" && !parsed.identity) { parsed.identity = arg; continue; }
    throw invalid(`Unexpected argument: ${arg}. Run hugr-fabric --help.`);
  }
  if (!parsed.command) parsed.help = true;
  if (parsed.command && !["install", "uninstall", "status", "ps", "doctor", "daemon", "signal", "sessions"].includes(parsed.command)) throw invalid(`Unknown command: ${parsed.command}. Run hugr-fabric --help.`);
  if (parsed.force && parsed.command !== "signal") throw invalid("--force is only accepted by hugr-fabric signal.");
  if (parsed.json && parsed.command === "daemon") throw invalid("hugr-fabric daemon streams service output; use hugr-fabric status --json in another terminal.");
  if (parsed.shell !== undefined && (parsed.command !== "sessions" || !["enable", "disable", "status"].includes(parsed.action) || parsed.shell !== "bash")) throw invalid("--shell bash is accepted only by hugr-fabric sessions enable, disable or status.");
  if (parsed.command === "sessions" && !parsed.help) {
    if (!["enable", "disable", "status", "list", "stop"].includes(parsed.action)) throw invalid("Use hugr-fabric sessions enable|disable|status|list|stop.");
    if (parsed.action === "enable" && parsed.shell !== "bash") throw invalid("Choose the supported startup integration explicitly: hugr-fabric sessions enable --shell bash.");
    if (parsed.action === "stop" && !/^[0-9a-f]{32}$/.test(parsed.sessionId ?? "")) throw invalid("hugr-fabric sessions stop requires the full lowercase session ID from hugr-fabric sessions list.");
  }
  return parsed;
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) { process.stdout.write(HELP); return; }
  if (args.command === "doctor") return doctor(args);
  const stateDir = resolveStateDir({ override: args.stateDir });
  if (args.command === "sessions") {
    const { sessions } = require("./sessions.cjs");
    const result = await sessions(args, { stateDir, run: managerCommand });
    output(result.result, args.json, result.message);
    if (result.exitCode) process.exitCode = result.exitCode;
    return;
  }
  if (args.command === "daemon") return foreground(stateDir);
  if (args.command === "install" || args.command === "uninstall") {
    const { install, uninstall } = require("./install.cjs");
    const options = { stateDir, ...(process.platform === "linux" && { configHome: resolveConfigHome() }), run: managerCommand };
    const result = args.command === "install" ? await install({ ...options, binary: serviceBinary() }) : await uninstall(options);
    if (args.command === "install") {
      const status = await ready(stateDir, result);
      output({ ...result, status }, args.json, `Fabric service is active. ${coverage(status)}\nRun hugr-fabric ps to see processes.`);
      return;
    }
    output(result, args.json, "Fabric service removed. Observed processes were left running.");
    return;
  }
  if (args.command === "signal") {
    const identity = parseIdentity(args.identity);
    const result = await query(stateDir, { op: "signal", identity, signal: args.force ? "kill" : "term" });
    output(result, args.json, "Signal sent to the requested process identity. This does not confirm exit or stop its descendants.");
    return;
  }
  const result = await query(stateDir, { op: args.command === "ps" ? "list" : "status" });
  if (args.command === "ps") {
    if (!Array.isArray(result.processes)) throw invalid("Fabric service returned an incompatible process list. Reinstall matching packages.");
    output(result, args.json, `${coverage(result)}\n\nPID\tPARENT\tMODE\tSESSION\tSIGNAL\tNAME\tIDENTITY\n${result.processes.map((p) => `${p.pid}\t${p.parentPid ?? "-"}\t${p.mode}\t${safe(p.sessionId ?? "-")}\t${p.capabilities?.signal ?? "none"}\t${safe(p.name ?? "?")}\t${p.pid}:${safe(p.birth)}`).join("\n")}`);
    if (!healthy(result)) process.exitCode = 1;
    return;
  }
  output(result, args.json, `${healthy(result) ? "Fabric service is healthy." : "Fabric service is degraded."} ${coverage(result)}`);
  if (!healthy(result)) process.exitCode = 1;
}

async function doctor(args) {
  const supported = process.platform === "linux" || process.platform === "darwin";
  const result = { platform: process.platform, supported, qualification: process.platform === "darwin" ? "experimental; native service qualification pending" : supported ? "see the service CI evidence for this package version" : "service unavailable", binary: null, stateDir: null, healthy: false, checks: [] };
  for (const [name, action] of [
    ["binary", () => { result.binary = serviceBinary(); }],
    ["state", () => { result.stateDir = resolveStateDir({ override: args.stateDir }); }],
    ["service", async () => {
      if (!result.stateDir) throw invalid("A supported platform and valid state directory are required.");
      result.status = await query(result.stateDir, { op: "status" });
      if (!healthy(result.status)) throw invalid("The inventory is incomplete or stale; inspect status and the service-manager logs.");
    }],
  ]) {
    try { await action(); result.checks.push({ name, ok: true }); }
    catch (error) {
      if (error.status) result.status = error.status;
      result.checks.push({ name, ok: false, message: error.message });
    }
  }
  result.healthy = supported && result.checks.every((check) => check.ok);
  if (process.platform === "linux" && result.stateDir) {
    try {
      result.sessions = await require("./shell.cjs").status({ stateDir: result.stateDir });
      if (result.sessions.diagnostics.length) {
        result.checks.push({ name: "bash integration", ok: false, message: result.sessions.diagnostics.join(" ") });
        result.healthy = false;
      } else result.checks.push({ name: "bash integration", ok: true, message: result.sessions.enabled ? "configured; run hugr-fabric sessions status for runtime health" : "disabled" });
    } catch (error) {
      result.checks.push({ name: "bash integration", ok: false, message: error.message });
      result.healthy = false;
    }
  }
  output(result, args.json, `Fabric doctor: ${result.healthy ? "healthy" : "needs attention"}\n${result.checks.map((check) => `${check.ok ? "OK" : "FAIL"} ${check.name}${check.message ? `: ${safe(check.message)}` : ""}`).join("\n")}\n${result.qualification}`);
  if (!result.healthy) process.exitCode = 1;
}

async function ready(stateDir, installation) {
  const deadline = Date.now() + 10000;
  let last;
  while (Date.now() < deadline) {
    try {
      const status = await query(stateDir, { op: "status" }, 1000);
      if (healthy(status) && await registeredProcess(installation, status.service?.pid)) return status;
      last = invalid("The registered service is not the healthy process answering at this socket, or its inventory is incomplete/stale.");
    } catch (error) { last = error; }
    // Poll a real readiness predicate; expiry fails activation rather than reporting a healthy service.
    await setTimeout(100);
  }
  throw Object.assign(new Error(`Fabric was registered but did not become healthy: ${last?.message ?? "no reply"}. Run hugr-fabric doctor and inspect the service-manager logs.`), { code: "SERVICE_UNHEALTHY" });
}

async function registeredProcess(installation, pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  if (installation.platform === "linux") {
    const response = await managerCommand("systemctl", ["--user", "show", installation.serviceName, "--property=MainPID,ActiveState,FragmentPath"]);
    if (!response.success) return false;
    const fields = Object.fromEntries(response.stdout.trim().split("\n").map((line) => {
      const separator = line.indexOf("=");
      return [line.slice(0, separator), line.slice(separator + 1)];
    }));
    return fields.ActiveState === "active" && fields.FragmentPath === installation.unitPath && Number(fields.MainPID) === pid;
  }
  const response = await managerCommand("launchctl", ["print", `gui/${process.getuid()}/${installation.serviceName}`]);
  return response.success && /^\s*state = running\s*$/m.test(response.stdout)
    && response.stdout.match(/^\s*path = (.+)$/m)?.[1] === installation.unitPath
    && Number(response.stdout.match(/^\s*pid = ([0-9]+)\s*$/m)?.[1]) === pid;
}

async function managerCommand(command, argv) {
  const { run } = require("../index.js");
  return run(command, argv, { timeoutMs: 30000, maxOutputBytes: 1024 * 1024 });
}

async function foreground(stateDir) {
  const { spawn } = require("../index.js");
  const child = spawn(serviceBinary(), ["serve", "--state-dir", stateDir], { text: false, backpressure: true });
  try {
    for await (const chunk of child.output) (chunk.stream === "stderr" ? process.stderr : process.stdout).write(chunk.data);
    const result = await child.wait();
    process.exitCode = result.success ? 0 : 1;
  } finally { await child.stop({ graceMs: 0 }); }
}

function healthy(status) {
  return status?.sample?.complete === true && Number.isFinite(status.sample.ageMs) && status.sample.ageMs >= 0 && status.sample.ageMs <= 5000;
}

function coverage(status) {
  return `${status.counts?.observed ?? "?"} observed; ${status.counts?.managed ?? 0} managed in ${status.coverage?.sessions ?? 0} verified sessions. Only managed session cgroups have lifecycle ownership; other processes remain observed.`;
}

function parseIdentity(value) {
  const match = typeof value === "string" && /^([1-9][0-9]*):([^\s\x00-\x1f\x7f]{1,128})$/.exec(value);
  if (!match || Number(match[1]) > 0x7fffffff) throw invalid("hugr-fabric signal requires the full pid:birth identity from hugr-fabric ps, not a bare PID.");
  return { pid: Number(match[1]), birth: match[2] };
}

function safe(value) { return String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, "?"); }
function output(value, json, message) { process.stdout.write(`${json ? JSON.stringify(value) : message}\n`); }
function invalid(message) { return Object.assign(new Error(message), { code: "INVALID_ARGUMENT" }); }

if (require.main === module) main().catch((error) => {
  const rollback = Array.isArray(error.rollbackErrors) && error.rollbackErrors.length ? error.rollbackErrors : undefined;
  if (process.argv.includes("--json")) process.stdout.write(`${JSON.stringify({ ok: false, error: { code: error.code ?? "IO", message: error.message, ...(error.status && { status: error.status }), ...(rollback && { rollbackErrors: rollback }) } })}\n`);
  else process.stderr.write(`hugr-fabric: ${safe(error.message)}${rollback ? `\nRollback needs attention: ${rollback.map(safe).join("; ")}` : ""}\n`);
  process.exitCode = 1;
});

module.exports = { main, parseArgs, parseIdentity, healthy };
