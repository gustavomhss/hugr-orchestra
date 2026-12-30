// The producer owns the isolation step. Consumers link an ordinary static archive.
// Select only members reachable from the public C entry, then give their definitions
// local binding so that a second toolchain cannot resolve Fabric's Rust internals.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export function packageArchive(raw, destination, scratch, out) {
  const entry = "hugr_fabric_get_api_v1";
  const combined = join(scratch, "selected.o");
  const isolated = join(scratch, "fabric_v1.o");
  const run = (tool, args) => execFileSync(tool, args, {
    encoding: "utf8", maxBuffer: 32 << 20, timeout: 120_000, stdio: ["ignore", "pipe", "inherit"],
  });
  // Resolve COMDAT groups before making their leaders local. Retain relocations
  // and the consumer linker's ability to garbage collect unreferenced sections.
  run("ld", ["-r", "--force-group-allocation", "-u", entry, "-Map", join(out, "provider.map"),
    "-o", combined, raw]);
  run("objcopy", ["--keep-global-symbol=" + entry, combined, isolated]);
  run("ar", ["rcs", destination, isolated]);
  const exported = run("nm", ["--defined-only", "--extern-only", isolated]).trim().split("\n");
  assert.equal(exported.length, 1);
  assert.ok(exported[0].endsWith(" T " + entry), exported[0]);
  const imported = run("nm", ["--undefined-only", isolated]);
  assert.doesNotMatch(imported, /\s(?:_R|_ZN|__rust_|rust_eh_personality)/, "unresolved Rust runtime import");
  writeFileSync(join(out, "provider.symbols.txt"), exported.join("\n") + "\n" + imported);
}
