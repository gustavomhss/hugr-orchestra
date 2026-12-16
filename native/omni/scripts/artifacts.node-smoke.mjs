// Artifact-gate teeth: fixtures cover malformed/empty inputs; post-build probes mutate actual shipped bytes.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspect, PLATFORMS, publicManifest, validateBinaries, validateRuntimeIdentity } from "../bindings/node/npm/pack.mjs";
import { nativePackageName, npmTarballName } from "../bindings/node/npm-names.cjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

for (const [layout, prefix, tree] of [
  ["repository", "native/omni", "HEAD:native/omni"],
  ["standalone", "", "HEAD^{tree}"],
]) test(`ConPTY packaging resolves the same source and stage in the ${layout} layout`, () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "fabric-conpty-layout-")));
  const fabric = join(tmp, prefix);
  try {
    const files = [
      "bindings/node/npm/vendor-conpty.mjs", "bindings/node/npm/pack.mjs", "bindings/node/npm/verify.mjs",
      "bindings/node/npm-names.cjs", "scripts/build-artifacts.mjs", "scripts/vendor-conpty.json",
    ];
    for (const file of files) {
      mkdirSync(dirname(join(fabric, file)), { recursive: true });
      copyFileSync(join(root, file), join(fabric, file));
    }
    const git = (...args) => execFileSync("git", ["-C", tmp, ...args], { encoding: "utf8" }).trim();
    git("init", "--quiet");
    git("add", "--", ...files.map((file) => join(prefix, file)));
    git("-c", "user.name=Fabric fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false",
      "commit", "--quiet", "-m", "packaging source fixture");
    const source = {
      headSHA: git("rev-parse", "HEAD"),
      treeHash: git("rev-parse", "HEAD^{tree}"),
      omniTreeHash: git("rev-parse", tree),
    };
    const pin = JSON.parse(readFileSync(join(fabric, "scripts/vendor-conpty.json"), "utf8"));
    const probe = `
      import assert from "node:assert/strict";
      import { join } from "node:path";
      const helper = await import(process.argv[1]);
      const pack = await import(process.argv[2]);
      assert.deepEqual(Object.keys(helper).sort(), [
        "conptyFiles", "conptyMode", "checkoutSource", "verifyConptyFiles", "verifyConptyArtifact", "readConptyArtifact",
      ].sort());
      assert.equal(typeof pack.inspect, "function");
      assert.deepEqual(helper.checkoutSource(), ${JSON.stringify(source)});
      assert.deepEqual(helper.conptyFiles, ["conpty.dll", "OpenConsole.exe", ${JSON.stringify(pin.license.name)}]);
      for (const id of ["win32-x64-msvc", "win32-arm64-msvc"]) {
        assert.equal(helper.conptyMode(id), true);
        assert.throws(() => helper.readConptyArtifact(id), {
          code: "ENOENT", path: join(process.argv[3], "dist", "omni", id, "proof.json"),
        });
      }
      assert.equal(helper.conptyMode("linux-x64-gnu"), false);
    `;
    const args = ["--input-type=module", "-e", probe,
      pathToFileURL(join(fabric, "bindings/node/npm/vendor-conpty.mjs")).href,
      pathToFileURL(join(fabric, "bindings/node/npm/pack.mjs")).href, fabric];
    const pass = spawnSync(process.execPath, args, {
      cwd: tmp, encoding: "utf8", timeout: 10_000, env: { ...process.env, HUGR_PROOF_HEAD: source.headSHA },
    });
    assert.equal(pass.status, 0, pass.stderr || String(pass.error));
    const mismatch = spawnSync(process.execPath, args, {
      cwd: tmp, encoding: "utf8", timeout: 10_000, env: { ...process.env, HUGR_PROOF_HEAD: "0".repeat(40) },
    });
    assert.equal(mismatch.status, 1, mismatch.stderr);
    assert.match(mismatch.stderr, /checkout is not the current PR head/);
    for (const [file, usage] of [
      ["bindings/node/npm/verify.mjs", /usage: node verify\.mjs/],
      ["scripts/build-artifacts.mjs", /usage: node scripts\/build-artifacts\.mjs/],
    ]) {
      const refused = spawnSync(process.execPath, [join(fabric, file)], { cwd: tmp, encoding: "utf8", timeout: 10_000 });
      assert.equal(refused.status, 1, refused.stderr);
      assert.match(refused.stderr, usage);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("platform schema matches shipped optional dependencies exactly", () => {
  const main = publicManifest();
  assert.deepEqual(main, JSON.parse(readFileSync(join(root, "bindings/node/npm/package.json"))));
  assert.deepEqual(main.optionalDependencies, Object.fromEntries(Object.keys(PLATFORMS).map((id) => [nativePackageName(id), main.version])));
  for (const p of Object.values(PLATFORMS)) {
    assert(["linux", "darwin", "win32"].includes(p.os));
    assert(["x64", "arm64"].includes(p.cpu));
    assert(p.addon && p.supervisor && p.lib);
  }
});

for (const [layout, prefix] of [["repository", "native/omni"], ["standalone", ""]]) {
  test(`source and public manifests retain the real main package in the ${layout} layout`, () => {
    const tmp = realpathSync(mkdtempSync(join(tmpdir(), "fabric-main-package-")));
    const fabric = join(tmp, prefix);
    try {
      const main = JSON.parse(readFileSync(join(root, "bindings/node/npm/package.json"), "utf8"));
      const files = [
        "bindings/node/package.json", "bindings/node/npm/package.json", "bindings/node/npm/pack.mjs",
        "bindings/node/npm/vendor-conpty.mjs", "scripts/vendor-conpty.json", "bindings/node/README.md",
        "LICENSE-MIT", "LICENSE-APACHE", ...main.files.map((file) => `bindings/node/${file}`),
      ];
      for (const file of files) {
        mkdirSync(dirname(join(fabric, file)), { recursive: true });
        copyFileSync(join(root, file), join(fabric, file));
      }
      const workspacePath = join(fabric, "bindings/node/package.json");
      const publicPath = join(fabric, "bindings/node/npm/package.json");
      const workspaceBytes = readFileSync(workspacePath);
      const publicBytes = readFileSync(publicPath);
      const workspace = JSON.parse(workspaceBytes);
      assert.equal(workspace.private, true);
      assert.equal(workspace.optionalDependencies, undefined);
      assert.equal(main.private, undefined);
      const pack = join(fabric, "bindings/node/npm/pack.mjs");
      const probe = 'const { publicManifest } = await import(process.argv[1]); process.stdout.write(JSON.stringify(publicManifest()));';
      const read = () => spawnSync(process.execPath, ["--input-type=module", "-e", probe, pathToFileURL(pack).href], {
        cwd: tmp, encoding: "utf8", timeout: 10_000,
      });
      const accepted = read();
      assert.equal(accepted.status, 0, accepted.stderr || String(accepted.error));
      assert.deepEqual(JSON.parse(accepted.stdout), main);
      rmSync(publicPath);
      const missing = read();
      assert.equal(missing.status, 1, missing.stderr || String(missing.error));
      assert.match(missing.stderr, /ENOENT/);
      assert.match(missing.stderr, /npm[\\/]+package\.json/);
      const first = Object.keys(main.optionalDependencies)[0];
      for (const [name, file, mutate, diagnostic] of [
        ["missing optional", publicPath, (value) => { delete value.optionalDependencies[first]; }, /optionalDependencies must be/],
        ["extra optional", publicPath, (value) => { value.optionalDependencies["hugr-fabric-unknown"] = main.version; }, /optionalDependencies must be/],
        ["wrong optional version", publicPath, (value) => { value.optionalDependencies[first] = `${main.version}-wrong`; }, /optionalDependencies must be/],
        ["workspace metadata", workspacePath, (value) => { value.description += " drift"; }, /metadata must match/],
        ["public metadata", publicPath, (value) => { value.description += " drift"; }, /metadata must match/],
        ["nonprivate source", workspacePath, (value) => { value.private = false; }, /source workspace must be private/],
        ["source optional", workspacePath, (value) => { value.optionalDependencies = main.optionalDependencies; }, /source workspace has no native optional/],
        ["private public package", publicPath, (value) => { value.private = true; }, /public manifest must not carry private/],
        ["source lifecycle", workspacePath, (value) => { value.scripts = { postinstall: "exit 0" }; }, /source workspace has no scripts/],
        ["public lifecycle", publicPath, (value) => { value.scripts = { postinstall: "exit 0" }; }, /main package has no scripts/],
      ]) {
        writeFileSync(workspacePath, workspaceBytes);
        writeFileSync(publicPath, publicBytes);
        const value = JSON.parse(readFileSync(file));
        mutate(value);
        writeFileSync(file, JSON.stringify(value));
        const refused = read();
        assert.equal(refused.status, 1, `${name}: ${refused.stderr || refused.error}`);
        assert.match(refused.stderr, diagnostic, name);
      }
      writeFileSync(workspacePath, workspaceBytes);
      writeFileSync(publicPath, publicBytes);
      const out = join(tmp, "packed");
      const packed = spawnSync(process.execPath, [pack, out, "--main-only"], { cwd: tmp, encoding: "utf8", timeout: 30_000 });
      if (process.platform === "win32") {
        assert.equal(packed.status, 1, packed.stderr || String(packed.error));
        assert.match(packed.stderr, /canonical main package must be packed on POSIX/);
        return;
      }
      assert.equal(packed.status, 0, packed.stderr || String(packed.error));
      const archive = npmTarballName(main.name, main.version);
      const tar = (...args) => execFileSync(process.platform === "darwin" ? "/usr/bin/tar" : "tar", args, { cwd: join(out, "tarballs"), timeout: 10_000 });
      const listing = tar("-tvzf", archive).toString("utf8").trim().split("\n").map((line) => line.split(/\s+/));
      const payload = [
        ...main.files.map((file) => [file, join(fabric, "bindings/node", file)]),
        ...["LICENSE-MIT", "LICENSE-APACHE"].map((file) => [file, join(fabric, file)]),
        ["README.md", join(fabric, "bindings/node/README.md")],
        ["package.json", join(out, "stage", main.name, "package.json")],
      ];
      assert.deepEqual(listing.map((entry) => entry.at(-1)).sort(), payload.map(([name]) => `package/${name}`).sort());
      for (const [name, source] of payload) {
        assert.deepEqual(tar("-xzOf", archive, `package/${name}`), readFileSync(source), name);
        assert.equal(listing.find((entry) => entry.at(-1) === `package/${name}`)[0],
          Object.values(main.bin).includes(name) ? "-rwxr-xr-x" : "-rw-r--r--", name);
      }
      const staged = JSON.parse(tar("-xzOf", archive, "package/package.json"));
      assert.equal(staged.private, undefined);
      assert.equal(staged.scripts, undefined);
      assert.deepEqual(staged, { ...main, files: [...main.files, "LICENSE-MIT", "LICENSE-APACHE"] });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
}

test("empty, truncated, unknown and wrong-CPU artifact inputs fail closed", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "fabric-artifact-control-")));
  try {
    const addon = join(tmp, "addon.node");
    const sup = join(tmp, "supervisor");
    writeFileSync(addon, Buffer.alloc(0));
    assert.throws(() => inspect(addon), /empty or truncated binary/);
    writeFileSync(addon, Buffer.alloc(64));
    assert.throws(() => inspect(addon), /unknown binary format/);
    assert.throws(() => validateBinaries("darwin-arm64", addon, sup), /supervisor is missing/);
    const macho = Buffer.alloc(64);
    macho.writeUInt32LE(0xfeedfacf, 0);
    macho.writeUInt32LE(0x0100000c, 4);
    writeFileSync(addon, macho);
    writeFileSync(sup, macho);
    assert.equal(validateBinaries("darwin-arm64", addon, sup).addon.cpu, "arm64");
    macho.writeUInt32LE(0x01000007, 4);
    writeFileSync(addon, macho);
    assert.throws(() => validateBinaries("darwin-arm64", addon, sup), /not a darwin-arm64 addon/);
    writeFileSync(addon, readFileSync(sup));
    writeFileSync(sup, macho);
    assert.throws(() => validateBinaries("darwin-arm64", addon, sup), /not a darwin-arm64 supervisor/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("pack command rejects empty Cargo artifact directory", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "fabric-empty-pack-")));
  try {
    const result = spawnSync(process.execPath, [join(root, "bindings/node/npm/pack.mjs"), join(tmp, "out"), "darwin-arm64"], {
      cwd: root, encoding: "utf8", env: { ...process.env, CARGO_TARGET_DIR: tmp },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /libhugr_fabric_node\.dylib is missing/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("runtime identity rejects emulated CPU, wrong OS and wrong launcher", () => {
  const identity = { runtime: "bun", os: "win32", cpu: "arm64", version: "1.4.2", execPath: "bun.exe" };
  validateRuntimeIdentity(identity, "bun", "win32-arm64-msvc");
  assert.throws(() => validateRuntimeIdentity({ ...identity, cpu: "x64" }, "bun", "win32-arm64-msvc"), /wrong runtime CPU/);
  assert.throws(() => validateRuntimeIdentity({ ...identity, os: "linux" }, "bun", "win32-arm64-msvc"), /wrong runtime OS/);
  assert.throws(() => validateRuntimeIdentity({ ...identity, runtime: "node" }, "bun", "win32-arm64-msvc"), /launcher did not execute bun/);
  assert.throws(() => validateRuntimeIdentity({ ...identity, version: "" }, "bun", "win32-arm64-msvc"), /empty runtime identity/);
});

test("existing-musl-guest build refuses unknown flag and non-musl target before Cargo", () => {
  const id = process.platform === "linux" ? `linux-${process.arch}-gnu` :
    process.platform === "darwin" ? `darwin-${process.arch}` : `win32-${process.arch}-msvc`;
  for (const [flag, diagnostic] of [["yes", "must be 1 or unset"], ["1", "existing guest mode requires a musl target"]]) {
    const result = spawnSync(process.execPath, [join(root, "scripts/build-artifacts.mjs"), id], {
      cwd: root, encoding: "utf8", env: { ...process.env, HUGR_BUILD_EXISTING_MUSL_GUEST: flag },
    });
    assert.notEqual(result.status, 0);
    assert(result.stderr.includes(diagnostic), result.stderr);
    assert(!result.stdout.includes("$ cargo"));
  }
});

if (process.env.HUGR_PROOF_REAL === "true") test("real shipped binaries pass; empty and wrong architecture mutations go red", () => {
  const id = process.env.HUGR_PROOF_ID;
  assert(PLATFORMS[id], "HUGR_PROOF_ID must name the built target");
  const artifacts = process.env.HUGR_PROOF_ARTIFACTS ?? join(root, "dist/omni");
  const addon = join(artifacts, id, "hugr_fabric.node");
  const supervisor = join(artifacts, id, `hugr-fabric-supervisor${PLATFORMS[id].os === "win32" ? ".exe" : ""}`);
  const service = join(artifacts, id, `hugr-fabric-service${PLATFORMS[id].os === "win32" ? ".exe" : ""}`);
  const tmp = mkdtempSync(join(tmpdir(), "fabric-real-mutation-"));
  try {
    validateBinaries(id, addon, supervisor, service);
    const broken = join(tmp, "mutant");
    writeFileSync(broken, Buffer.alloc(0));
    assert.throws(() => validateBinaries(id, broken, supervisor), /empty or truncated binary/);
    assert.throws(() => validateBinaries(id, addon, supervisor, broken), /empty or truncated binary/);
    for (const file of [addon, supervisor, service]) {
      const bytes = readFileSync(file);
      const format = inspect(file).format;
      if (format === "elf") bytes.writeUInt16LE(PLATFORMS[id].cpu === "x64" ? 183 : 62, 18);
      if (format === "macho") bytes.writeUInt32LE(PLATFORMS[id].cpu === "x64" ? 0x0100000c : 0x01000007, 4);
      if (format === "pe") bytes.writeUInt16LE(PLATFORMS[id].cpu === "x64" ? 0xaa64 : 0x8664, bytes.readUInt32LE(0x3c) + 4);
      writeFileSync(broken, bytes);
      const name = file === addon ? "addon" : file === supervisor ? "supervisor" : "service";
      assert.throws(() => validateBinaries(id, file === addon ? broken : addon, file === supervisor ? broken : supervisor, file === service ? broken : service), new RegExp(`not a ${id} ${name}`));
    }
    console.log(`mutation proof ${id}: empty artifact and addon/supervisor/service CPU mutations rejected; original bytes accepted`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
