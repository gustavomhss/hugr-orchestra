// Exercise a relocated candidate and the real supervisor. No checkout defaults.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test, { after } from "node:test";

const started = performance.now();
const dir = mkdtempSync(join(tmpdir(), "Fabric consumer "));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
const env = { ...process.env };
delete env.HUGR_FABRIC_SUPERVISOR;
delete env.HUGR_FABRIC_ORIGIN;
env.HUGR_FABRIC_SLOTS = "4";
const digests = {};
function install(name) {
  const file = name + (process.platform === "win32" ? ".exe" : "");
  const path = join(dir, file);
  copyFileSync(join(env.FABRIC_QA_PROFILE ?? resolve(env.CARGO_TARGET_DIR ?? "target", "debug"), file), path);
  digests[file] = createHash("sha256").update(readFileSync(path)).digest("hex");
  return path;
}
const cli = install("fabric");
install("hugr-fabric-supervisor");
const fixture = install("omni-fixture");
console.log(JSON.stringify({ platform: process.platform, arch: process.arch, sha: env.GITHUB_SHA, digests }));

function invoke(args, expected = 0) {
  const result = spawnSync(cli, args, { cwd: dir, env, timeout: 25_000, windowsHide: true });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, expected, result.stderr.toString());
  return { bytes: result.stdout, out: result.stdout.toString(), err: result.stderr.toString() };
}

test("J1 · first result preserves opaque bytes and the target exit", () => {
  try {
    const result = invoke(["run", "--", fixture, "out=\\x00\\xff", "err=detail", "exit=7"], 7);
    assert.deepEqual(result.bytes, Buffer.from([0, 255]));
    assert.match(result.err, /detail.*exit 7/s);
  } finally {
    console.log("installation to first observation (ms)", Math.ceil(performance.now() - started));
  }
});

test("J1 · a missing executable is distinguished from program failure", () => {
  const result = invoke(["run", "--", join(dir, "missing-program")], 2);
  assert.equal(result.out, "");
  assert.match(result.err, /not started/);
});

test("J4 · literal separators, spaces, empty args and a single stage", () => {
  const args = ["pipe", "--", fixture, "argv", "--literal", "::", "--literal", "--literal", "", "a b", "$HOME", "*"];
  const expected = ["::", "--literal", "", "a b", "$HOME", "*"];
  assert.deepEqual(JSON.parse(invoke(args).out), expected);
  assert.deepEqual(JSON.parse(invoke([...args, "::", fixture, "cat", "::", fixture, "cat"]).out), expected);
});

test("J4 · upstream failure survives a successful last stage", () => {
  const result = invoke(["pipe", "--", fixture, "out=ok", "err=detail", "exit=7", "::", fixture, "cat"], 1);
  assert.equal(result.out, "ok");
  assert.match(result.err, /detail/);
  assert.match(result.err, /stage 1\/2 .*exit 7/);
});

test("J4 · malformed composition fails before any dispatch", () => {
  for (const tail of [["::"], ["::", "::", fixture], ["--literal"]]) {
    const result = invoke(["pipe", "--", fixture, "err=DISPATCHED", ...tail], 2);
    assert.doesNotMatch(result.err, /DISPATCHED/);
    assert.match(result.err, /stage|program|literal/);
  }
});

test("J6 · unknown origin stays absent on lookup", () => {
  const absent = join(dir, "absent");
  invoke(["status", "--origin", absent, "042"], 2);
  assert.equal(existsSync(absent), false);
});

if (process.platform !== "darwin") {
  test("J2/J6 · two sessions share a mission, same key never reruns, closing one preserves both mission and sibling", () => {
    const origin = ["--origin", join(dir, "local")];
    const mission = invoke(["mission", "new", "Checkout", "--concurrency", "3", "--reserve-interactive", "1", ...origin]).out.trim();
    const session = () => invoke(["session", "new", "Build", "--mission", mission, ...origin]).out.trim();
    const [a, b] = [session(), session()];
    assert.notEqual(a, b);
    const run = ["run", ...origin, "--name", "042", "--session", a, "--", fixture, "out=once"];
    assert.equal(invoke(run).out, "once");
    assert.equal(invoke(run).out, "");
    assert.match(invoke([...run, "exit=1"], 2).err, /different request/);
    assert.match(invoke(["status", ...origin, "042"]).out, /exit 0 .*tree stopped/);
    const pipeline = ["pipe", ...origin, "--name", "P7", "--session", a, "--", fixture, "out=ok", "::", fixture, "cat"];
    assert.equal(invoke(pipeline).out, "ok");
    assert.match(invoke(["status", ...origin, "P7"]).out, /succeeded .*tree stopped/);
    const failed = ["pipe", ...origin, "--name", "P8", "--session", a, "--interactive",
      "--", fixture, "exit=7", "::", fixture, "cat"];
    assert.match(invoke(failed, 1).err, /stage 1\/2 .*exit 7/);
    assert.match(invoke(["status", ...origin, "P8"]).out, /failed .*tree stopped/);
    const repeated = invoke(pipeline, 2);
    assert.equal(repeated.out, "");
    assert.match(repeated.err, /no new dispatch/);
    invoke(["session", "close", a, ...origin]);
    const list = invoke(["session", "list", ...origin]).out;
    assert.ok(list.split("\n").some(line => line.startsWith(b) && line.includes("open") && line.endsWith(mission)));
    const balances = invoke(["resources", ...origin]).out;
    assert.match(balances, /0\/3 in use .*1 reserved/);
    assert.match(balances, /target .*0\/4 in use/);
    assert.ok(invoke(["mission", "list", ...origin]).out.includes(mission));
  });
}

if (process.platform !== "darwin") {
  test("J3 · HTTP readiness, on-demand logs and explicit stop belong to one service attempt", async () => {
    const origin = ["--origin", join(dir, "service")];
    const session = invoke(["session", "new", "Checkout", ...origin]).out.trim();
    const program = [
      "const server = require('node:http').createServer((request, response) => {",
      "  response.writeHead(request.url === '/health' ? 200 : 404); response.end('ok');",
      "});",
      "process.stdout.write('service-marker\\n', () => server.listen(Number(process.env.PORT), '127.0.0.1'));",
    ].join("\n");
    const child = spawn(cli, ["up", "api", ...origin, "--session", session, "--ready", "/health",
      "--timeout-ms", "15000", "--", process.execPath, "-e", program], { cwd: dir, env, timeout: 30_000 });
    let out = "";
    let err = "";
    let ready = false;
    child.stdout.setEncoding("utf8").on("data", data => {
      out += data;
      if (!ready && out.includes("api · ready")) {
        ready = true;
        child.stdin.end("logs\nstop\n");
      }
    });
    child.stderr.setEncoding("utf8").on("data", data => { err += data; });
    const status = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.stdin.once("error", reject);
      child.once("close", (code, signal) => resolve({ code, signal }));
    });
    assert.deepEqual(status, { code: 0, signal: null }, out + "\n" + err);
    assert.match(out, /api · ready · http:\/\/127\.0\.0\.1:\d+ .*attempt [1-9]/);
    assert.match(err, /service-marker/);
    assert.match(out, /api · stopped/);
    assert.match(invoke(["resources", ...origin]).out, /target · 0\/4 in use/);
  });
}

// CI builds an unsigned debug CLI. This must fail closed before creating an origin.
if (process.platform === "darwin") {
  test("J2 · a CLI without a Keychain application identifier cannot initialize a private origin", () => {
    const path = join(dir, "unsigned");
    const observed = invoke(["session", "new", "Checkout", "--origin", path], 2);
    assert.match(observed.err, /no confirmation from the origin|origin unavailable or incompatible/);
    assert.equal(existsSync(path), false);
  });
}
