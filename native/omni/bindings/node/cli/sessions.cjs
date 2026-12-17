"use strict";
const { serviceBinary } = require("./resolve.cjs");
const shell = require("./shell.cjs");
const { fail } = require("./shell-files.cjs");

const ID = /^[0-9a-f]{32}$/;
const safe = (value) => String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, "?");

async function runNative(binary, args, run) {
  if (!run) run = (command, argv) => require("../index.js").run(command, argv, { timeoutMs: 15000, maxOutputBytes: 1024 * 1024 });
  const response = await run(binary, args);
  const frame = typeof response.stdout === "string" && response.stdout.trim() ? response.stdout
    : response.exitCode !== 0 ? response.stderr : response.stdout;
  let reply;
  try { reply = JSON.parse(frame); }
  catch { throw fail("PROTOCOL", "The native session command returned invalid JSON. Install matching Fabric packages."); }
  if (!reply || reply.v !== 2 || typeof reply.ok !== "boolean") throw fail("PROTOCOL", "The native session protocol is incompatible. Install matching Fabric packages.");
  if (!reply.ok) {
    if (typeof reply.error?.code !== "string" || typeof reply.error?.message !== "string") throw fail("PROTOCOL", "The native session command returned an invalid error.");
    const error = fail(reply.error.code, reply.error.message);
    if (reply.error.status && typeof reply.error.status === "object") error.status = reply.error.status;
    throw error;
  }
  if (!reply.result || typeof reply.result !== "object") throw fail("PROTOCOL", "The native session command returned an invalid result.");
  return { result: reply.result, exitCode: response.exitCode, success: response.success };
}

async function probe(binary, stateDir, run) {
  const response = await runNative(binary, ["session-probe", "--state-dir", stateDir, "--json"], run);
  const value = response.result;
  const code = response.exitCode;
  if (![0, 10, 20].includes(code) || typeof value.supported !== "boolean" || typeof value.inside !== "boolean"
    || (value.reason != null && typeof value.reason !== "string")
    || (value.sessionId != null && (typeof value.sessionId !== "string" || !ID.test(value.sessionId)))
    || (code === 0 && (!value.supported || value.inside || value.sessionId != null))
    || (code === 10 && (!value.supported || !value.inside || !ID.test(value.sessionId)))
    || (code === 20 && (value.supported || value.inside || value.sessionId !== null))) {
    throw fail("PROTOCOL", "The native session probe returned an inconsistent result; automatic activation was refused.");
  }
  return { ...value, exitCode: code };
}

async function configuredStatus(options) {
  const configuration = await shell.status(options);
  let runtime;
  try { runtime = await probe(configuration.binary ?? options.binary ?? serviceBinary(), options.stateDir, options.run); }
  catch (error) { runtime = { supported: false, inside: false, sessionId: null, reason: error.message, exitCode: 20 }; }
  return { ...configuration, probe: runtime, healthy: configuration.diagnostics.length === 0 && (!configuration.enabled || runtime.exitCode !== 20) };
}

function describeStatus(value) {
  const lines = [value.enabled ? "Automatic Bash sessions are configured for new interactive terminals." : "Automatic Bash sessions are disabled."];
  if (value.profilePath) lines.push("Login profile: " + value.profilePath);
  if (value.probe?.inside) lines.push("This command is inside verified session " + value.probe.sessionId + ".");
  if (value.probe?.exitCode === 20) lines.push("Session runtime unavailable: " + (value.probe.reason ?? "run hugr-fabric doctor for details"));
  lines.push(...value.diagnostics.map((message) => "Needs attention: " + message));
  return lines.map(safe).join("\n");
}

async function sessions(args, options) {
  const ctx = { ...options, shell: args.shell ?? "bash" };
  if (args.action === "enable") {
    const binary = options.binary ?? serviceBinary();
    const runtime = await probe(binary, options.stateDir, options.run);
    if (runtime.exitCode === 20 || !runtime.supported) throw fail("SESSIONS_UNAVAILABLE", "Bash integration was not changed: " + (runtime.reason ?? "the systemd user manager or session policy is unavailable"));
    const result = { ...await shell.enable({ ...ctx, binary, probe: runtime }), probe: runtime };
    return { result, exitCode: result.diagnostics.length ? 1 : 0, message: "Automatic Bash sessions enabled. Open a new terminal and run commands normally.\n" + result.warnings.map(safe).join("\n") };
  }
  if (args.action === "disable") {
    const result = await shell.disable(ctx);
    return { result, exitCode: 0, message: "Automatic Bash startup integration removed. Existing sessions and processes remain running." };
  }
  if (args.action === "status") {
    const result = await configuredStatus(ctx);
    return { result, exitCode: result.healthy ? 0 : 1, message: describeStatus(result) };
  }
  const binary = options.binary ?? serviceBinary();
  if (args.action === "list") {
    const response = await runNative(binary, ["sessions", "--state-dir", options.stateDir, "--json"], options.run);
    if (response.exitCode !== 0 || !response.success || !Array.isArray(response.result)
      || response.result.some((value) => !value || !ID.test(value.id) || typeof value.unit !== "string"
        || !Number.isSafeInteger(value.root?.pid) || value.root.pid < 1 || typeof value.root?.birth !== "string")) {
      throw fail("PROTOCOL", "The native command returned an incompatible session list.");
    }
    const message = response.result.length
      ? "SESSION\tROOT PID\tUNIT\n" + response.result.map((value) => value.id + "\t" + value.root.pid + "\t" + safe(value.unit)).join("\n")
      : "No verified managed sessions are active.";
    return { result: response.result, exitCode: 0, message };
  }
  if (args.action === "stop" && typeof args.sessionId === "string" && ID.test(args.sessionId)) {
    const response = await runNative(binary, ["session-stop", "--state-dir", options.stateDir, "--id", args.sessionId, "--json"], options.run);
    if (response.exitCode !== 0 || !response.success || response.result.id !== args.sessionId || response.result.outcome !== "stopped") throw fail("PROTOCOL", "The native command did not confirm that the requested session stopped.");
    return { result: response.result, exitCode: 0, message: "Session " + args.sessionId + " stopped; its cgroup is empty or absent." };
  }
  throw fail("INVALID_ARGUMENT", "Use hugr-fabric sessions enable|disable|status|list|stop. Stop requires a full session ID from hugr-fabric sessions list.");
}

module.exports = { sessions, probe, runNative, configuredStatus };
