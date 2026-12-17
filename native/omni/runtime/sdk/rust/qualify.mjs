// A target-local registry is a consumer boundary. Only the producer sees the checkout.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { components, exe, identity, isolatedEnvironment, packageSdk, rustSources, sdk, supervisor, versions } from "./package.mjs";

const application = new URL("../../qa/consumers/application.rs", import.meta.url);
const windows = process.platform === "win32";
const mac = process.platform === "darwin";

function manifest(version) {
  return [
    "[workspace]", "[package]", 'name="external"', 'version="0.0.0"', 'edition="2024"', 'publish=false',
    "[[bin]]", 'name="external"', 'path="main.rs"', "[features]", "core=[]", "additional=[]", "transitive=[]",
    "[dependencies]", sdk + '="=' + version + '"', "",
  ].join("\n");
}

function corrupted(root, registry, env) {
  const tampered = join(root, "tampered");
  const bad = join(root, "bad-registry");
  mkdirSync(tampered);
  cpSync(registry, bad, { recursive: true });
  appendFileSync(join(bad, sdk + "-" + versions[0] + ".crate"), "changed");
  copyFileSync(application, join(tampered, "main.rs"));
  writeFileSync(join(tampered, "Cargo.toml"), manifest(versions[0]));
  const result = spawnSync("cargo", ["metadata", "--offline", "--format-version", "1"], {
    cwd: tampered, encoding: "utf8", timeout: 60_000, env: isolatedEnvironment(env, join(root, "bad-home"), bad),
  });
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /checksum/i);
  rmSync(bad, { recursive: true });
  return true;
}

function relocateMac(app, run) {
  const linked = run("otool", ["-L", app]).split("\n").slice(1)
    .map(line => line.trim().split(" (compatibility")[0])
    .find(name => basename(name) === "libfabric_runtime_abi.dylib");
  assert.ok(linked, "consumer must use the staged dynamic provider");
  run("install_name_tool", ["-change", linked, "@loader_path/libfabric_runtime_abi.dylib", app]);
  // Repair the ad-hoc signature on the example executable only, never on the provider.
  run("codesign", ["--force", "--sign", "-", app]);
}

export function installedRust({ root, triple, profile, catalog, supervisorPath, fixturePath, archive, env, facts }) {
  const componentsByName = components(profile, catalog, supervisorPath, archive);
  const { registry, packages, hashes, sources } = packageSdk(root, triple, componentsByName, env);
  Object.assign(facts, { triple, packages, components: hashes,
    scope: "two candidate package versions with identical native components",
    storage: mac ? "volatile CI store, no Keychain claim" : "platform private store" });
  facts.rejectedCorruptArchive = corrupted(root, registry, env);
  const home = join(root, "cargo");
  const clean = isolatedEnvironment(env, home, registry);
  const app = join(root, "app");
  const deployment = join(root, "relocated Rust");
  mkdirSync(app);
  mkdirSync(deployment);
  copyFileSync(application, join(app, "main.rs"));
  const fixture = join(deployment, exe("omni-fixture"));
  const host = join(deployment, exe("rust_host"));
  copyFileSync(fixturePath, fixture);
  copyFileSync(join(profile, "examples", exe("rust_host")), host);
  const run = (file, args, options = {}) => execFileSync(file, args, {
    cwd: app, env: clean, encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "inherit"], ...options,
  });
  facts.consumers = [];
  const clients = [];
  for (const version of versions) {
    writeFileSync(join(app, "Cargo.toml"), manifest(version));
    const metadata = JSON.parse(run("cargo", ["metadata", "--offline", "--format-version", "1"]));
    assert.deepEqual(metadata.packages.map(p => p.name).sort(), ["external", sdk]);
    const dependency = metadata.packages.find(p => p.name === sdk);
    assert.equal(dependency.version, version);
    assert.match(dependency.source, /^registry\+/);
    const inside = relative(home, dependency.manifest_path);
    assert.ok(!inside.startsWith("..") && !isAbsolute(inside));
    const unpacked = dirname(dependency.manifest_path);
    assert.deepEqual(rustSources(unpacked), sources, "missing or changed Rust source in the .crate");
    const native = join(unpacked, "native");
    assert.deepEqual(readdirSync(native).sort(), [...Object.keys(hashes), "target.txt"].sort());
    assert.equal(readFileSync(join(native, "target.txt"), "utf8"), triple);
    const dir = join(deployment, version);
    mkdirSync(dir);
    for (const [name, expected] of Object.entries(hashes)) {
      const bundled = join(native, name);
      assert.deepEqual(identity(bundled), expected, name + " changed in the registry");
      if (name !== supervisor && !/\.(?:so|dll|dylib)$/.test(name)) continue;
      const installed = join(dir, name);
      copyFileSync(bundled, installed);
      if (!windows && name === supervisor) chmodSync(installed, 0o700);
      assert.deepEqual(identity(installed), expected);
    }
    const args = ["rustc", "--frozen", "--release", "--target", triple, "--bin", "external",
      "--message-format=json-render-diagnostics"];
    if (!archive && !windows) args.push("--", "-C", mac ?
      "link-arg=-Wl,-headerpad_max_install_names" : "link-arg=-Wl,-rpath,$ORIGIN");
    const events = run("cargo", args).trim().split("\n").map(line => JSON.parse(line));
    const producer = events.find(e => e.reason === "build-script-executed" && e.package_id === dependency.id);
    assert.ok(producer?.out_dir, "missing build directory for " + version);
    const cached = join(producer.out_dir, supervisor);
    assert.deepEqual(identity(cached), hashes[supervisor]);
    const built = join(app, "target", triple, "release", exe("external"));
    // In musl the archive is already linked. Check the package default supervisor
    // before relocation with no supervisor next to this executable.
    if (archive) run(built, [fixture]);
    const program = join(dir, exe("external"));
    copyFileSync(built, program);
    if (mac) relocateMac(program, run);
    // A relocated client must ignore the build-time hint even if the original
    // cache still exists and contains an executable with the right filename.
    // The build-tree musl supervisor may still be exiting after its channel
    // closed. Replace its directory entry without opening a running image for write.
    const sentinel = cached + ".sentinel";
    copyFileSync(fixture, sentinel);
    renameSync(sentinel, cached);
    assert.notEqual(identity(cached).sha256, hashes[supervisor].sha256);
    run(program, [fixture], { cwd: deployment });
    clients.push(program);
    facts.consumers.push({ version, ...identity(program), lock: identity(join(app, "Cargo.lock")).sha256,
      rustFiles: Object.keys(sources).length, ignoredBuildSentinel: true });
  }
  // Repeat with every Cargo build output and dependency removed.
  for (const name of ["app", "producer", "packages", "registry", "cargo", "bad-home", "tampered"]) {
    rmSync(join(root, name), { recursive: true, force: true });
  }
  const options = { cwd: deployment };
  for (const client of clients) run(client, [fixture], options);
  const result = run(host, [join(dirname(clients[0]), supervisor), fixture, ...clients, join(deployment, "origin")], options).trim();
  assert.match(result, /^VINC1 migration-042 [1-9]\d* [1-9]\d* Cleaned false Success attempts=1 effects=1$/);
  facts.host = result;
  facts.hostSha256 = identity(host).sha256;
  facts.passed = true;
}

function qualify() {
  const [flag, profile, strict, ...extra] = process.argv.slice(2);
  assert.ok(flag === "--profile" && isAbsolute(profile) && (!strict || strict === "--require-complete") && !extra.length);
  const root = mkdtempSync(join(tmpdir(), "fr-"));
  const facts = { passed: false };
  try {
    const producer = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
    const triple = producer.match(/^host: (.+)$/m)[1];
    const catalog = join(root, "catalog");
    execFileSync(process.execPath, [resolve("runtime/abi/catalog/generate.mjs"), "--write", catalog], { stdio: "inherit" });
    const env = { ...process.env, CARGO_NET_OFFLINE: "true" };
    delete env.CARGO_TARGET_DIR;
    delete env.HUGR_FABRIC_NATIVE_DIR;
    delete env.HUGR_FABRIC_SUPERVISOR;
    // Resolve the pinned compiler before moving outside rust-toolchain.toml.
    env.RUSTUP_TOOLCHAIN = execFileSync("rustup", ["show", "active-toolchain"], { encoding: "utf8" }).split(/\s+/)[0];
    facts.producer = producer;
    installedRust({ root, triple, profile, catalog, supervisorPath: join(profile, supervisor),
      fixturePath: join(profile, exe("omni-fixture")), env, facts });
  } finally {
    console.log("FABRIC_RUST_RECEIPT=" + JSON.stringify(facts));
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) qualify();
