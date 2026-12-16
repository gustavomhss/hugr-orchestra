// Runs inside the existing native Alpine contract job. Never substitute the build host for a target.
import assert from "node:assert/strict";
import { packageArchive } from "./archive.mjs";
import { installedRust } from "../../sdk/rust/qualify.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export function musl(ctx, out) {
  const triple = ctx.triple;
  assert.match(triple, /^(x86_64|aarch64)-unknown-linux-musl$/);
  const scratch = mkdtempSync(join(tmpdir(), "fabric-native-"));
  const installed = join(scratch, "bundle");
  const sdk = resolve("runtime/sdk/rust");
  const target = resolve(process.env.CARGO_TARGET_DIR ?? "target");
  const env = { ...process.env, HUGR_FABRIC_NATIVE_DIR: installed, CARGO_NET_OFFLINE: "true" };
  delete env.HUGR_FABRIC_SUPERVISOR;
  delete env.RUSTFLAGS;
  delete env.CARGO_TARGET_DIR;
  const run = (file, args, options = {}) => execFileSync(file, args,
    { env, cwd: scratch, stdio: "inherit", timeout: 300_000, ...options });
  const inspect = (file, args) => run(file, args, { encoding: "utf8", stdio: "pipe", maxBuffer: 32 << 20 });
  const digest = file => createHash("sha256").update(readFileSync(file)).digest("hex");
  const tools = inspect("rustc", ["-vV"]);
  assert.ok(tools.includes("host: " + triple));
  const producer = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
  assert.ok(producer.includes("host: " + triple));
  const facts = { triple, producer, tools, consumers: [] };
  const verify = (path, name) => {
    const headers = inspect("readelf", ["-hldW", path]);
    assert.match(headers, triple.startsWith("x86") ? /X86-64/i : /AArch64/i);
    assert.doesNotMatch(headers, /INTERP|NEEDED/);
    writeFileSync(join(out, name + ".elf.txt"), headers);
    return { name, bytes: statSync(path).size, sha256: digest(path) };
  };
  try {
    // Only the producer fetches dependencies. Consumer resolution and execution are offline.
    const started = performance.now();
    run("cargo", ["build", "--locked", "--release", "--target", triple, "-p", "fabric-runtime-abi"],
      { cwd: process.cwd(), env: process.env, timeout: 900_000 });
    run("cargo", ["build", "--locked", "--release", "--target", triple, "-p", "fabric-runtime-abi",
      "--example", "rust_host"], { cwd: process.cwd(), env: process.env, timeout: 900_000 });
    facts.buildMs = Math.ceil(performance.now() - started);
    run(process.execPath, [resolve("runtime/abi/catalog/generate.mjs"), "--write", installed]);
    const archive = "libfabric_runtime_abi.a";
    const provider = join(installed, archive);
    const raw = join(target, triple, "release", archive);
    facts.raw = { sha256: digest(raw), bytes: statSync(raw).size };
    packageArchive(raw, provider, scratch, out);
    facts.archive = { sha256: digest(provider), bytes: statSync(provider).size };
    const relocated = join(scratch, "relocated");
    mkdirSync(relocated);
    const supervisor = join(relocated, "hugr-fabric-supervisor");
    const fixture = join(relocated, "omni-fixture");
    copyFileSync(ctx.paths.supervisor, supervisor);
    copyFileSync(ctx.fixturePath, fixture);
    facts.supervisor = verify(supervisor, "supervisor");
    const execute = (name, binary) => {
      const app = join(relocated, name);
      copyFileSync(binary, app);
      const proof = verify(app, name);
      const symbols = inspect("nm", ["--defined-only", app]);
      if (name !== "source") assert.equal((symbols.match(/ T hugr_fabric_get_api_v1$/gm) ?? []).length, 1);
      const selected = symbols.split("\n").filter(line => /alloc_error_handler|rust_alloc$|rust_eh_personality|hugr_fabric_get_api_v1/.test(line));
      writeFileSync(join(out, name + ".symbols.txt"), selected.join("\n"));
      run(app, [fixture], { cwd: relocated, timeout: 30_000 });
      facts.consumers.push(proof);
    };

    const dep = '{ path = ' + JSON.stringify(sdk) + ', default-features = false }';
    const prefix = name => '[package]\nname = "' + name + '"\nversion = "0.0.0"\nedition = "2024"\npublish = false\n';
    const app = join(scratch, "app");
    mkdirSync(app);
    copyFileSync(new URL("application.rs", import.meta.url), join(app, "main.rs"));
    const second = join(app, "second");
    mkdirSync(second);
    writeFileSync(join(second, "Cargo.toml"), prefix("second") + '[lib]\npath="lib.rs"\n[dependencies]\nfabric-runtime-sdk=' + dep);
    writeFileSync(join(second, "lib.rs"), "pub fn accept(_: &fabric_runtime_sdk::Client) {}\n");
    const cargo = join(app, "Cargo.toml");
    // Start with the candidate resolution. Cargo may trim unused packages and add the
    // local app, but the actual consumer build cannot fetch or change dependencies.
    copyFileSync(resolve("Cargo.lock"), join(app, "Cargo.lock"));
    const build = (name, feature, extra = []) => {
      const deps = name === "source" ? 'hugr-fabric={path=' + JSON.stringify(resolve("crates/hugr-fabric")) +
        '}\ntokio={version="1",features=["rt","time"]}' : 'fabric-runtime-sdk=' + dep +
        (name === "transitive" ? '\nsecond={path="second"}' : "");
      writeFileSync(cargo, prefix(name) + '[workspace]\n[[bin]]\nname="' + name +
        '"\npath="main.rs"\n[features]\ncore=[]\nadditional=[]\ntransitive=[]\n[dependencies]\n' + deps);
      const start = performance.now();
      run("cargo", ["metadata", "--offline", "--format-version", "1", "--filter-platform", triple],
        { cwd: app, stdio: ["ignore", "ignore", "inherit"] });
      copyFileSync(join(app, "Cargo.lock"), join(out, name + ".lock"));
      run("cargo", ["rustc", "--frozen", "--release", "--target", triple, "--features", feature,
        "--bin", name, "--", "-C", "link-arg=-Wl,-Map=" + join(out, name + ".map"), ...extra], { cwd: app });
      execute(name, join(app, "target", triple, "release", name));
      facts.consumers.at(-1).buildMs = Math.ceil(performance.now() - start);
    };
    build("source", "core");
    run("cc", ["-std=c11", "-static", "-I", installed, resolve("runtime/qa/consumers/client.c"), provider,
      "-Wl,-Map=" + join(out, "c-client.map"), "-lpthread", "-ldl", "-lm", "-o", "client"]);
    execute("c-client", join(scratch, "client"));
    build("sdk", "");
    build("abort", "", ["-C", "panic=abort"]);
    writeFileSync(join(scratch, "extra.c"), "unsigned independent_sum(unsigned a, unsigned b) { return a+b; }\n");
    run("cc", ["-c", "extra.c", "-o", "extra.o"]);
    run("ar", ["rcs", "libadditional_c.a", "extra.o"]);
    build("with-c", "additional", ["-L", scratch, "-l", "static=additional_c"]);
    writeFileSync(join(scratch, "extra.rs"), '#[unsafe(no_mangle)] pub extern "C" fn independent_sum(a:u32,b:u32)->u32{a.wrapping_add(b)}\n');
    run("rustc", ["--target", triple, "--crate-type", "staticlib", "extra.rs", "-o", "libadditional_rs.a"]);
    build("with-rust", "additional", ["-L", scratch, "-l", "static=additional_rs"]);
    build("transitive", "transitive");
    assert.equal(facts.consumers.length, 7);
    const root = join(scratch, "installed");
    mkdirSync(root);
    facts.installed = { passed: false };
    installedRust({ root, triple, profile: join(target, triple, "release"), catalog: installed,
      supervisorPath: supervisor, fixturePath: fixture, archive: provider, env, facts: facts.installed });
    assert.equal(facts.installed.components[archive].sha256, facts.archive.sha256);
    assert.equal(facts.installed.components["hugr-fabric-supervisor"].sha256, facts.supervisor.sha256);
    assert.equal(facts.installed.passed, true);
  } finally {
    writeFileSync(join(out, "native-consumers.json"), JSON.stringify(facts, null, 2));
    rmSync(scratch, { recursive: true, force: true });
  }
}
