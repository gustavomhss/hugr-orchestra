// Sample only before launching the timed process and after it returns.
import assert from "node:assert/strict";
import { setTimeout as interval } from "node:timers/promises";
import { readFileSync } from "node:fs";
import { availableParallelism, cpus, loadavg } from "node:os";

function kernel(path) {
  try {
    return readFileSync(path, "utf8").trim();
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EACCES") return null;
    throw error;
  }
}

export function snapshot() {
  const usage = cpus().map((cpu) => cpu.times);
  const values = { time: new Date().toISOString(), available: availableParallelism(), load: loadavg(), usage };
  if (process.platform === "linux") {
    values.pressure = kernel("/proc/pressure/cpu");
    values.stat = kernel("/sys/fs/cgroup/cpu.stat");
    values.quota = kernel("/sys/fs/cgroup/cpu.max");
    values.affinity = kernel("/proc/self/status")?.match(/^Cpus_allowed_list:\s*(.+)$/m)?.[1];
  }
  return values;
}

// Account for setup and VM startup without executing any Git workload or sampling its latency.
// Use idle deltas rather than loadavg (always zero on Windows) or overlapping kernel/IRQ counters.
const windowMs = 5000;
const deadlineMs = 300000;
const consecutive = 3;

function counters() {
  return { ms: performance.now(), idle: cpus().map((cpu) => cpu.times.idle) };
}

export function settled(observations) {
  assert(Array.isArray(observations) && observations.length > 0);
  const first = observations[0];
  assert(Number.isFinite(first.ms) && first.ms >= 0 && Array.isArray(first.idle));
  assert(first.idle.length > 1 && first.idle.every((n) => Number.isFinite(n) && n >= 0));
  let quiet = 0;
  for (let i = 1; i < observations.length; i++) {
    assert(quiet < consecutive, "continued sampling after the first available window");
    const a = observations[i - 1];
    const b = observations[i];
    assert(Number.isFinite(b.ms) && Array.isArray(b.idle), "invalid CPU record");
    const elapsed = b.ms - a.ms;
    assert(elapsed >= windowMs && b.ms - first.ms <= deadlineMs, "invalid or expired setup interval");
    assert.equal(b.idle.length, first.idle.length, "CPU count changed during setup");
    let idle = 0;
    for (const [index, value] of b.idle.entries()) {
      const delta = value - a.idle[index];
      assert(Number.isFinite(value) && Number.isFinite(delta) && delta >= 0 && delta <= elapsed + 100, "invalid CPU idle delta");
      idle += delta;
    }
    // Less than one logical CPU occupied by unrelated work across the machine.
    quiet = idle > (first.idle.length - 1) * elapsed ? quiet + 1 : 0;
  }
  return quiet === consecutive;
}

export async function settle(log) {
  log.push(counters());
  while (!settled(log)) {
    if (performance.now() - log[0].ms + windowMs > deadlineMs) {
      throw new Error("K4 host remained busy during setup; measurement not started");
    }
    const end = log.at(-1).ms + windowMs;
    do {
      await interval(Math.max(1, Math.ceil(end - performance.now())));
    } while (performance.now() < end);
    log.push(counters());
  }
}
