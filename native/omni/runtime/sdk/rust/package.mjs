// Producer only. Construct one offline local registry per candidate target.
// The application resolves an ordinary version requirement, never a path dependency.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const sdk = "fabric-runtime-sdk";
export const versions = ["0.1.0-rc.1", "0.1.0-rc.2"];
export const exe = name => process.platform === "win32" ? name + ".exe" : name;
export const supervisor = exe("hugr-fabric-supervisor");

export function identity(path) {
  return { bytes: statSync(path).size, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") };
}

export function components(profile, catalog, producer, archive) {
  const files = { [supervisor]: producer };
  // The producer splits v1 records into as many include! fragments as needed.
  // Stage the complete generated Rust projection, including future fragments.
  for (const name of readdirSync(catalog).sort()) {
    if (name.endsWith(".rs")) files[name] = join(catalog, name);
  }
  assert.ok(files["catalog.rs"] && files["constants.rs"]);
  for (const [name, path] of Object.entries(files)) {
    if (!name.endsWith(".rs")) continue;
    for (const [, child] of readFileSync(path, "utf8").matchAll(/include!\("([^"]+)"\)/g)) {
      assert.ok(Object.hasOwn(files, child), name + " requires " + child);
    }
  }
  if (archive) files["libfabric_runtime_abi.a"] = archive;
  else if (process.platform === "win32") {
    files["fabric_runtime_abi.dll"] = join(profile, "fabric_runtime_abi.dll");
    files["fabric_runtime_abi.lib"] = join(profile, "fabric_runtime_abi.dll.lib");
  } else {
    const library = process.platform === "darwin" ? "libfabric_runtime_abi.dylib" : "libfabric_runtime_abi.so";
    files[library] = join(profile, library);
  }
  return files;
}

export function rustSources(root) {
  const sources = readdirSync(root, { recursive: true }).filter(name => name.endsWith(".rs")).sort();
  return Object.fromEntries(sources.map(name => [name.split(sep).join("/"), identity(join(root, name))]));
}

export function packageSdk(scratch, triple, files, env) {
  const registry = join(scratch, "registry");
  const index = join(registry, "index", "fa", "br");
  const source = join(scratch, "producer");
  const native = join(source, "native");
  mkdirSync(index, { recursive: true });
  const root = fileURLToPath(new URL(".", import.meta.url));
  cpSync(root, source, { recursive: true, filter: path =>
    statSync(path).isDirectory() || (path.endsWith(".rs") && basename(path) !== "tests.rs") });
  copyFileSync(join(root, "README.md"), join(source, "README.md"));
  mkdirSync(native);
  writeFileSync(join(native, "target.txt"), triple);
  const hashes = {};
  for (const [name, path] of Object.entries(files)) {
    hashes[name] = identity(path);
    assert.ok(hashes[name].bytes > 0);
    copyFileSync(path, join(native, name));
  }
  const records = [];
  const packages = [];
  const target = join(scratch, "packages");
  for (const version of versions) {
    writeFileSync(join(source, "Cargo.toml"), [
      "[package]", 'name = "' + sdk + '"', 'version = "' + version + '"', 'edition = "2024"',
      'description = "Fabric Rust SDK with native components for ' + triple + '"',
      'license = "MIT OR Apache-2.0"', 'repository = "https://github.com/gustavomhss/hugr-fabric"',
      'include = ["**/*.rs", "native/**", "README.md"]', '[lib]', 'path = "lib.rs"', "",
    ].join("\n"));
    execFileSync("cargo", ["package", "--no-verify", "--offline", "--allow-dirty", "--target-dir", target],
      { cwd: source, env, stdio: "inherit", timeout: 120_000 });
    const filename = sdk + "-" + version + ".crate";
    const file = join(registry, filename);
    copyFileSync(join(target, "package", filename), file);
    const info = identity(file);
    packages.push({ version, ...info });
    records.push(JSON.stringify({ name: sdk, vers: version, deps: [], cksum: info.sha256, features: {}, yanked: false }));
  }
  writeFileSync(join(index, sdk), records.join("\n") + "\n");
  return { registry, packages, hashes, sources: rustSources(source) };
}

export function isolatedEnvironment(env, home, registry) {
  mkdirSync(home);
  writeFileSync(join(home, "config.toml"), [
    '[source.crates-io]', 'replace-with = "fabric"', '[source.fabric]',
    'local-registry = ' + JSON.stringify(registry), '[net]', 'offline = true', "",
  ].join("\n"));
  const clean = { ...env, CARGO_HOME: home, CARGO_NET_OFFLINE: "true" };
  for (const key of ["CARGO_TARGET_DIR", "CARGO_BUILD_TARGET", "CARGO_ENCODED_RUSTFLAGS", "RUSTFLAGS",
    "HUGR_FABRIC_NATIVE_DIR", "HUGR_FABRIC_SUPERVISOR", "LD_LIBRARY_PATH", "DYLD_LIBRARY_PATH"]) delete clean[key];
  return clean;
}
