import assert from "node:assert/strict";
import test from "node:test";
import { settled } from "./k4-isolation.mjs";

function samples(...idlePerCpu) {
  let ms = 0;
  let idle = 0;
  const log = [{ ms, idle: [idle, idle, idle] }];
  for (const delta of idlePerCpu) {
    ms += 5000;
    idle += delta;
    log.push({ ms, idle: [idle, idle, idle] });
  }
  return log;
}

test("busy startup resets the streak and the first settled window ends setup", () => {
  assert(!settled(samples(4900, 4900, 3200, 4900, 4900)));
  assert(settled(samples(4900, 4900, 3200, 4900, 4900, 4900)));
  assert.throws(() => settled(samples(4900, 4900, 4900, 4900)), /continued sampling/);
  assert(!settled(samples(0, 0, 0)));
});

test("invalid, expired or incomplete CPU observations cannot admit a host", () => {
  assert.throws(() => settled(samples(4900, -1)), /invalid CPU/);
  assert.throws(() => settled(samples(6000)), /invalid CPU/);
  assert.throws(() => settled(samples(...Array(61).fill(0))), /expired/);
  const log = samples(4900, 4900, 4900);
  log[2].idle.pop();
  assert.throws(() => settled(log), /CPU count/);
  assert(!settled(samples(5000, 5000)));
});

test("reject numbers encoded as text in the setup record", () => {
  const log = samples(4900, 4900, 4900);
  log[1].ms = "5000";
  assert.throws(() => settled(log), /invalid CPU record/);
  log[1].ms = 5000;
  log[2].idle[1] = "9800";
  assert.throws(() => settled(log), /invalid CPU idle delta/);
});
