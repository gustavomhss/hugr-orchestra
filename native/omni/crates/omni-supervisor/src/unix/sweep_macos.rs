//! One read-only Darwin enumerator for exited, still-pinned roots. The control thread owns all tree
//! state, deadlines, signals, waitpid calls and replies. A full queue, unavailable worker or late
//! result goes through the original synchronous inventory (including its descriptor-reserve retry).
//! Nothing a worker does can delay shutdown or signal a recycled number.

use std::collections::{HashMap, HashSet};
use std::os::fd::{AsFd, AsRawFd, OwnedFd, RawFd};
use std::sync::mpsc::{Receiver, SyncSender, TryRecvError, sync_channel};
use std::thread::Builder;
use std::time::Instant;

use super::procs::{self, Inventory};
use super::sweep::{SWEEP, dying};
use super::trees::{Exec, Tree, Trees};
use super::{observe, setup, sys, watch};

pub(super) enum Scan {
    Waiting,
    Complete(Inventory),
    Inline,
}

#[derive(PartialEq, Eq, Hash)]
struct Root {
    id: u64,
    pid: i32,
    forced: bool,
}

impl Root {
    fn eligible(id: u64, t: &Tree, now: Instant) -> Option<Self> {
        // Live roots, known descendants, terminal handshakes and grace periods stay on the owner.
        if t.gone || t.exit.is_none() || !t.known.is_empty() || !matches!(t.exec, Exec::Running) {
            return None;
        }
        if let Some(stop) = &t.stop
            && (stop.deadline > now || stop.group_graced || stop.members_left.is_some())
        {
            return None;
        }
        Some(Self {
            id,
            pid: t.pid,
            forced: t.stop.is_some(),
        })
    }
}

struct Job {
    sessions: HashSet<i32>,
    until: Instant,
    answer: SyncSender<Option<Inventory>>,
}

struct Pending {
    roots: HashSet<Root>,
    until: Instant,
    result: Receiver<Option<Inventory>>,
}

/// A superseded inventory cannot prove emptiness, but a matching root must remember any member it
/// saw. An orphan could already be in teardown by the time the replacement inventory reaches it.
fn remember(roots: &HashSet<Root>, inventory: &Inventory, trees: &mut HashMap<u64, Tree>) -> bool {
    let mut positive = false;
    for root in roots {
        let Some(t) = trees.get_mut(&root.id).filter(|t| !t.gone && t.pid == root.pid) else {
            continue;
        };
        let members = inventory.members.get(&root.pid).map(Vec::as_slice).unwrap_or_default();
        let exiting = dying(t, members, &inventory.exiting);
        let live = members.iter().filter(|m| m.live).map(|m| (m.pid, m.pgid));
        let seen: Vec<_> = live.chain(exiting).collect();
        if !seen.is_empty() {
            t.known = seen;
            t.empty_scans = 0;
            positive = true;
        }
    }
    positive
}

pub(super) struct Scanner {
    submit: SyncSender<Job>,
    wake: OwnedFd,
    pending: Option<Pending>,
}

impl Scanner {
    pub(super) fn start() -> Option<Self> {
        let (wake, notify) = sys::pipe().ok()?;
        sys::set_nonblock(wake.as_fd()).ok()?;
        sys::set_nonblock(notify.as_fd()).ok()?;
        // One scan in flight. Stop can supersede a passive scan without losing a positive sighting.
        // Closing the sole sender ends the worker. Never join it on the owner or during shutdown.
        let (submit, jobs) = sync_channel::<Job>(1);
        let _worker = Builder::new()
            .name("omni-sweep".into())
            .spawn(move || {
                if !observe::block_sigchld() {
                    return;
                }
                while let Ok(job) = jobs.recv() {
                    let inventory = procs::scan_until(&job.sessions, false, Some(job.until));
                    if job.answer.try_send(inventory).is_ok() {
                        signal(&notify);
                    }
                }
            })
            .ok()?;
        Some(Self {
            submit,
            wake,
            pending: None,
        })
    }

    pub(super) fn wake_fd(&self) -> Option<RawFd> {
        self.pending.as_ref().map(|_| self.wake.as_raw_fd())
    }

    pub(super) fn cancel(&mut self, trees: &mut HashMap<u64, Tree>) {
        if let Some(batch) = self.pending.take()
            && let Ok(Some(inventory)) = batch.result.try_recv()
        {
            remember(&batch.roots, &inventory, trees);
        }
    }

    fn collect(
        &mut self,
        now: Instant,
        roots: HashSet<Root>,
        trees: &mut HashMap<u64, Tree>,
        wake: &mut Instant,
    ) -> Scan {
        // The pipe is a hint. Each batch has a private reply channel. Draining BEFORE try_recv
        // ensures a racing completion is either already observable or leaves a wake byte.
        setup::drain(&self.wake);
        // Replacement jobs share the original deadline. A stream of new root exits must not
        // keep invalidating a batch and moving the owner's fallback indefinitely.
        let until = self.pending.as_ref().map_or(now + SWEEP, |p| p.until);
        if now >= until {
            self.cancel(trees);
            return Scan::Inline;
        }
        // Deliver forced group signals immediately, even if the passive inventory is still running.
        // The owner rechecks and signals individual members after the fresh inventory.
        for root in roots.iter().filter(|r| r.forced) {
            if self.pending.as_ref().is_none_or(|p| !p.roots.contains(root)) {
                let _ = watch::signal_group(root.pid, libc::SIGKILL);
            }
        }
        if let Some(batch) = self.pending.take() {
            match batch.result.try_recv() {
                Ok(Some(inventory)) if batch.roots == roots => return Scan::Complete(inventory),
                Ok(Some(inventory)) => {
                    if remember(&batch.roots, &inventory, trees) {
                        return Scan::Inline;
                    }
                }
                Ok(None) | Err(TryRecvError::Disconnected) => return Scan::Inline,
                Err(TryRecvError::Empty) => {
                    *wake = batch.until;
                    self.pending = Some(batch);
                    return Scan::Waiting;
                }
            }
        }
        let (answer, result) = sync_channel(1);
        let job = Job {
            sessions: roots.iter().map(|r| r.pid).collect(),
            until,
            answer,
        };
        if self.submit.try_send(job).is_err() {
            return Scan::Inline;
        }
        self.pending = Some(Pending { roots, until, result });
        *wake = until;
        Scan::Waiting
    }
}

impl Trees {
    /// Let a passive exit share the next inventory with the Stop that often follows
    /// Exited. A new Stop (including host death) always calls scan_now itself. Never
    /// postpone a previous wake, restart an in-flight deadline or count a scan here.
    pub(super) fn schedule_exits(&mut self, prior: Option<Instant>, urgent: bool) {
        self.scan_now();
        let limit = if !urgent && self.scanner.is_some() {
            self.next_scan + SWEEP
        } else {
            self.next_scan
        };
        self.next_scan = prior.map_or(limit, |wake| wake.min(limit));
    }

    pub(super) fn collecting(&self) -> bool {
        self.scanner.as_ref().is_some_and(|s| s.pending.is_some())
    }

    pub(super) fn scan_exited(&mut self, now: Instant, ids: &[u64]) -> Scan {
        let Some(scanner) = &mut self.scanner else {
            return Scan::Inline;
        };
        let eligible = |&id: &u64| Root::eligible(id, self.map.get(&id)?, now);
        let roots = ids.iter().map(eligible);
        let Some(roots) = roots.collect::<Option<HashSet<_>>>() else {
            scanner.cancel(&mut self.map);
            return Scan::Inline;
        };
        scanner.collect(now, roots, &mut self.map, &mut self.next_scan)
    }
}

fn signal(notify: &OwnedFd) {
    let byte = 1u8;
    loop {
        // SAFETY: the nonblocking CLOEXEC pipe is owned by this thread and byte is live.
        let n = unsafe { libc::write(notify.as_raw_fd(), (&raw const byte).cast(), 1) };
        if n >= 0 || sys::errno() != libc::EINTR {
            return; // a full pipe already wakes poll; the deadline bounds all other failures
        }
    }
}

#[cfg(test)]
mod tests;
