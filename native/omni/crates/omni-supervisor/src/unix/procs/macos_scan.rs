//! Reusable capacity for fresh Darwin PID snapshots.

use std::collections::HashSet;
use std::time::Instant;

use super::{Inventory, collect, inspect};

/// Retains only the scratch storage. Each scan uses only the PIDs returned by its own enumeration.
#[derive(Default)]
pub(in crate::unix) struct PidBuffer(Vec<i32>);

impl PidBuffer {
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
        let pids = self.snapshot()?.iter().copied();
        if sids.len() == 1 {
            let &sid = sids.iter().next()?;
            return collect(pids, deadline, |pid| inspect(pid, |found| found == sid, names));
        }
        if sids.len() == 2 {
            let mut sids = sids.iter().copied();
            let (first, second) = (sids.next()?, sids.next()?);
            return collect(pids, deadline, |pid| {
                inspect(pid, |found| found == first || found == second, names)
            });
        }
        collect(pids, deadline, |pid| inspect(pid, |found| sids.contains(&found), names))
    }

    fn snapshot(&mut self) -> Option<&[i32]> {
        let buffer = &mut self.0;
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
