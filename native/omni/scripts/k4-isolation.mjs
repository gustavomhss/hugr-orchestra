// The timed subprocess never waits for this observer. Read only at the invocation boundaries.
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
