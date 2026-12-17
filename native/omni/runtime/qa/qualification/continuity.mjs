// Exercise two independently installed CLI/supervisor pairs against one origin.
// CI uses distinct builds of one revision. A release lab supplies its archived baseline.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = mkdtempSync(join(tmpdir(), "Fabric continuity "));
const env = { ...process.env, HUGR_FABRIC_SLOTS: "4" };
delete env.HUGR_FABRIC_ORIGIN;
delete env.HUGR_FABRIC_SUPERVISOR;
const target = resolve(env.CARGO_TARGET_DIR ?? "target");
const exe = name => name + (process.platform === "win32" ? ".exe" : "");
const origin = ["--origin", join(root, "origin")];
const receipt = { sha: env.GITHUB_SHA, platform: process.platform, case: "cli_continuity",
  source: process.argv[2] ? "external baseline" : "same revision", binaries: {}, observations: [] };

function install(name, profile) {
  const dir = join(root, name);
  mkdirSync(dir);
  const hashes = receipt.binaries[name] = {};
  for (const binary of ["fabric", "hugr-fabric-supervisor"]) {
    const path = join(dir, exe(binary));
    copyFileSync(join(profile, exe(binary)), path);
    hashes[binary] = createHash("sha256").update(readFileSync(path)).digest("hex");
  }
  return (args, status = 0) => {
    const run = spawnSync(join(dir, exe("fabric")), args, {
      env, cwd: root, encoding: "utf8", windowsHide: true, timeout: 25_000,
    });
    assert.ifError(run.error);
    assert.equal(run.status, status, run.stderr);
    return run.stdout;
  };
}

try {
  const baseline = install("baseline", process.argv[2] ?? join(target, "debug"));
  const profile = process.argv[3] ?? join(target, "release");
  const candidate = install("candidate", profile);
  assert.notEqual(receipt.binaries.baseline.fabric, receipt.binaries.candidate.fabric);
  const fixture = join(root, exe("omni-fixture"));
  copyFileSync(join(profile, exe("omni-fixture")), fixture);
  const mission = baseline(["mission", "new", "Release", ...origin]).trim();
  const session = baseline(["session", "new", "Build", "--mission", mission, ...origin]).trim();
  assert.ok(mission && session);
  const request = key => ["run", ...origin, "--name", key, "--session", session, "--", fixture,
    "pidlog=" + join(root, key), "out=" + key];
  assert.equal(baseline(request("042")), "042");
  const first = readFileSync(join(root, "042"), "utf8");
  assert.match(first, /^[1-9]\d*\n$/);
  for (const [name, call] of [["candidate", candidate], ["rollback", baseline]]) {
    assert.ok(call(["session", "list", ...origin]).split("\n").some(
      row => row.startsWith(session) && row.includes("open") && row.endsWith(mission)));
    assert.match(call(["status", ...origin, "042"]), /exit 0 .*tree stopped/);
    assert.equal(call(request("042")), "");
    assert.equal(call([...request("042"), "exit=1"], 2), "");
    assert.equal(readFileSync(join(root, "042"), "utf8"), first);
    assert.equal(call(request("043")), name === "candidate" ? "043" : "");
    assert.match(call(["status", ...origin, "043"]), /exit 0 .*tree stopped/);
    assert.match(readFileSync(join(root, "043"), "utf8"), /^[1-9]\d*\n$/);
    assert.match(call(["resources", ...origin]), /target · 0\/4 in use/);
    receipt.observations.push({ phase: name, effects042: 1, effects043: 1 });
  }
  receipt.passed = true;
} finally {
  console.log("FABRIC_CONTINUITY=" + JSON.stringify(receipt));
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
