// The consumer sees only the installed C headers and shared library.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "Fabric native "));
const windows = process.platform === "win32";
const profile = resolve(process.env.FABRIC_QA_PROFILE ?? join(process.env.CARGO_TARGET_DIR ?? "target", "debug"));
const library = windows ? "fabric_runtime_abi.dll" : process.platform === "darwin" ? "libfabric_runtime_abi.dylib" : "libfabric_runtime_abi.so";
const consumer = join(dir, windows ? "consumer.exe" : "consumer");
const include = join(dir, "include");
const env = { ...process.env };
delete env.HUGR_FABRIC_SUPERVISOR;
const run = (file, args) => execFileSync(file, args, { cwd: dir, env, stdio: "inherit", timeout: 30_000 });
try {
  run(process.execPath, [resolve("runtime/abi/catalog/generate.mjs"), "--write", include]);
  copyFileSync(join(profile, library), join(dir, library));
  copyFileSync(new URL("client.c", import.meta.url), join(dir, "client.c"));
  const args = ["-std=c11", "-Wall", "-Wextra", "-Werror", "-I", include, "client.c", "-o", consumer];
  if (windows) {
    const importLibrary = library + ".lib";
    copyFileSync(join(profile, importLibrary), join(dir, importLibrary));
    run("clang", [...args, importLibrary]);
  } else {
    run("cc", [...args, "-L", dir, "-lfabric_runtime_abi", "-Xlinker", "-rpath", "-Xlinker", dir]);
  }
  const exe = name => windows ? name + ".exe" : name;
  for (const tool of ["hugr-fabric-supervisor", "omni-fixture"]) {
    copyFileSync(join(profile, exe(tool)), join(dir, exe(tool)));
  }
  run(consumer, [join(dir, exe("omni-fixture"))]);
  console.log("c1_4d_run_release passed with concurrent runs, cancellation, binary and partial results");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
