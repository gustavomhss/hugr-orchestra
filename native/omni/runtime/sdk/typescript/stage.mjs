// Explicitly list the contents of the native package for this host. A package
// always contains the APIs and the matching supervisor. No install script.
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { arch, platform } = process;
const libc = platform === "linux" ? process.report.getReport().header.glibcVersionRuntime ? "glibc" : "musl" : null;
export const target = [platform, arch, libc].filter(Boolean).join("-");
export const supervisor = "hugr-fabric-supervisor" + (platform === "win32" ? ".exe" : "");
const addon = platform === "win32" ? "fabric_runtime_typescript.dll"
  : "libfabric_runtime_typescript" + (platform === "darwin" ? ".dylib" : ".so");
export const digest = path => createHash("sha256").update(readFileSync(path)).digest("hex");

export function describe(profile) {
  const files = {
    "fabric.node": join(profile, addon),
    [supervisor]: join(profile, supervisor),
    "agent.mjs": new URL("../agent/index.mjs", import.meta.url),
    "LICENSE-MIT": new URL("../../../LICENSE-MIT", import.meta.url),
    "LICENSE-APACHE": new URL("../../../LICENSE-APACHE", import.meta.url),
  };
  for (const name of ["index.js", "link.js", "managed.js", "index.d.ts", "README.md"]) {
    files[name] = new URL(name, import.meta.url);
  }
  const hashes = Object.fromEntries(Object.entries(files).map(([name, path]) => [name, digest(path)]));
  const manifest = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8"));
  assert.equal(manifest.private, true);
  manifest.os = [platform];
  manifest.cpu = [arch];
  if (libc) manifest.libc = [libc];
  manifest.files = Object.keys(files);
  manifest.exports["./agent"] = "./agent.mjs";
  manifest.fabricNative = { "fabric.node": hashes["fabric.node"], [supervisor]: hashes[supervisor] };
  return { files, manifest, hashes };
}

export function stage(profile, destination, metadata = describe(profile)) {
  const { files, manifest, hashes } = metadata;
  mkdirSync(destination);
  for (const [name, source] of Object.entries(files)) {
    const path = join(destination, name);
    copyFileSync(source, path);
    assert.equal(digest(path), hashes[name], name + " changed while staging");
  }
  if (platform !== "win32") chmodSync(join(destination, supervisor), 0o755);
  writeFileSync(join(destination, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw new Error("Expected a Cargo profile directory and an absent destination");
  stage(resolve(process.argv[2]), resolve(process.argv[3]));
}
