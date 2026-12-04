"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { cpSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { gzipSync, gunzipSync } = require("node:zlib");

const [originalArgument, outputArgument] = process.argv.slice(2);
assert(originalArgument && outputArgument, "usage: prepare.cjs <extracted archive> <proof output>");
const original = resolve(originalArgument);
const output = resolve(outputArgument);
const plan = JSON.parse(readFileSync(join(__dirname, "package-inputs.json"), "utf8"));
const git = (...args) => execFileSync("git", args, { maxBuffer: 4 * 1024 * 1024 });
const root = git("rev-parse", "--show-toplevel").toString().trim();
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const subject = git("rev-parse", "HEAD~2").toString().trim();
assert.equal(subject, plan.source, "CI harness and its fix must descend from the exact package source");
assert.deepEqual(git("diff", "--name-only", subject, "HEAD").toString().trim().split(/\r?\n/).sort(), [
  ".github/omni-scoped-k9/package-inputs.json",
  ".github/omni-scoped-k9/prepare.cjs",
  ".github/workflows/omni-artifacts.yml",
]);

const tarballs = join(output, "tarballs");
mkdirSync(tarballs, { recursive: true });
for (const input of plan.packages) {
  const archive = readFileSync(join(original, "dist", "npm", "tarballs", input.original));
  assert.equal(sha256(archive), input.originalSha256, `wrong input archive: ${input.original}`);
  const originalTar = gunzipSync(archive);
  const chunks = input.segments.map((segment) => {
    if (segment.copy) {
      const [start, length] = segment.copy;
      assert(start >= 0 && length > 0 && start + length <= originalTar.length);
      return originalTar.subarray(start, start + length);
    }
    if (segment.sourceFile) {
      const bytes = git("show", `${plan.source}:${segment.sourceFile}`);
      assert.equal(sha256(bytes), segment.sha256, `wrong candidate bytes: ${segment.sourceFile}`);
      return bytes;
    }
    if (segment.zero) return Buffer.alloc(segment.zero);
    return Buffer.from(segment.base64, "base64");
  });
  const tar = Buffer.concat(chunks);
  assert.equal(sha256(tar), input.tarSha256, `wrong reconstructed tar: ${input.filename}`);
  const compressed = gzipSync(tar, { level: 9 });
  Buffer.from(input.gzipHeader, "hex").copy(compressed, 0);
  assert.equal(sha256(compressed), input.sha256, `wrong compressed tarball: ${input.filename}`);
  writeFileSync(join(tarballs, input.filename), compressed);
  console.log(`${input.sha256}  ${input.filename}`);
}

const id = "win32-x64-msvc";
const frozenBuild = join(original, "dist", "omni", id);
const signedProof = JSON.parse(readFileSync(join(frozenBuild, "proof.json"), "utf8"));
assert.deepEqual(signedProof.source, plan.originalBuild);
cpSync(frozenBuild, join(root, "native", "omni", "dist", "omni", id), { recursive: true });
const originalVerifier = "native/omni/bindings/node/npm/verify.mjs";
const verifier = git("show", `${plan.source}:${originalVerifier}`).toString();
const importLine = 'import { conptyMode, readConptyArtifact, verifyConptyFiles } from "../../../scripts/vendor-conpty.mjs";';
const vendorLine = "const vendorStage = conptyMode(id) ? readConptyArtifact(id) : undefined;";
const serviceAssert = '  assert(existsSync(service), "the service is not next to the addon");';
assert.equal(verifier.split(importLine).length, 2);
assert.equal(verifier.split(vendorLine).length, 2);
assert.equal(verifier.split(serviceAssert).length, 2);

// Keep the K9 installed-byte checks and verify the signed build against its original checkout.
const withFrozenBuild = verifier
  .replace(importLine, importLine.replace("readConptyArtifact", "verifyConptyArtifact")
    + '\nimport { realpathSync } from "node:fs";')
  .replace(vendorLine, `assert.equal(id, ${JSON.stringify(id)});
const directory = fileURLToPath(new URL("../../../dist/omni/${id}", import.meta.url));
const frozenProof = JSON.parse(readFileSync(join(directory, "proof.json"), "utf8"));
verifyConptyArtifact(directory, id, frozenProof, ${JSON.stringify(plan.originalBuild)});
const vendorStage = { directory, proof: frozenProof };`)
  .replace(serviceAssert, `${serviceAssert}
  const installedResolver = createRequire(main)(join(dirname(main), "cli", "resolve.cjs"));
  assert.equal(realpathSync(installedResolver.serviceBinary()), realpathSync(service), "CLI service did not resolve the scoped package");
  console.log("CLI resolved the service executable from the scoped package");`);
writeFileSync(join(root, "native", "omni", "bindings", "node", "npm", "verify-frozen-ci.mjs"), withFrozenBuild);
writeFileSync(join(output, "inputs.json"), JSON.stringify({
  source: plan.source,
  ciHead: git("rev-parse", "HEAD").toString().trim(),
  originalBuild: plan.originalBuild,
  artifact: plan.artifact,
  packages: plan.packages.map(({ filename, sha256: digest }) => ({ filename, sha256: digest })),
}, null, 2) + "\n");
