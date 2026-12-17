"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { parseArgs } = require("../main.cjs");
const { sessions, probe, configuredStatus } = require("../sessions.cjs");

const id = "0123456789abcdef0123456789abcdef";
const envelope = (result, exitCode = 0, version = 2) => ({ stdout: JSON.stringify({ v: version, ok: true, result }) + "\n", success: exitCode === 0, exitCode });

test("session CLI makes onboarding explicit and only accepts complete native session IDs", () => {
  assert.equal(parseArgs(["sessions", "enable", "--shell", "bash"]).action, "enable");
  assert.equal(parseArgs(["--json", "sessions", "stop", id]).sessionId, id);
  assert.equal(parseArgs(["sessions", "status", "--shell", "bash"]).shell, "bash");
  for (const args of [
    ["sessions"], ["sessions", "run"], ["sessions", "enable"], ["sessions", "enable", "--shell", "zsh"],
    ["sessions", "enable", "--shell", "bash", "--shell", "bash"], ["sessions", "stop", "123"],
    ["sessions", "stop", id.toUpperCase()], ["sessions", "list", "--shell", "bash"],
    ["sessions", "stop", id, "--force"], ["install", "--shell", "bash"],
  ]) assert.throws(() => parseArgs(args), { code: "INVALID_ARGUMENT" }, args.join(" "));
});

test("probe keeps eligible, verified membership and uncertain outcomes distinct", async () => {
  const responses = [
    { supported: true, inside: false, sessionId: null, reason: null },
    { supported: true, inside: true, sessionId: id, reason: null },
    { supported: false, inside: false, sessionId: null, reason: "manager unavailable" },
  ];
  for (const [index, value] of responses.entries()) {
    const code = [0, 10, 20][index];
    const result = await probe("/native", "/state", async (binary, args) => {
      assert.equal(binary, "/native");
      assert.deepEqual(args, ["session-probe", "--state-dir", "/state", "--json"]);
      return envelope(value, code);
    });
    assert.deepEqual(result, { ...value, exitCode: code });
  }
  for (const result of [
    envelope(responses[0], 0, 1), envelope(responses[0], 10), envelope(responses[1], 0),
    envelope({ ...responses[1], sessionId: "forged" }, 10), envelope(responses[0], 1),
    envelope(responses[0], 20), envelope(responses[1], 20),
    { stdout: "{}\n{}\n", success: true, exitCode: 0 },
  ]) await assert.rejects(probe("/native", "/state", async () => result), { code: "PROTOCOL" });
});

test("typed native errors on stderr survive the CLI boundary", async () => {
  const failure = { v: 2, ok: false, error: { code: "STALE_IDENTITY", message: "The unit activation changed; inspect sessions list." } };
  const run = async () => ({ success: false, exitCode: 1, stdout: "", stderr: JSON.stringify(failure) + "\n" });
  await assert.rejects(sessions({ action: "stop", sessionId: id }, { stateDir: "/state", binary: "/native", run }), failure.error);
  await assert.rejects(probe("/native", "/state", async () => ({ ...await run(), stderr: "unstructured failure" })), { code: "PROTOCOL" });
});

test("unavailable native preflight leaves the home and state untouched", async (t) => {
  const home = await fs.mkdtemp(join(tmpdir(), "fabric-cli-home-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const stateDir = join(home, "state");
  await assert.rejects(sessions({ action: "enable", shell: "bash" }, {
    home, stateDir, binary: "/unavailable-native", run: async () => envelope({ supported: false, inside: false, sessionId: null, reason: "manager unavailable" }, 20),
  }), { code: "SESSIONS_UNAVAILABLE" });
  assert.deepEqual(await fs.readdir(home), []);
});

test("status reports configuration drift even when the native binary is unavailable", async (t) => {
  const home = await fs.mkdtemp(join(tmpdir(), "fabric-cli-status-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  await fs.writeFile(join(home, ".bashrc"), "# >>> hugr-fabric bash sessions v1 >>>\nforeign\n", { mode: 0o600 });
  const result = await configuredStatus({
    home, stateDir: join(home, "state"), binary: "/missing",
    run: async () => { throw Object.assign(new Error("native binary missing"), { code: "NOT_FOUND" }); },
  });
  assert.equal(result.enabled, false);
  assert.equal(result.healthy, false);
  assert.match(result.diagnostics.join(" "), /Unowned Fabric block/);
  assert.equal(result.probe.exitCode, 20);
  assert.match(result.probe.reason, /native binary missing/);
});

test("list and stop route to bounded native commands and do not use process signals as session stop", async () => {
  const receipt = { id, unit: "hugr-fabric-session-" + id + ".service", invocationId: "1".repeat(32), root: { pid: 42, birth: "boot:123" }, cgroup: "/user.slice/unit" };
  const calls = [];
  const options = { stateDir: "/state", binary: "/native", run: async (binary, args) => {
    calls.push([binary, ...args]);
    return envelope(args[0] === "sessions" ? [receipt] : { outcome: "stopped", id });
  } };
  assert.deepEqual((await sessions({ action: "list" }, options)).result, [receipt]);
  assert.deepEqual((await sessions({ action: "stop", sessionId: id }, options)).result, { outcome: "stopped", id });
  assert.deepEqual(calls, [
    ["/native", "sessions", "--state-dir", "/state", "--json"],
    ["/native", "session-stop", "--state-dir", "/state", "--id", id, "--json"],
  ]);
  await assert.rejects(sessions({ action: "stop", sessionId: id }, {
    ...options, run: async () => envelope({ outcome: "signal-sent", id }),
  }), { code: "PROTOCOL" });
});
