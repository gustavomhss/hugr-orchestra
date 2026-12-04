//! Reusable capacity for fresh Darwin PID snapshots.

use std::collections::HashSet;
use std::time::Instant;

use super::{Inventory, collect, inspect};

mod worker;
use worker::Worker;

/// The handoff is only worthwhile when there are enough per-process lookups to split.
const PARALLEL_MIN_PIDS: usize = 256;

/// Retains scratch storage and an optional read-only worker. Each scan enumerates the PIDs anew.
#[derive(Default)]
pub(in crate::unix) struct PidBuffer {
    buffer: Vec<i32>,
    worker: Option<Worker>,
}

impl PidBuffer {
    /// Construct the supervisor's scanner with its bounded worker on a multi-CPU system.
    pub(in crate::unix) fn for_sweeps() -> Self {
        let worker = std::thread::available_parallelism()
            .is_ok_and(|count| count.get() > 1)
            .then(Worker::new)
            .flatten();
        Self {
            buffer: Vec::new(),
            worker,
        }
    }

    /// Inspects a fresh snapshot of every process, returning `None` on an incomplete inventory.
    pub(in crate::unix) fn scan(
        &mut self,
        sids: &HashSet<i32>,
        names: bool,
        deadline: Option<Instant>,
    ) -> Option<Inventory> {
        if sids.is_empty() {
            return Some(Inventory::default());
        }
        let pids = Self::snapshot(&mut self.buffer)?;
        let Some(sessions) = SmallSessions::new(sids) else {
            return collect(pids.iter().copied(), deadline, |pid| {
                inspect(pid, |found| sids.contains(&found), names)
            });
        };
        if !names
            && deadline.is_none()
            && pids.len() >= PARALLEL_MIN_PIDS
            && let Some(worker) = &mut self.worker
        {
            // The owner takes the larger share so the worker can finish while the owner is
            // still inspecting its own PIDs. Both slices belong to this scan's fresh snapshot.
            let (local, remote) = pids.split_at(pids.len() * 3 / 5);
            if worker.submit(remote, sessions) {
                let mut local = sessions.scan(local, false, None)?;
                let remote = match worker.take_result() {
                    Some(result) => result?,
                    // A worker still running cannot hold up the control owner.
                    None => sessions.scan(remote, false, None)?,
                };
                for (sid, members) in remote.members {
                    local.members.entry(sid).or_default().extend(members);
                }
                local.exiting.extend(remote.exiting);
                return Some(local);
            }
        }
        sessions.scan(pids, names, deadline)
    }

    fn snapshot(buffer: &mut Vec<i32>) -> Option<&[i32]> {
        let mut slots = buffer.len();
        if slots == 0 {
            // SAFETY: a null buffer asks for the current capacity hint without writing any bytes.
            let hint = unsafe { libc::proc_listallpids(std::ptr::null_mut(), 0) };
            slots = usize::try_from(hint).ok().filter(|&n| n > 0)?.checked_mul(2)?;
        }
        loop {
            let bytes = i32::try_from(slots.checked_mul(size_of::<i32>())?).ok()?;
            if slots > buffer.len() {
                buffer.try_reserve_exact(slots - buffer.len()).ok()?;
                buffer.resize(slots, 0);
            }
            // SAFETY: `buffer` contains `slots` initialized i32s, exactly `bytes` writable bytes.
            let written = unsafe { libc::proc_listallpids(buffer.as_mut_ptr().cast(), bytes) };
            let count = usize::try_from(written).ok().filter(|&n| n > 0 && n <= slots)?;
            if count < slots {
                return buffer.get(..count);
            }
            // A filled buffer may be truncated. Retry the entire enumeration with room to spare.
            slots = slots.checked_mul(2)?;
        }
    }
}

#[derive(Clone, Copy)]
enum SmallSessions {
    One(i32),
    Two(i32, i32),
}

impl SmallSessions {
    fn new(sids: &HashSet<i32>) -> Option<Self> {
        let mut ids = sids.iter().copied();
        match sids.len() {
            1 => Some(Self::One(ids.next()?)),
            2 => Some(Self::Two(ids.next()?, ids.next()?)),
            _ => None,
        }
    }

    fn scan(self, pids: &[i32], names: bool, deadline: Option<Instant>) -> Option<Inventory> {
        let pids = pids.iter().copied();
        match self {
            Self::One(sid) => collect(pids, deadline, |pid| inspect(pid, |found| found == sid, names)),
            Self::Two(first, second) => collect(pids, deadline, |pid| {
                inspect(pid, |found| found == first || found == second, names)
            }),
        }
    }
}
