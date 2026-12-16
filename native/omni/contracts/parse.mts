import type { Trace } from "./v1.mts"

// Validate the closed v1 format at the JSON boundary. Never echo untrusted values.
function check(valid: unknown, field: string): asserts valid {
  if (!valid) throw new TypeError("Invalid Fabric v1 trace at " + field)
}

function object(value: unknown, keys: string): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value), keys)
  const allowed = keys.split(" ")
  check(Object.keys(value).every(key => allowed.includes(key)), keys)
}

function count(value: unknown, field: string): asserts value is number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= 0, field)
}

function id(value: unknown, field: string): asserts value is string {
  check(typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(value), field)
}

function oneOf(value: unknown, options: string, field: string) {
  check(typeof value === "string" && options.split(" ").includes(value), field)
}

function execution(value: unknown) {
  object(value, "version id session target")
  check(value.version === 1, "version")
  id(value.id, "execution.id")
  const session = value.session
  object(session, "id name owner")
  id(session.id, "session.id")
  // In Unicode mode a valid pair is one code point outside the surrogate range.
  // The wire limit still counts UTF-16 units, including both halves of each pair.
  check(typeof session.name === "string" && session.name.trim().length &&
    session.name.length <= 128 && !/[\x00-\x1f\x7f\ud800-\udfff]/u.test(session.name), "session.name")
  oneOf(session.owner, "host service", "session.owner")
  const target = value.target
  object(target, "id os arch capabilities")
  id(target.id, "target.id")
  id(target.arch, "target.arch")
  oneOf(target.os, "linux macos windows", "target.os")
  const caps = target.capabilities
  object(caps, "sessions memory cpu")
  oneOf(caps.sessions, "host persistent unsupported unknown", "capabilities.sessions")
  for (const key of ["memory", "cpu"]) oneOf(caps[key], "observe enforce unsupported unknown", key)
  return value.id
}

function outcome(value: unknown) {
  object(value, "reason exitCode signal")
  oneOf(value.reason, "exit signal killed timeout aborted memory_exceeded", "reason")
  if (value.exitCode !== null) {
    count(value.exitCode, "exitCode")
    check(value.exitCode <= 0xffffffff && value.signal === null && value.reason !== "signal", "exitCode")
    return
  }
  check(typeof value.signal === "string" && /^SIG[A-Z0-9]+$/.test(value.signal) && value.reason !== "exit", "signal")
}

function detail(event: Record<string, unknown>) {
  const keys = "executionId seq atMs type"
  switch (event.type) {
    case "started":
    case "tree-stopped":
      return object(event, keys)
    case "root-exited":
      object(event, keys + " outcome")
      return outcome(event.outcome)
    case "sample": {
      object(event, keys + " resources")
      const sample = event.resources
      object(sample, "rssBytes cpuMs")
      check(Object.keys(sample).length, "resources")
      for (const key of Object.keys(sample)) count(sample[key], key)
      return
    }
    case "artifact": {
      object(event, keys + " artifact")
      const artifact = event.artifact
      object(artifact, "id bytes sha256")
      id(artifact.id, "artifact.id")
      count(artifact.bytes, "bytes")
      check(typeof artifact.sha256 === "string" && /^[a-f0-9]{64}$/.test(artifact.sha256), "sha256")
      return
    }
    default:
      check(false, "event.type")
  }
}

/** Parse a bounded JSON document supplied by a reader. Readers enforce their byte budget before decoding. */
export function parseTrace(json: string): Trace {
  let trace: unknown
  try {
    trace = JSON.parse(json)
  } catch {
    throw new TypeError("Invalid Fabric v1 JSON")
  }
  object(trace, "execution events")
  const executionId = execution(trace.execution)
  check(Array.isArray(trace.events) && trace.events.length > 0, "events")
  let last = 0
  let gap = false
  let root = false
  let stopped = false
  for (const item of trace.events as unknown[]) {
    check(item && typeof item === "object" && "type" in item, "event")
    const event = item as Record<string, unknown>
    count(event.seq, "seq")
    count(event.atMs, "atMs")
    check(event.executionId === executionId && event.seq > last, "event identity or sequence")
    check((event.seq === 1) === (event.type === "started"), "started")
    gap ||= event.seq > Math.max(1, last) + 1
    detail(event)
    if (event.type === "root-exited") {
      check(!root && !stopped, "root-exited")
      root = true
    }
    if (event.type === "tree-stopped") {
      check(!stopped && (root || gap), "tree-stopped")
      stopped = true
    }
    last = event.seq
  }
  return trace as Trace
}
