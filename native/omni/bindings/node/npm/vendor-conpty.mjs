// Identity shared by the Windows artifact build, npm pack, and clean K9 installs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const pin = JSON.parse(readFileSync(new URL("../../../scripts/vendor-conpty.json", import.meta.url), "utf8"));
const root = fileURLToPath(new URL("../../../", import.meta.url));
const architectureFor = (id) => /^win32-(x64|arm64)-msvc$/.exec(id)?.[1];
export const conptyFiles = ["conpty.dll", "OpenConsole.exe", pin.license.name];
const stagedBinaries = ["hugr_fabric.node", "hugr-fabric-supervisor.exe", "hugr-fabric-service.exe"];

export function conptyMode(id) {
  return architectureFor(id) !== undefined;
}

export function checkoutSource() {
  const git = (arg) => execFileSync("git", ["rev-parse", arg], { cwd: root, encoding: "utf8" }).trim();
  const prefix = git("--show-prefix").replace(/\/$/, "");
  const source = {
    headSHA: git("HEAD"),
    treeHash: git("HEAD^{tree}"),
    omniTreeHash: git(prefix ? `HEAD:${prefix}` : "HEAD^{tree}"),
  };
  if (process.env.HUGR_PROOF_HEAD) {
    assert.equal(source.headSHA, process.env.HUGR_PROOF_HEAD, "checkout is not the current PR head");
  }
  return source;
}

const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

export function verifyConptyFiles(directory, id) {
  const expected = pin.architectures[architectureFor(id)].files;
  return Object.fromEntries(conptyFiles.map((name) => {
    const sha256 = hash(join(directory, name));
    assert.equal(sha256, expected[name]?.sha256 ?? pin.license.sha256, `vendor ConPTY bytes differ: ${name}`);
    return [name, sha256];
  }));
}

export function verifyConptyArtifact(directory, id, proof, source) {
  const cpu = architectureFor(id);
  const expected = pin.architectures[cpu];
  assert.equal(proof.id, id);
  assert.deepEqual(proof.host, { os: "win32", cpu });
  assert.deepEqual(proof.source, source, "vendor ConPTY stage belongs to a different checkout");
  const vendor = proof.checks?.vendorConpty;
  assert(vendor, "vendor ConPTY provenance is missing");
  for (const name of ["package", "version", "packageUri", "packageSha256"]) assert.equal(vendor[name], pin[name]);
  assert.equal(vendor.scope, "windows-distribution");
  assert.equal(vendor.cpu, cpu);
  assert.equal(vendor.nugetSignature, "Valid");
  assert.deepEqual(vendor.license, pin.license);
  for (const [name, file] of Object.entries(expected.files)) {
    const observed = vendor.files?.[name];
    assert(observed, `vendor signature receipt is missing for ${name}`);
    assert.equal(observed.entry, file.entry);
    assert.equal(observed.sha256, file.sha256);
    assert.equal(observed.machine, expected.machine);
    assert.equal(observed.signature, "Valid");
    assert.equal(observed.signerSha256, pin.signerSha256);
  }
  for (const [name, sha256] of Object.entries(verifyConptyFiles(directory, id))) {
    assert.equal(proof.sha256?.[name], sha256, `vendor ConPTY file differs from build receipt: ${name}`);
  }
  for (const name of stagedBinaries) {
    assert.equal(proof.sha256?.[name], hash(join(directory, name)), `staged binary differs from build receipt: ${name}`);
  }
}

export function readConptyArtifact(id) {
  const directory = join(root, "dist", "omni", id);
  const source = checkoutSource();
  const proof = JSON.parse(readFileSync(join(directory, "proof.json"), "utf8"));
  verifyConptyArtifact(directory, id, proof, source);
  return { directory, proof };
}
