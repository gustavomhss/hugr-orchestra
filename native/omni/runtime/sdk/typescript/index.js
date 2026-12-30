import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import process from "node:process";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const binary = process.platform === "win32" ? "hugr-fabric-supervisor.exe" : "hugr-fabric-supervisor";
const executable = fileURLToPath(new URL(binary, import.meta.url));
// Verify package membership once, before loading any native code. A mismatched
// pair refuses execution. An observer using only the host channel needs neither.
async function matchesPackage(name) {
  try {
    const expected = require("./package.json").fabricNative?.[name];
    if (!expected) return false;
    const digest = createHash("sha256");
    const source = createReadStream(fileURLToPath(new URL(name, import.meta.url)), { highWaterMark: 256 * 1024 });
    for await (const chunk of source) digest.update(chunk);
    return digest.digest("hex") === expected;
  } catch {
    return false;
  }
}
const matched = (await Promise.all([matchesPackage(binary), matchesPackage("fabric.node")])).every(Boolean);

let runtime;
let sequence = 0;

export class FabricError extends Error {
  constructor(code, message, result, cause) {
    super(message, { cause });
    this.name = "FabricError";
    this.code = code;
    if (result !== undefined) this.result = result;
  }
}

const errors = new Map([
  [1, "NOT_FOUND"], [2, "NOT_EXECUTABLE"], [3, "INVALID_CWD"], [4, "INVALID_ARGUMENT"],
  [5, "ABORTED"], [6, "OUTPUT_LIMIT"], [7, "CLOSED"], [8, "IO"], [256, "ACCESS_DENIED"],
  [257, "BINDING_REQUIRED"], [258, "CONFLICT"], [259, "STALE_STATE"], [260, "UNSUPPORTED"],
  [261, "UNAVAILABLE"], [262, "INCOMPATIBLE"],
]);
const statuses = ["BRIDGE_FAILURE", "INVALID_ARGUMENT", "INCOMPATIBLE_ABI", "INVALID_REFERENCE",
  "WRONG_TYPE", "INSUFFICIENT_SPACE", "CONTEXT_CLOSED", "BUSY", "DOMAIN_ERROR", "BRIDGE_FAILURE"];
const reasons = [null, "exit", "signal", "killed", "timeout", "aborted", "memory_exceeded"];
const cleanups = ["unknown", "pending", "confirmed", "failed", "not_applicable"];
const outcomes = ["unknown", "success", "failure", "timeout", "cancelled", "memory_exceeded"];

function bridge() {
  if (runtime) return runtime;
  if (!matched) throw new FabricError("INCOMPATIBLE_ABI", "Fabric native components do not match the installed package");
  try {
    const { Runtime } = require("./fabric.node");
    runtime = new Runtime(executable, process.env.HUGR_FABRIC_SUPERVISOR || undefined);
    return runtime;
  } catch (cause) {
    if (cause.message === "INCOMPATIBLE_ABI") {
      throw new FabricError("INCOMPATIBLE_ABI", "The installed Fabric runtime does not implement ABI v1", undefined, cause);
    }
    throw new FabricError("UNAVAILABLE", cause.message, undefined, cause);
  }
}

function check(valid, message) {
  if (!valid) throw new FabricError("INVALID_ARGUMENT", message);
}

function literal(value, name) {
  check(typeof value === "string" && !value.includes("\0") && value.isWellFormed(), "Invalid " + name);
  return value;
}

function count(value, name, max = Number.MAX_SAFE_INTEGER) {
  if (value === undefined) return undefined;
  check(Number.isSafeInteger(value) && value >= 0 && value <= max, "Invalid " + name);
  return value;
}

function flag(value, name, fallback) {
  if (value === undefined) return fallback;
  check(typeof value === "boolean", "Invalid " + name);
  return value;
}

function program(command, args = [], options = {}) {
  check(literal(command, "command").length && Array.isArray(args), "Expected a program and an argument array");
  const { cwd, env, inheritEnv, maxRssBytes } = options;
  if (cwd !== undefined) literal(cwd, "cwd");
  check(env === undefined || (env && typeof env === "object" && !Array.isArray(env)), "Invalid env");
  const variables = Object.entries(env ?? {}).map(([name, value]) => ({
    name: literal(name, "environment name"),
    value: value === null ? undefined : literal(value, "environment value"),
  }));
  return {
    program: command, args: Array.from(args, arg => literal(arg, "argument")), cwd, env: variables,
    inheritEnv: flag(inheritEnv, "inheritEnv", true), maxRssBytes: count(maxRssBytes, "maxRssBytes"),
  };
}

function request(options) {
  const { input, maxOutputBytes, timeoutMs, graceMs } = options;
  if (input !== undefined) check(typeof input === "string" || input instanceof Uint8Array, "Invalid input");
  return {
    input: input === undefined ? undefined : Buffer.from(input),
    maxOutputBytes: count(maxOutputBytes, "maxOutputBytes"),
    timeout: count(timeoutMs, "timeoutMs", 0xffffffff), grace: count(graceMs, "graceMs", 0xffffffff),
    mergeStderr: flag(options.mergeStderr, "mergeStderr", false),
  };
}

function exit(root) {
  const { reason, code, signal, memoryLimit: sample } = root;
  if (!reasons[reason]) throw new FabricError("INCOMPATIBLE_ABI", "Unknown exit reason");
  return {
    exitCode: code ?? null, signal: signal ?? null, reason: reasons[reason],
    success: reason === 1 && code === 0,
    memoryLimit: sample ? {
      treeId: sample.treeId, rssBytes: BigInt(sample.rssBytes),
      limitBytes: BigInt(sample.limitBytes), sampledAt: BigInt(sample.sampledAtMs),
    } : null,
  };
}

function diagnostic(issue, result) {
  return new FabricError(errors.get(issue.code) ?? "BRIDGE_FAILURE", issue.message, result);
}

function output(data, text) {
  return text ? Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8") : data;
}

function pipeline(reply, text) {
  return {
    success: reply.outcome === 1, reason: outcomes[reply.outcome] ?? "unknown",
    stdout: reply.stdout === undefined ? null : output(reply.stdout, text),
    integrity: ["unknown", "complete", "partial"][reply.integrity] ?? "unknown",
    cleanup: cleanups[reply.cleanup] ?? "unknown",
    stages: reply.stages.map(stage => ({
      execution: stage.execution ?? null,
      launch: ["unknown", "started", "not_started"][stage.launch] ?? "unknown",
      cleanup: cleanups[stage.cleanup] ?? "unknown",
      exit: stage.root ? exit(stage.root) : null,
      stderr: stage.stderr === undefined ? null : output(stage.stderr, text),
      lostBefore: stage.lostBefore === undefined ? null : BigInt(stage.lostBefore),
      error: stage.error ? diagnostic(stage.error) : null,
    })),
  };
}

async function submit(signal, send) {
  if (signal !== undefined) {
    check(typeof signal?.addEventListener === "function" && typeof signal.removeEventListener === "function",
      "Invalid AbortSignal");
    if (signal.aborted) throw new FabricError("ABORTED", "Cancelled before dispatch");
  }
  const host = bridge();
  const id = sequence = (sequence % 0xffffffff) + 1;
  const cancel = () => host.cancel(id);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const reply = await send(host, id);
    if (reply.status !== undefined) {
      const code = statuses[reply.status] ?? "BRIDGE_FAILURE";
      throw new FabricError(code, "Fabric rejected the call (" + code + ")");
    }
    return reply;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

async function execute(stages, options, piping) {
  const args = request(options);
  const text = flag(options.text, "text", true);
  const reply = await submit(options.signal, (host, id) => host.execute(id, stages, args, piping));
  let result;
  if (reply.root) {
    result = { ...exit(reply.root), stdout: output(reply.stdout, text), stderr: output(reply.stderr, text) };
  } else if (reply.stages) {
    result = pipeline(reply, text);
  }
  if (reply.error) throw diagnostic(reply.error, result);
  if (!result) throw new FabricError("BRIDGE_FAILURE", "Missing Fabric result");
  return result;
}

export async function run(command, args = [], options = {}) {
  return execute([program(command, args, options)], options, false);
}

function chain(stages, options) {
  check(Array.isArray(stages) && stages.length > 0, "A pipeline needs at least one stage");
  check(options.mergeStderr === undefined, "A pipeline keeps diagnostics separate");
  const commands = Array.from(stages, stage => {
    check(stage && typeof stage === "object", "Invalid pipeline stage");
    for (const key of ["timeoutMs", "graceMs", "input", "signal", "mergeStderr", "text", "maxOutputBytes", "pty"]) {
      check(stage[key] === undefined, key + " is not a stage option");
    }
    return program(stage.command, stage.args, stage);
  });
  return commands;
}

export async function pipe(stages, options = {}) {
  return execute(chain(stages, options), options, true);
}

function checked(reply) {
  if (reply.error) throw diagnostic(reply.error);
  if (reply.status !== undefined) {
    const code = statuses[reply.status] ?? "BRIDGE_FAILURE";
    throw new FabricError(code, "Fabric rejected the call (" + code + ")");
  }
  return reply;
}

function dimension(value) {
  check(count(value, "PTY size", 65535) > 0, "Expected a positive PTY size");
  return value;
}

export function spawn(command, args = [], options = {}) {
  const { signal, pty, stdin } = options;
  check(options.input === undefined && options.maxOutputBytes === undefined, "Use write() and chunks() with spawn");
  check(pty === undefined || pty === true || (pty && typeof pty === "object"), "Invalid PTY");
  check(stdin === undefined || stdin === "pipe" || stdin === "null", "Invalid stdin");
  check(!pty || (stdin === undefined && !options.mergeStderr), "PTY has one combined stream");
  if (signal !== undefined) {
    check(typeof signal?.addEventListener === "function" && typeof signal.removeEventListener === "function",
      "Invalid AbortSignal");
    if (signal.aborted) throw new FabricError("ABORTED", "Cancelled before dispatch");
  }
  const binary = !flag(options.text, "text", true);
  const config = {
    program: program(command, args, options), options: request(options), binary,
    pipeStdin: stdin === "pipe", backpressure: flag(options.backpressure, "backpressure", false),
    size: pty ? [dimension(pty.cols ?? 80), dimension(pty.rows ?? 24)] : undefined,
  };
  const host = bridge();
  const child = checked(host.spawn(config)).handle;
  const action = async (operation, grace, resource = child) =>
    checked(await submit(undefined, (api, id) => api.childCall(id, resource, operation, grace)));
  let disposed;
  const onAbort = () => { void action("cancel").catch(() => {}); };
  signal?.addEventListener("abort", onAbort, { once: true });

  async function* read(lines) {
    const cursor = checked(host.cursor(child, lines)).handle;
    try {
      for (;;) {
        const next = await action("read", undefined, cursor);
        if (next.end) return;
        const stream = [null, "stdout", "stderr", "pty"][next.stream];
        if (!stream) throw new FabricError("BRIDGE_FAILURE", "Missing stream identity");
        const lostBefore = next.lostBefore === undefined ? undefined : BigInt(next.lostBefore);
        if (lines) yield { stream, text: output(next.stdout, true), lostBefore, continues: next.continues };
        else yield { stream, data: output(next.stdout, !binary), lostBefore };
      }
    } finally {
      cursor.close();
    }
  }

  const stop = async ({ graceMs } = {}) => exit((await action("stop", count(graceMs, "graceMs", 0xffffffff))).root);
  const dispose = () => disposed ??= stop().finally(() => {
    signal?.removeEventListener("abort", onAbort);
    child.close();
  }).then(() => undefined);
  const base = {
    chunks: () => read(false),
    lines: () => read(true),
    wait: async () => exit((await action("wait")).root),
    async write(data) {
      check(typeof data === "string" || data instanceof Uint8Array, "Expected string or Uint8Array");
      const bytes = Buffer.from(data);
      checked(await submit(undefined, (api, id) => api.write(id, child, bytes)));
    },
    stop, dispose, [Symbol.asyncDispose]: dispose,
  };
  return pty ? {
    ...base, resize(cols, rows) { checked(host.resize(child, dimension(cols), dimension(rows))); },
  } : {
    ...base, async closeStdin() { await action("closeStdin"); },
  };
}

import { associate } from "./link.js";
import { terminalActions, sessionActions } from "./managed.js";

export function connectChild(target) {
  return associate(target, process.stdin, process.stdout, FabricError);
}

const requestStates = ["unknown", "queued", "active", "not_started", "finished"];
const causes = [null, "capacity", "memory_pressure", "high_load", "low_battery", "mission_changed",
  "expired", "cancelled", "capacity_exceeded", "guarantee_unavailable", "conflict", "creation_failed", "refused"];
const reads = ["unknown", "observed", "wait_expired", "condition_unreachable", "unavailable"];

function receipt(reply, text) {
  const record = reply.request;
  const reading = { read: reads[reply.readStatus ?? 1] ?? "unknown", gap: Boolean(reply.gap) };
  if (!record) return { ...reading, request: null };
  let capture = null;
  if (reply.stages) capture = pipeline(reply, text);
  else if (reply.root && reply.stdout !== undefined && reply.stderr !== undefined) {
    capture = { ...exit(reply.root), stdout: output(reply.stdout, text), stderr: output(reply.stderr, text) };
  }
  return {
    ...reading,
    request: {
      origin: record.origin, key: record.key, session: record.session, mission: record.mission ?? null,
      services: record.services ?? null,
      state: requestStates[record.state] ?? "unknown", reason: causes[record.reason] ?? null,
      result: outcomes[record.outcome] ?? "unknown", target: record.target ?? null, execution: record.execution ?? null,
      cancelRequested: record.cancelState ? record.cancelState === 2 : null,
      cleanup: cleanups[reply.cleanup] ?? "unknown", exit: reply.root ? exit(reply.root) : null, capture,
    },
  };
}

export async function connect(origin, { queryOnly = false, signal } = {}) {
  check(literal(origin, "origin").length > 0, "A named origin is required");
  const reply = checked(await submit(signal, (api, id) => api.connect(id, origin, flag(queryOnly, "queryOnly", false))));
  const link = reply.handle;
  if (!link || reply.identity?.origin !== origin) {
    link?.close();
    throw new FabricError("INCOMPATIBLE", "Origin mismatch");
  }

  const mutate = async (action, name, details = {}) => {
    check(literal(name, "identity").length > 0, "A name or ID is required");
    return checked(await submit(undefined, (api, id) => api.mutate(id, link, action, { origin, name, ...details })));
  };

  async function inspect(key, options = {}, cancel = false) {
    check(literal(key, "key").length > 0, "A request key is required");
    const condition = [undefined, "started", "final", "cleaned"].indexOf(options.until);
    check(condition >= 0, "Unknown wait condition");
    const q = { origin, key, cancel, condition, terminal: false, wait: count(options.waitMs, "waitMs", 0xffffffff) };
    const response = checked(await submit(options.signal, (api, id) => api.inspect(id, link, q)));
    return receipt(response, false);
  }

  const client = { link, origin, FabricError, check, submit, checked, literal, program, count, dimension, receipt, cleanups };
  function session({ id: session, version, mission, name }) {
    const send = async (key, stages, options, piping) => {
      check(literal(key, "key").length > 0, "A request key is required");
      const priority = ["default", "interactive", "background"].indexOf(options.priority ?? "default");
      check(priority >= 0, "Invalid priority");
      const owner = { origin, key, session, version, mission, priority, wait: count(options.waitMs, "waitMs", 0xffffffff) };
      const args = { ...request(options), owner };
      const text = flag(options.text, "text", true);
      const response = checked(await submit(options.signal, (api, id) => api.execute(id, stages, args, piping, link)));
      return receipt(response, text);
    };
    return Object.freeze({
      origin, id: session, name, mission: mission ?? null, version,
      ...sessionActions(client, { origin, session, version, mission, priority: 0 }),
      async run(key, command, args = [], options = {}) {
        return send(key, [program(command, args, options)], options, false);
      },
      async pipe(key, stages, options = {}) { return send(key, chain(stages, options), options, true); },
      async end() { return cleanups[(await mutate("end", session)).cleanup] ?? "unknown"; },
    });
  }

  return Object.freeze({
    origin,
    ...terminalActions(client),
    status: (key, options) => inspect(key, options),
    cancel: key => inspect(key, {}, true),
    async createMission(name, { slots, reserved } = {}) {
      if (slots !== undefined) check(count(slots, "slots", 0xffffffff) > 0, "Expected at least one slot");
      if (reserved !== undefined) check(count(reserved, "reserved", 0xffffffff) <= slots, "Invalid reservation");
      const result = await mutate("mission", name, { slots, reserved });
      return Object.freeze({ id: result.identity.id, name: result.identity.name });
    },
    async completeMission(id) { await mutate("complete", id); },
    async cancelMission(id) { return cleanups[(await mutate("cancel", id)).cleanup] ?? "unknown"; },
    async createSession(name, mission) {
      if (mission !== undefined) literal(mission, "mission");
      return session((await mutate("session", name, { mission })).identity);
    },
    close() { link.close(); },
  });
}
