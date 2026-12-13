// CI-only hardware inventory. No latency data, warmup, product execution or scoring here.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const expectedGit = "e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0";

export function verify(profile, host) {
  assert.equal(host.models.length, 1, "ambiguous CPU");
  const [model] = host.models;
  assert.equal(typeof model, "string");
  if (profile === "windows") {
    assert.equal(host.platform, "win32");
    assert.equal(host.arch, "x64");
    assert.equal(host.native, "9");
    assert.match(host.kernel, /^10\.0\.20348(?:\.|$)/);
    assert.match(model, /Intel|AMD/i);
    assert.equal(host.count, 16, "expected the provisioned 16-vCPU machine");
    assert.equal(host.available, 16, "the runner cannot use all 16 vCPUs");
    assert.equal(host.git, expectedGit, "Git must match the original Windows control");
    return;
  }
  assert.equal(host.platform, "darwin");
  assert.equal(host.translated, false);
  if (profile === "intel") {
    assert.equal(host.arch, "x64");
    assert.match(model, /Intel/i);
    assert.match(model, /(?:i[3579]|Xeon[^0-9]*)[- ]*\d{4,}/i);
    assert.doesNotMatch(model, /8700\s*B/i, "already observed i7-8700B");
  } else {
    assert.equal(profile, "apple");
    assert.equal(host.arch, "arm64");
    assert.match(model, /^Apple M[2-9]\b/i, "expected a second Apple Silicon generation");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , profile, path] = process.argv;
  assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1");
  const cpu = cpus();
  const host = { profile, run: process.env.GITHUB_RUN_ID, sha: process.env.GITHUB_SHA,
    platform: process.platform, arch: process.arch, kernel: release(), node: process.version,
    models: [...new Set(cpu.map((c) => c.model.trim()))], count: cpu.length, available: availableParallelism() };
  if (process.platform === "win32") {
    host.native = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "(Get-CimInstance Win32_Processor | Select-Object -ExpandProperty Architecture -Unique)"], { encoding: "utf8" }).trim();
    const git = (process.env.PATH ?? process.env.Path).split(delimiter).filter(isAbsolute)
      .map((dir) => join(dir, "git.exe")).find((p) => statSync(p, { throwIfNoEntry: false })?.isFile());
    assert(git, "no native Git found");
    host.git = createHash("sha256").update(readFileSync(realpathSync(git))).digest("hex");
  } else if (process.platform === "darwin") {
    const translated = execFileSync("/usr/sbin/sysctl", ["-in", "sysctl.proc_translated"], { encoding: "utf8" }).trim();
    assert(["", "0", "1"].includes(translated));
    host.translated = translated === "1";
    host.hardwareArm = execFileSync("/usr/sbin/sysctl", ["-in", "hw.optional.arm64"], { encoding: "utf8" }).trim();
    assert(profile === "apple" ? host.hardwareArm === "1" : ["", "0"].includes(host.hardwareArm));
  }
  console.log(JSON.stringify(host));
  writeFileSync(path, JSON.stringify(host, null, 2) + "\n", { flag: "wx" });
  verify(profile, host);
}
