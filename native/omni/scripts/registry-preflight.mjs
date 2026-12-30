#!/usr/bin/env node
// Public metadata only. Absence of a packument establishes neither name ownership nor publisher authority.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

assert.equal(process.env.GITHUB_ACTIONS, "true", "registry qualification runs only in GitHub Actions");
assert.equal(process.platform, "linux", "this preparation lane is Linux only");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = "bindings/node/npm/package.json";
const manifestBytes = readFileSync(join(root, manifestPath));
const manifest = JSON.parse(manifestBytes);
const candidate = manifest.version;
const dependencies = Object.entries(manifest.optionalDependencies);
assert.equal(dependencies.length, 8, "the release keeps eight native optional dependencies");
for (const [, version] of dependencies) assert.equal(version, candidate);
const names = [manifest.name, ...dependencies.map(([name]) => name)];
const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
assert.equal(head, process.env.HUGR_PROOF_HEAD, "source must match the requested candidate");
const receipt = {
  schema: "hugr-fabric-public-registry-v1", candidate, head, started: new Date().toISOString(),
  manifestPath, manifestSha256: createHash("sha256").update(manifestBytes).digest("hex"),
  registry: "https://registry.npmjs.org", authenticated: false,
  publisherAuthority: "NOT_VERIFIED", nameOwnership: "NOT_VERIFIED",
  meaning: "404 means no public metadata at the observed time; it does not reserve a name or prove publication permission.",
  packages: [],
};
receipt.packages = await Promise.all(names.map(async (name) => {
  const item = { name, url: `${receipt.registry}/${encodeURIComponent(name)}`, observed: new Date().toISOString() };
  try {
    const response = await fetch(item.url, {
      headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    item.httpStatus = response.status;
    item.registryDate = response.headers.get("date");
    if (response.status === 404) {
      item.status = "PUBLIC_METADATA_ABSENT";
      item.candidatePublished = false;
    } else {
      assert.equal(response.status, 200, `unexpected HTTP ${response.status}`);
      let bytes = 0;
      const chunks = [];
      for await (const chunk of response.body) {
        bytes += chunk.length;
        assert(bytes <= 8 * 1024 * 1024, "packument exceeds the 8 MiB bound");
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      const metadata = JSON.parse(body);
      assert.equal(metadata.name, name, "registry returned another package");
      assert(metadata.versions && typeof metadata.versions === "object", "versions missing from packument");
      item.status = "PUBLIC_METADATA_PRESENT";
      item.responseSha256 = createHash("sha256").update(body).digest("hex");
      item.versions = Object.keys(metadata.versions);
      item.candidatePublished = Object.hasOwn(metadata.versions, candidate);
      item.distTags = metadata["dist-tags"] ?? {};
      item.publicMaintainerNames = (metadata.maintainers ?? []).map((maintainer) => maintainer.name);
      if (item.candidatePublished) {
        const dist = metadata.versions[candidate].dist ?? {};
        item.candidateDist = { integrity: dist.integrity, shasum: dist.shasum, tarball: dist.tarball };
      }
    }
  } catch (error) {
    item.status = "OBSERVATION_FAILED";
    item.error = error.message;
  }
  return item;
}));
receipt.finished = new Date().toISOString();
receipt.status = receipt.packages.some((item) => item.status === "OBSERVATION_FAILED") ? "INCOMPLETE" : "COMPLETE";
receipt.existingCandidateNames = receipt.packages.filter((item) => item.candidatePublished).map((item) => item.name);
const out = join(root, "qa/out/registry");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
console.log("FABRIC_REGISTRY_RECEIPT=" + JSON.stringify(receipt));
process.exitCode = receipt.status === "COMPLETE" ? 0 : 1;
