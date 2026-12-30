"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs/promises");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { enable, disable, status } = require("../shell.cjs");
const { apply, snapshot, replace } = require("../shell-files.cjs");

async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(), "fabric-bash-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const home = join(root, "home ' $ quoted");
  await fs.mkdir(home, { mode: 0o700 });
  const binary = join(root, "native ' $ binary");
  await fs.writeFile(binary, "not executed by file tests", { mode: 0o700 });
  return { home, stateDir: join(root, "state ' $ quoted"), binary, platform: "linux", probe: { supported: true } };
}

test("enable is idempotent, preserves startup bytes and modes, and disable preserves external edits", async (t) => {
  const f = await fixture(t);
  const rc = join(f.home, ".bashrc");
  const profile = join(f.home, ".profile");
  const original = Buffer.from([35, 32, 255, 10, 65]);
  await fs.writeFile(rc, original);
  await fs.chmod(rc, 0o640);
  await fs.writeFile(profile, "# existing profile without final newline", { mode: 0o600 });
  const first = await enable(f);
  assert.equal(first.enabled, true);
  assert.equal(first.changed, true);
  assert.equal(first.profilePath, profile);
  assert.equal((await fs.stat(rc)).mode & 0o777, 0o640);
  assert.deepEqual((await fs.readFile(rc)).subarray(-original.length), original);
  const saved = await fs.readFile(join(f.stateDir, "shell.json"));
  assert.equal((await enable(f)).changed, false);
  assert.deepEqual(await fs.readFile(join(f.stateDir, "shell.json")), saved);
  await fs.appendFile(rc, "\n# user edit");
  await fs.appendFile(profile, "\n# user profile edit");
  assert.deepEqual((await status(f)).diagnostics, []);
  assert.equal((await disable(f)).enabled, false);
  assert.deepEqual(await fs.readFile(rc), Buffer.concat([original, Buffer.from("\n# user edit")]));
  assert.equal(await fs.readFile(profile, "utf8"), "# existing profile without final newline\n# user profile edit");
  assert.equal((await fs.stat(rc)).mode & 0o777, 0o640);
  assert.equal((await disable(f)).changed, false);
  await assert.rejects(fs.stat(join(f.home, ".bash_profile")), { code: "ENOENT" });
});

test("new startup files are removed only when still owned and empty after removing the block", async (t) => {
  const f = await fixture(t);
  await enable(f);
  assert.equal((await fs.stat(join(f.stateDir, "shell.json"))).mode & 0o777, 0o600);
  await fs.appendFile(join(f.home, ".bashrc"), "# added by the user\n");
  await disable(f);
  assert.equal(await fs.readFile(join(f.home, ".bashrc"), "utf8"), "# added by the user\n");
  await assert.rejects(fs.stat(join(f.home, ".bash_profile")), { code: "ENOENT" });
  await enable(f);
  const profile = join(f.home, ".bash_profile");
  const replaced = join(f.home, "replacement");
  await fs.writeFile(replaced, await fs.readFile(profile), { mode: 0o600 });
  await fs.rename(replaced, profile);
  await disable(f);
  assert.equal(await fs.readFile(profile, "utf8"), "", "a replaced file is retained even when its contents match");
});

test("profile priority drift is diagnosed and disable leaves the new higher-priority profile intact", async (t) => {
  const f = await fixture(t);
  await fs.writeFile(join(f.home, ".profile"), "# old login\n", { mode: 0o600 });
  await enable(f);
  await fs.writeFile(join(f.home, ".bash_profile"), "# newly selected profile\n", { mode: 0o600 });
  assert.match((await status(f)).diagnostics.join(" "), /priority changed/);
  await assert.rejects(enable(f), { code: "PROFILE_CHANGED" });
  await disable(f);
  assert.equal(await fs.readFile(join(f.home, ".bash_profile"), "utf8"), "# newly selected profile\n");
  assert.equal(await fs.readFile(join(f.home, ".profile"), "utf8"), "# old login\n");
});

test("moved intact blocks can be removed; edited and duplicated blocks are refused without partial removal", async (t) => {
  const f = await fixture(t);
  await enable(f);
  const rc = join(f.home, ".bashrc");
  const original = await fs.readFile(rc, "utf8");
  await fs.writeFile(rc, "# prepended by user\n" + original);
  assert.match((await status(f)).diagnostics.join(" "), /no longer first/);
  await assert.rejects(enable(f), { code: "CONFIG_DRIFT" });
  await disable(f);
  assert.equal(await fs.readFile(rc, "utf8"), "# prepended by user\n");
  await enable(f);
  const owned = await fs.readFile(rc, "utf8");
  const profile = await fs.readFile(join(f.home, ".bash_profile"));
  for (const bad of [owned.replace("session-probe", "edited-probe"), owned + owned]) {
    await fs.writeFile(rc, bad);
    await assert.rejects(disable(f), { code: "FOREIGN_HOOK" });
    assert.equal(await fs.readFile(rc, "utf8"), bad);
    assert.deepEqual(await fs.readFile(join(f.home, ".bash_profile")), profile);
  }
});

test("unsafe startup files, links and foreign blocks are never overwritten", async (t) => {
  for (const kind of ["symlink", "hardlink", "permissions", "foreign"]) {
    const f = await fixture(t);
    const rc = join(f.home, ".bashrc");
    const outside = join(f.home, "unrelated");
    await fs.writeFile(outside, "preserve\n", { mode: 0o600 });
    if (kind === "symlink") await fs.symlink(outside, rc);
    if (kind === "hardlink") await fs.link(outside, rc);
    if (kind === "permissions") { await fs.writeFile(rc, "preserve\n"); await fs.chmod(rc, 0o666); }
    if (kind === "foreign") await fs.writeFile(rc, "# >>> hugr-fabric bash sessions v9 >>>\n");
    const content = await fs.readFile(rc);
    await assert.rejects(enable(f), { code: kind === "foreign" ? "FOREIGN_HOOK" : "UNSAFE_FILE" });
    assert.deepEqual(await fs.readFile(rc), content);
    assert.equal(await fs.readFile(outside, "utf8"), "preserve\n");
    await assert.rejects(fs.stat(join(f.home, ".bash_profile")), { code: "ENOENT" });
  }
});

test("Fabric refuses a previous Omni integration without editing either startup file", async (t) => {
  const f = await fixture(t);
  const profile = join(f.home, ".bash_profile");
  const original = "# >>> hugr-omni bash sessions v1 >>>\n# <<< hugr-omni bash sessions v1 <<<\n";
  await fs.writeFile(profile, original, { mode: 0o600 });
  await assert.rejects(enable(f), { code: "FOREIGN_HOOK", message: /omni sessions disable/ });
  assert.equal(await fs.readFile(profile, "utf8"), original);
  await assert.rejects(fs.stat(join(f.home, ".bashrc")), { code: "ENOENT" });
  await assert.rejects(fs.stat(join(f.stateDir, "shell.json")), { code: "ENOENT" });
});

test("an unavailable preflight does not create startup files or installation state", async (t) => {
  const f = await fixture(t);
  await assert.rejects(enable({ ...f, probe: { supported: false } }), { code: "SESSIONS_UNAVAILABLE" });
  assert.deepEqual(await fs.readdir(f.home), []);
  await assert.rejects(fs.stat(f.stateDir), { code: "ENOENT" });
  await assert.rejects(enable({ ...f, platform: "darwin" }), { code: "UNSUPPORTED_PLATFORM" });
});

test("status diagnoses a removed configured binary and disable still restores startup", async (t) => {
  const f = await fixture(t);
  await enable(f);
  await fs.unlink(f.binary);
  const result = await status(f);
  assert.equal(result.enabled, true);
  assert.match(result.diagnostics.join(" "), /Configured executable unavailable/);
  assert.equal((await disable(f)).enabled, false);
  assert.deepEqual(await fs.readdir(f.home), []);
});

test("a restrictive caller umask does not change existing startup modes or private receipt modes", async (t) => {
  const f = await fixture(t);
  const rc = join(f.home, ".bashrc");
  await fs.writeFile(rc, "# user configuration\n");
  await fs.chmod(rc, 0o640);
  const script = "process.umask(0o0777); require(process.argv[1]).enable(JSON.parse(process.argv[2])).catch(e=>{console.error(e);process.exitCode=1})";
  await promisify(execFile)(process.execPath, ["-e", script, require.resolve("../shell.cjs"), JSON.stringify(f)], { timeout: 10000 });
  assert.equal((await fs.stat(rc)).mode & 0o777, 0o640);
  assert.equal((await fs.stat(f.stateDir)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(join(f.stateDir, "shell.json"))).mode & 0o777, 0o600);
  await disable(f);
  assert.equal(await fs.readFile(rc, "utf8"), "# user configuration\n");
});

test("replacement and rollback preserve the original group, and a group-preservation failure leaves the file intact", async (t) => {
  const f = await fixture(t);
  const rc = join(f.home, ".bashrc");
  await fs.writeFile(rc, "before\n", { mode: 0o640 });
  // Exercise a distinct real group when this unprivileged runner has one.
  // The injected refusal below still verifies the failure contract on single-group hosts.
  const alternate = process.getgroups().find((gid) => gid !== process.getgid());
  if (alternate !== undefined) await fs.chown(rc, process.getuid(), alternate);
  const original = await fs.stat(rc);
  await replace(rc, await snapshot(rc, process.getuid()), "after\n", process.getuid());
  assert.equal((await fs.stat(rc)).gid, original.gid);
  assert.equal((await fs.stat(rc)).mode & 0o7777, original.mode & 0o7777);
  await assert.rejects(apply([
    { path: rc, before: await snapshot(rc, process.getuid()), after: null },
    { path: join(f.home, ".profile"), before: null, after: () => { throw new Error("rollback deletion"); } },
  ], process.getuid()), /rollback deletion/);
  assert.equal((await fs.stat(rc)).gid, original.gid);
  assert.equal(await fs.readFile(rc, "utf8"), "after\n");
  const open = fs.open.bind(fs);
  const mocked = t.mock.method(fs, "open", async (path, flags, ...args) => {
    const handle = await open(path, flags, ...args);
    if (flags === "wx" && path.startsWith(rc + ".")) {
      t.mock.method(handle, "chown", async () => { throw Object.assign(new Error("injected group refusal"), { code: "EPERM" }); });
    }
    return handle;
  });
  try {
    await assert.rejects(replace(rc, await snapshot(rc, process.getuid()), "must not replace\n", process.getuid()), { code: "PRESERVATION_FAILED" });
  } finally { mocked.mock.restore(); }
  assert.equal(await fs.readFile(rc, "utf8"), "after\n");
  assert.equal((await fs.stat(rc)).gid, original.gid);
  assert.equal((await fs.stat(rc)).mode & 0o7777, original.mode & 0o7777);
});

test("special permission bits are refused without changing startup content or mode", async (t) => {
  for (const bits of [0o4000, 0o2000, 0o1000]) {
    const f = await fixture(t);
    const rc = join(f.home, ".bashrc");
    await fs.writeFile(rc, "preserve special file\n", { mode: 0o600 });
    await fs.chmod(rc, 0o600 | bits);
    await assert.rejects(enable(f), { code: "UNSAFE_FILE" });
    assert.equal(await fs.readFile(rc, "utf8"), "preserve special file\n");
    assert.equal((await fs.stat(rc)).mode & 0o7777, 0o600 | bits);
    await assert.rejects(fs.stat(join(f.home, ".bash_profile")), { code: "ENOENT" });
  }
});

test("an existing private HOME below an unsafe ancestor is refused before startup or state writes", async (t) => {
  const f = await fixture(t);
  const parent = join(f.home, "shared");
  const home = join(parent, "private-home");
  await fs.mkdir(home, { recursive: true, mode: 0o700 });
  const rc = join(home, ".bashrc");
  await fs.writeFile(rc, "preserve beneath unsafe parent\n", { mode: 0o600 });
  await fs.chmod(parent, 0o777);
  await assert.rejects(enable({ ...f, home }), { code: "UNSAFE_DIRECTORY" });
  assert.equal(await fs.readFile(rc, "utf8"), "preserve beneath unsafe parent\n");
  assert.deepEqual(await fs.readdir(home), [".bashrc"]);
  await assert.rejects(fs.stat(f.stateDir), { code: "ENOENT" });
});

test("a failed multi-file edit rolls back owned changes and never erases a concurrent user edit", async (t) => {
  const f = await fixture(t);
  const first = join(f.home, ".bashrc");
  await fs.writeFile(first, "before\n", { mode: 0o600 });
  const before = await snapshot(first, process.getuid());
  await assert.rejects(apply([
    { path: first, before, after: "owned\n" },
    { path: join(f.home, ".profile"), before: null, after: () => { throw new Error("injected failure"); } },
  ], process.getuid()), /injected failure/);
  assert.equal(await fs.readFile(first, "utf8"), "before\n");
  let refusal;
  try {
    await apply([
      { path: first, before: await snapshot(first, process.getuid()), after: "owned\n" },
      { path: join(f.home, ".profile"), before: null, after: () => { writeFileSync(first, "concurrent\n"); throw new Error("injected failure"); } },
    ], process.getuid());
  } catch (error) { refusal = error; }
  assert.equal(refusal?.rollbackErrors.length, 1);
  assert.equal(await fs.readFile(first, "utf8"), "concurrent\n");
});
