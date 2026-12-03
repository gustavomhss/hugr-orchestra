// Receipt teeth: no service command may run outside acceptance or pass using changed/missing evidence.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { requireServiceReceipt, serviceMode, validateServiceReceipt } from "./service.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const HASH = "a".repeat(64);
const NODE = "b".repeat(64);
const block = { file: "README.md", line: 3, heading: "Service", lang: "sh", code: "omni install\nomni sessions enable --shell bash" };
const sourceCode = [
  "cargo build --locked --release -p omni-service -p omni-supervisor -p hugr-omni-node",
  "node bindings/node/cli/main.cjs install",
  "node bindings/node/cli/main.cjs sessions enable --shell bash",
].join("\n");

function pair() {
  const expected = {
    source: { head: "1".repeat(40), omniTree: "2".repeat(40) },
    documents: { "README.md": HASH, "bindings/node/README.md": HASH, "docs/guide/service.md": HASH },
    package: { name: "hugr-omni", version: "0.1.0", manifestSha256: HASH, k9ReceiptSha256: HASH,
      tarballs: [{ name: "hugr-omni", sha256: HASH }, { name: "hugr-omni-linux-x64-gnu", sha256: HASH }], serviceSha256: HASH },
    cli: { "main.cjs": HASH, "sessions.cjs": HASH }, loaderSha256: HASH, nodeSha256: NODE,
    blocks: [{ file: "README.md", line: 3, heading: "Service", mode: "installed", fileSha256: HASH,
      blockSha256: HASH, commands: [["omni", "install"], ["omni", "sessions", "enable", "--shell", "bash"]] }],
  };
  const receipt = { schema: "hugr-omni-service-docs-v1", status: "pass", platform: "linux", arch: "x64",
    ...structuredClone(expected), installedCli: structuredClone(expected.cli), sourceCli: structuredClone(expected.cli),
    cleanup: { pass: true, errors: [], startupRestored: true, unitAbsent: true, managerActive: true },
    sourceArtifact: { path: "/controlled/source/target/debug/hugr-omni-service", sha256: HASH },
    blocks: expected.blocks.map(({ commands, ...identity }) => ({ ...identity, status: "pass", commands: commands.map((argv) => ({
      argv, exitCode: 0, signal: null, stdoutSha256: HASH, stderrSha256: HASH, executableSha256: HASH,
    })) })),
  };
  return { expected, receipt };
}

test("only the known service documents and closed command recipes delegate", () => {
  assert.equal(serviceMode(block), "installed");
  assert.equal(serviceMode({ ...block, file: "docs/guide/service.md", code: sourceCode }), "source");
  assert.equal(serviceMode({ ...block, code: "node --version" }), null);
  assert.throws(() => serviceMode({ ...block, file: "docs/guide/other.md" }), /recognized service document/);
  assert.throws(() => serviceMode({ ...block, code: "omni install\nnode --version" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, code: "omni no-such-command" }), /unsupported or mixed/);
  assert.throws(() => serviceMode({ ...block, file: "docs/guide/service.md", code: sourceCode.replace("--locked ", "") }), /unsupported or mixed/);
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
  ["command changed", (r) => { r.blocks[0].commands[0].argv = ["omni", "status"]; }],
  ["command failure", (r) => { r.blocks[0].commands[0].exitCode = 1; }],
  ["command timeout", (r) => { r.blocks[0].commands[0].signal = "SIGKILL"; }],
  ["wrong executable", (r) => { r.blocks[0].commands[0].executableSha256 = NODE; }],
  ["installed CLI", (r) => { r.installedCli["sessions.cjs"] = "c".repeat(64); }],
  ["K9 tarball", (r) => { r.package.tarballs[0].sha256 = "c".repeat(64); }],
  ["startup not restored", (r) => { r.cleanup.startupRestored = false; }],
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

test("static checking needs no receipt; execution without one fails before invoking omni", () => {
  const root = mkdtempSync(join(tmpdir(), "omni-service-docs-control-"));
  try {
    const guide = join(root, "docs/guide/service.md");
    const bin = join(root, "bin");
    const marker = join(root, "unexpected-command");
    mkdirSync(dirname(guide), { recursive: true });
    mkdirSync(bin);
    writeFileSync(guide, "# Service\n\n```sh\nomni install\n```\n");
    writeFileSync(join(bin, "omni"), `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\n`, { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    delete env.HUGR_SERVICE_DOCS_RECEIPT;
    const args = [join(here, "check.mjs"), "--root", root, "--repo", resolve(here, "../.."), "docs/guide/service.md"];
    const staticRun = spawnSync(process.execPath, [...args, "--static"], { env, encoding: "utf8", timeout: 10_000 });
    assert.equal(staticRun.status, 0, staticRun.stdout + staticRun.stderr);
    const execution = spawnSync(process.execPath, args, { env, encoding: "utf8", timeout: 10_000 });
    assert.equal(execution.status, 1, execution.stdout + execution.stderr);
    assert.match(execution.stderr, /HUGR_SERVICE_DOCS_RECEIPT/);
    assert.equal(existsSync(marker), false, "readme-check executed a lifecycle command outside acceptance");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
