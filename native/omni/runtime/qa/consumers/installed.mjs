// The consumer sees only the installed C headers and shared library.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "Fabric native "));
const library = process.platform === "darwin" ? "libfabric_runtime_abi.dylib" : "libfabric_runtime_abi.so";
const consumer = join(dir, "consumer");
const include = join(dir, "include");
const run = (file, args) => execFileSync(file, args, { cwd: dir, stdio: "inherit", timeout: 30_000 });
try {
  run(process.execPath, [resolve("runtime/abi/catalog/generate.mjs"), "--write", include]);
  copyFileSync(resolve(process.env.CARGO_TARGET_DIR ?? "target", "debug", library), join(dir, library));
  copyFileSync(new URL("client.c", import.meta.url), join(dir, "client.c"));
  run("cc", ["-std=c11", "-Wall", "-Wextra", "-Werror", "-I", include, "client.c",
    "-L", dir, "-lfabric_runtime_abi", "-Xlinker", "-rpath", "-Xlinker", dir, "-o", consumer]);
  run(consumer, []);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
