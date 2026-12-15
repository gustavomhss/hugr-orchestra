// Dry transport and replay only. Cannot launch a workload or emit a native control receipt.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { collectionLimits } from "../k4-agent.mjs";
import { fixture } from "./fixture.mjs";

const samples = 48_000;
const sha = data => createHash("sha256").update(data).digest("hex");
const folder = "qa/out/volume";
const name = "control-rust-series";
if (process.argv[2] === "emit") {
  const { rows, config, run } = fixture("control", row => {
    // Vary block order and ranks to exercise the full interval calculation.
    const delta = (row.pair * 7919) % samples;
    row.totalNs += delta;
    row.pidNs = row.pidNs.map((v, i) => v + (delta * (1 + i)) % samples);
  }, samples);
  writeFileSync(folder + "/" + name + ".json", JSON.stringify(config), { flag: "wx" });
  writeFileSync(folder + "/synthetic.json", JSON.stringify(run), { flag: "wx" });
  process.stdout.write(rows.map(row => JSON.stringify(row) + "\n").join(""));
} else {
  const { readFileSync } = await import("node:fs");
  mkdirSync(folder, { recursive: true });
  const limits = collectionLimits(samples);
  assert.equal(limits.timeout, 338 * 60_000);
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "emit"], {
    encoding: "utf8", ...limits, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"],
  });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, "");
  const records = child.stdout.split("\n").length - 1;
  const bytes = Buffer.byteLength(child.stdout);
  assert.equal(records, 96063);
  assert(bytes > 8 * 1024 ** 2 && bytes < limits.maxBuffer);
  const path = folder + "/" + name;
  const run = JSON.parse(readFileSync(folder + "/synthetic.json"));
  run.synthetic = true;
  run.rawHash = sha(child.stdout);
  run.configHash = sha(readFileSync(path + ".json"));
  for (const [ext, data] of [[".jsonl", child.stdout], [".stderr.log", child.stderr], [".result.json", JSON.stringify(run)]]) {
    writeFileSync(path + ext, data, { flag: "wx" });
  }
  const summary = { synthetic: true, records, bytes, limits, hash: sha(JSON.stringify(run)) };
  console.log(summary);
  writeFileSync(folder + "/volume.json", JSON.stringify(summary), { flag: "wx" });
}
