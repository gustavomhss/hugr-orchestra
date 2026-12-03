// Identity shared by the disposable Windows build, npm pack, and clean K9 installs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const pin = JSON.parse(readFileSync(new URL("./vendor-conpty.json", import.meta.url), "utf8"));
export const conptyFiles = ["conpty.dll", "OpenConsole.exe", pin.license.name];
const stagedBinaries = ["hugr_omni.node", "hugr-omni-supervisor.exe", "hugr-omni-service.exe"];

export function conptyMode(id) {
  const flag = process.env.HUGR_CI_CONPTY;
  if (!flag) return false;
  assert.equal(flag, "1", "HUGR_CI_CONPTY must be 1 or unset");
  assert.equal(process.env.GITHUB_ACTIONS, "true", "vendor ConPTY requires GitHub Actions");
  assert.equal(process.env.GITHUB_REPOSITORY, "gustavomhss/hugr-orchestra");
  assert.equal(process.env.GITHUB_REF, "refs/heads/omni-conpty-k6");
  assert.match(process.env.GITHUB_SHA ?? "", /^[0-9a-f]{40}$/, "vendor ConPTY requires the exact branch SHA");
  assert.equal(process.platform, "win32", "vendor ConPTY requires native Windows");
  assert(Object.hasOwn(pin.architectures, process.arch), "vendor ConPTY requires x64 or arm64");
  assert.equal(process.env.RUNNER_ARCH, process.arch.toUpperCase(), "the Node CPU must match the runner");
  assert.equal(id, `win32-${process.arch}-msvc`, "vendor ConPTY requires one matching Windows target");
  return true;
}

const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

export function verifyConptyFiles(directory) {
  const expected = pin.architectures[process.arch].files;
  return Object.fromEntries(conptyFiles.map((name) => {
    const sha256 = hash(join(directory, name));
    assert.equal(sha256, expected[name]?.sha256 ?? pin.license.sha256, `vendor ConPTY bytes differ: ${name}`);
    return [name, sha256];
  }));
}

export function verifyConptyArtifact(directory, id, proof) {
  const cpu = process.arch;
  const expected = pin.architectures[cpu];
  assert.equal(proof.id, id);
  assert.deepEqual(proof.host, { os: "win32", cpu });
  assert.equal(proof.source?.headSHA, process.env.GITHUB_SHA, "vendor ConPTY stage belongs to a different checkout");
  const vendor = proof.checks?.vendorConpty;
  assert(vendor, "vendor ConPTY provenance is missing");
  for (const name of ["package", "version", "packageUri", "packageSha256"]) assert.equal(vendor[name], pin[name]);
  assert.equal(vendor.scope, "ci-only");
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
  for (const [name, sha256] of Object.entries(verifyConptyFiles(directory))) {
    assert.equal(proof.sha256?.[name], sha256, `vendor ConPTY file differs from build receipt: ${name}`);
  }
  for (const name of stagedBinaries) {
    assert.equal(proof.sha256?.[name], hash(join(directory, name)), `staged binary differs from build receipt: ${name}`);
  }
}

export function readConptyArtifact(id) {
  const directory = join(fileURLToPath(new URL("../dist/omni/", import.meta.url)), id);
  const proof = JSON.parse(readFileSync(join(directory, "proof.json"), "utf8"));
  verifyConptyArtifact(directory, id, proof);
  return { directory, proof };
}
