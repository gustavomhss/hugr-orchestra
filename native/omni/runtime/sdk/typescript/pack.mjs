// Local-only npm distribution. The active profile, CPU and OS determine the candidate.
// The producer and each consumer have independent empty npm caches.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { accessSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync,
  readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stage, describe, target, supervisor, digest } from "./stage.mjs";

const { platform } = process;
const identity = path => ({ bytes: statSync(path).size, sha256: digest(path) });

function npmCli() {
  // npm.cmd is not an executable. Use the npm JS entry directly on all platforms.
  for (const dir of [dirname(process.execPath), ...process.env.PATH.split(delimiter)]) {
    for (const relative of ["node_modules/npm/bin/npm-cli.js", "../lib/node_modules/npm/bin/npm-cli.js",
      "../share/nodejs/npm/bin/npm-cli.js", "npm"]) {
      const path = join(dir, relative);
      if (existsSync(path) && basename(realpathSync(path)) === "npm-cli.js") return realpathSync(path);
    }
  }
  throw new Error("The Node installation must include npm-cli.js");
}

function npm(cwd, args) {
  const cache = mkdtempSync(join(tmpdir(), "fabric npm cache "));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(npm_|node_options$|node_path$)/i.test(key)));
  try {
    return execFileSync(process.execPath, [npmCli(), ...args, "--offline", "--no-audit", "--no-fund",
      "--ignore-scripts", "--no-update-notifier", "--cache", cache, "--userconfig", join(cache, "empty.npmrc")],
    { cwd, env, encoding: "utf8", timeout: 90_000, windowsHide: true });
  } finally {
    rmSync(cache, { recursive: true, force: true, maxRetries: 5 });
  }
}

export function candidate(profile, reuse = false, previous = false) {
  const out = join(profile, "fabric-npm", target);
  const variant = previous ? "previous" : "candidate";
  const archive = join(out, variant + ".tgz");
  const receipt = join(out, variant + ".json");
  const metadata = describe(profile);
  const { manifest, hashes } = metadata;
  if (previous) manifest.version += "-previous.0";
  if (!reuse || (reuse === "if-present" && !existsSync(receipt))) {
    mkdirSync(out, { recursive: true });
    const scratch = mkdtempSync(join(out, "pack-"));
    try {
      const dir = join(scratch, "package");
      stage(profile, dir, metadata);
      const [packed] = JSON.parse(npm(dir, ["pack", "--json"]));
      assert.equal(packed.name, manifest.name);
      assert.deepEqual(packed.files.map(f => f.path).sort(), [...manifest.files, "package.json"].sort());
      assert.equal(basename(packed.filename), packed.filename);
      renameSync(join(dir, packed.filename), archive);
      writeFileSync(receipt, JSON.stringify({ target, manifest, hashes, archive: identity(archive) }) + "\n");
    } finally {
      rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
    }
  }
  const info = JSON.parse(readFileSync(receipt, "utf8"));
  assert.deepEqual(info, { target, manifest, hashes, archive: identity(archive) }, "npm candidate belongs to another build");
  console.log(JSON.stringify({ case: "c1_npm_candidate", revision: process.env.HUGR_PROOF_HEAD ?? process.env.GITHUB_SHA,
    profile, target, variant, version: manifest.version,
    path: archive, ...info.archive, hashes }));
  return { archive, info };
}

export function install({ archive, info }, root) {
  mkdirSync(root, { recursive: true });
  assert.deepEqual(readdirSync(root), []);
  writeFileSync(join(root, "package.json"), '{"name":"consumer","private":true,"type":"module"}\n');
  const copy = join(root, "candidate.tgz");
  copyFileSync(archive, copy);
  assert.deepEqual(identity(copy), info.archive);
  const start = performance.now();
  npm(root, ["install", "--no-save", "--no-package-lock", "./candidate.tgz"]);
  const installMs = Math.ceil(performance.now() - start);
  rmSync(copy);
  const installed = join(root, "node_modules", info.manifest.name);
  assert.ok(lstatSync(installed).isDirectory(), "expected unpacked files, not a source link");
  const manifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
  for (const [key, value] of Object.entries(info.manifest)) assert.deepEqual(manifest[key], value, key);
  assert.deepEqual(readdirSync(installed).sort(), [...info.manifest.files, "package.json"].sort());
  for (const [name, hash] of Object.entries(info.hashes)) {
    const file = join(installed, name);
    assert.ok(lstatSync(file).isFile());
    assert.equal(digest(file), hash, name);
  }
  if (platform !== "win32") accessSync(join(installed, supervisor), constants.X_OK);
  return { installMs, installed };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, "node pack.mjs <cargo-profile>");
  candidate(resolve(process.argv[2]));
}
