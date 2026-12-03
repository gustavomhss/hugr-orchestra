#!/usr/bin/env node
// Scratch control for the Windows QA entry point. The sentinel exits before any workload or addon loads.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve, toNamespacedPath } from "node:path";
import { fileURLToPath } from "node:url";

assert.equal(process.platform, "win32", "the diagnostic requires a Windows runner");
assert.equal(process.env.GITHUB_ACTIONS, "true", "the diagnostic requires an ephemeral GitHub Actions runner");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const relative = join("qa", "node", "qa.mjs");
const absolute = join(root, relative);
const verbatim = toNamespacedPath(absolute);
assert(/^[A-Za-z]:\\/u.test(absolute) && verbatim === "\\\\?\\" + absolute, "a drive-qualified checkout is required");

const sentinel = "windows-node-entry-control";
const variants = [
  ["verbatim-drive", verbatim],
  ["absolute", absolute],
  ["relative", relative],
];
const results = variants.map(([variant, entry]) => {
  const args = [entry, sentinel, sentinel];
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 64 * 1024,
    stdio: ["ignore", "ignore", "pipe"],
  });
  const stderr = result.stderr ?? "";
  return {
    variant,
    executable: process.execPath,
    args,
    cwd: root,
    status: result.status,
    signal: result.signal,
    errorCode: result.error?.code,
    stderr,
    entryLoaded: result.status === 3 && stderr.startsWith("usage: node qa/node/qa.mjs "),
  };
});
console.log(JSON.stringify({
  schema: "hugr-omni-windows-node-path-control-v1",
  qualifying: false,
  node: process.version,
  arch: process.arch,
  entrySha256: createHash("sha256").update(readFileSync(absolute)).digest("hex"),
  results,
}, null, 2));
if (!results.slice(1).every(({ entryLoaded }) => entryLoaded) || results.some(({ errorCode }) => errorCode)) {
  process.exitCode = 1;
}
