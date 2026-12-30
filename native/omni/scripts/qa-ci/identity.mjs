// Identity and retained outputs for Linux full QA. These helpers never execute a workload.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export function checked(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 10_000, maxBuffer: 4 * 1024 * 1024 });
  assert(!result.error && result.status === 0, command + " " + args.join(" ") + ": " + (result.error?.message ?? result.stderr ?? result.signal));
  return result.stdout.trim();
}

export function source(root) {
  const git = (...args) => checked("git", args, root);
  const prefix = git("rev-parse", "--show-prefix").replace(/\/$/, "");
  assert.equal(git("status", "--porcelain", "--untracked-files=no", "--", "."), "", "full QA requires unchanged tracked Fabric sources");
  const head = git("rev-parse", "HEAD");
  if (process.env.HUGR_PROOF_HEAD) assert.equal(head, process.env.HUGR_PROOF_HEAD, "requested source is not checked out");
  return { head, tree: git("rev-parse", "HEAD^{tree}"), omniTree: git("rev-parse", prefix ? "HEAD:" + prefix : "HEAD^{tree}"), prefix };
}

export function fileIdentity(path) {
  const real = realpathSync(path);
  const stat = statSync(real);
  assert(stat.isFile(), path + " must be a regular file");
  return { path: real, bytes: stat.size, sha256: createHash("sha256").update(readFileSync(real)).digest("hex") };
}

export function identities(paths) {
  return Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, fileIdentity(path)]));
}

export function inputs(root, binaries, proof) {
  const paths = checked("git", ["ls-files", "-z", "--", "qa", "Cargo.toml", "Cargo.lock", "rust-toolchain.toml",
    "scripts/qa-ci.mjs", "scripts/qa-ci", "scripts/k4-ci.mjs", "bindings/node/index.js", "bindings/node/loader.cjs"], root)
    .split("\0").filter(Boolean);
  assert(paths.includes("qa/src/plan.rs") && paths.includes("qa/workloads/agent.json"), "QA input inventory is incomplete");
  return { ...binaries, artifactProof: proof, ...Object.fromEntries(paths.map((path) => [path, join(root, path)])) };
}

export function outputFiles(root) {
  const files = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      assert(!entry.isSymbolicLink(), "QA output cannot be a symlink: " + path);
      if (entry.isDirectory()) visit(path);
      else files.push({ name: relative(root, path), ...fileIdentity(path) });
    }
  };
  visit(root);
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

export function workloadPins(root, cache) {
  const commits = { semver: "3e64fdbfce78bfbd2eb97bdbdc50ce4d62c9831b", commander: "bd4ae263f6966183f3c9e8b105fb5ae3c568c047" };
  for (const [name, commit] of Object.entries(commits)) {
    assert.equal(checked("git", ["rev-parse", "HEAD"], join(cache, name)), commit, "workload commit changed: " + name);
    assert.equal(checked("git", ["status", "--porcelain", "--untracked-files=no"], join(cache, name)), "", "workload sources changed: " + name);
  }
  const files = identities({ semverLock: join(cache, "Cargo.lock"), commanderLock: join(cache, "commander/package-lock.json"),
    viteManifest: join(cache, "vite/package.json"), viteLock: join(cache, "vite/package-lock.json") });
  for (const [name, original] of [["semverLock", "qa/pins/semver-workspace.lock"],
    ["viteManifest", "qa/vite/package.json"], ["viteLock", "qa/vite/package-lock.json"]]) {
    assert.equal(files[name].sha256, fileIdentity(join(root, original)).sha256, "workload pin differs: " + name);
  }
  return { commits, files, offlineTaskPolicy: { cargo: "CARGO_NET_OFFLINE=true", npm: "npm_config_offline=true" } };
}
