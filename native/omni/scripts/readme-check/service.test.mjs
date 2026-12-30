// Receipt teeth: no service command may run outside acceptance or pass using changed/missing evidence.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { LINUX_SERVICE_REASON, planServiceBlocks, requireServiceReceipt, serviceMode, validateServiceReceipt } from "./service.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const HASH = "a".repeat(64);
const NODE = "b".repeat(64);
const block = { file: "README.md", line: 3, heading: "Service", lang: "sh", code: "hugr-fabric install\nhugr-fabric sessions enable --shell bash" };
const sourceCode = [
  "cargo build --locked --release -p fabric-service -p fabric-supervisor -p hugr-fabric-node",
  "node bindings/node/cli/main.cjs install",
  "node bindings/node/cli/main.cjs sessions enable --shell bash",
].join("\n");

function pair() {
  const expected = {
    source: { head: "1".repeat(40), omniTree: "2".repeat(40) },
    documents: { "README.md": HASH, "bindings/node/README.md": HASH, "docs/guide/service.md": HASH },
    package: { name: "hugr-fabric", version: "0.1.0", manifestSha256: HASH, k9ReceiptSha256: HASH,
      tarballs: [{ name: "hugr-fabric", sha256: HASH }, { name: "hugr-fabric-linux-x64-gnu", sha256: HASH }], serviceSha256: HASH },
    cli: { "main.cjs": HASH, "sessions.cjs": HASH }, loaderSha256: HASH, nodeSha256: NODE,
    execution: { sourceCwd: "/trusted/source", nodeExecutable: "/trusted/node", cargoExecutable: "/trusted/cargo" },
    installedContext: { cwd: "/trusted/consumer", executable: "/trusted/consumer/node_modules/hugr-fabric/cli/main.cjs" },
    blocks: [{ file: "README.md", line: 3, heading: "Service", mode: "installed", fileSha256: HASH,
      blockSha256: HASH, commands: [["hugr-fabric", "install"], ["hugr-fabric", "sessions", "enable", "--shell", "bash"]] },
    { file: "docs/guide/service.md", line: 10, heading: "Source checkout", mode: "source", fileSha256: HASH,
      blockSha256: HASH, commands: sourceCode.split("\n").map((line) => line.split(" ")) }],
  };
  const startup = { ".bashrc": { sha256: HASH, bytes: 1, mode: 0o644, uid: 1001, gid: 1001 },
    ".bash_profile": null, ".bash_login": null, ".profile": null };
  const receipt = { schema: "hugr-fabric-service-docs-v1", status: "pass", platform: "linux", arch: "x64",
    ...structuredClone(expected), installedCli: structuredClone(expected.cli), sourceCli: structuredClone(expected.cli),
    cleanup: { pass: true, errors: [], startupRestored: true, unitAbsent: true, managerActive: true },
    startupBefore: structuredClone(startup), startupAfter: structuredClone(startup),
    sourceArtifact: { path: "/controlled/source/target/debug/hugr-fabric-service", sha256: HASH },
    blocks: expected.blocks.map(({ commands, ...identity }) => ({ ...identity, status: "pass", commands: commands.map((argv) => ({
      argv, exitCode: 0, signal: null, stdoutSha256: HASH, stderrSha256: HASH,
      executableSha256: argv[0] === "node" ? NODE : HASH,
      cwd: identity.mode === "installed" ? expected.installedContext.cwd : expected.execution.sourceCwd,
      executable: identity.mode === "installed" ? expected.installedContext.executable
        : argv[0] === "node" ? expected.execution.nodeExecutable : expected.execution.cargoExecutable,
    })) })),
  };
  return { expected, receipt };
}

test("only the known service documents and closed command recipes delegate", () => {
  assert.equal(serviceMode(block), "installed");
  assert.equal(serviceMode({ ...block, file: "docs/guide/service.md", code: sourceCode }), "source");
  assert.equal(serviceMode({ ...block, code: "node --version" }), null);
  assert.throws(() => serviceMode({ ...block, file: "docs/guide/other.md" }), /recognized service document/);
  assert.throws(() => serviceMode({ ...block, code: "hugr-fabric install\nnode --version" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, code: "hugr-fabric no-such-command" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, code: "hugr-fabric install" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, code: "hugr-fabric sessions enable --shell bash\nhugr-fabric install" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, code: "hugr-fabric install\nhugr-fabric install\nhugr-fabric sessions enable --shell bash" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, file: "docs/guide/service.md", code: sourceCode.replace("--locked ", "") }), /unsupported or mixed/);
});

// These are Linux-run policy controls, not native macOS/Windows execution or qualification.
for (const platform of ["linux", "darwin", "win32"]) {
  test(`closed service applicability on ${platform} preserves every portable block`, () => {
    const portable = [
      { ...block, lang: "ts", code: "console.log('portable')" },
      { ...block, lang: "rust", code: "fn main() {}" },
      { ...block, code: "node --version" },
    ];
    const service = [block, { ...block, file: "docs/guide/service.md", code: sourceCode },
      { ...block, code: "hugr-fabric sessions status\nhugr-fabric sessions list\nhugr-fabric status\nhugr-fabric ps" }];
    const plan = planServiceBlocks([...portable, ...service], { platform });
    assert.deepEqual(plan.portable, portable);
    assert.deepEqual(plan.required, platform === "linux" ? service : []);
    assert.deepEqual(plan.notApplicable, platform === "linux" ? [] : service);
    if (platform === "linux") {
      assert.throws(() => requireServiceReceipt(plan.required, { root: "/fixture", repo: "/fixture" }), /HUGR_SERVICE_DOCS_RECEIPT/);
    } else {
      assert.deepEqual(requireServiceReceipt(plan.required, { root: "/missing", repo: "/missing" }), []);
      assert.equal(LINUX_SERVICE_REASON, "Linux/systemd Bash only; a release still requires the Linux execution receipt");
    }
    for (const code of ["hugr-fabric install", "hugr-fabric unknown", "hugr-fabric install\nnode --version"]) {
      assert.throws(() => planServiceBlocks([{ ...block, code }], { platform }), /unsupported or mixed/);
    }
    assert.throws(() => planServiceBlocks([{ ...block, file: "docs/guide/other.md" }], { platform }), /recognized service document/);
  });
}

test("no other platform can obtain an N/A service classification", () => {
  for (const platform of ["freebsd", "windows", "linux-x64", "", undefined]) {
    assert.throws(() => planServiceBlocks([block], { platform }), /unsupported documentation platform/);
  }
});

test("an intact matching receipt passes the same validator that rejects mutations", () => {
  const { receipt, expected } = pair();
  assert.doesNotThrow(() => validateServiceReceipt(receipt, expected));
});

for (const [name, mutate] of [
  ["source head", (r) => { r.source.head = "3".repeat(40); }],
  ["document bytes", (r) => { r.documents["README.md"] = "c".repeat(64); }],
  ["block bytes", (r) => { r.blocks[0].blockSha256 = "c".repeat(64); }],
  ["block missing", (r) => { r.blocks.pop(); }],
  ["command missing", (r) => { r.blocks[0].commands.pop(); }],
  ["command changed", (r) => { r.blocks[0].commands[0].argv = ["hugr-fabric", "status"]; }],
  ["command failure", (r) => { r.blocks[0].commands[0].exitCode = 1; }],
  ["command timeout", (r) => { r.blocks[0].commands[0].signal = "SIGKILL"; }],
  ["wrong executable", (r) => { r.blocks[0].commands[0].executableSha256 = NODE; }],
  ["installed cwd", (r) => { r.blocks[0].commands[0].cwd = "/another/consumer"; }],
  ["source cwd", (r) => { r.blocks[1].commands[1].cwd = "/another/source"; }],
  ["executable path", (r) => { r.blocks[1].commands[1].executable = "/another/node"; }],
  ["installed CLI", (r) => { r.installedCli["sessions.cjs"] = "c".repeat(64); }],
  ["K9 tarball", (r) => { r.package.tarballs[0].sha256 = "c".repeat(64); }],
  ["startup not restored", (r) => { r.cleanup.startupRestored = false; }],
  ["contradictory startup identity", (r) => { r.startupAfter[".bashrc"].sha256 = NODE; }],
  ["missing startup snapshots", (r) => { delete r.startupBefore; delete r.startupAfter; }],
  ["unit not removed", (r) => { r.cleanup.unitAbsent = false; }],
  ["failed cleanup relabeled", (r) => { r.cleanup.errors.push("disable failed"); }],
  ["source artifact missing", (r) => { delete r.sourceArtifact; }],
]) {
  test(`receipt rejects ${name}`, () => {
    const { receipt, expected } = pair();
    mutate(receipt);
    assert.throws(() => validateServiceReceipt(receipt, expected));
  });
}

test("service execution requires an explicit receipt before reading any package context", () => {
  assert.throws(() => requireServiceReceipt([block], { root: "/fixture", repo: "/fixture" }), /HUGR_SERVICE_DOCS_RECEIPT/);
  assert.throws(() => requireServiceReceipt([block], { root: "/fixture", repo: "/fixture", receiptPath: "relative.json" }), /absolute/);
});

test("static checking needs no receipt; execution without one fails before invoking fabric", () => {
  const root = mkdtempSync(join(tmpdir(), "fabric-service-docs-control-"));
  try {
    const guide = join(root, "docs/guide/service.md");
    const bin = join(root, "bin");
    const marker = join(root, "unexpected-command");
    mkdirSync(dirname(guide), { recursive: true });
    mkdirSync(bin);
    writeFileSync(guide, `# Service\n\n\`\`\`sh\n${block.code}\n\`\`\`\n`);
    writeFileSync(join(bin, "hugr-fabric"), `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n`, { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    delete env.HUGR_SERVICE_DOCS_RECEIPT;
    const args = [join(here, "check.mjs"), "--root", root, "--repo", resolve(here, "../.."), "docs/guide/service.md"];
    const staticRun = spawnSync(process.execPath, [...args, "--static"], { env, encoding: "utf8", timeout: 10_000 });
    assert.equal(staticRun.status, 0, staticRun.stdout + staticRun.stderr);
    const overrideRun = spawnSync(process.execPath, [...args, "--platform", "darwin"], { env, encoding: "utf8", timeout: 10_000 });
    assert.equal(overrideRun.status, 2, overrideRun.stdout + overrideRun.stderr);
    assert.match(overrideRun.stderr, /unknown argument --platform/);
    const execution = spawnSync(process.execPath, args, { env, encoding: "utf8", timeout: 10_000 });
    assert.equal(execution.status, 1, execution.stdout + execution.stderr);
    assert.match(execution.stderr, /HUGR_SERVICE_DOCS_RECEIPT/);
    assert.match(execution.stderr, /N\/A Linux\/systemd Bash recipes 0/);
    assert.equal(existsSync(marker), false, "readme-check executed a lifecycle command outside acceptance");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
