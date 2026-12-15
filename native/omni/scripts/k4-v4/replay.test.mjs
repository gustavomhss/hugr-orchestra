// Offline synthetic fixtures only. No executable in these receipts is invoked.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { replay } from "./replay.mjs";

const injected = 20_123_456;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
import { fixture } from "./fixture.mjs";

function verify(input, edit = () => {}, planned = input.run.samples) {
  const folder = mkdtempSync(join(tmpdir(), "omni-technical-replay-"));
  try {
    const { name, language, mode, phase } = input.run;
    const files = structuredClone(input);
    edit(files);
    const write = (suffix, data) => writeFileSync(join(folder, name + suffix), data);
    const raw = files.rows.map(r => JSON.stringify(r) + "\n").join("");
    const config = JSON.stringify(files.config);
    write(".jsonl", raw);
    write(".json", config);
    write(".stderr.log", files.stderr);
    write(".result.json", JSON.stringify({ rawHash: hash(raw), configHash: hash(config), ...files.run }));
    return replay(folder, language, mode, phase, planned);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("replay uses the planned N and checks the actual measured delay in every band", () => {
  const input = fixture("control", undefined, 2000);
  const r = verify(input);
  assert(r.pass && r.negative.pass && r.status === "pass");
  assert.deepEqual(r.run.result, input.run.result);
  assert.equal(r.metrics.length, 22);
  assert.equal(r.negative.injectedNs, injected);
  for (const [i, m] of r.metrics.entries()) {
    const delayed = r.negative.metrics[i];
    const affected = [0, 1, 10, 11].includes(i);
    assert.equal(m.ref, i < 2 ? 10_000_000 : 100_000);
    assert.equal(delayed.status, affected ? "excess" : "pass");
    assert.equal(m.bands.length, 3);
    for (const b of delayed.bands) {
      assert.equal(b.lo, m.point + (affected ? 20 * injected : 0));
      assert.equal(b.hi, b.lo);
    }
  }
});

test("a wide tail stays inconclusive even with a passing point verdict", () => {
  const r = verify(fixture("control", row => {
    if (row.arm === "probe" && row.pair >= 980) row.totalNs += 3_000_001;
  }));
  assert(r.run.pass && r.negative.pass && !r.pass);
  assert.equal(r.status, "inconclusive");
  assert.equal(r.metrics[1].status, "inconclusive");
  assert.equal(r.metrics[1].high, 20);
});

test("integral but undetected control, strict margin tie and excess are all blocking", () => {
  const failed = verify(fixture("control", row => {
    if (row.arm === "std") row.totalNs = 40_000_000;
  }));
  assert(failed.run.result.baselinePass && !failed.run.pass && !failed.negative.pass);
  assert.equal(failed.status, "inconclusive");
  const tie = verify(fixture("margin", row => {
    if (row.arm === "probe") row.totalNs += 3_000_000;
  }));
  assert(tie.run.result.pass && !tie.run.pass && tie.negative === null && !tie.pass);
  assert.equal(tie.status, "inconclusive");
  const excess = verify(fixture("official", row => {
    if (row.arm === "probe") row.pidNs[0] += 300_001;
  }));
  assert(!excess.run.pass && !excess.pass);
  assert.equal(excess.status, "excess");
});

test("incomplete data, broken parity, verdict tampering and impossible timing are invalid", () => {
  const input = fixture();
  assert.throws(() => verify(input, undefined, 2000));
  for (const edit of [
    f => { f.run.rawHash = hash("wrong"); },
    f => { f.run.configHash = hash("wrong"); },
    f => { f.run.result.negative.metrics[0].pass = true; },
    f => { f.run.pass = false; },
    f => { f.run.setup.pop(); },
    f => { f.run.setup = [0, 50000, 100000, 150000].map(ms => ({ ms, idle: [ms, ms] })); },
    f => { f.run.after.time = f.run.started; },
    f => { f.run.finished = "not a date"; },
    f => { f.run.after.time = new Date(17000).toISOString(); },
    f => { f.config.samples = 2000; },
    f => { f.config.commands[5].args = ["diff"]; },
    f => { f.config.expected[7].stdout = [66]; },
    f => { f.stderr = "worker error"; },
    f => { f.rows[61].matched = false; },
    f => { f.rows[0].arm = "std"; },
    f => { f.rows.splice(64, 2); },
    f => { f.rows.pop(); },
    f => { f.rows.at(-3).injectedNs = 19_999_999; },
  ]) assert.throws(() => verify(input, edit), /./, String(edit));
});
