// The consumer sees only the installed C headers and shared library.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "Fabric native "));
const windows = process.platform === "win32";
const library = windows ? "fabric_runtime_abi.dll" : process.platform === "darwin" ? "libfabric_runtime_abi.dylib" : "libfabric_runtime_abi.so";
const consumer = join(dir, windows ? "consumer.exe" : "consumer");
const include = join(dir, "include");
const run = (file, args) => execFileSync(file, args, { cwd: dir, stdio: "inherit", timeout: 30_000 });
try {
  run(process.execPath, [resolve("runtime/abi/catalog/generate.mjs"), "--write", include]);
  copyFileSync(resolve(process.env.CARGO_TARGET_DIR ?? "target", "debug", library), join(dir, library));
  copyFileSync(new URL("client.c", import.meta.url), join(dir, "client.c"));
  const args = ["-std=c11", "-Wall", "-Wextra", "-Werror", "-I", include, "client.c", "-o", consumer];
  if (windows) {
    const importLibrary = library + ".lib";
    copyFileSync(resolve(process.env.CARGO_TARGET_DIR ?? "target", "debug", importLibrary), join(dir, importLibrary));
    run("clang", [...args, importLibrary]);
  } else {
    run("cc", [...args, "-L", dir, "-lfabric_runtime_abi", "-Xlinker", "-rpath", "-Xlinker", dir]);
  }
  run(consumer, []);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
