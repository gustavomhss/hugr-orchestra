"use strict";
const { homedir } = require("node:os");
const { isAbsolute, join, normalize } = require("node:path");

function absolute(value, name) {
  if (typeof value !== "string" || !isAbsolute(value) || /[\x00-\x1f\x7f]/.test(value)) {
    throw Object.assign(new Error(`${name} must be an absolute path without control characters.`), { code: "INVALID_PATH" });
  }
  return normalize(value);
}

function resolveStateDir({ platform = process.platform, env = process.env, home = homedir(), override } = {}) {
  if (override !== undefined) return absolute(override, "--state-dir");
  if (env.HUGR_FABRIC_STATE_DIR) return absolute(env.HUGR_FABRIC_STATE_DIR, "HUGR_FABRIC_STATE_DIR");
  if (platform === "darwin") return join(absolute(home, "home"), "Library", "Application Support", "hugr-fabric");
  if (platform === "linux") {
    return join(env.XDG_STATE_HOME ? absolute(env.XDG_STATE_HOME, "XDG_STATE_HOME") : join(absolute(home, "home"), ".local", "state"), "hugr-fabric");
  }
  throw Object.assign(new Error(`Fabric service is unavailable on ${platform}. The process SDK remains independent of the service.`), { code: "UNSUPPORTED_PLATFORM" });
}

function resolveConfigHome(env = process.env, home = homedir()) {
  return env.XDG_CONFIG_HOME ? absolute(env.XDG_CONFIG_HOME, "XDG_CONFIG_HOME") : join(absolute(home, "home"), ".config");
}

module.exports = { absolute, resolveStateDir, resolveConfigHome };
