"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { enable } = require("../shell.cjs");

// These are Linux guard tests with a fake native command, not containment evidence.
// The separate installed acceptance proves real systemd sessions and terminal behavior.
assert.equal(process.platform, "linux", "run shell guard tests in the Actions Linux gate");
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const READY = "FABRIC_GUARD_READY";

async function fixture(t, { profile = false } = {}) {
  const root = await fs.mkdtemp(join(tmpdir(), "fabric-guard-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const home = join(root, "home ' $ literal");
  const stateDir = join(root, "state ' $ literal");
  const binary = join(root, "native ' $ literal");
  await fs.mkdir(home, { mode: 0o700 });
  await fs.writeFile(binary, [
    "#!/bin/sh",
    "set -eu",
    'printf "%s\\n" "$1" >> "$FABRIC_GUARD_CALLS"',
    'case "$1" in',
    '  session-probe) exit "${FABRIC_GUARD_PROBE:-0}" ;;',
    "  session)",
    "    shift",
    '    [ "$1" = --state-dir ] || exit 98',
    '    [ "$2" = "$FABRIC_GUARD_STATE" ] || exit 97',
    "    shift 2",
    '    [ "$1" = -- ] || exit 96',
    "    shift",
    '    if [ "${FABRIC_GUARD_SESSION_EXIT+x}" = x ]; then exit "$FABRIC_GUARD_SESSION_EXIT"; fi',
    "    export FABRIC_GUARD_PROBE=10",
    '    exec "$@"',
    "    ;;",
    "  *) exit 95 ;;",
    "esac",
    "",
  ].join("\n"), { mode: 0o700 });
  await fs.writeFile(join(home, ".bashrc"), [
    'printf "%s\\n" startup >> "$FABRIC_GUARD_USER"',
    'printf "%s\\n" "$-" >> "$FABRIC_GUARD_FLAGS"',
    profile ? '. "$HOME/.bash_profile"' : ":",
    'printf "%s\\n" ' + READY,
    "",
  ].join("\n"), { mode: 0o600 });
  await fs.writeFile(join(home, ".bash_profile"), "# profile fixture\n", { mode: 0o600 });
  await enable({ home, stateDir, binary, probe: { supported: true } });
  const env = {
    ...process.env, HOME: home, SHELL: "/bin/sh", TERM: "dumb", PS1: "", PS2: "",
    FABRIC_GUARD_CALLS: join(root, "calls"), FABRIC_GUARD_USER: join(root, "user"),
    FABRIC_GUARD_FLAGS: join(root, "flags"), FABRIC_GUARD_STATE: stateDir,
  };
  for (const name of ["_HUGR_FABRIC_ATTEMPT_PID", "BASH_ENV", "ENV", "SHELLOPTS", "BASHOPTS", "BASH_EXECUTION_STRING", "PROMPT_COMMAND"]) delete env[name];
  return { root, home, binary, env };
}

async function lines(path) {
  return fs.readFile(path, "utf8").then((text) => text.trim().split("\n"), (error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
}

async function terminal(f, { flags = ["-i"], forged = false, env = {}, ready = true, tty = true } = {}) {
  const wrapper = join(f.root, "entry");
  await fs.writeFile(wrapper, "#!/bin/sh\n" + (forged ? "export _HUGR_FABRIC_ATTEMPT_PID=$$\n" : "")
    + "exec /bin/bash " + flags.map(quote).join(" ") + "\n", { mode: 0o700 });
  // script allocates a controlling PTY; input stays OPEN until the shell exits.
  // Only an observed readiness marker causes the explicit exit command.
  const child = tty
    ? spawn("script", ["-q", "-e", "-f", "-c", quote(wrapper), "/dev/null"], { env: { ...f.env, ...env }, stdio: ["pipe", "pipe", "pipe"] })
    : spawn(wrapper, [], { env: { ...f.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  let output = "";
  let sentExit = false;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Guard fixture did not finish before its deadline: " + output)); }, 15000);
    child.stdin.on("error", (error) => { if (error.code !== "EPIPE") reject(error); });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    const collect = (chunk) => {
      output += chunk.toString();
      if (output.length > 1024 * 1024) { child.kill("SIGKILL"); reject(new Error("Guard fixture exceeded its output bound")); }
      if (ready && !sentExit && output.includes(READY)) {
        sentExit = true;
        child.stdin.write("exit\n");
      }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      child.stdin.destroy();
      if (signal) reject(new Error("Guard fixture died from " + signal));
      else if (ready && !sentExit) reject(new Error("Guard fixture exited before its startup marker: " + output));
      else resolve({ code, output });
    });
  });
}

test("eligible interactive entry executes user startup once and preserves invocation options", async (t) => {
  const f = await fixture(t);
  const result = await terminal(f, { flags: ["-ieu"] });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), ["session-probe", "session", "session-probe"]);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_USER), ["startup"]);
  const flags = await lines(f.env.FABRIC_GUARD_FLAGS);
  assert.equal(flags.length, 1);
  for (const option of ["i", "e", "u"]) assert.ok(flags[0].includes(option), flags[0]);
});

test("an exported forged attempt marker with the same PID still performs native verification", async (t) => {
  const f = await fixture(t);
  const result = await terminal(f, { forged: true, env: { FABRIC_SESSION_ID: "f".repeat(32) } });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), ["session-probe", "session", "session-probe"]);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_USER), ["startup"]);
});

test("an unavailable probe falls through once across both startup files even with errexit and nounset", async (t) => {
  const f = await fixture(t, { profile: true });
  const result = await terminal(f, { flags: ["-ieu"], env: { FABRIC_GUARD_PROBE: "20" } });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), ["session-probe"]);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_USER), ["startup"]);
  assert.equal(result.output.split("automatic Bash session unavailable").length - 1, 1);
});

test("verified membership continues the current shell without another launcher", async (t) => {
  const f = await fixture(t);
  const result = await terminal(f, { env: { FABRIC_GUARD_PROBE: "10" } });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), ["session-probe"]);
});

test("command strings, noninteractive shells and non-TTY startup never enter a session", async (t) => {
  const f = await fixture(t);
  const command = await terminal(f, { flags: ["-i", "-c", ""], ready: false });
  assert.equal(command.code, 0, command.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), []);
  const noTerminal = await terminal(f, { tty: false });
  assert.equal(noTerminal.code, 0, noTerminal.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), []);
  await promisify(execFile)("/bin/sh", ["-eu", "-c", '. "$1"', "sh", join(f.home, ".bash_profile")], { env: f.env, timeout: 10000 });
  await promisify(execFile)("/bin/bash", ["-eu", "-c", '. "$1"', "bash", join(f.home, ".bashrc")], { env: f.env, timeout: 10000 });
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), []);
});

test("a disappeared native binary continues startup, while failure after exec never reopens Bash", async (t) => {
  const f = await fixture(t);
  await fs.rename(f.binary, f.binary + ".moved");
  const missing = await terminal(f);
  assert.equal(missing.code, 0, missing.output);
  assert.match(missing.output, /automatic Bash session unavailable/);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), []);
  await fs.rename(f.binary + ".moved", f.binary);
  await fs.unlink(f.env.FABRIC_GUARD_USER);
  const failed = await terminal(f, { env: { FABRIC_GUARD_SESSION_EXIT: "1" }, ready: false });
  assert.equal(failed.code, 1, failed.output);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_CALLS), ["session-probe", "session"]);
  assert.deepEqual(await lines(f.env.FABRIC_GUARD_USER), []);
});
