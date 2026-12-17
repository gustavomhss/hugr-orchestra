#!/usr/bin/env node
// Linux Actions acceptance of the installed npm consumer, as the existing unprivileged Actions user.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runServiceDocs } from "./service-docs-ci.mjs";

assert.equal(process.env.GITHUB_ACTIONS, "true", "service acceptance runs only on GitHub Actions");
assert.equal(process.platform, "linux", "the installation proof is Linux only");
const [projectArg, proofArg] = process.argv.slice(2);
assert(projectArg && proofArg, "usage: service-ci.mjs <installed-project> <proof.json>");
const project = realpathSync(projectArg);
const main = createRequire(join(project, "package.json")).resolve("hugr-fabric");
const addon = createRequire(main).resolve("hugr-fabric-linux-x64-gnu");
const service = join(dirname(addon), "hugr-fabric-service");
const sourceTest = resolve(dirname(fileURLToPath(import.meta.url)), "../bindings/node/cli/test/lifecycle.test.cjs");
const account = userInfo();
const uid = process.geteuid();
assert(uid > 0 && uid === process.getuid() && uid === account.uid, "the proof must run as an ordinary non-root user");
assert.match(account.username, /^[a-z_][a-z0-9_-]*[$]?$/i);
const accountHome = realpathSync(account.homedir);
const unitPath = join(accountHome, ".config/systemd/user/hugr-fabric.service");
const plistPath = join(accountHome, "Library/LaunchAgents/io.hugr.fabric.plist");
for (const path of [unitPath, unitPath + ".d", plistPath]) assert(!present(path), "pre-existing service configuration: " + path);

const manager = "user@" + uid + ".service";
const managerBefore = managerState();
assert(["active", "inactive"].includes(managerBefore), "the user manager is not in a stable initial state");
// systemd records linger in this directory. No account or file permissions are changed by this proof.
const lingerFile = "/var/lib/systemd/linger/" + account.username;
const lingerBefore = present(lingerFile);
if (managerBefore === "inactive") outsideManager();
const node = realpathSync(process.execPath);
const environment = {
  HOME: accountHome, USER: account.username, LOGNAME: account.username,
  PATH: dirname(node) + ":/usr/local/bin:/usr/bin:/bin",
  XDG_RUNTIME_DIR: "/run/user/" + uid,
  DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/" + uid + "/bus",
};
if (managerBefore === "active") unitAbsent();
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
let proofRoot;
let consumerReady = false;
let startedManager = false;
let changedLinger = false;
let failed = false;
let docsClean = true;
let proof;

function present(path) {
  try { lstatSync(path); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

function run(file, args, options = {}) {
  return execFileSync(file, args, {
    cwd: "/", encoding: "utf8", timeout: 30_000, maxBuffer: 4 * 1024 * 1024, ...options,
  });
}

function sudo(args) { return run("sudo", ["--non-interactive", "--", ...args]); }
function managerState() { return run("systemctl", ["show", manager, "--property=ActiveState", "--value"]).trim(); }

function outsideManager() {
  const groups = readFileSync("/proc/self/cgroup", "utf8").trim().split("\n");
  assert(groups.length && groups.every((line) => {
    const fields = line.split(":");
    const path = fields.slice(2).join(":");
    return fields.length >= 3 && path.startsWith("/") && !path.split("/").includes(manager);
  }),
    "refusing to stop a user manager containing the Actions job");
}

function unitAbsent() {
  let output;
  try {
    output = run("systemctl", ["--user", "show", "hugr-fabric.service",
      "--property=LoadState,FragmentPath,ActiveState"], { env: environment });
  } catch (error) {
    if (!error.stdout?.includes("LoadState=not-found")) throw error;
    output = error.stdout;
  }
  const values = Object.fromEntries(output.trim().split("\n").map((line) => line.split("=")));
  assert.equal(values.LoadState, "not-found", "a service is already registered in the user manager");
  assert.equal(values.FragmentPath, "");
  assert(!["active", "activating", "reloading"].includes(values.ActiveState));
}

try {
  if (managerBefore === "inactive") {
    // enable-linger can start the manager itself, including before an interrupted command returns.
    startedManager = true;
    if (!lingerBefore) {
      changedLinger = true;
      sudo(["loginctl", "enable-linger", account.username]);
    }
    sudo(["systemctl", "start", manager]);
  }
  assert.equal(managerState(), "active");
  unitAbsent();
  proofRoot = mkdtempSync(join(accountHome, ".fabric-service-proof-"));
  const consumer = join(proofRoot, "consumer $% with space");
  const receipt = join(proofRoot, "service-proof.json");
  cpSync(project, consumer, { recursive: true, verbatimSymlinks: true });
  cpSync(sourceTest, join(proofRoot, "lifecycle.test.cjs"));
  const installedMain = join(consumer, "node_modules", "hugr-fabric");
  const installedService = join(consumer, "node_modules", "hugr-fabric-linux-x64-gnu", "hugr-fabric-service");
  const installedCli = join(consumer, "node_modules", ".bin", "hugr-fabric");
  assert.equal(hash(installedService), hash(service), "the proof must execute the verified installed binary");
  consumerReady = true;
  const output = run(node, ["--test", "--test-concurrency=1", join(proofRoot, "lifecycle.test.cjs")], {
    cwd: proofRoot, timeout: 120_000,
    env: { ...environment, FABRIC_SERVICE_CI: "1", FABRIC_TEST_ROOT: proofRoot,
      FABRIC_TEST_CLI: installedCli, FABRIC_TEST_SERVICE: installedService, FABRIC_TEST_RECEIPT: receipt },
  });
  process.stdout.write(output);
  const evidence = JSON.parse(readFileSync(receipt, "utf8"));
  assert.deepEqual(evidence.phases.map((phase) => phase.name), ["daemon", "systemd"]);
  proof = {
    id: "linux-x64-gnu", sourceHead: process.env.HUGR_PROOF_HEAD ?? null,
    execution: "unprivileged Actions user on disposable runner",
    runtime: { os: process.platform, cpu: process.arch, node: process.version },
    manager: { initial: managerBefore, initialLinger: lingerBefore, startedForProof: startedManager,
      hostOutsideStartedManager: startedManager ? true : null },
    sha256: { service: hash(installedService), cli: hash(join(installedMain, "cli/main.cjs")) },
    ...evidence,
  };
  if (process.env.HUGR_DOCS_PROOF === "1") {
    unitAbsent();
    const docs = runServiceDocs({ project: consumer, proofRoot, environment, node,
      receiptPath: process.env.HUGR_SERVICE_DOCS_RECEIPT });
    proof.docs = { status: docs.status, receipt: process.env.HUGR_SERVICE_DOCS_RECEIPT,
      sha256: hash(process.env.HUGR_SERVICE_DOCS_RECEIPT),
      installedContext: { cwd: realpathSync(consumer), executable: realpathSync(installedCli) } };
  }
} catch (error) {
  failed = true;
  if (error.docsRestorationFailed) docsClean = false;
  if (error.stdout) process.stdout.write(error.stdout);
  if (error.stderr) process.stderr.write(error.stderr);
  try {
    process.stderr.write(run("journalctl", ["--user", "-u", "hugr-fabric.service", "--no-pager", "-n", "100"], { env: environment }));
  } catch (diagnostic) {
    process.stderr.write("Could not read the test service journal: " + diagnostic.message + "\n");
  }
  throw error;
} finally {
  const cleanup = [];
  const attempt = (label, action) => {
    try { action(); return true; } catch (error) { cleanup.push(label + ": " + error.message); return false; }
  };
  let serviceClean = !consumerReady;
  if (consumerReady) serviceClean = attempt("service uninstall", () => {
    run(node, [join(proofRoot, "consumer $% with space/node_modules/hugr-fabric/cli/main.cjs"),
      "uninstall", "--state-dir", join(proofRoot, "installed state"), "--json"], { env: environment });
  });
  const unitGone = attempt("check removed service", () => {
    assert(!present(unitPath));
    if (managerState() === "active") unitAbsent();
  });
  serviceClean = serviceClean && unitGone;
  if (changedLinger) attempt("restore linger", () => sudo(["loginctl", "disable-linger", account.username]));
  if (startedManager) attempt("restore manager", () => {
    outsideManager();
    sudo(["systemctl", "stop", manager]);
  });
  attempt("check restored manager", () => assert.equal(managerState(), managerBefore));
  attempt("check restored linger", () => assert.equal(present(lingerFile), lingerBefore));
  if (proofRoot && serviceClean && docsClean) attempt("remove private consumer", () => rmSync(proofRoot, { recursive: true, force: true }));
  else if (proofRoot) process.stderr.write("Preserving consumer while service/documentation cleanup needs attention: " + proofRoot + "\n");
  if (cleanup.length) {
    process.stderr.write("Proof cleanup: " + cleanup.join("\n") + "\n");
    if (!failed) throw new Error("The Actions user service state did not restore completely");
  }
}
writeFileSync(resolve(proofArg), JSON.stringify({ ...proof, restoredManager: true, restoredLinger: true }, null, 2) + "\n");
process.stdout.write("Service proof: installed consumer, real user systemd, external inventory and independent lifecycle passed.\n");
