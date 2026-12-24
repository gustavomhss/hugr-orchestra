"use strict";
const { accessSync, constants, existsSync, readFileSync, realpathSync, statSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { absolute } = require("./paths.cjs");
const { nativePackageName } = require("../npm-names.cjs");

function linuxLibc() {
  try {
    const text = readFileSync("/usr/bin/ldd", "latin1");
    if (text.includes("musl")) return "musl";
    if (text.includes("GNU C Library") || text.includes("GNU libc")) return "gnu";
  } catch {
    // Distroless systems can omit ldd; Node's diagnostic header identifies its libc.
  }
  return process.report?.getReport()?.header?.glibcVersionRuntime ? "gnu" : "musl";
}

function serviceBinary() {
  if (process.env.HUGR_FABRIC_SERVICE) return executable(absolute(process.env.HUGR_FABRIC_SERVICE, "HUGR_FABRIC_SERVICE"));
  const suffix = process.platform === "win32" ? ".exe" : "";
  const name = `hugr-fabric-service${suffix}`;
  const id = `${process.platform}-${process.arch}${process.platform === "linux" ? `-${linuxLibc()}` : process.platform === "win32" ? "-msvc" : ""}`;
  let installed;
  try {
    installed = dirname(require.resolve(nativePackageName(id)));
  } catch {
    // A source checkout is usable after its normal Cargo build.
  }
  if (installed) return executable(join(installed, name));
  const target = process.env.CARGO_TARGET_DIR ? absolute(process.env.CARGO_TARGET_DIR, "CARGO_TARGET_DIR") : join(__dirname, "..", "..", "..", "target");
  const built = ["debug", "release"].map((profile) => join(target, profile, name)).find(existsSync);
  if (built) return executable(built);
  throw Object.assign(new Error(`Fabric service binary is missing for ${id}. Install hugr-fabric with optional dependencies enabled, or build fabric-service in a source checkout.`), { code: "BINARY_MISSING" });
}

function executable(path) {
  const canonical = realpathSync(path);
  const info = statSync(canonical);
  if (!info.isFile()) throw Object.assign(new Error(`Fabric service binary is not a regular file: ${canonical}`), { code: "INVALID_BINARY" });
  accessSync(canonical, constants.X_OK);
  return canonical;
}

module.exports = { serviceBinary };
