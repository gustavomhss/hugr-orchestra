// Service documentation runs in the installed acceptance window, with exact source/command receipts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { commands, extract } from "./blocks.mjs";

export const SERVICE_DOCS = ["README.md", "bindings/node/README.md", "docs/guide/service.md"];
export const LINUX_SERVICE_REASON = "Linux/systemd Bash only; a release still requires the Linux execution receipt";
const INSTALLED = [
  ["hugr-fabric install", "hugr-fabric sessions enable --shell bash"],
  ["hugr-fabric sessions status", "hugr-fabric sessions list", "hugr-fabric status", "hugr-fabric ps"],
];
const SOURCE = [
  "cargo build --locked --release -p fabric-service -p fabric-supervisor -p hugr-fabric-node",
  "node bindings/node/cli/main.cjs install",
  "node bindings/node/cli/main.cjs sessions enable --shell bash",
];
export const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const fileHash = (file) => digest(readFileSync(file));

export function executable(command, env) {
  for (const dir of env.PATH.split(":")) {
    if (!isAbsolute(dir)) continue;
    const path = join(dir, command);
    try { accessSync(path, constants.X_OK); return realpathSync(path); } catch { /* Next PATH entry. */ }
  }
  throw new Error(`documented command is unavailable: ${command}`);
}

/** A closed list of lifecycle recipes, not a generic skip mechanism. Unknown/mixed CLI blocks fail closed. */
export function serviceMode(block, root) {
  if (block.lang !== "sh") return null;
  const rows = commands(block.code);
  if (!rows.some(({ line }) => /^hugr-fabric(?:\s|$)|^node\s+bindings\/node\/cli\/main\.cjs(?:\s|$)/.test(line))) return null;
  const file = root ? relative(root, resolve(root, block.file)).replaceAll("\\", "/") : block.file;
  assert(SERVICE_DOCS.includes(file), `${block.file}:${block.line}: service commands require a recognized service document`);
  assert(rows.length && rows.every(({ argv }) => argv), `${block.file}:${block.line}: service commands must be simple commands`);
  const matches = (recipe) => JSON.stringify(rows.map(({ line }) => line)) === JSON.stringify(recipe);
  if (INSTALLED.some(matches)) return "installed";
  assert(file === "docs/guide/service.md" && matches(SOURCE),
    `${block.file}:${block.line}: unsupported or mixed service documentation recipe`);
  return "source";
}

/** Only the closed Linux recipes have platform applicability; every other runnable block remains portable. */
export function planServiceBlocks(blocks, { root, platform }) {
  assert(["linux", "darwin", "win32"].includes(platform), `unsupported documentation platform: ${platform}`);
  const portable = [], service = [];
  for (const block of blocks) (serviceMode(block, root) ? service : portable).push(block);
  return { portable, required: platform === "linux" ? service : [], notApplicable: platform === "linux" ? [] : service };
}

export function describeServiceBlock(block, root) {
  const mode = serviceMode(block, root);
  if (!mode) return null;
  const file = relative(root, resolve(root, block.file)).replaceAll("\\", "/");
  return { file, line: block.line, heading: block.heading, mode, fileSha256: fileHash(join(root, file)),
    blockSha256: digest(block.code), commands: commands(block.code).map(({ argv }) => argv) };
}

export function serviceBlocks(root) {
  return SERVICE_DOCS.flatMap((file) => {
    const parsed = extract(readFileSync(join(root, file), "utf8"), file);
    assert.deepEqual(parsed.violations, [], `${file}: malformed documentation fences`);
    return parsed.blocks.map((block) => describeServiceBlock(block, root)).filter(Boolean);
  });
}

export function sourceIdentity(root) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", timeout: 10_000 }).trim();
  const prefix = git("rev-parse", "--show-prefix").replace(/\/$/, "");
  assert.equal(git("status", "--porcelain", "--untracked-files=no", "--", "."), "", "service-docs source has tracked changes");
  return { head: git("rev-parse", "HEAD"), omniTree: git("rev-parse", prefix ? `HEAD:${prefix}` : "HEAD^{tree}") };
}

export function cliHashes(dir) {
  return Object.fromEntries(readdirSync(dir).filter((name) => name.endsWith(".cjs")).sort().map((name) => [name, fileHash(join(dir, name))]));
}

export function serviceContext(root, receiptPath) {
  const manifestPath = join(root, "bindings/node/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const k9Path = join(dirname(receiptPath), "linux-x64-gnu-node.json");
  const k9 = JSON.parse(readFileSync(k9Path, "utf8"));
  assert.equal(k9.identity.runtime, "node");
  assert.equal(k9.identity.os, "linux");
  assert.equal(k9.identity.cpu, "x64");
  assert.equal(k9.runtimeSha256, fileHash(process.execPath), "service-docs Node differs from the K9 runtime");
  assert.deepEqual(k9.tarballs.map(({ name }) => name).sort(), ["hugr-fabric", "hugr-fabric-linux-x64-gnu"]);
  for (const { sha256 } of k9.tarballs) assert.match(sha256, /^[0-9a-f]{64}$/);
  return { source: sourceIdentity(root), blocks: serviceBlocks(root),
    execution: { sourceCwd: realpathSync(root), nodeExecutable: realpathSync(process.execPath),
      cargoExecutable: executable("cargo", { PATH: dirname(realpathSync(process.execPath)) + ":" + process.env.PATH }) },
    documents: Object.fromEntries(SERVICE_DOCS.map((file) => [file, fileHash(join(root, file))])),
    package: { name: manifest.name, version: manifest.version, manifestSha256: fileHash(manifestPath),
      k9ReceiptSha256: fileHash(k9Path), tarballs: k9.tarballs, serviceSha256: k9.sha256["hugr-fabric-service"] },
    cli: cliHashes(join(root, "bindings/node/cli")), loaderSha256: fileHash(join(root, "bindings/node/index.js")), nodeSha256: k9.runtimeSha256 };
}

/** Pure receipt controls; a passing command record must match every current file, block and argv. */
export function validateServiceReceipt(receipt, expected) {
  assert.equal(receipt.schema, "hugr-fabric-service-docs-v1", "not a service-docs receipt");
  assert.equal(receipt.status, "pass", "service-docs execution did not pass");
  assert.deepEqual(receipt.source, expected.source, "service-docs source differs from this checkout");
  assert.deepEqual(receipt.documents, expected.documents, "a service document changed after execution");
  assert.deepEqual(receipt.package, expected.package, "service-docs package differs from K9 or this candidate");
  assert.deepEqual(receipt.installedCli, expected.cli, "installed CLI differs from this source");
  assert.deepEqual(receipt.sourceCli, expected.cli, "source CLI changed after execution");
  assert.equal(receipt.loaderSha256, expected.loaderSha256, "loader changed after execution");
  assert.equal(receipt.nodeSha256, expected.nodeSha256, "Node differs from the qualified runtime");
  assert.deepEqual(receipt.execution, expected.execution, "source execution paths differ from this job");
  assert.deepEqual(receipt.installedContext, expected.installedContext, "installed execution paths differ from service acceptance");
  assert.equal(receipt.cleanup?.pass, true, "service-docs cleanup did not pass");
  assert.deepEqual(receipt.cleanup.errors, [], "service-docs restoration recorded errors");
  for (const key of ["startupRestored", "unitAbsent", "managerActive"]) assert.equal(receipt.cleanup[key], true, `${key} is unconfirmed`);
  assert.deepEqual(Object.keys(receipt.startupBefore ?? {}).sort(), [".bash_login", ".bash_profile", ".bashrc", ".profile"], "startup snapshots are incomplete");
  assert.deepEqual(receipt.startupAfter, receipt.startupBefore, "startup restoration contradicts the recorded file identities");
  assert.equal(receipt.platform, "linux");
  assert.equal(receipt.arch, "x64");
  assert.match(receipt.sourceArtifact?.sha256 ?? "", /^[0-9a-f]{64}$/, "source artifact identity is missing");
  assert.equal(receipt.blocks?.length, expected.blocks.length, "missing or extra service command blocks");
  for (const [index, block] of expected.blocks.entries()) {
    const record = receipt.blocks[index];
    const { commands: argv, ...identity } = block;
    const { commands: observed, status, ...actual } = record;
    assert.deepEqual(actual, identity, `${block.file}:${block.line}: service block/hash differs`);
    assert.equal(status, "pass", `${block.file}:${block.line}: service block did not pass`);
    assert.equal(observed?.length, argv.length, `${block.file}:${block.line}: a command is missing`);
    for (const [at, command] of argv.entries()) {
      assert.deepEqual(observed[at].argv, command, `${block.file}:${block.line}: command differs`);
      assert.equal(observed[at].exitCode, 0, `${block.file}:${block.line}: command failed`);
      assert.equal(observed[at].signal, null, `${block.file}:${block.line}: command was signalled`);
      assert.equal(observed[at].error, undefined, `${block.file}:${block.line}: command could not run`);
      assert.equal(observed[at].cwd, block.mode === "installed" ? expected.installedContext.cwd : expected.execution.sourceCwd,
        `${block.file}:${block.line}: command ran from another directory`);
      const wantedExecutable = block.mode === "installed" ? expected.installedContext.executable
        : command[0] === "node" ? expected.execution.nodeExecutable : expected.execution.cargoExecutable;
      assert.equal(observed[at].executable, wantedExecutable, `${block.file}:${block.line}: command used another executable path`);
      assert.match(observed[at].stdoutSha256 ?? "", /^[0-9a-f]{64}$/);
      assert.match(observed[at].stderrSha256 ?? "", /^[0-9a-f]{64}$/);
      assert.match(observed[at].executableSha256 ?? "", /^[0-9a-f]{64}$/);
      if (block.mode === "installed") assert.equal(observed[at].executableSha256, expected.cli["main.cjs"], "command did not execute the installed CLI");
      if (command[0] === "node") assert.equal(observed[at].executableSha256, expected.nodeSha256, "source command used another Node executable");
    }
  }
}

export function requireServiceReceipt(blocks, { root, repo, receiptPath }) {
  const selected = blocks.filter((block) => serviceMode(block, root));
  if (!selected.length) return [];
  assert(receiptPath && isAbsolute(receiptPath), "service documentation requires an absolute HUGR_SERVICE_DOCS_RECEIPT from installed Linux acceptance");
  const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
  const expected = serviceContext(repo, receiptPath);
  if (process.env.HUGR_PROOF_HEAD) assert.equal(expected.source.head, process.env.HUGR_PROOF_HEAD, "docs must check the requested source");
  // service-ci supplies these paths from its own consumer, independently of the docs writer, after restoring the manager.
  const service = JSON.parse(readFileSync(join(dirname(receiptPath), "linux-x64-gnu-service.json"), "utf8"));
  assert.equal(service.sourceHead, expected.source.head, "service acceptance source differs");
  assert.equal(service.restoredManager, true);
  assert.equal(service.restoredLinger, true);
  assert.equal(service.sha256.service, expected.package.serviceSha256);
  assert.equal(service.sha256.cli, expected.cli["main.cjs"]);
  assert.equal(service.docs?.status, "pass", "service acceptance did not include documentation");
  assert.equal(resolve(service.docs.receipt), resolve(receiptPath));
  assert.equal(service.docs.sha256, fileHash(receiptPath), "docs receipt differs from the completed service acceptance");
  expected.installedContext = service.docs.installedContext;
  assert(expected.installedContext && isAbsolute(expected.installedContext.cwd) && isAbsolute(expected.installedContext.executable),
    "service acceptance must identify its consumer and installed executable");
  validateServiceReceipt(receipt, expected);
  assert.equal(fileHash(receipt.sourceArtifact.path), receipt.sourceArtifact.sha256, "source service artifact changed after execution");
  for (const block of selected) {
    const wanted = describeServiceBlock(block, root);
    const recorded = expected.blocks.find(({ file, line }) => file === wanted.file && line === wanted.line);
    assert.deepEqual(wanted, recorded, `${block.file}:${block.line}: input differs from the executed service documentation`);
  }
  return selected;
}
