//! A bounded set of Darwin process generations that predate the first supervised spawn.
//!
//! An already running process cannot join another existing session. A forked child is a new
//! generation and `setsid` creates a different session. The kernel associates each `EVFILT_PROC`
//! watch with a process, carries it across exec, and queues its exit or reap before its PID can be reused.
//! Draining after each fresh PID snapshot removes watched generations before any recycled number in
//! that snapshot can be skipped. No admission or confirmation depends on this optimization being
//! available. Lost or ambiguous watch evidence disables it and leaves the full snapshot to inspect.

use std::collections::HashSet;
use std::os::fd::{AsFd, AsRawFd, OwnedFd};
use std::ptr::{null, null_mut};

use super::all_pids;
use crate::unix::sys;

const MAX_WATCHES: usize = 1024;
const DRAIN_BATCH: usize = 64;
// XNU can suppress NOTE_EXIT when a tracing parent takes over a process. Its final reap still
// queues NOTE_REAP before the PID becomes available, including when the old parent has died.
#[allow(
    deprecated,
    reason = "the documented Darwin reap note covers an exit withheld from a foreign watcher"
)]
const REAP_EVENT: u32 = libc::NOTE_REAP;
const EXIT_EVENTS: u32 = libc::NOTE_EXIT | REAP_EVENT;
static IMMEDIATE: libc::timespec = libc::timespec { tv_sec: 0, tv_nsec: 0 };

pub(in crate::unix) struct Preexisting {
    queue: OwnedFd,
    pids: HashSet<i32>,
}

impl Preexisting {
    /// Called only during real supervisor bootstrap, before the first managed process exists.
    pub(in crate::unix) fn capture() -> Option<Self> {
        Self::register(all_pids()?, EXIT_EVENTS)
    }

    fn register(pids: Vec<i32>, events: u32) -> Option<Self> {
        if pids.len() > MAX_WATCHES {
            return None;
        }
        let mut expected = HashSet::with_capacity(pids.len());
        let mut changes = Vec::with_capacity(pids.len());
        for pid in pids.into_iter().filter(|&pid| pid > 0) {
            if !expected.insert(pid) {
                return None;
            }
            changes.push(libc::kevent {
                ident: usize::try_from(pid).ok()?,
                filter: libc::EVFILT_PROC,
                flags: libc::EV_ADD | libc::EV_ONESHOT | libc::EV_RECEIPT,
                fflags: events,
                data: 0,
                udata: null_mut(),
            });
        }
        if changes.is_empty() {
            return None;
        }
        // SAFETY: kqueue takes no arguments. A successful descriptor is newly owned.
        let queue = sys::owned(sys::cvt(unsafe { libc::kqueue() }).ok()?);
        sys::set_cloexec(queue.as_fd()).ok()?;
        let count = i32::try_from(changes.len()).ok()?;
        let mut receipts = vec![event_buffer(); changes.len()];
        // SAFETY: the change and receipt arrays contain count initialized elements in separate buffers.
        // The zero timeout prevents waiting for any event beyond the registration receipts.
        let received = unsafe {
            libc::kevent(
                queue.as_raw_fd(),
                changes.as_ptr(),
                count,
                receipts.as_mut_ptr(),
                count,
                &raw const IMMEDIATE,
            )
        };
        if received != count {
            return None;
        }
        let mut watched = HashSet::with_capacity(expected.len());
        for receipt in receipts {
            let pid = i32::try_from(receipt.ident).ok()?;
            if receipt.filter != libc::EVFILT_PROC || receipt.flags & libc::EV_ERROR == 0 || !expected.remove(&pid) {
                return None;
            }
            let error = receipt.data;
            match error {
                0 => {
                    watched.insert(pid);
                }
                // The kernel did not register that generation. Inspect its PID normally.
                error
                    if [libc::ESRCH, libc::EPERM, libc::EACCES]
                        .iter()
                        .any(|&errno| error == errno as libc::intptr_t) => {}
                _ => return None,
            }
        }
        (!watched.is_empty()).then_some(Self { queue, pids: watched })
    }

    pub(super) fn prune(watched: &mut Option<Self>, sids: &HashSet<i32>, pids: &mut Vec<i32>) {
        let Some(watch) = watched.as_mut() else { return };
        if !watch.drain() || watch.pids.is_empty() || sids.iter().any(|sid| watch.pids.contains(sid)) {
            // On ambiguity, do not use any part of the exclusion set, even for this scan.
            *watched = None;
            return;
        }
        pids.retain(|pid| !watch.pids.contains(pid));
    }

    fn drain(&mut self) -> bool {
        let mut events = [event_buffer(); DRAIN_BATCH];
        loop {
            // SAFETY: no changes; events has DRAIN_BATCH initialized writable elements.
            let count = unsafe {
                libc::kevent(
                    self.queue.as_raw_fd(),
                    null(),
                    0,
                    events.as_mut_ptr(),
                    DRAIN_BATCH as i32,
                    &raw const IMMEDIATE,
                )
            };
            let Ok(count) = usize::try_from(count) else {
                return false;
            };
            if count == 0 {
                return true;
            }
            let Some(ready) = events.get(..count) else { return false };
            for event in ready {
                let Ok(pid) = i32::try_from(event.ident) else {
                    return false;
                };
                // Each valid event removes one distinct PID. That also bounds the drain when the
                // kernel reports a stream of events without an empty read.
                if event.filter != libc::EVFILT_PROC
                    || event.flags & libc::EV_ERROR != 0
                    || event.fflags == 0
                    || event.fflags & !EXIT_EVENTS != 0
                    || !self.pids.remove(&pid)
                {
                    return false;
                }
            }
        }
    }
}

const fn event_buffer() -> libc::kevent {
    libc::kevent {
        ident: 0,
        filter: 0,
        flags: 0,
        fflags: 0,
        data: 0,
        udata: null_mut(),
    }
}

#[cfg(test)]
mod tests;
