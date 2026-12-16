#!/usr/bin/env node
// Installed Linux session qualification. No build, package publication, account creation, or sudo.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { userInfo } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

assert.equal(process.env.GITHUB_ACTIONS, "true", "session acceptance runs only on GitHub Actions");
assert.equal(process.platform, "linux", "the installed session proof is Linux only");
const [projectArg, proofArg] = process.argv.slice(2);
assert(projectArg && proofArg, "usage: session-ci.mjs <installed-project> <proof.json>");
const proofPath = resolve(proofArg);
const project = realpathSync(projectArg);
const node = realpathSync(process.execPath);
const account = userInfo();
const uid = process.geteuid();
assert(uid > 0 && uid === process.getuid() && uid === account.uid, "the proof requires an ordinary user");
const miniPython = process.env.HUGR_SESSION_AGENT_PYTHON;
assert(miniPython && isAbsolute(miniPython) && existsSync(miniPython), "the pinned QA agent venv is required");
const root = mkdtempSync(join(realpathSync(account.homedir), ".fabric-session-proof-"));
const environment = {
  HOME: realpathSync(account.homedir), USER: account.username, LOGNAME: account.username,
  PATH: dirname(node) + ":/usr/local/bin:/usr/bin:/bin",
  XDG_RUNTIME_DIR: "/run/user/" + uid, DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/" + uid + "/bus",
  LC_ALL: "C", SYSTEMD_COLORS: "0", SYSTEMD_LOG_TARGET: "console",
};
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const managerState = () => execFileSync("/usr/bin/systemctl",
  ["--user", "show", "default.target", "--property=ActiveState", "--value"],
  { env: environment, encoding: "utf8", timeout: 10_000 }).trim();
let failed = false;
let cleanupSafe = false;
try {
  assert.equal(managerState(), "active", "the proof requires an already active user manager; none is provisioned");
  const consumer = join(root, "consumer $% with space");
  cpSync(project, consumer, { recursive: true, verbatimSymlinks: true });
  const installed = createRequire(join(consumer, "package.json")).resolve("hugr-fabric");
  const addon = createRequire(installed).resolve("hugr-fabric-linux-x64-gnu");
  const binary = join(dirname(addon), "hugr-fabric-service");
  const cli = join(dirname(installed), "cli/main.cjs");
  const original = createRequire(join(project, "package.json")).resolve("hugr-fabric");
  const originalAddon = createRequire(original).resolve("hugr-fabric-linux-x64-gnu");
  assert.equal(hash(binary), hash(join(dirname(originalAddon), "hugr-fabric-service")));
  assert.equal(hash(cli), hash(join(dirname(original), "cli/main.cjs")));
  const packageProof = JSON.parse(readFileSync(join(dirname(proofPath), "linux-x64-gnu-node.json"), "utf8"));
  const qa = join(root, "qa");
  const source = resolve(dirname(fileURLToPath(import.meta.url)), "../qa/session-installed");
  cpSync(source, qa, { recursive: true });
  cpSync(resolve(source, "../session-proof/support.py"), join(qa, "support.py"));
  const cliFiles = readdirSync(join(dirname(installed), "cli")).filter((name) => name.endsWith(".cjs")).sort();
  const settings = {
    root: join(root, "cases"), binary, cli, node, miniPython, environment,
    sourceHead: process.env.HUGR_PROOF_HEAD ?? null,
    package: { id: "linux-x64-gnu", version: JSON.parse(readFileSync(join(dirname(installed), "package.json"))).version,
      tarballs: packageProof.tarballs, builtOnce: true, installedConsumer: true },
    sha256: { service: hash(binary), cli: hash(cli), addon: hash(addon),
      cliModules: Object.fromEntries(cliFiles.map((name) => [name, hash(join(dirname(installed), "cli", name))])) },
  };
  mkdirSync(settings.root, { mode: 0o700 });
  const settingsPath = join(root, "settings.json");
  writeFileSync(settingsPath, JSON.stringify(settings), { mode: 0o600 });
  execFileSync("/usr/bin/python3", [join(qa, "run.py"), "--settings", settingsPath, "--receipt", proofPath], {
    cwd: root, env: { ...environment, GITHUB_ACTIONS: "true" }, timeout: 360_000, stdio: "inherit",
  });
} catch (error) {
  failed = true;
  if (!existsSync(proofPath)) {
    const receipt = { schema: "hugr-fabric-installed-session-v1", status: "failed", stage: "installed-product",
      sourceHead: process.env.HUGR_PROOF_HEAD ?? null, error: error.message, cleanup: "unconfirmed" };
    writeFileSync(proofPath, JSON.stringify(receipt, null, 2) + "\n");
    process.stdout.write("FABRIC_SESSION_PRODUCT_RECEIPT=" + JSON.stringify(receipt) + "\n");
  }
  throw error;
} finally {
  try {
    assert.equal(managerState(), "active", "session acceptance changed the initial user-manager state");
    const receipt = JSON.parse(readFileSync(proofPath, "utf8"));
    cleanupSafe = receipt.cleanup === "pass";
  } catch (error) {
    process.stderr.write("Session proof restoration: " + error.message + "\n");
    if (!failed) throw error;
  }
  if (cleanupSafe) rmSync(root, { recursive: true, force: true });
  else process.stderr.write("Retained private session fixtures because cleanup is unconfirmed: " + root + "\n");
}
