"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseArgs, parseIdentity, healthy } = require("../main.cjs");
const { resolveStateDir, resolveConfigHome } = require("../paths.cjs");

test("an individual signal requires a birth identity and force cannot modify installation", () => {
  assert.deepEqual(parseIdentity("42:boot-id:321"), { pid: 42, birth: "boot-id:321" });
  for (const value of [undefined, "42", "0:birth", "2147483648:birth", "42:birth\nextra"]) assert.throws(() => parseIdentity(value), { code: "INVALID_ARGUMENT" });
  assert.throws(() => parseArgs(["install", "--force"]), { code: "INVALID_ARGUMENT" });
  assert.throws(() => parseArgs(["ps", "--state-dir"]), { code: "INVALID_ARGUMENT" });
  assert.throws(() => parseArgs(["daemon", "--json"]), { code: "INVALID_ARGUMENT" });
  assert.equal(parseArgs(["--json", "signal", "42:boot:1", "--force"]).identity, "42:boot:1");
});

test("state paths honor explicit and XDG locations and reject relative or injected values", () => {
  assert.equal(resolveStateDir({ platform: "linux", env: {}, home: "/home/developer" }), "/home/developer/.local/state/hugr-fabric");
  assert.equal(resolveStateDir({ platform: "linux", env: { XDG_STATE_HOME: "/state" }, home: "/home/developer" }), "/state/hugr-fabric");
  assert.equal(resolveStateDir({ platform: "darwin", env: {}, home: "/Users/developer" }), "/Users/developer/Library/Application Support/hugr-fabric");
  assert.equal(resolveStateDir({ env: {}, override: "/private/fabric" }), "/private/fabric");
  assert.equal(resolveConfigHome({ XDG_CONFIG_HOME: "/configuration" }, "/home/developer"), "/configuration");
  for (const override of ["relative", "/tmp/injected\npath", ""]) assert.throws(() => resolveStateDir({ override }), { code: "INVALID_PATH" });
  assert.throws(() => resolveStateDir({ platform: "win32", env: {}, home: "/home/developer" }), { code: "UNSUPPORTED_PLATFORM" });
});

test("health requires a complete fresh sample; an empty or stale report is not healthy", () => {
  assert.equal(healthy({ sample: { complete: true, ageMs: 10 } }), true);
  for (const value of [null, {}, { sample: { complete: false, ageMs: 0 } }, { sample: { complete: true, ageMs: 6000 } }, { sample: { complete: true, ageMs: -1 } }]) assert.equal(healthy(value), false);
});
