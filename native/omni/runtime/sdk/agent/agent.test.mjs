import test from "node:test";
import assert from "node:assert/strict";
import { agent } from "./index.mjs";

const ref = { origin: "local", key: "042" };
test("c1_4j_agent_outcome · short output, no textual trigger, explicit UTF-8 budget", async () => {
  const observations = [];
  const tool = agent({ run: async () => ({ success: true, reason: "exit", exitCode: 0,
    stdout: "ok 🚀\n", stderr: "needs attention?" }) }, {
    bytesPerStream: 5, measure: entry => observations.push(entry),
  });
  const answer = await tool.run("program", []);
  assert.equal(answer.exitCode, 0);
  assert.deepEqual(answer.stdout, { text: "ok ", omittedBytes: 5 });
  assert.equal(answer.attention, undefined);
  assert.equal(observations.length, 1);
  assert.equal(observations[0].bytes, Buffer.byteLength(JSON.stringify(answer)));
});

test("042 · a lost reply is followed by observation only, waiting uses one subscription", async () => {
  let sends = 0;
  const calls = [];
  const tool = agent({});
  const session = { origin: ref.origin, run: async () => { sends++; throw new Error("lost reply"); } };
  const origin = { origin: ref.origin, async status(key, options) {
    calls.push({ key, options });
    return { read: "observed", gap: true, request: { ...ref, state: "finished", result: "success",
      execution: "81", cleanup: "pending", exit: { exitCode: 0 }, capture: null } };
  }};
  const lost = await tool.submit(session, ref, "migrate", []);
  assert.deepEqual(lost.ref, ref);
  assert.equal(lost.state, "unknown");
  assert.equal((await tool.resume(origin, lost.ref)).gap, true);
  const final = await tool.wait(origin, lost.ref, 1500);
  assert.equal(final.execution, "81");
  assert.equal(final.cleanup, "pending");
  assert.equal(final.stdout, undefined);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.until, "final");
  assert.equal(sends, 1);
  assert.throws(() => tool.resume(origin, { origin: "another", key: "042" }), /wrong origin/);
});

test("c1_4j_agent_outcome · a reference for another origin never reaches the host", () => {
  const tool = agent({});
  let calls = 0;
  const other = { origin: "another", run: () => calls++, pipe: () => calls++, cancel: () => calls++ };
  assert.throws(() => tool.submit(other, ref, "program"), /wrong origin/);
  assert.throws(() => tool.submitPipeline(other, ref, []), /wrong origin/);
  assert.throws(() => tool.cancel(other, ref), /wrong origin/);
  assert.equal(calls, 0);
});

test("c1_4j_agent_outcome · detail uses the observed stage and counts only the delivered payload", async () => {
  let measured;
  const tool = agent({}, { countTokens: text => JSON.parse(text).ref.key === "042" ? 9 : 0,
    measure: event => { measured = event; } });
  const origin = {
    origin: ref.origin,
    status: async () => ({ read: "observed", request: { ...ref, state: "finished", target: "local",
      execution: "81", capture: { stages: [{ execution: "81-1", launch: "started" }] } } }),
    output: (source, options) => ({ source, options }),
  };
  const observation = await tool.resume(origin, ref);
  assert.equal(measured.tokens, 9);
  const after = Uint8Array.of(5);
  assert.deepEqual(tool.output(origin, observation, "stderr", { stage: 1, after }), {
    source: { target: "local", execution: "81-1", stream: "stderr" }, options: { after },
  });
  assert.throws(() => tool.output(origin, observation, "stderr", { stage: 2 }), /missing observed/);
});
