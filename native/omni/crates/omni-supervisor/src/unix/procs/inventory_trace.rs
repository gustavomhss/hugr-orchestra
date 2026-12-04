//! Scratch-only observation of native inventory cost.

use super::super::mac_pid_trace::mark;

/// Holds counts locally while the inventory inspects the PID snapshot.
pub(super) struct Attempt {
    pub(super) fallbacks: u64,
    matches: u32,
}

impl Attempt {
    pub(super) fn start() -> Self {
        mark("sup_inventory_pid_list_begin", 0, 0);
        Self {
            fallbacks: 0,
            matches: 0,
        }
    }

    pub(super) fn listed(&self, pids: Option<usize>) {
        let count = pids.and_then(|n| u32::try_from(n).ok()).unwrap_or(u32::MAX);
        mark("sup_inventory_pid_list_end", 0, count);
    }

    pub(super) fn matched(&mut self) {
        self.matches += 1;
    }
}

impl Drop for Attempt {
    fn drop(&mut self) {
        mark("sup_inventory_inspect_end", self.fallbacks, self.matches);
    }
}

/// Samples the single supervisor thread's CPU clock, which excludes time off CPU.
pub(in crate::unix) fn thread_cpu_ns() -> Option<u64> {
    let mut now = libc::timespec { tv_sec: 0, tv_nsec: 0 };
    // SAFETY: `now` is a writable timespec. This clock reads the calling thread.
    if unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &raw mut now) } != 0 {
        return None;
    }
    let seconds = u64::try_from(now.tv_sec).ok()?;
    let nanos = u64::try_from(now.tv_nsec).ok().filter(|&n| n < 1_000_000_000)?;
    seconds.checked_mul(1_000_000_000)?.checked_add(nanos)
}
