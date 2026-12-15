// Inventory only. A receipt neither qualifies a CPU pair nor permits a K4 run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { availableParallelism, cpus, release } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function cpuId(arch, name) {
  assert.equal(typeof name, "string");
  const key = name.normalize("NFKC").toLowerCase()
    .replace(/\((?:r|tm|virtual)\)|®/g, "").replace(/@?\s*\d+(?:\.\d+)?\s*[gm]hz/g, "")
    .replace(/\b(?:cpu|processor|virtual)\b/g, "").replace(/[\s_-]/g, "");
  if (arch === "arm64") {
    assert.match(key, /^applem[1-9][0-9]*(?:pro|max|ultra)?$/, "unknown Apple Silicon model");
    assert.notEqual(key, "applem1", "already measured M1");
    return key;
  }
  assert.match(key, /^intel(?:(?:core)?i[3579]\d{4,5}[a-z]{0,2}|xeon(?:w|e[35])\d{4}[a-z]?(?:v\d)?)$/,
    "unknown Intel Mac CPU");
  assert(!key.includes("8700b"), "already measured i7-8700B");
  return key.replace(/^intelcore/, "intel");
}

export function verifyMac(arch, host) {
  assert(["arm64", "x64"].includes(arch), "invalid architecture");
  assert.equal(host.platform, "darwin");
  assert.equal(host.arch, arch);
  assert.equal(host.machine, arch === "x64" ? "x86_64" : "arm64");
  // Native Intel Macs can lack both Apple Silicon sysctls. Never accept translated execution.
  assert(["", "0"].includes(host.translated), "translated or ambiguous process");
  if (arch === "arm64") assert.equal(host.hardwareArm, "1");
  else assert(["", "0"].includes(host.hardwareArm), "Intel runner on ARM hardware");
  const id = cpuId(arch, host.brand);
  assert(Array.isArray(host.models) && host.models.length > 0, "missing processor list");
  for (const model of host.models) assert.equal(cpuId(arch, model), id, "inconsistent CPU model");
  return id;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  const arch = process.argv[2];
  const { GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, GITHUB_SHA: source } = process.env;
  assert.equal(attempt, "1");
  assert.match(run, /^[1-9]\d*$/);
  assert.match(source, /^[0-9a-f]{40}$/);
  assert.equal(process.platform, "darwin");
  const read = (key) => execFileSync("/usr/sbin/sysctl", ["-in", key], { encoding: "utf8" }).trim();
  const cpu = cpus();
  const host = {
    platform: process.platform, arch: process.arch, kernel: release(), node: process.version,
    machine: read("hw.machine"), translated: read("sysctl.proc_translated"), hardwareArm: read("hw.optional.arm64"),
    brand: read("machdep.cpu.brand_string"), models: [...new Set(cpu.map((c) => c.model.trim()))],
    logical: cpu.length, available: availableParallelism(),
  };
  const model = verifyMac(arch, host);
  const receipt = { schema: "omni-k4-mac-inventory-v1", inventoryOnly: true, run, attempt, source, model, host };
  writeFileSync("mac-inventory.json", JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify(receipt));
}
