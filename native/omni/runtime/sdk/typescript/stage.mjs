// Stage only a native candidate for the platform that built it. The
// destination must not exist. This script never invokes a package registry.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function stage(profile, destination) {
  const windows = process.platform === "win32";
  const supervisor = "hugr-fabric-supervisor" + (windows ? ".exe" : "");
  const addon = windows ? "fabric_runtime_typescript.dll" :
    "libfabric_runtime_typescript." + (process.platform === "darwin" ? "dylib" : "so");
  mkdirSync(destination);
  for (const file of ["index.js", "link.js", "managed.js", "index.d.ts", "package.json", "README.md"]) {
    copyFileSync(new URL(file, import.meta.url), join(destination, file));
  }
  for (const [name, installed] of [[addon, "fabric.node"], [supervisor, supervisor]]) {
    const path = join(destination, installed);
    copyFileSync(join(profile, name), path);
    const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
    console.log(JSON.stringify({ name, digest, platform: process.platform, arch: process.arch }));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw new Error("Expected a Cargo profile directory and an absent destination");
  stage(resolve(process.argv[2]), resolve(process.argv[3]));
}
