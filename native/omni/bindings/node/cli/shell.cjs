"use strict";
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");
const { absolute } = require("./paths.cjs");
const { directory, snapshot, apply, locked, digest, fail } = require("./shell-files.cjs");

const FORMAT = "hugr-fabric-bash-sessions-v1";
const OPEN = "# >>> hugr-fabric bash sessions";
const CLOSE = "# <<< hugr-fabric bash sessions";
const PROFILES = [".bash_profile", ".bash_login", ".profile"];
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";

function context(options) {
  if ((options.platform ?? process.platform) !== "linux") throw fail("UNSUPPORTED_PLATFORM", "Automatic Bash sessions currently require Linux with a systemd user manager.");
  if (options.shell && options.shell !== "bash") throw fail("UNSUPPORTED_SHELL", "Only Bash startup integration is supported; use --shell bash.");
  const home = absolute(options.home ?? homedir(), "home");
  const stateDir = absolute(options.stateDir, "stateDir");
  if (stateDir === "/" || stateDir === home) throw fail("INVALID_PATH", "Use a dedicated private Fabric state directory.");
  return { ...options, home, stateDir, uid: process.getuid(), manifestPath: join(stateDir, "shell.json") };
}

function hook({ binary, stateDir, bashPath }) {
  const probe = quote(binary) + " session-probe --state-dir " + quote(stateDir) + " --json";
  const launch = "exec " + quote(binary) + " session --state-dir " + quote(stateDir) + " -- " + quote(bashPath);
  const warning = "printf '%s\\n' " + quote("hugr-fabric: automatic Bash session unavailable; continuing this shell. Run hugr-fabric sessions status --state-dir " + quote(stateDir) + ".") + " >&2";
  return [
    OPEN + " v1 >>>",
    'if [ -n "${BASH_VERSION-}" ] && [ "${BASH_EXECUTION_STRING+x}" != x ]; then',
    "  case $- in",
    "    *i*)",
    '      if [ -t 0 ] && [ -t 1 ] && [ -t 2 ] && command -v shopt >/dev/null 2>&1 && [ "$(declare -p _HUGR_FABRIC_ATTEMPT_PID 2>/dev/null)" != "declare -- _HUGR_FABRIC_ATTEMPT_PID=\\"$$\\"" ]; then',
    "        _HUGR_FABRIC_ATTEMPT_PID=$$",
    "        export -n _HUGR_FABRIC_ATTEMPT_PID",
    "        if ! shopt -q restricted_shell; then",
    "          if [ -x " + quote(binary) + " ] && [ -x " + quote(bashPath) + " ]; then",
    "            if " + probe + " >/dev/null 2>&1; then",
    "              if shopt -q login_shell; then",
    "                if " + launch + ' --login "-$-"; then :; else ' + warning + "; fi",
    "              else",
    "                if " + launch + ' "-$-"; then :; else ' + warning + "; fi",
    "              fi",
    "            else",
    "              case $? in",
    "                10) ;;",
    "                *) " + warning + " ;;",
    "              esac",
    "            fi",
    "          else",
    "            " + warning,
    "          fi",
    "        fi",
    "      fi",
    "      ;;",
    "  esac",
    "fi",
    CLOSE + " v1 <<<",
    "",
  ].join("\n");
}

async function executable(path, uid) {
  const canonical = await fs.realpath(absolute(path, "executable"));
  const info = await fs.stat(canonical);
  if (!info.isFile() || ![0, uid].includes(info.uid) || (info.mode & 0o022) !== 0) {
    throw fail("UNSAFE_BINARY", "Refusing unsafe executable " + canonical + "; install a matching native package with safe permissions.");
  }
  await fs.access(canonical, constants.X_OK);
  return canonical;
}

async function profile(ctx) {
  for (const name of PROFILES) {
    const path = join(ctx.home, name);
    const before = await snapshot(path, ctx.uid);
    if (before) return { path, before };
  }
  return { path: join(ctx.home, PROFILES[0]), before: null };
}

function removeBlock(data, block, path) {
  if (!data) throw fail("FOREIGN_HOOK", "The owned startup block is missing from " + path + "; files were preserved.");
  const start = data.indexOf(block);
  const endMarker = start + Buffer.byteLength(block.slice(0, block.indexOf(CLOSE)));
  if (start < 0 || data.indexOf(block, start + 1) >= 0 || data.indexOf(OPEN) !== start
    || data.indexOf(OPEN, start + OPEN.length) >= 0 || data.indexOf(CLOSE) !== endMarker
    || data.indexOf(CLOSE, endMarker + CLOSE.length) >= 0) {
    throw fail("FOREIGN_HOOK", "The startup block in " + path + " was edited, duplicated or replaced; review it before changing Fabric integration.");
  }
  return { position: start, data: Buffer.concat([data.subarray(0, start), data.subarray(start + Buffer.byteLength(block))]) };
}

async function load(ctx) {
  const before = await snapshot(ctx.manifestPath, ctx.uid, { privateMode: true, maxBytes: 64 * 1024 });
  if (!before) return { before, manifest: null };
  let manifest;
  try { manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(before.data)); }
  catch { throw fail("INVALID_RECEIPT", "Invalid Bash integration receipt at " + ctx.manifestPath + "; existing startup files were preserved."); }
  const validPath = (value) => { try { return absolute(value, "receipt path") === value; } catch { return false; } };
  if (!manifest || manifest.format !== FORMAT || manifest.uid !== ctx.uid || manifest.home !== ctx.home
    || manifest.stateDir !== ctx.stateDir || manifest.shell !== "bash"
    || !validPath(manifest.binary) || !validPath(manifest.bashPath)
    || !PROFILES.some((name) => join(ctx.home, name) === manifest.profilePath)
    || manifest.block !== hook(manifest) || manifest.blockHash !== digest(manifest.block)
    || !Array.isArray(manifest.files) || manifest.files.length !== 2
    || manifest.files.some((file, index) => !file || file.path !== (index ? manifest.profilePath : join(ctx.home, ".bashrc"))
      || typeof file.created !== "boolean" || !Number.isSafeInteger(file.identity?.dev) || !Number.isSafeInteger(file.identity?.ino))) {
    throw fail("INVALID_RECEIPT", "Bash integration receipt does not match its owned files; review " + ctx.manifestPath + ".");
  }
  return { before, manifest };
}

async function status(options) {
  const ctx = context(options);
  const result = { enabled: false, shell: "bash", home: ctx.home, stateDir: ctx.stateDir, profilePath: null, files: [], diagnostics: [] };
  let saved;
  try {
    if (!await directory(ctx.home, ctx.uid)) throw fail("HOME_MISSING", "Home directory is missing: " + ctx.home);
    saved = await directory(ctx.stateDir, ctx.uid, { privateMode: true }) ? await load(ctx) : { manifest: null };
  } catch (error) { result.diagnostics.push(error.message); return result; }
  const manifest = saved.manifest;
  if (!manifest) {
    for (const name of [".bashrc", ...PROFILES]) {
      try {
        const file = await snapshot(join(ctx.home, name), ctx.uid);
        if (file && (file.data.includes(OPEN) || file.data.includes(CLOSE))) result.diagnostics.push("Unowned Fabric block found in " + join(ctx.home, name) + ".");
      } catch (error) { result.diagnostics.push(error.message); }
    }
    return result;
  }
  Object.assign(result, { enabled: true, profilePath: manifest.profilePath, files: manifest.files.map((file) => file.path), binary: manifest.binary, bashPath: manifest.bashPath });
  for (const path of [manifest.binary, manifest.bashPath]) {
    try {
      if (await executable(path, ctx.uid) !== path) result.diagnostics.push("The configured executable path changed: " + path + ". Enable again after reviewing the package paths.");
    } catch (error) { result.diagnostics.push("Configured executable unavailable at " + path + ": " + error.message); }
  }
  try {
    const current = await profile(ctx);
    if (current.path !== manifest.profilePath) result.diagnostics.push("Bash profile priority changed: " + current.path + " now shadows " + manifest.profilePath + ". Disable, review the profiles, and enable again.");
  } catch (error) { result.diagnostics.push(error.message); }
  for (const file of manifest.files) {
    try {
      const current = await snapshot(file.path, ctx.uid);
      if (removeBlock(current?.data, manifest.block, file.path).position !== 0) result.diagnostics.push("The Fabric block is no longer first in " + file.path + "; startup content may run twice.");
    } catch (error) { result.diagnostics.push(error.message); }
  }
  return result;
}

async function enable(options) {
  const ctx = context(options);
  if (options.probe?.supported !== true) throw fail("SESSIONS_UNAVAILABLE", "The native session preflight must succeed before changing Bash startup files.");
  const binary = await executable(options.binary, ctx.uid);
  const bashPath = await executable("/bin/bash", ctx.uid);
  if (!await directory(ctx.home, ctx.uid)) throw fail("HOME_MISSING", "Home directory is missing: " + ctx.home);
  await directory(ctx.stateDir, ctx.uid, { create: true, privateMode: true });
  return locked(ctx.stateDir, ctx.uid, async () => {
    const prior = await load(ctx);
    const chosen = await profile(ctx);
    if (prior.manifest && chosen.path !== prior.manifest.profilePath) throw fail("PROFILE_CHANGED", "Bash profile priority changed. Run hugr-fabric sessions status, then disable and enable again after reviewing the profiles.");
    const block = hook({ binary, stateDir: ctx.stateDir, bashPath });
    const paths = [join(ctx.home, ".bashrc"), chosen.path];
    const records = [];
    const changes = [];
    for (const [index, path] of paths.entries()) {
      const before = index ? chosen.before : await snapshot(path, ctx.uid);
      let body = before?.data ?? Buffer.alloc(0);
      // Never nest two releases' automatic session wrappers or take ownership of an older block.
      if (body.includes("# >>> hugr-omni bash sessions") || body.includes("# <<< hugr-omni bash sessions")) {
        throw fail("FOREIGN_HOOK", "Existing hugr-omni startup block in " + path + ". Run omni sessions disable before enabling HuGR - Fabric.");
      }
      if (prior.manifest) {
        const removed = removeBlock(body, prior.manifest.block, path);
        if (removed.position !== 0) throw fail("CONFIG_DRIFT", "The Fabric block moved in " + path + ". Disable and enable again to preserve startup order.");
        body = removed.data;
      } else if (body.includes(OPEN) || body.includes(CLOSE)) {
        throw fail("FOREIGN_HOOK", "An unowned Fabric block exists in " + path + "; it was preserved.");
      }
      records.push({ path, created: prior.manifest ? prior.manifest.files[index].created : before === null });
      changes.push({ path, before, after: Buffer.concat([Buffer.from(block), body]), mode: 0o600 });
    }
    changes.push({ path: ctx.manifestPath, before: prior.before, mode: 0o600, after: (written) => JSON.stringify({
      format: FORMAT, uid: ctx.uid, home: ctx.home, stateDir: ctx.stateDir, shell: "bash", binary, bashPath, profilePath: chosen.path, block, blockHash: digest(block),
      files: records.map((file, index) => ({ ...file, identity: { dev: written[index].current.dev, ino: written[index].current.ino } })),
    }, null, 2) + "\n" });
    const written = await apply(changes, ctx.uid);
    return { ...await status(ctx), changed: written.some((file) => !file.before?.data.equals(file.current?.data)), warnings: [
      "Open a new terminal for automatic sessions. Existing shells and sessions are unchanged.",
      "Keep the native binary at " + binary + "; missing binaries or failed preflights continue the original shell with a warning.",
      "Login Bash may execute /etc/profile twice. A failure after exec can end startup; the launcher status includes unit cleanup.",
    ] };
  });
}

async function disable(options) {
  const ctx = context(options);
  if (!await directory(ctx.home, ctx.uid)) throw fail("HOME_MISSING", "Home directory is missing: " + ctx.home);
  if (!await directory(ctx.stateDir, ctx.uid, { privateMode: true })) {
    const current = await status(ctx);
    if (current.diagnostics.length) throw fail("FOREIGN_HOOK", current.diagnostics.join(" "));
    return { ...current, changed: false };
  }
  return locked(ctx.stateDir, ctx.uid, async () => {
    const prior = await load(ctx);
    if (!prior.manifest) {
      const current = await status(ctx);
      if (current.diagnostics.length) throw fail("FOREIGN_HOOK", current.diagnostics.join(" "));
      return { ...current, changed: false };
    }
    const changes = [];
    for (const file of prior.manifest.files) {
      const before = await snapshot(file.path, ctx.uid);
      const body = removeBlock(before?.data, prior.manifest.block, file.path).data;
      const removeCreated = file.created && body.length === 0 && before.dev === file.identity.dev && before.ino === file.identity.ino;
      changes.push({ path: file.path, before, after: removeCreated ? null : body });
    }
    changes.push({ path: ctx.manifestPath, before: prior.before, after: null });
    await apply(changes, ctx.uid);
    return { ...await status(ctx), changed: true };
  });
}

module.exports = { enable, disable, status, hook, removeBlock, FORMAT };
