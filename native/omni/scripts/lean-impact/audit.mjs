// Re-read all five archived control runs. Never synthesize or pool a missing flow.
import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { replayLean, targets } from "./verify.mjs";

const root = process.argv[2];
const summary = { source: process.env.HUGR_PROOF_HEAD, run: process.env.GITHUB_RUN_ID,
  controls: [], failed: [], errors: [], pass: false };
const seen = new Set();
const names = readdirSync(root).sort();
for (const target of targets) {
  try {
    const r = replayLean(join(root, "k4-lean-" + target), summary.source, false);
    assert.equal(r.target, target);
    assert.equal(r.run, summary.run);
    assert.equal(r.workflowSHA, process.env.GITHUB_SHA);
    assert.equal(r.phase, "control");
    assert(!seen.has(r.rawHash));
    seen.add(r.rawHash);
    for (const [flow, result] of Object.entries(r.result.results)) {
      const entry = { target, flow, cpu: r.cpu, rawHash: r.rawHash, ...result };
      summary.controls.push(entry);
      if (!entry.pass) summary.failed.push(target + "/" + flow);
    }
  } catch (error) {
    summary.errors.push({ target, error: error.message });
  }
}
summary.pass = summary.controls.length === 15 && !summary.errors.length && !summary.failed.length && names.length === 5;
writeFileSync("lean-audit.json", JSON.stringify(summary, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ controls: summary.controls.length, failed: summary.failed, errors: summary.errors }));
if (!summary.pass) process.exitCode = 1;
