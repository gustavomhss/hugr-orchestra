// Execute the actual service documentation inside service-ci's existing ordinary-user manager window.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { accessSync, chmodSync, chownSync, constants, lstatSync, mkdirSync, readFileSync,
  realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cliHashes, digest, fileHash, serviceContext } from "./readme-check/service.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STARTUP = [".bashrc", ".bash_profile", ".bash_login", ".profile"];

function present(path) {
  try { lstatSync(path); return true; } catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

function startup(home) {
  return Object.fromEntries(STARTUP.map((name) => {
    const path = join(home, name);
    if (!present(path)) return [name, null];
    const stat = lstatSync(path);
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.uid === process.getuid() && stat.nlink === 1,
      `refusing non-owned/shared startup file: ${path}`);
    assert(stat.size <= 2 * 1024 * 1024, `startup file is too large: ${path}`);
    return [name, { data: readFileSync(path), mode: stat.mode & 0o7777, uid: stat.uid, gid: stat.gid }];
  }));
}

function summary(files) {
  return Object.fromEntries(Object.entries(files).map(([name, file]) => [name, file && {
    sha256: digest(file.data), bytes: file.data.length, mode: file.mode, uid: file.uid, gid: file.gid,
  }]));
}

// Last-resort restoration still leaves the proof failed: it must not hide a broken product disable operation.
function restore(home, before) {
  const current = startup(home);
  for (const name of STARTUP) {
    const path = join(home, name);
    if (JSON.stringify(summary({ file: current[name] })) === JSON.stringify(summary({ file: before[name] }))) continue;
    if (!before[name]) { rmSync(path, { force: true }); continue; }
    const temporary = path + `.omni-docs-restore-${process.pid}`;
    writeFileSync(temporary, before[name].data, { flag: "wx", mode: 0o600 });
    try {
      chownSync(temporary, before[name].uid, before[name].gid);
      chmodSync(temporary, before[name].mode);
      renameSync(temporary, path);
    } finally { rmSync(temporary, { force: true }); }
  }
  assert.deepEqual(summary(startup(home)), summary(before), "startup-file restoration is incomplete");
}

function executable(command, env) {
  for (const dir of env.PATH.split(":")) {
    if (!isAbsolute(dir)) continue;
    const path = join(dir, command);
    try { accessSync(path, constants.X_OK); return realpathSync(path); } catch { /* Try the next PATH entry. */ }
  }
  throw new Error(`documented command is unavailable: ${command}`);
}

function command(argv, env, cwd, records, timeout = 30_000) {
  const record = { argv, cwd, executable: executable(argv[0], env) };
  record.executableSha256 = fileHash(record.executable);
  records.push(record);
  const result = spawnSync(argv[0], argv.slice(1), { cwd, env, encoding: "utf8", timeout,
    killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024 });
  Object.assign(record, { exitCode: result.status, signal: result.signal,
    stdoutSha256: digest(result.stdout ?? ""), stderrSha256: digest(result.stderr ?? "") });
  if (result.error) record.error = result.error.message;
  assert(!result.error && result.status === 0,
    `${argv.join(" ")} failed: ${result.error?.message ?? result.signal ?? result.stderr?.slice(-2000)}`);
  return result.stdout;
}

export function runServiceDocs({ project, proofRoot, environment, node, receiptPath }) {
  assert(receiptPath && isAbsolute(receiptPath), "HUGR_SERVICE_DOCS_RECEIPT must be an absolute output path");
  const receipt = { schema: "hugr-omni-service-docs-v1", status: "error", started: new Date().toISOString(),
    platform: process.platform, arch: process.arch, blocks: [], cleanup: { pass: false, errors: [], commands: [] } };
  const errors = receipt.cleanup.errors;
  let before;
  let active;
  let failure;
  let expected;
  const home = environment.HOME;
  const unit = join(home, ".config/systemd/user/hugr-omni.service");
  const attempt = (label, action) => {
    try { action(); return true; } catch (error) { errors.push(`${label}: ${error.message}`); return false; }
  };
  const systemctl = (...args) => execFileSync("systemctl", ["--user", ...args], {
    env: environment, encoding: "utf8", timeout: 10_000,
  }).trim();
  const managerActive = () => assert.equal(systemctl("show", "default.target", "--property=ActiveState", "--value"), "active");
  function unitAbsent() {
    assert(!present(unit) && !present(unit + ".d"), "documentation left service configuration behind");
    const result = spawnSync("systemctl", ["--user", "show", "hugr-omni.service", "--property=LoadState,FragmentPath,ActiveState"],
      { env: environment, encoding: "utf8", timeout: 10_000 });
    assert(!result.error, result.error?.message);
    const fields = Object.fromEntries(result.stdout.trim().split("\n").map((line) => line.split("=")));
    assert.equal(fields.LoadState, "not-found", "documentation left a registered service");
    assert.equal(fields.FragmentPath, "");
    assert(!["active", "activating", "reloading"].includes(fields.ActiveState));
  }
  function cleanup(flow) {
    for (const args of [["sessions", "disable"], ["uninstall"]]) {
      attempt(`${flow.mode} ${args.join(" ")}`, () => command([...flow.cli, ...args], flow.env, flow.cwd, receipt.cleanup.commands));
    }
    const gone = attempt(`${flow.mode} service removed`, unitAbsent);
    const unchanged = attempt(`${flow.mode} startup restored by disable`, () => assert.deepEqual(summary(startup(home)), summary(before)));
    if (!unchanged) attempt(`${flow.mode} restore original startup bytes`, () => restore(home, before));
    const stable = attempt(`${flow.mode} manager remains active`, managerActive);
    if (gone && unchanged && stable) attempt(`${flow.mode} remove private state`, () => rmSync(flow.state, { recursive: true, force: true }));
  }
  try {
    assert.equal(process.env.GITHUB_ACTIONS, "true", "service documentation runs only in GitHub Actions");
    assert.equal(process.platform, "linux");
    assert.equal(process.arch, "x64");
    assert(process.getuid() > 0 && process.getuid() === process.geteuid(), "ordinary user required");
    assert.equal(realpathSync(home), home);
    expected = serviceContext(root, receiptPath);
    assert.match(process.env.HUGR_PROOF_HEAD ?? "", /^[0-9a-f]{40}$/);
    assert.equal(expected.source.head, process.env.HUGR_PROOF_HEAD, "docs must execute the requested source");
    assert(expected.blocks.some(({ mode }) => mode === "installed"), "installed service blocks are missing");
    assert.equal(expected.blocks.filter(({ mode }) => mode === "source").length, 1, "one source-checkout recipe is required");
    assert.equal(expected.blocks.at(-1).mode, "source", "source flow must follow installed flow");
    const main = createRequire(join(project, "package.json")).resolve("hugr-omni");
    const addon = createRequire(main).resolve("hugr-omni-linux-x64-gnu");
    const cliDir = join(dirname(main), "cli");
    const installedCli = realpathSync(join(project, "node_modules/.bin/omni"));
    assert.equal(installedCli, realpathSync(join(cliDir, "main.cjs")));
    assert.deepEqual(cliHashes(cliDir), expected.cli, "installed CLI must match this candidate");
    assert.equal(fileHash(main), expected.loaderSha256, "installed loader differs from source");
    assert.equal(fileHash(join(dirname(addon), "hugr-omni-service")), expected.package.serviceSha256);
    const packageJson = JSON.parse(readFileSync(join(dirname(main), "package.json"), "utf8"));
    assert.equal(packageJson.name, expected.package.name);
    assert.equal(packageJson.version, expected.package.version);
    Object.assign(receipt, expected, { installedCli: cliHashes(cliDir), sourceCli: expected.cli,
      blocks: expected.blocks.map(({ commands: argv, ...block }) => ({ ...block, status: "not_run", commands: [] })) });
    // The context's cli is an input identity; the receipt names installed and source identities separately.
    delete receipt.cli;
    before = startup(home);
    for (const file of Object.values(before)) if (file) assert(!file.data.includes("# >>> hugr-omni bash sessions"), "pre-existing shell integration");
    receipt.startupBefore = summary(before);
    managerActive();
    unitAbsent();
    for (const mode of ["installed", "source"]) {
      const state = join(proofRoot, `docs-${mode}-state`);
      assert(!present(state), "documentation state must start absent");
      const env = { ...environment, HUGR_OMNI_STATE_DIR: state, LC_ALL: "C", SYSTEMD_COLORS: "0" };
      const cwd = mode === "installed" ? project : root;
      const cli = mode === "installed" ? ["omni"] : ["node", "bindings/node/cli/main.cjs"];
      env.PATH = mode === "installed" ? join(project, "node_modules/.bin") + ":" + environment.PATH : dirname(node) + ":" + process.env.PATH;
      if (mode === "source") {
        env.CARGO_TARGET_DIR = join(root, "target");
        for (const key of ["CARGO_HOME", "RUSTUP_HOME"]) if (process.env[key]) env[key] = process.env[key];
      }
      assert.equal(executable(mode === "installed" ? "omni" : "node", env), mode === "installed" ? installedCli : realpathSync(node));
      active = { mode, state, env, cwd, cli };
      for (const [index, block] of expected.blocks.entries()) {
        if (block.mode !== mode) continue;
        const record = receipt.blocks[index];
        record.status = "running";
        for (const argv of block.commands) {
          if (mode === "source" && argv[0] === "node" && !receipt.sourceArtifact) {
            const binary = execFileSync(node, ["-e", "process.stdout.write(require('./bindings/node/cli/resolve.cjs').serviceBinary())"],
              { cwd, env, encoding: "utf8", timeout: 10_000 }).trim();
            assert(!relative(join(root, "target"), binary).startsWith(".."), "source binary escaped its Cargo target directory");
            receipt.sourceArtifact = { path: realpathSync(binary), sha256: fileHash(binary), classification: "source locator; may prefer debug" };
          }
          command(argv, env, cwd, record.commands, argv[0] === "cargo" ? 300_000 : 30_000);
        }
        record.status = "pass";
      }
      cleanup(active);
      active = null;
      assert.equal(errors.length, 0, "documentation flow did not restore its state");
    }
    assert.deepEqual(serviceContext(root, receiptPath), expected, "source, docs or K9 identity changed during execution");
    assert.equal(fileHash(receipt.sourceArtifact.path), receipt.sourceArtifact.sha256);
  } catch (error) {
    failure = error;
    receipt.error = error.message;
  } finally {
    if (active) cleanup(active);
    receipt.cleanup.startupRestored = before ? attempt("final startup restoration", () => assert.deepEqual(summary(startup(home)), summary(before))) : false;
    receipt.cleanup.unitAbsent = attempt("final unit absence", unitAbsent);
    receipt.cleanup.managerActive = attempt("final manager state", managerActive);
    if (before) attempt("record final startup identity", () => { receipt.startupAfter = summary(startup(home)); });
    receipt.cleanup.pass = errors.length === 0 && receipt.cleanup.startupRestored && receipt.cleanup.unitAbsent && receipt.cleanup.managerActive;
    receipt.status = !failure && receipt.cleanup.pass && receipt.blocks.every(({ status }) => status === "pass") ? "pass" : "fail";
    receipt.finished = new Date().toISOString();
    mkdirSync(dirname(receiptPath), { recursive: true });
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
    process.stdout.write("OMNI_SERVICE_DOCS_RECEIPT=" + JSON.stringify(receipt) + "\n");
  }
  if (receipt.status !== "pass") throw Object.assign(new Error(receipt.error ?? "service documentation cleanup failed"),
    { docsRestorationFailed: !receipt.cleanup.pass });
  return receipt;
}
