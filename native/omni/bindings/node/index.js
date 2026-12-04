"use strict";
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

const traceDir = process.platform === "darwin" && process.env.GITHUB_ACTIONS === "true"
  ? process.env.HUGR_OMNI_MAC_PID_TRACE : undefined;
const bindingTimes = [];
if (traceDir) process.once("exit", () => writeFileSync(join(traceDir, `binding-${process.pid}.json`), JSON.stringify(bindingTimes), { flag: "wx" }));

// The platform packages (ADR-0004) each hold the addon, supervisor and service for one OS/CPU/libc.
const PLATFORMS = {
  "win32-x64": "win32-x64-msvc",
  "win32-arm64": "win32-arm64-msvc",
  "darwin-arm64": "darwin-arm64",
  "darwin-x64": "darwin-x64",
  "linux-x64-glibc": "linux-x64-gnu",
  "linux-arm64-glibc": "linux-arm64-gnu",
  "linux-x64-musl": "linux-x64-musl",
  "linux-arm64-musl": "linux-arm64-musl",
};

/**
 * The C library this Linux process runs on, `"glibc"` or `"musl"`, the way napi-rs's loader and detect-libc tell them
 * apart, without a child process or a dependency: first the text of `/usr/bin/ldd` (glibc's script names the GNU C
 * Library, Alpine's runs the musl loader); else the diagnostic report, whose `header.glibcVersionRuntime` a glibc runtime
 * fills (Node, Bun and Deno) and a musl one leaves out (Node and Bun on Alpine, measured). With neither, glibc.
 */
function linuxLibc() {
  try {
    const ldd = readFileSync("/usr/bin/ldd", "latin1");
    if (ldd.includes("musl")) return "musl";
    if (ldd.includes("GNU C Library") || ldd.includes("GNU libc")) return "glibc";
  } catch {
    // no ldd (a distroless image), or reading it is denied (Deno without --allow-read): ask the report
  }
  try {
    const header = typeof process.report?.getReport === "function" ? process.report.getReport()?.header : undefined;
    if (header !== undefined && header !== null && typeof header === "object") return header.glibcVersionRuntime ? "glibc" : "musl";
  } catch {
    // no report (Deno without --allow-sys): undecided
  }
  return "glibc";
}
/** This process's key in PLATFORMS: `<platform>-<arch>`, plus `-<libc>` on Linux. */
const platformKey = () => `${process.platform}-${process.arch}${process.platform === "linux" ? `-${linuxLibc()}` : ""}`;

/** This checkout's Cargo build (`cargo build -p hugr-omni-node`), or `undefined`. */
function checkoutBuild() {
  const file = { darwin: "libhugr_omni_node.dylib", win32: "hugr_omni_node.dll" }[process.platform] ?? "libhugr_omni_node.so";
  const target = process.env.CARGO_TARGET_DIR ?? join(__dirname, "..", "..", "target");
  return ["debug", "release"].map((profile) => join(target, profile, file)).find((path) => existsSync(path));
}
/** The installed platform package's addon, or `undefined` (none installed, or none for this platform). */
function platformPackage(id) {
  if (id === undefined) return undefined;
  try {
    return require.resolve(`hugr-omni-${id}`); // its `main` is the addon
  } catch {
    return undefined; // not installed: a checkout, or the optional dependencies were skipped
  }
}
/** A path given by `configure()` or a variable: an empty string counts as not given. */
const given = (path) => (typeof path === "string" && path !== "" ? path : undefined);

/**
 * The addon, in this order (frozen, WP-H): `configure({ addon })`; `HUGR_OMNI_ADDON` as JS sees it; the installed platform
 * package; this checkout's Cargo build, only when nothing explicit was given (no `configure()` path, no variable), so a
 * bundle that baked a checkout's `__dirname` never picks that checkout up.
 */
function addonLocation() {
  const explicit = given(config.addon) ?? given(process.env.HUGR_OMNI_ADDON);
  if (explicit !== undefined) return { path: explicit };
  const platform = platformKey();
  const id = PLATFORMS[platform];
  const installed = platformPackage(id);
  if (installed !== undefined) {
    return { path: installed, supervisor: join(dirname(installed), `hugr-omni-supervisor${process.platform === "win32" ? ".exe" : ""}`) };
  }
  const built = config.explicit ? undefined : checkoutBuild();
  if (built !== undefined) return { path: built };
  if (id === undefined) {
    throw new Error(`hugr-omni: ${platform} is not supported. Supported: ${Object.values(PLATFORMS).join(", ")}.`);
  }
  throw new Error(
    `hugr-omni: the package hugr-omni-${id} (the native addon for ${platform}) is not installed. Reinstall hugr-omni with optional ` +
      `dependencies enabled (no --omit=optional / --no-optional). ` +
      "In a checkout, run `cargo build -p hugr-omni-node`; configure({ addon }) or HUGR_OMNI_ADDON sets the path.",
  );
}
/** What `configure()` was given; `explicit`: it was given a path, so the checkout fallback is off. */
const config = { addon: undefined, supervisor: undefined, explicit: false };
/** The loaded addon (lazily: at the first `configure()`, `run()` or `spawn()`) and the path it came from. */
let native;
let loadedFrom;
/** A `run()` or `spawn()` happened: `configure()` is refused from then on. */
let started = false;
function load() {
  if (native !== undefined) return native;
  const { path, supervisor: packagedSupervisor } = addonLocation();
  const addon = { exports: {} };
  try {
    process.dlopen(addon, path);
  } catch (e) {
    // Windows' LoadLibrary message does not name the file; say which one, whatever the OS.
    throw new Error(`hugr-omni could not load its native addon ${path}: ${e instanceof Error ? e.message : e}`, { cause: e });
  }
  addon.exports.setup(OmniError); // the addon throws and rejects with this class
  [native, loadedFrom] = [addon.exports, path];
  // Caller paths win over the installed package's supervisor. A custom/extracted addon grants no sibling trust.
  const supervisor = given(config.supervisor) ?? given(process.env.HUGR_OMNI_SUPERVISOR);
  if (supervisor !== undefined) native.configure(supervisor);
  else if (packagedSupervisor !== undefined) native.configureDefault(packagedSupervisor);
  return native;
}
/** `INVALID_ARGUMENT` from this file (the addon may not be loaded yet). */
const refused = (message) => new OmniError("INVALID_ARGUMENT", `INVALID_ARGUMENT: ${message}`);

/** Where the addon and the supervisor are (WP-H); only before the first `run()` or `spawn()`. Loads the addon now. */
function configure(options) {
  if (options === null || typeof options !== "object") throw refused("configure() takes an object { addon?, supervisor? }; pass one.");
  for (const field of ["addon", "supervisor"]) {
    const value = options[field];
    if (value !== undefined && (typeof value !== "string" || value === "")) {
      throw refused(`configure(): ${field} is ${JSON.stringify(value) ?? typeof value}, which index.d.ts does not allow there; pass the full path as a non-empty string instead.`);
    }
  }
  if (started) throw refused("configure() was called after run() or spawn(); call it before the first run() or spawn().");
  if (native !== undefined && options.addon !== undefined && options.addon !== loadedFrom) {
    throw refused(`configure(): the addon is already loaded from "${loadedFrom}" and cannot change; call configure() once, before anything else.`);
  }
  if (options.addon !== undefined) config.addon = options.addon;
  if (options.supervisor !== undefined) config.supervisor = options.supervisor;
  config.explicit ||= options.addon !== undefined || options.supervisor !== undefined;
  if (native === undefined) load();
  else if (options.supervisor !== undefined) native.configure(options.supervisor);
}
class OmniError extends Error {
  constructor(code, message, result) {
    super(message);
    this.name = "OmniError";
    this.code = code;
    if (result != null) this.result = result;
  }
}
/**
 * `inheritEnv` (default `true`) inherits the environment JS sees, `process.env` (WP-H): under Bun, writes to it reach
 * neither the C environment nor a child otherwise. The addon gets `inheritEnv: false` with that environment merged under
 * `env`; names are compared ignoring case on Windows, so `Path` and `PATH` never both reach the child (H8). Anything
 * index.d.ts does not allow is passed through unchanged, for the addon to refuse with its usual message.
 */
function withEnv(options = {}) {
  if (options === null || typeof options !== "object" || (options.inheritEnv !== undefined && options.inheritEnv !== true)) return options;
  const own = options.env;
  if (own !== undefined && own !== null && typeof own !== "object") return options;
  const env = {};
  const spelled = process.platform === "win32" ? new Map() : undefined;
  const put = (name, value) => {
    if (spelled === undefined) {
      // Explicit overrides still move an inherited key to its assignment position.
      delete env[name];
    } else {
      const key = name.toUpperCase();
      const before = spelled.get(key);
      if (before !== undefined) delete env[before];
      spelled.set(key, name);
    }
    env[name] = value;
  };
  for (const [name, value] of Object.entries(process.env)) {
    // Names the OS cannot carry as variables (Windows' per-drive `=C:`) stay out.
    if (typeof value !== "string" || name === "" || name.includes("=") || name.includes("\0")) continue;
    if (spelled === undefined) env[name] = value;
    else put(name, value);
  }
  for (const name of Object.keys(own ?? {})) {
    if (own[name] !== undefined) put(name, own[name]);
  }
  return { ...options, inheritEnv: false, env };
}
/** A promise for `start()`, which may also throw synchronously (an option refused while the addon converts it). */
function later(start) {
  try {
    return start();
  } catch (e) {
    return Promise.reject(e);
  }
}
// Runs and children share one native token and one listener per AbortSignal.
// The addon refuses other signal values as INVALID_ARGUMENT.
const cancels = new WeakMap();
function cancelOf(signal) {
  if (typeof signal !== "object" || signal === null || typeof signal.addEventListener !== "function") return undefined;
  let cancel = cancels.get(signal);
  if (cancel === undefined) {
    const made = new (load().Cancel)();
    if (signal.aborted) made.cancel();
    else signal.addEventListener("abort", () => made.cancel(), { once: true });
    cancels.set(signal, (cancel = made));
  }
  return cancel;
}
/** The single output consumer as an async iterable: claimed when iteration starts, detached for good when it ends. */
const consumer = (child, lines) => ({ [Symbol.asyncIterator]: () => items(child.claim(lines)) });

async function* items(stream) {
  try {
    // Each next() hands over every item queued by then (H7a), so a burst costs one round trip, not one per chunk.
    for (let batch = await stream.next(); batch !== null; batch = await stream.next()) yield* batch;
  } finally {
    stream.detach();
  }
}
const asyncDispose = Symbol.asyncDispose ?? Symbol.for("Symbol.asyncDispose");

class Child {
  #native;
  #exit;
  constructor(native) {
    this.#native = native;
    this.#exit = native.exited();
    this.#exit.catch(() => {}); // a failure is for wait() to report, never an unhandled rejection
  }
  get pid() {
    return this.#native.pid;
  }
  get treeId() {
    return this.#native.treeId;
  }
  get output() {
    return consumer(this.#native, false);
  }
  lines() {
    return consumer(this.#native, true);
  }
  get droppedBytes() {
    return this.#native.droppedBytes();
  }
  write(data) {
    return later(() => this.#native.write(data));
  }
  wait() {
    return this.#exit;
  }
  stop(options) {
    return later(() => this.#native.stop(options?.graceMs));
  }

  freezeMember(member, action) {
    return later(() => this.#native.freezeMember(member, action));
  }

  processes() {
    return this.#native.processes();
  }

  controlMembers() {
    return later(() => this.#native.controlMembers());
  }

  stopSelected(members) {
    return later(() => {
      if (!Array.isArray(members) || members.length < 1 || members.length > 256 ||
          members.some((token) => typeof token !== "string" || !/^(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/.test(token))) {
        throw new TypeError("members must contain 1 to 256 canonical process identity tokens");
      }
      return this.#native.stopSelected(members);
    });
  }

  stopSelectedBatch(targets) {
    return later(() => {
      if (!Array.isArray(targets) || targets.length === 0 || targets.length > 64 || targets.some((target) => !(target?.child instanceof Child)))
        throw new TypeError("targets must contain Child handles");
      return native.stopSelectedBatch(targets.map((target) => target.child.#native), targets.map((target) => target.member));
    });
  }
  observeTree() {
    return later(() => typeof this.#native.observeTree === "function"
      ? this.#native.observeTree()
      : this.#native.observeProcesses().then((members) => ({ members })));
  }

  observeProcesses() {
    return later(() => this.#native.observeProcesses());
  }

  [asyncDispose]() {
    return this.stop().then(() => undefined);
  }
}

class PipeChild extends Child {
  #native;

  constructor(native) {
    super(native);
    this.#native = native;
  }

  closeStdin() {
    return this.#native.closeStdin();
  }
}

class PtyChild extends Child {
  #native;

  constructor(native) {
    super(native);
    this.#native = native;
  }

  resize(cols, rows) {
    this.#native.resize(cols, rows);
  }
}
function start(method, command, args, options) {
  const native = load();
  started = true;
  if (options != null && "memberIsolation" in Object(options) && native.supportsMemberIsolation?.() !== true) {
    throw refused("member isolation requires a compatible native addon");
  }
  if (traceDir && method === "spawn" && bindingTimes.length < 48) {
    const begin = process.hrtime.bigint();
    const inherited = withEnv(options);
    const envDone = process.hrtime.bigint();
    const child = native[method](command, args ?? [], inherited, cancelOf(options?.signal));
    const nativeDone = process.hrtime.bigint();
    bindingTimes.push({ envNs: Number(envDone - begin), nativeNs: Number(nativeDone - envDone) });
    return child;
  }
  return native[method](command, args ?? [], withEnv(options), cancelOf(options?.signal));
}
function spawn(command, args, options) {
  const child = start("spawn", command, args, options);
  return child.isPty ? new PtyChild(child) : new PipeChild(child);
}
const run = (command, args, options) => later(() => start("run", command, args, options));
const quarantineOperation = (name) => (...args) => later(() => {
  const native = load();
  if (typeof native[name] !== "function") throw new Error("Quarantine primitive unavailable: " + name);
  return native[name](...args);
});
const quarantineProtectedAvailable = (root) => later(async () => {
  const native = load();
  return typeof native.quarantineProtectedAvailable === "function" && (await native.quarantineProtectedAvailable(root)) === true;
});
const protectedInspection = (name, unavailable, invalid, identity) => (...args) => later(async () => {
  const native = load();
  if (typeof native[name] !== "function") throw new Error(unavailable);
  const value = await native[name](...args);
  if (value === null || (typeof value === "string" && identity.test(value))) return value;
  throw new Error(invalid);
});
const quarantineProtectedMutation = (name) => (...args) => later(async () => {
  const native = load();
  if (typeof native[name] !== "function") return "unknown";
  const value = await native[name](...args);
  return value === "accepted" || value === "refused" ? value : "unknown";
});
const quarantineProtectedRename = quarantineProtectedMutation("quarantineProtectedRename");
const quarantineProtectedRestore = quarantineProtectedMutation("quarantineProtectedRestore");
const quarantineProtectedDisposeBatch = quarantineProtectedMutation("quarantineProtectedDisposeBatch");
const quarantineProtectedRestoreAvailable = () => typeof load().quarantineProtectedRestore === "function";
const quarantineProtectedDisposeBatchAvailable = () => typeof load().quarantineProtectedDisposeBatch === "function";
// Only an admitted custody host can use these operations. Copy bytes before scheduling native work.
const protectedBlobAvailable = () => ["protectedBlobIdentity", "protectedBlobPublish", "protectedBlobRead"].every((name) => typeof load()[name] === "function");
const protectedBlobPublish = (root, component, identity, hash, data) => {
  if (!(data instanceof Uint8Array) || data.byteLength > 16 * 1024 * 1024) return Promise.reject(new Error("Invalid protected blob data"));
  const captured = Buffer.from(data);
  return later(async () => {
    const native = load();
    if (typeof native.protectedBlobPublish !== "function") throw new Error("Protected blob primitive unavailable");
    if (!/^[a-f0-9]{64}$/.test(hash) || require("node:crypto").createHash("sha256").update(captured).digest("hex") !== hash) throw new Error("Invalid protected blob digest");
    const value = await native.protectedBlobPublish(root, component, identity, hash, captured);
    return value === "stored" || value === "existing" ? value : "unknown";
  });
};
const protectedBlobReader = (name, unavailable) => (root, component, identity, hash, bytes) => later(async () => {
  const native = load();
  if (typeof native[name] !== "function") throw new Error(unavailable);
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > 16 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid protected blob input");
  const data = await native[name](root, component, identity, hash, bytes);
  if (!Buffer.isBuffer(data) || data.length !== bytes || require("node:crypto").createHash("sha256").update(data).digest("hex") !== hash) throw new Error("Invalid protected blob contents");
  return Buffer.from(data);
});
const protectedBlobMoveAvailable = () => ["protectedBlobMoveInspect", "protectedBlobMoveRead", "protectedBlobMoveRename"].every((name) => typeof load()[name] === "function");
const quarantineRenameExclusiveAvailable = () => typeof load().quarantineRenameExclusive === "function";
const quarantineDisposeAvailable = () => typeof load().quarantineDispose === "function";
const quarantineDisposeBatchAvailable = () => typeof load().quarantineDisposeBatch === "function";
const protectProcessMemory = () => load().protectProcessMemory?.() === true;
const socketPeerIdentity = (fd) => Number.isSafeInteger(fd) && fd >= 0 ? load().socketPeerIdentity?.(fd) : undefined;
const socketPeerAvailable = () => load().socketPeerAvailable?.() === true && typeof load().socketPeerIdentity === "function";
// Orchestra supplies an authorized source and owns the private destination and cancellation lifetime.
const reviewHistoryProject = (repository, destination, sha256, milliseconds, signal) => later(() => {
  const native = load();
  if (typeof native.reviewHistoryProject !== "function") throw new Error("History projection primitive unavailable");
  return native.reviewHistoryProject(repository, destination, sha256, milliseconds, cancelOf(signal));
});
module.exports = {
  reviewHistoryProject, protectedBlobAvailable, protectedBlobPublish, protectedBlobMoveAvailable,
  quarantineProtectedAvailable, quarantineProtectedRename, quarantineProtectedRestore, quarantineProtectedRestoreAvailable,
  quarantineProtectedDisposeBatch, quarantineProtectedDisposeBatchAvailable,
  quarantineDisposeAvailable, quarantineDisposeBatchAvailable, quarantineRenameExclusiveAvailable,
  run, spawn, configure, OmniError, protectProcessMemory, socketPeerIdentity, socketPeerAvailable,
};
module.exports.protectedBlobIdentity = quarantineOperation("protectedBlobIdentity");
module.exports.protectedBlobRead = protectedBlobReader("protectedBlobRead", "Protected blob primitive unavailable");
module.exports.protectedBlobMoveRead = protectedBlobReader("protectedBlobMoveRead", "Protected blob move unavailable");
module.exports.protectedBlobMoveRename = quarantineProtectedMutation("protectedBlobMoveRename");
module.exports.protectedBlobMoveInspect = protectedInspection("protectedBlobMoveInspect", "Protected blob move unavailable", "Invalid protected blob inspection result", /^[0-9]+:[1-9][0-9]*$/);
module.exports.quarantineProtectedInspect = protectedInspection("quarantineProtectedInspect", "Quarantine primitive unavailable: quarantineProtectedInspect", "Invalid protected quarantine inspection result", /^[0-9]+:[0-9]+$/);
module.exports.quarantineProtectedOccupied = quarantineOperation("quarantineProtectedOccupied");
module.exports.quarantineIdentity = quarantineOperation("quarantineIdentity");
module.exports.quarantineInspect = quarantineOperation("quarantineInspect");
module.exports.quarantineRename = quarantineOperation("quarantineRename");
module.exports.quarantineRenameExclusive = quarantineOperation("quarantineRenameExclusive");
module.exports.quarantineDispose = quarantineOperation("quarantineDispose");
module.exports.quarantineDisposeBatch = quarantineOperation("quarantineDisposeBatch");
