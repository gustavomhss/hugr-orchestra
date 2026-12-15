import assert from "node:assert/strict";
import test from "node:test";
import { verifyMac } from "./mac-inventory.mjs";

const intel = { platform: "darwin", arch: "x64", machine: "x86_64", translated: "", hardwareArm: "",
  brand: "Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz", models: ["Intel Core i7-9750H"] };
const apple = { platform: "darwin", arch: "arm64", machine: "arm64", translated: "0", hardwareArm: "1",
  brand: "Apple M2 Pro", models: ["Apple M2 Pro (Virtual)"] };
const named = (host, brand) => ({ ...host, brand, models: [brand] });

test("accept native Intel without ARM sysctls and native Apple Silicon", () => {
  assert.equal(verifyMac("x64", intel), "inteli79750h");
  assert.equal(verifyMac("x64", named(intel, "Intel(R) Xeon(R) W-2140B CPU @ 3.20GHz")), "intelxeonw2140b");
  assert.equal(verifyMac("arm64", named(apple, "Apple M1 Max")), "applem1max");
  assert.equal(verifyMac("arm64", apple), "applem2pro");
});

test("reject prior models, aliases and unidentified hardware", () => {
  for (const model of ["Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz", "Intel i7 8700 B", "Intel virtual CPU",
    "intel core i7_8700b (virtual)", "unknown", ""]) {
    assert.throws(() => verifyMac("x64", named(intel, model)));
  }
  for (const model of ["Apple M1 (Virtual)", "apple M 1", "Apple Silicon", "M2", "unknown"]) {
    assert.throws(() => verifyMac("arm64", named(apple, model)));
  }
});

test("reject translation, wrong architecture, missing or inconsistent signals", () => {
  for (const change of [{ translated: "1" }, { translated: "?" }, { hardwareArm: "1" }, { machine: "arm64" },
    { arch: "arm64" }, { platform: "linux" }, { models: [] }, { models: [...intel.models, "Intel Core i5-8500B"] }]) {
    assert.throws(() => verifyMac("x64", { ...intel, ...change }));
  }
  assert.throws(() => verifyMac("arm64", { ...apple, hardwareArm: "" }));
  assert.throws(() => verifyMac("x64", apple));
  assert.throws(() => verifyMac("arm64", intel));
  assert.throws(() => verifyMac("other", intel));
});
