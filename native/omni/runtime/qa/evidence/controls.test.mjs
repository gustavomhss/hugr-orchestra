// Known synthetic verdicts for the evaluator. They do not qualify a hardware fault.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { observe, identity, cuts } from "./observer.mjs";
import { judge } from "./judge.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const plan = {
  run: "controls", attempt: "1", artifact: "fixture", target: "simulation", installation: "A",
  request: "C4", slots: 2, scope: "local", sources: ["controller", "client", "effect", "observer"],
  fault: "synthetic", cut: "D05",
};

function scenario(t, changes = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fabric-evidence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const spec = { ...plan, ...changes.plan };
  const sink = observe(join(dir, "observations.jsonl"), spec, privateKey);
  function fact(source, sequence, kind, fields = {}) {
    return { source, sequence, instance: "A", attempt: spec.attempt, request: spec.request, kind, ...fields };
  }
  const submit = fact("client", 1, "submit");
  const invocation = fact("effect", 1, "invocation", { invocation: "A", parents: [identity(submit)] });
  const cut = fact("controller", 1, "fault", {
    fault: spec.fault, window: cuts[spec.cut], confirmed: true, recordingSuspended: true, parents: [identity(invocation)], ...changes.cut,
  });
  const recovered = fact("client", 2, "recovered", {
    complete: true, retained: true, authorized: true, atomic: true, state: "present",
    parents: [identity(cut)], ...changes.returned,
  });
  const held = fact("observer", 1, "held", {
    scope: "local", simultaneous: true, requests: changes.held ?? ["C4", "P8"],
  });
  const events = [submit, invocation, cut, recovered, held];
  if (changes.cycle) submit.parents = [identity(recovered)];
  if (changes.duplicate) events.push({ ...invocation, invocation: "B", instance: "B" });
  if (changes.reverse) events.reverse();
  const positions = events.map(e => sink.record(e));
  assert.equal(sink.record(invocation), positions[events.indexOf(invocation)]);
  if (changes.conflict) assert.throws(() => sink.record({ ...invocation, invocation: "C" }), /conflicting/);
  const ranges = spec.sources.map(source => ({ source, instance: "A", last: source === "client" ? 2 : 1 }));
  if (changes.duplicate) ranges.push({ source: "effect", instance: "B", last: 1 });
  if (changes.gap) ranges[0].last++;
  const evidence = sink.seal({
    ranges, installation: "A", artifact: "fixture", complete: true, timeout: false, ...changes.coverage,
  });
  if (changes.tamper) evidence.bundle.coverage.complete = false;
  return judge(spec, evidence, publicKey);
}

test("c1_4c_judge_controls · complete commit without reply, reordered facts, same invocation retransmitted", t => {
  assert.equal(scenario(t).verdict, "proven");
  assert.deepEqual(scenario(t, { reverse: true }), scenario(t));
});
test("c1_4c_judge_controls · recovered absence after witnessed C4", t => {
  assert.equal(scenario(t, { returned: { state: "absent" } }).reason, "lost commitment");
  assert.equal(scenario(t, { returned: { state: "not-started" } }).reason, "effect contradicted");
});
test("c1_4c_judge_controls · new invocation is a duplicate effect", t => {
  assert.equal(scenario(t, { duplicate: true }).reason, "duplicate execution");
});
test("c1_4c_judge_controls · simultaneous excess admission", t => {
  assert.equal(scenario(t, { held: ["C4", "P8", "P9"] }).reason, "excess credit");
});
test("c1_4c_judge_controls · missing proof cannot pass", t => {
  for (const changes of [
    { returned: { complete: false } }, { returned: { authorized: false } }, { returned: { state: "unavailable" } },
    { cycle: true }, { cut: { request: "foreign" } }, { cut: { recordingSuspended: false } },
    { cut: { confirmed: false } }, { cut: { parents: [] } }, { coverage: { timeout: true } },
    { coverage: { installation: "B" } }, { gap: true }, { conflict: true }, { tamper: true },
  ]) assert.equal(scenario(t, changes).verdict, "unproven");
});

// Independently describe which witnesses precede each fault in the synthetic lab.
const windows = {
  D01: ["prepared"], D02: ["activating"], D03: ["committing"], D04: ["commit"],
  D05: ["invocation"], D06: ["result"], D07: ["commit", "wal-created", "checkpoint", "wal-reuse"],
  D08: ["first-recovery", "retired", "replacement", "commit"],
};
for (const [cut, witnesses] of Object.entries(windows)) {
  test("c1_4c_judge_controls · " + cut + " requires every independent witness", t => {
    const dir = mkdtempSync(join(tmpdir(), "fabric-cut-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const spec = { ...plan, cut };
    function replay(omit) {
      const sink = observe(join(dir, String(omit)), spec, privateKey);
      const counts = new Map();
      function add(source, kind, fields = {}) {
        const sequence = (counts.get(source) ?? 0) + 1;
        counts.set(source, sequence);
        const event = { source, kind, sequence, instance: "A", attempt: spec.attempt, request: spec.request, ...fields };
        sink.record(event);
        return identity(event);
      }
      const submit = add("client", "submit");
      add("effect", "observing");
      const parents = [];
      for (const kind of witnesses) {
        const source = { commit: "client", result: "client", invocation: "effect", retired: "observer" }[kind] ?? "controller";
        const id = add(source, kind, { parents: [submit], invocation: "I", execution: "E", outcome: "OK" });
        if (omit !== kind) parents.push(id);
      }
      const fault = add("controller", "fault", { fault: spec.fault, window: cuts[cut], confirmed: true,
        recordingSuspended: true, parents });
      const recovered = add("client", "recovered", { parents: [fault], authorized: true, complete: true, retained: true,
        state: "present", atomic: true, binding: spec.installation, reference: "active", execution: "E", outcome: "OK" });
      add("observer", "held", { scope: spec.scope, requests: ["C4", "P8"], simultaneous: true, parents: [recovered] });
      const ranges = [...counts].map(([source, last]) => ({ source, last, instance: "A" }));
      return judge(spec, sink.seal({ ranges, installation: spec.installation, artifact: spec.artifact,
        complete: true, timeout: false }), publicKey);
    }
    assert.equal(replay().verdict, "proven");
    for (const witness of witnesses) assert.equal(replay(witness).verdict, "unproven", witness);
  });
}

test("D05 process receipt requires a different installation and two distinct windows", async () => {
  const { assessCut, assessProcess } = await import("./process-cut.mjs");
  const facts = { cut: "D05", attempt: "a", control: false, request: "C4", installation: "i1",
    owner: 1, obligation: 1, sameInstallation: true, sameObligation: true, attemptsBefore: 0, attemptsAfter: 0,
    effectPid: 99, recordingSuspended: true, effects: 1, effectsAfter: 1, state: "present", startKnown: false,
    live: false, denied: true, faultConfirmed: true };
  const control = { ...facts, control: true, installation: "i2", attemptsBefore: 1,
    attemptsAfter: 1, recordingSuspended: false, startKnown: true };
  assert.equal(assessCut(facts, control, "a").verdict, "proven");
  for (const bad of [{ faultConfirmed: false }, { attemptsBefore: 1 }, { installation: "i2" },
    { attempt: "b" }, { startKnown: true }, { live: undefined }, { recordingSuspended: false }]) {
    assert.equal(assessCut({ ...facts, ...bad }, control, "a").verdict, "unproven");
  }
  for (const bad of [{ effectsAfter: 2 }, { state: "absent" }, { live: true }, { denied: false }]) {
    assert.equal(assessCut({ ...facts, ...bad }, control, "a").verdict, "failed");
  }

  const sample = (phase, values) => ({ attempt: "a", installation: phase, phase, cut: phase.slice(0, 3),
    sameInstallation: true, faultConfirmed: true, effects: 0, ...values });
  const commit = { request: "C4", admissionsBefore: 1, debitsBefore: 2, dispatched: false };
  const end = { request: "C4", owner: 1, obligation: 2, live: false, denied: true,
    sameObligation: true, effects: 1, effectsAfter: 1 };
  const wal = { request: "C4", sameObligation: true, walCreated: true };
  const observations = Object.fromEntries([
    ...["D01", "D02-before", "D02-after"].map(phase => sample(phase, { reference: "active" })),
    sample("D03", { ...commit, state: "absent", debitsAfter: 0 }),
    sample("D04", { ...commit, state: "present", debitsAfter: 2 }),
    sample("D06", { ...end, exitCode: 7, interruptions: 1 }),
    sample("D07-checkpoint", { ...wal, checkpointBlocked: true, reused: false }),
    sample("D07-reuse", { ...wal, checkpointBlocked: false, reused: true }),
    sample("D08", { ...end, exitCode: null, interruptions: 2 }),
  ].map(v => [v.phase, v]));
  const evaluate = rows => assessProcess({ attempt: "a", facts, control, observations: rows }).verdict;
  assert.equal(evaluate(observations), "proven");
  for (const name of Object.keys(observations)) {
    const altered = delta => evaluate({ ...observations, [name]: { ...observations[name], ...delta } });
    assert.equal(evaluate({ ...observations, [name]: undefined }), "unproven");
    assert.equal(altered({ installation: "i1" }), "unproven");
    assert.equal(altered({ effects: 2 }), "failed");
  }
  for (const [name, change] of [["D03", { debitsAfter: 1 }], ["D04", { dispatched: true }],
    ["D06", { exitCode: 0 }], ["D07-reuse", { reused: false }], ["D08", { interruptions: 1 }]]) {
    assert.equal(evaluate({ ...observations, [name]: { ...observations[name], ...change } }), "failed");
  }
});
