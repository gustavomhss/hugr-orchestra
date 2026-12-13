import assert from "node:assert/strict";
import test from "node:test";
import { verify } from "./host.mjs";

const win = { platform: "win32", arch: "x64", native: "9", kernel: "10.0.20348", count: 16, available: 16,
  models: ["AMD EPYC 7763"], git: "e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0" };
const mac = { platform: "darwin", translated: false };
test("reject a small, constrained, emulated or different Windows environment", () => {
  verify("windows", win);
  for (const change of [{ count: 4 }, { available: 4 }, { native: "Arm64" }, { kernel: "10.0.26100" },
    { models: [] }, { models: ["AMD", "Intel"] }, { git: "wrong" }]) {
    assert.throws(() => verify("windows", { ...win, ...change }));
  }
});
test("a new image on an existing CPU is insufficient", () => {
  const intel = { ...mac, arch: "x64", models: ["Intel(R) Core(TM) i5-8500B CPU @ 3.00GHz"] };
  const apple = { ...mac, arch: "arm64", models: ["Apple M2 (Virtual)"] };
  verify("intel", intel);
  verify("apple", apple);
  assert.throws(() => verify("apple", { ...apple, models: ["Apple M1 (Virtual)"] }));
  assert.throws(() => verify("intel", { ...intel, models: ["Intel Core i7-8700B CPU @ 3.10GHz"] }));
  assert.throws(() => verify("intel", { ...intel, translated: true }));
  assert.throws(() => verify("intel", { ...intel, models: ["Intel Virtual CPU"] }));
  assert.throws(() => verify("apple", intel));
});
