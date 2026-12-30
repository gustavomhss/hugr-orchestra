// What the TS runner's workloads share (the Rust runner's twin is qa/src/rust/{mod,ask}.rs): the setup qa/run hands
// down in HUGR_QA_* variables, task contexts (marker, roots, start), the oracle protocol (asks on stdout like
// records, answers on stdin), and the batch that bounds each task (K2), has the oracle check it as soon as it returns
// (K1), and prints one JSON record per task.

import { spawn as cpSpawn } from "node:child_process";
import { createInterface } from "node:readline";

const env = process.env;
export const setup = {
  root: env.HUGR_QA_ROOT,
  fixture: env.HUGR_QA_FIXTURE,
  cache: env.HUGR_QA_CACHE,
  run: env.HUGR_QA_RUN,
  inject: env.HUGR_QA_INJECT_ORPHAN === "1",
  taskEnv: JSON.parse(env.HUGR_QA_TASK_ENV ?? "{}"),
  sizes: JSON.parse(env.HUGR_QA_SIZES ?? "{}"),
  os: { darwin: "macos", win32: "windows" }[process.platform] ?? "linux",
};

/** What this runner may spend (`HUGR_QA_BOUND_MS`, set by qa/run), less a margin to report a hang itself. */
export const ownBoundMs = () => Math.max(Number(env.HUGR_QA_BOUND_MS ?? 600_000) - 10_000, 5_000);

export const emit = (record) => process.stdout.write(`${JSON.stringify(record)}\n`);

/** A time in ms since 1970 in Windows FILETIME units (100 ns since 1601): comparable with process creation times. */
const filetime = (ms) => ms * 10000 + 116444736000000000;
/** Now, a millisecond early. */
const filetimeNow = () => filetime(Date.now() - 1);

/** An answer takes one snapshot started after the ask (each OS tool bounded) and the kill. */
const ANSWER_MS = 90_000;
const CONSOLE_SETUP_MS = 45_000;
const waiting = new Map();
let nextId = 1;
let answers;

/** Asks the oracle; rejects when it reports an error or does not answer within `ANSWER_MS`. */
function ask(line, withinMs = ANSWER_MS) {
  answers ??= createInterface({ input: process.stdin }).on("line", (text) => {
    let answer;
    try {
      answer = JSON.parse(text);
    } catch {
      return;
    }
    const pending = waiting.get(answer.id);
    if (!pending) return;
    waiting.delete(answer.id);
    if (answer.error !== undefined) pending.reject(new Error(answer.error));
    else pending.resolve(answer.ok);
  });
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error(`the oracle did not answer within ${withinMs} ms`));
    }, withinMs);
    const settle = (f) => (value) => {
      clearTimeout(timer);
      f(value);
    };
    waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
    emit({ ...line, id });
  });
}

export const oracle = {
  /** K1 for a task that returned; `last`: no other task of its batch is running. */
  check: (probe, last, batchSince) => ask({ kind: "check", probe, last, batch_since: batchSince }),
  /** Verify the supervisor console while the pipe-only fixture is still held. */
  pinConsole: (fixture, withinMs = CONSOLE_SETUP_MS) => ask({ kind: "pin-console", fixture, within_ms: withinMs }, withinMs),
  /** K6's figures for this process and its supervisor. */
  usage: () => ask({ kind: "usage" }),
  /** A batch starts (`true`) or has ended (`false`). */
  arm: (on) => emit({ kind: "arm", on }),
};

/** Each root is bound by its PID and the time window of its spawn. */
function taskContext(tag) {
  const roots = [];
  const since = filetimeNow();
  return {
    tag,
    since,
    env: { ...setup.taskEnv, HUGR_QA_TASK: tag },
    now: filetimeNow,
    root: (pid, from) => roots.push({ pid, from, to: filetime(Date.now() + 1) }),
    probe: () => ({ tag, roots, since }),
    spec(program, args, more = {}) {
      return { program, args, env: this.env, graceMs: 2000, ...more };
    },
    fixture(args, more = {}) {
      return this.spec(setup.fixture, args, more);
    },
  };
}

/** Run a separate trusted pipe fixture before starting any Windows Fabric workload task. */
export async function prepareConsole() {
  const { spawn } = await import("./arm.mjs");
  const ctx = taskContext(`${setup.run}-console-`);
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("the supervisor console handshake timed out")), CONSOLE_SETUP_MS);
  });
  try {
    await Promise.race([limit, holdFixture()]);
  } finally {
    clearTimeout(timer);
  }

  async function holdFixture() {
    const child = spawn("fabric", ctx.fixture(["ready", "read-line", "exit=0"], { stdinPipe: true }), ctx);
    const { roots } = ctx.probe();
    if (roots.length !== 1) throw new Error("the console handshake did not record exactly one fixture identity");
    await child.expect("READY\n", 5000);
    await oracle.pinConsole(roots[0]);
    await child.write("release\n");
    if ((await child.wait(5000)) !== 0) throw new Error("the console handshake fixture did not exit successfully");
  }
}

export class Runner {
  constructor(arm) {
    this.arm = arm;
    this.next = 0;
    this.injected = false;
  }

  /** A fresh task context whose tag is used only by this workload task. */
  ctx() {
    return taskContext(`${setup.run}-${this.arm}-${++this.next}-`);
  }

  task(workload, task) {
    return this.batch(workload, [task]);
  }

  /**
   * Runs `tasks` ({ name, ctx, boundMs, body }) at once. Each, as soon as it returns or runs out of its bound (K2), is
   * checked by the oracle (K1: a snapshot taken after that moment, so a short-lived leftover cannot outlive the batch
   * unseen), which kills what it proves the task's. Then a record per task, in order. An outcome's `keep` (the child
   * it stopped) stays referenced until then: nothing may end its tree before the OS was asked.
   */
  async batch(workload, tasks) {
    // On Windows the fabric arm runs them one at a time: a root of `run()` is known there only as the supervisor's child,
    // which no concurrent task could be told apart from, so each such task is a batch of its own, checked at once.
    if (setup.os === "windows" && this.arm === "fabric" && tasks.length > 1) {
      for (const task of tasks) await this.batch(workload, [task]);
      return;
    }
    if (setup.inject && this.arm === "fabric" && !this.injected && tasks.length > 0) {
      this.injected = true;
      injectOrphan(tasks[0].ctx);
    }
    const batchSince = Math.min(...tasks.map((t) => t.ctx.since));
    let left = tasks.length;
    oracle.arm(true);
    const done = await Promise.all(
      tasks.map(async (t) => {
        const t0 = performance.now();
        let timer;
        const bound = new Promise((resolve) => (timer = setTimeout(() => resolve({ hung: true }), t.boundMs)));
        const ran = t.body().then(
          (outcome) => ({ outcome }),
          (e) => ({ fail: e?.stack ?? String(e) }),
        );
        const result = await Promise.race([ran, bound]);
        clearTimeout(timer);
        const ms = performance.now() - t0;
        const last = --left === 0;
        const found = await oracle.check(t.ctx.probe(), last, batchSince).then(
          (found) => ({ found }),
          (e) => ({ unobserved: e.message }),
        );
        return { ...result, ...found, ms };
      }),
    );
    oracle.arm(false);
    tasks.forEach((t, i) => {
      const r = done[i];
      const record = { kind: "task", workload, name: t.name, arm: this.arm, ms: Math.round(r.ms), hung: !!r.hung, orphans: 0, incomplete: 0, lost: 0 };
      const fails = [];
      if (r.hung) fails.push(`no return within ${t.boundMs} ms`);
      if (r.fail) fails.push(r.fail);
      if (r.unobserved) {
        record.unobserved = true;
        fails.push(`K1 not observed: ${r.unobserved}`);
      }
      if (r.found) {
        record.orphans = r.found.proven.length + r.found.batch.length;
        record.incomplete = r.found.incomplete.length;
      }
      if (r.outcome) {
        const o = r.outcome;
        if (o.stopMs !== undefined) Object.assign(record, { stop_ms: Math.round(o.stopMs), grace_ms: o.graceMs });
        if (o.lost) record.lost = o.lost;
        if (o.skip) record.skip = o.skip;
      }
      if (fails.length > 0) record.fail = fails.join("; ");
      emit(record);
    });
  }
}

/** A record of a measurement that did not return within `boundMs` (K2), for those that are not batches (K4, K6). */
export const hung = (workload, name, boundMs) => ({
  kind: "task",
  workload,
  name,
  arm: "fabric",
  ms: boundMs,
  hung: true,
  orphans: 0,
  incomplete: 0,
  lost: 0,
  fail: `no result within ${boundMs} ms`,
});

/** `--inject-orphan`: a process the task starts and never ends, with its marker and in its own group. K1 must count it. */
function injectOrphan(ctx) {
  const from = ctx.now();
  const leak = cpSpawn(setup.fixture, ["hang"], {
    env: { ...env, ...ctx.env },
    detached: process.platform !== "win32",
    stdio: "ignore",
  });
  ctx.root(leak.pid, from);
  if (setup.os === "windows") emit({ kind: "register-injection", pid: leak.pid, from });
  leak.unref();
  process.stderr.write(`qa: --inject-orphan left pid ${leak.pid} behind\n`);
}

/** K5: bytes missing from `got`, different in it, or extra in it, against `want` (Buffers). */
export function lost(want, got) {
  let altered = 0;
  const n = Math.min(want.length, got.length);
  for (let i = 0; i < n; i++) if (want[i] !== got[i]) altered++;
  return altered + Math.abs(want.length - got.length);
}
