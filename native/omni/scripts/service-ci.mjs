#!/usr/bin/env node
// Linux Actions acceptance of the installed npm consumer, under a disposable real systemd user.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

assert.equal(process.env.GITHUB_ACTIONS, "true", "service acceptance runs only on GitHub Actions");
assert.equal(process.platform, "linux", "the installation proof is Linux only");
const [projectArg, proofArg] = process.argv.slice(2);
assert(projectArg && proofArg, "usage: service-ci.mjs <installed-project> <proof.json>");
const project = realpathSync(projectArg);
const main = createRequire(join(project, "package.json")).resolve("hugr-omni");
const addon = createRequire(main).resolve("hugr-omni-linux-x64-gnu");
const service = join(dirname(addon), "hugr-omni-service");
const sourceTest = resolve(dirname(fileURLToPath(import.meta.url)), "../bindings/node/cli/test/lifecycle.test.cjs");
const user = "omnisvc" + process.pid;
const home = "/home/" + user;
const consumer = join(home, "consumer $% with space");
const receipt = join(home, "service-proof.json");
const node = realpathSync(process.execPath);
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
let created = false;
let uid;
let failed = false;

function sudo(args, options = {}) {
  return execFileSync("sudo", ["--", ...args], {
    encoding: "utf8", timeout: 30_000, maxBuffer: 4 * 1024 * 1024, ...options,
  });
}

try {
  sudo(["useradd", "--create-home", "--shell", "/bin/bash", user]);
  created = true;
  uid = Number(sudo(["id", "-u", user]).trim());
  assert(Number.isSafeInteger(uid) && uid > 0, "the disposable user must be unprivileged");
  sudo(["cp", "-a", project, consumer]);
  sudo(["cp", sourceTest, join(home, "lifecycle.test.cjs")]);
  sudo(["chown", "-R", user + ":" + user, home]);
  // Linger belongs to the disposable test setup. The product installer does not enable it.
  sudo(["loginctl", "enable-linger", user]);
  sudo(["systemctl", "start", "user@" + uid + ".service"]);
  assert.equal(sudo(["systemctl", "is-active", "user@" + uid + ".service"]).trim(), "active");
  const installedMain = join(consumer, "node_modules", "hugr-omni");
  const installedService = join(consumer, "node_modules", "hugr-omni-linux-x64-gnu", "hugr-omni-service");
  assert.equal(hash(installedService), hash(service), "the user must execute the verified installed binary");
  const environment = [
    "HOME=" + home, "USER=" + user, "LOGNAME=" + user,
    "PATH=" + dirname(node) + ":/usr/local/bin:/usr/bin:/bin",
    "XDG_RUNTIME_DIR=/run/user/" + uid,
    "DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/" + uid + "/bus",
    "OMNI_SERVICE_CI=1",
    "OMNI_TEST_CLI=" + join(consumer, "node_modules", ".bin", "omni"),
    "OMNI_TEST_SERVICE=" + installedService,
    "OMNI_TEST_RECEIPT=" + receipt,
  ];
  // The original consumer is inside a runner-private mkdtemp parent. Do not inherit that cwd after changing UID.
  const output = sudo(["runuser", "-u", user, "--", "env", "-i", ...environment,
    node, "--test", "--test-concurrency=1", join(home, "lifecycle.test.cjs")], { cwd: "/", timeout: 120_000 });
  process.stdout.write(output);
  const evidence = JSON.parse(readFileSync(receipt, "utf8"));
  assert.deepEqual(evidence.phases.map((phase) => phase.name), ["daemon", "systemd"]);
  writeFileSync(resolve(proofArg), JSON.stringify({
    id: "linux-x64-gnu", sourceHead: process.env.HUGR_PROOF_HEAD ?? null,
    runtime: { os: process.platform, cpu: process.arch, node: process.version },
    sha256: { service: hash(installedService), cli: hash(join(installedMain, "cli/main.cjs")) },
    ...evidence,
  }, null, 2) + "\n");
  process.stdout.write("Service proof: installed consumer, real user systemd, external inventory and independent lifecycle passed.\n");
} catch (error) {
  failed = true;
  if (error.stdout) process.stdout.write(error.stdout);
  if (error.stderr) process.stderr.write(error.stderr);
  if (uid) {
    try {
      process.stderr.write(sudo(["journalctl", "_UID=" + uid, "_SYSTEMD_USER_UNIT=hugr-omni.service", "--no-pager", "-n", "100"]));
    } catch (diagnostic) {
      process.stderr.write("Could not read the test service journal: " + diagnostic.message + "\n");
    }
  }
  throw error;
} finally {
  const cleanup = [];
  if (created) {
    for (const args of [["loginctl", "terminate-user", user], ["loginctl", "disable-linger", user], ["userdel", "--remove", user]]) {
      try {
        sudo(args);
      } catch (error) {
        cleanup.push(args[0] + ": " + error.message);
      }
    }
  }
  if (cleanup.length) {
    process.stderr.write("Test user cleanup: " + cleanup.join("\n") + "\n");
    if (!failed) throw new Error("The disposable systemd user did not clean up completely");
  }
}
