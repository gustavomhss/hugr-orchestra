// The packaging job has already verified each host on this Windows or macOS
// runner. Exercise the separate C1 tarball with those exact executable bytes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { digest, target } from "./stage.mjs";

const id = process.env.HUGR_PROOF_ID;
const revision = process.env.HUGR_PROOF_HEAD;
assert.match(revision, /^[0-9a-f]{40}$/);
assert.equal(revision, process.env.GITHUB_SHA);
assert.ok(["darwin", "win32"].includes(process.platform));
assert.equal(id, process.platform === "win32" ? target + "-msvc" : target);
const profile = resolve(process.env.CARGO_TARGET_DIR ?? "target", "release");
let archive;
for (const host of ["node", "bun", "deno"]) {
  const proof = JSON.parse(readFileSync(join("dist/npm/proofs", id + "-" + host + ".json"), "utf8"));
  const { execPath, runtime, os, cpu } = proof.identity;
  assert.deepEqual([proof.id, runtime, os, cpu], [id, host, process.platform, process.arch]);
  assert.ok(isAbsolute(execPath));
  assert.equal(digest(execPath), proof.runtimeSha256);
  const args = ["runtime/sdk/typescript/qualify.mjs", "--profile", profile,
    "--host", host, "--executable", execPath, "--require-complete"];
  if (archive) args.push("--reuse");
  const stdout = execFileSync(process.execPath, args, { encoding: "utf8", timeout: 360_000,
    stdio: ["ignore", "pipe", "inherit"] });
  process.stdout.write(stdout);
  const rows = stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  const results = rows.filter(row => row.case === "c1_npm_installed");
  assert.equal(results.length, 1);
  const result = results[0];
  assert.deepEqual([result.revision, result.host, result.executable, result.target], [revision, host, execPath, target]);
  assert.match(result.sha256, /^[0-9a-f]{64}$/);
  archive ??= result.sha256;
  assert.equal(result.sha256, archive);
  assert.equal(digest(execPath), proof.runtimeSha256);
}
