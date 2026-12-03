// Independent Linux observations. Nothing here imports the SDK or signals a numeric PID.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, readdirSync } from "node:fs";

function stat(pid) {
  assert(Number.isSafeInteger(pid) && pid > 1, "invalid fixture PID");
  try {
    const text = readFileSync(`/proc/${pid}/stat`, "utf8");
    const end = text.lastIndexOf(") ");
    assert(end > 0 && text.startsWith(`${pid} (`), "malformed proc stat");
    const fields = text.slice(end + 2).trim().split(/\s+/);
    assert(fields.length >= 20 && /^[RSDZTWXxKPI]$/.test(fields[0]), "unknown process state");
    for (const at of [1, 3, 19]) assert(/^\d+$/.test(fields[at]), "malformed process identity");
    return { state: fields[0], parentPid: Number(fields[1]), sessionId: Number(fields[3]), ticks: fields[19] };
  } catch (error) {
    if (["ENOENT", "ESRCH"].includes(error.code)) return null;
    throw error;
  }
}

export function identity(pid) {
  const first = stat(pid);
  if (!first) return null;
  let status;
  try { status = readFileSync(`/proc/${pid}/status`, "utf8"); }
  catch (error) {
    if (["ENOENT", "ESRCH"].includes(error.code)) return null;
    throw error;
  }
  const uids = /^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$/m.exec(status);
  assert(uids, "proc status has no complete UID identity");
  const last = stat(pid);
  if (!last) return null;
  assert.equal(last.ticks, first.ticks, "PID reused during identity observation");
  const boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
  assert(/^[0-9a-f-]{36}$/.test(boot), "invalid Linux boot identity");
  return { pid, birth: `${boot}:${last.ticks}`, parentPid: last.parentPid,
    sessionId: last.sessionId, state: last.state, uids: uids.slice(1).map(Number) };
}

function live(current) { return current && !["Z", "X", "x"].includes(current.state); }

export function observe(expected) {
  const current = identity(expected.pid);
  if (!current) return { ...expected, observation: "absent" };
  if (current.birth !== expected.birth) return { ...expected, observation: "reused", currentBirth: current.birth };
  assert.deepEqual(current.uids, expected.uids, "fixture UID identity changed");
  assert.equal(current.sessionId, expected.sessionId, "fixture left its recorded POSIX session");
  return { ...current, observation: live(current) ? "alive" : "terminated" };
}

export function sessionMembers(sessionId) {
  const members = [];
  for (const name of readdirSync("/proc").filter((name) => /^\d+$/.test(name) && Number(name) > 1)) {
    const current = stat(Number(name));
    if (!live(current) || current.sessionId !== sessionId) continue;
    const member = identity(Number(name));
    if (live(member) && member.sessionId === sessionId) members.push(member);
  }
  return members.sort((a, b) => a.pid - b.pid);
}

export function assertAlive(members) {
  assert(members.length > 0, "empty identity observation is not evidence");
  const observations = members.map(observe);
  assert(observations.every((item) => item.observation === "alive"), JSON.stringify(observations));
  return observations;
}

export function assertGone(members) {
  assert(members.length > 0, "empty absence observation is not evidence");
  const observations = members.map(observe);
  assert(observations.every((item) => item.observation !== "alive"), `live identities after completion: ${JSON.stringify(observations)}`);
  for (const sid of new Set(members.map((item) => item.sessionId))) {
    assert.deepEqual(sessionMembers(sid), [], `live POSIX-session members remain after completion: ${sid}`);
  }
  return observations;
}

export function register(registry, role, member) {
  assert(member, `could not record ${role}`);
  appendFileSync(registry, JSON.stringify({ role, identity: member }) + "\n", { mode: 0o600 });
}

// Python holds pidfds opened before the SDK action. Its process is an outside-tree sentinel.
export async function witness(python, fixture, registry) {
  const child = spawn(python, [fixture, "witness", registry], { stdio: ["pipe", "pipe", "pipe"] });
  const requests = new Map();
  let sequence = 0;
  let buffer = "";
  let diagnostic = "";
  let failure;
  let closed = false;
  function fail(error) {
    failure = error;
    for (const request of requests.values()) { clearTimeout(request.timer); request.reject(error); }
    requests.clear();
  }
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { diagnostic = (diagnostic + chunk).slice(-32_768); });
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    try {
      buffer += chunk;
      assert(buffer.length < 1_048_576, "pidfd witness output exceeded its bound");
      while (buffer.includes("\n")) {
        const at = buffer.indexOf("\n");
        const response = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        const request = requests.get(response.id);
        assert(request, "unexpected pidfd witness response");
        clearTimeout(request.timer);
        requests.delete(response.id);
        if (response.error) request.reject(new Error(response.error));
        else request.resolve(response);
      }
    } catch (error) { fail(error); }
  });
  child.on("error", fail);
  child.stdin.on("error", fail);
  const ended = new Promise((resolve) => child.once("exit", (code, signal) => {
    if (!closed || code !== 0) fail(new Error(`pidfd witness exited ${code}/${signal}: ${diagnostic}`));
    resolve({ code, signal });
  }));
  function ask(op, members = []) {
    if (failure) return Promise.reject(failure);
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { requests.delete(id); reject(new Error(`pidfd witness timed out: ${op}`)); }, 10_000);
      requests.set(id, { resolve, reject, timer });
      child.stdin.write(JSON.stringify({ id, op, members }) + "\n");
    });
  }
  const initial = await ask("identity");
  assert.equal(initial.sentinel.pid, child.pid, "witness PID mismatch");
  assertAlive([initial.sentinel]);
  return {
    sentinel: initial.sentinel,
    async ask(op, members) {
      const result = await ask(op, members);
      assert.equal(result.sentinel.birth, initial.sentinel.birth, "outside-tree sentinel changed");
      assertAlive([initial.sentinel]);
      return result;
    },
    async close() {
      closed = true;
      await ask("quit");
      child.stdin.end();
      const result = await ended;
      assert.equal(result.code, 0, diagnostic);
    },
  };
}
