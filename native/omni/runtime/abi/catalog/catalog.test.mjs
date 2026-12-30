import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { expand, parseCatalogFile, readCatalog } from "./catalog.mjs";
import { generate } from "./generate.mjs";
import { render } from "./render.mjs";

// Transcribed from the TAB inventory, never written by generate.mjs.
const expected = readFileSync(new URL("slots.txt", import.meta.url), "utf8").trim().split(/\r?\n/);

function compareSignatures(source) {
  const lines = render(source)["reference.md"].split("\n")
    .map(line => line.trim()).filter(line => /^\d+ Status /.test(line));
  assert.equal(lines.length, 44);
  for (const [index, signature] of expected.entries()) {
    assert.equal(lines[index], signature, "signature " + (index + 1));
  }
}

function compareJ1(source) {
  const { slots, types, domains, layouts, numbers } = expand(source);
  assert.deepEqual(slots[8].outcome, { mode: "RUN.MANAGED", clear: "RUN", set: "REQUEST" });
  assert.deepEqual([9,3,4,5,6,8].map(n => slots[n - 1].lifetime),
    ["submit","observe","drain","cancel_local",{ borrow: "result" },"return"]);
  assert.deepEqual(types.batch["take.items"], { capacity: "capacity", written: "count" });
  assert.deepEqual(layouts.RunRequest, [
    ["struct_size","uint32_t"], ["flags","uint32_t"], ["command",{ const:"CommandSpec" }],
    ["input",{ const:"Bytes" }], ["max_output_bytes","uint64_t"], ["managed",{ const:"ManagedRun" }],
  ]);
  assert.deepEqual(layouts.ResultView, [
    ["struct_size","uint32_t"], ["kind","uint32_t"], ["resource_kind","uint32_t"],
    ["value",{ const:"void" }], ["error",{ const:"ErrorView" }],
  ]);
  assert.deepEqual(layouts.Completion, [
    ["correlation","uint64_t"], ["operation","Operation"], ["result","Result"],
    ["kind","uint32_t"], ["code","uint32_t"],
  ]);
  assert.deepEqual(layouts.RunOutcome, [
    ["struct_size","uint32_t"], ["format","uint32_t"], ["exit",{ const:"ExitView" }],
    ["stdout_data","Bytes"], ["stderr_data","Bytes"],
  ]);
  assert.deepEqual(Object.fromEntries(Object.entries(types.presence)
    .filter(([key]) => key.startsWith("RunRequest.") || key.startsWith("CommandSpec."))), {
    "RunRequest.managed":"RUN.MANAGED", "RunRequest.max_output_bytes":"RUN.HAS_MAX_OUTPUT",
    "CommandSpec.timeout_ns":"COMMAND.HAS_TIMEOUT", "CommandSpec.grace_ns":"COMMAND.HAS_GRACE",
    "CommandSpec.max_rss_bytes":"COMMAND.HAS_MAX_RSS",
  });
  assert.deepEqual(domains.RUN, { HAS_MAX_OUTPUT: 1, MANAGED: 2 });
  assert.equal(types.pointers["RunRequest.input"], "optional");
  assert.equal(types.pointers["RunRequest.command"], "required");
  assert.equal(types.counts["CommandSpec.args"], "arg_count");
  assert.equal(types.counts["Bytes.data"], "len");
  assert.equal(types.domains["ErrorView.code"], "ERROR");
  assert.equal(types.domains["Completion.code"], "ERROR");
  assert.equal(domains.ERROR.OUTPUT_LIMIT, 6);
  assert.equal(domains.EXIT_REASON.TIMEOUT, 4);
  assert.equal(domains.NATIVE_KIND.EXIT_CODE, 1);
  assert.deepEqual(numbers.KIND.RUN, { id:1, value:"RunOutcome", resource:"NONE" });
  assert.deepEqual(numbers.KIND.REQUEST, { id:15, value:"RequestState", resource:"NONE" });
  assert.deepEqual(numbers.KIND.CURSOR, { id:22, value:null, resource:"CURSOR" });
  assert.deepEqual(numbers.KIND.END, { id:3, value:null, resource:"NONE" });
}

test("c1_4a_catalog_shape: 93 declarations expand to 217 parameters in 44 slots", () => {
  const source = readCatalog();
  const { slots, negotiation } = expand(source);
  const { first, last } = source.api.submit;
  const declared = source.api.slots.reduce((n, [, , entry]) => n + (entry.submit ?? entry.direct).length, 0);
  assert.equal(declared + first.length + last.length, 93);
  assert.equal(slots.filter(slot => slot.lifetime === "submit").length, 32);
  assert.equal(slots.reduce((n, slot) => n + slot.params.length, 0), 217);
  assert.equal(expected.length, 44);
  assert.ok(!slots.some(slot => slot.name === negotiation.symbol));
  compareSignatures(source);
  compareJ1(source);
});

test("all six journeys preserve their fixed strides, typed selectors and extended prefixes", () => {
  const source = readCatalog();
  const { layouts, types, numbers } = expand(source);
  const records = [...Object.values(types.fixed), ...Object.values(types.prefix)];
  assert.equal(records.length, 106);
  assert.equal(records.flat().length, 516);
  assert.equal(records.filter(fields => fields[0][0] === "struct_size").length, 80);
  assert.equal(Object.keys(types.counts).length, 27);
  assert.equal(records.flat().filter(([, type]) => type.const?.const).length, 3);
  assert.deepEqual(layouts.QueueEntryExt[0], ["base","QueueEntry"]);
  assert.deepEqual(layouts.OutputItemJ6[0], ["base","OutputItem"]);
  assert.deepEqual(layouts.MissionId, layouts.SessionId);
  assert.deepEqual(numbers.SUBJECT.REQUEST, { id:5, value:"RequestKey" });
  assert.deepEqual(numbers.ROW.REQUEST, { id:3, value:"RequestState" });
  const files = render(source);
  assert.ok(Object.values(files).some(file => file.includes("const hugr_fabric_service_definition* const* definitions;")));
  assert.ok(Object.values(files).some(file => file.includes("pub definitions: *const *const ServiceDefinition,")));
});

test("negotiation is fixed, typed and separate from the mandatory table", () => {
  const source = readCatalog();
  const { negotiation, domains } = expand(source);
  assert.deepEqual(negotiation, {
    symbol:"hugr_fabric_get_api_v1",
    params:[["major","uint32_t"], ["info",{ mut:"ApiInfoV1" }]],
    fixed:[
      ["struct_size","uint32_t"], ["abi_major","uint32_t"], ["abi_minor","uint32_t"],
      ["table_size","uint32_t"], ["capabilities","uint64_t"], ["table",{ const:"void" }],
    ],
  });
  assert.equal(domains.STATUS.INCOMPATIBLE_ABI, 2);
  const files = render(source);
  const c = files["catalog.h"];
  assert.equal(c.match(/\(\*\w+\)\(/g).length, 44);
  assert.ok(c.includes("hugr_fabric_status hugr_fabric_get_api_v1(uint32_t major, hugr_fabric_api_info_v1* info);"));
  assert.ok(c.includes("hugr_fabric_status (*run_start)(hugr_fabric_context context, uint64_t correlation, const hugr_fabric_run_request* request, hugr_fabric_operation* operation, hugr_fabric_result* error);"));
  const rs = files["catalog.rs"];
  assert.equal(rs.match(/Option<unsafe extern "C" fn\(/g).length, 44);
  assert.ok(rs.includes("pub fn hugr_fabric_get_api_v1(major: u32, info: *mut ApiInfoV1) -> Status;"));
  assert.ok(rs.includes('pub run_start: Option<unsafe extern "C" fn(context: Context, correlation: u64, request: *const RunRequest, operation: *mut Operation, error: *mut Result) -> Status>'));
  assert.ok(rs.includes('fn(r#ref: Ref) -> Status'));
});

test("equal counts cannot mask signature or obligation drift", () => {
  const source = readCatalog();
  source.api.submit.first.reverse();
  assert.throws(() => compareSignatures(source), /signature 9/);
  const changed = readCatalog();
  changed.api.slots[8][2].submit[0][1] = { mut:"RunRequest" };
  assert.throws(() => compareSignatures(changed), /signature 9/);

  for (const change of [
    s => { s.types.counts["CommandSpec.args"] = "change_count"; },
    s => { s.types.pointers["RunRequest.input"] = "required"; },
    s => { s.types.prefix.ResultView.reverse(); },
    s => { s.types.batch["take.items"].capacity = "byte_budget"; },
    s => { s.api.slots[8][2].outcome = { one_of:["RUN","REQUEST"] }; },
    s => { s.numbers.KIND.CURSOR.resource = "NONE"; },
    s => { s.api.slots[5][2].lifetime = "observe"; },
  ]) {
    const input = readCatalog();
    change(input);
    assert.throws(() => compareJ1(input));
  }
});

test("invalid catalog input fails before generating declarations", () => {
  assert.throws(() => parseCatalogFile('{"a":{"run":1,"r\\u0075n":2}}', "example"), /duplicate key run/);
  for (const [change, rule] of [
    [s => { s.api.slots.splice(7, 1); }, /expected 44/],
    [s => { s.api.slots[4][0] = 4; }, /invalid position/],
    [s => { s.api.slots[3][1] = "wait"; }, /duplicate wait/],
    [s => { s.api.slots[8][2].optional = true; }, /unknown optional/],
    [s => { s.api.slots[8][2].submit[0][1].const = "Typo"; }, /unknown pointer type/],
    [s => { s.api.negotiation.symbol = "wrong"; }, /wrong symbol/],
    [s => { s.types.fixed.Bytes[0][1] = "Bytes"; }, /recursive value/],
    [s => { s.types.domains["ResultView.kind"] = "BAD"; }, /invalid domain/],
    [s => { s.numbers.flags.RUN.MANAGED = 3; }, /expected one bit/],
    [s => { delete s.numbers.KIND.CURSOR.value; }, /missing value/],
    [s => { s.numbers.KIND.CURSOR.id = 3; }, /duplicate 3/],
    [s => { s.api.slots[43][2].outcome.one_of = ["TYPO"]; }, /unknown KIND/],
  ]) {
    const source = readCatalog();
    change(source);
    assert.throws(() => render(source), rule);
  }
});

test("Linux CI accepts the generated C and Rust declarations without linking", {
  skip: process.platform !== "linux" || process.env.CI !== "true",
}, t => {
  const root = mkdtempSync(join(tmpdir(), "fabric-abi-check-"));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  const out = join(root, "generated");
  generate("--write", out);
  execFileSync("cc", ["-std=c11", "-fsyntax-only", "-x", "c", join(out, "catalog.h")]);
  // Keep the repository working directory so rustup honors the pinned toolchain.
  const probe = join(out, "probe.rs");
  writeFileSync(probe, "pub mod catalog;\npub mod constants;\n");
  execFileSync("rustc", ["--edition=2024", "--crate-type=lib", "--emit=metadata", "--out-dir", root, probe]);
});

test("outputs are deterministic and checking an existing directory never repairs it", t => {
  const source = readCatalog();
  const original = render(source);
  source.api.slots.reverse();
  assert.deepEqual(render(source), original);
  const root = mkdtempSync(join(tmpdir(), "fabric-catalog-"));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  const path = join(root, "generated");
  generate("--write", path);
  generate("--check", path);
  assert.throws(() => generate("--write", path), /EEXIST/);
  const extra = join(path, "old.rs");
  writeFileSync(extra, "");
  assert.throws(() => generate("--check", path), /unexpected file old.rs/);
  rmSync(extra);
  const header = join(path, "catalog.h");
  writeFileSync(header, "tampered");
  assert.throws(() => generate("--check", path), /stale output catalog.h/);
  assert.equal(readFileSync(header, "utf8"), "tampered");
  rmSync(header);
  assert.throws(() => generate("--check", path), /ENOENT/);
});
