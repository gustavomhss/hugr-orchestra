//! One read-only inventory worker. The control owner never waits for the worker to make progress.

use std::sync::mpsc::{Receiver, SyncSender, TrySendError, sync_channel};

use super::{Inventory, SmallSessions};
use crate::unix::diag::with_signals_blocked;

pub(super) struct Worker {
    jobs: SyncSender<Job>,
    results: Receiver<Finished>,
    // Absent while the worker owns the buffer. No more than one job can be in flight.
    buffer: Option<Vec<i32>>,
}

struct Job {
    pids: Vec<i32>,
    sessions: SmallSessions,
}

struct Finished {
    pids: Vec<i32>,
    inventory: Option<Inventory>,
}

impl Worker {
    pub(super) fn new() -> Option<Self> {
        let (jobs, incoming) = sync_channel::<Job>(1);
        let (complete, results) = sync_channel(1);
        let _worker = with_signals_blocked(|| {
            std::thread::Builder::new().name("omni-inventory".into()).spawn(move || {
                for job in incoming {
                    let inventory = job.sessions.scan(&job.pids, false, None);
                    if complete.try_send(Finished { pids: job.pids, inventory }).is_err() {
                        break;
                    }
                }
            })
        })
        .ok()?;
        Some(Self {
            jobs,
            results,
            buffer: Some(Vec::new()),
        })
    }

    pub(super) fn submit(&mut self, pids: &[i32], sessions: SmallSessions) -> bool {
        if self.buffer.is_none() {
            // A late result can only return the reusable buffer. Its inventory is discarded.
            let _ = self.take_result();
        }
        let Some(mut buffer) = self.buffer.take() else {
            return false;
        };
        buffer.clear();
        if buffer.try_reserve_exact(pids.len()).is_err() {
            self.buffer = Some(buffer);
            return false;
        }
        buffer.extend_from_slice(pids);
        match self.jobs.try_send(Job { pids: buffer, sessions }) {
            Ok(()) => true,
            Err(TrySendError::Full(job) | TrySendError::Disconnected(job)) => {
                self.buffer = Some(job.pids);
                false
            }
        }
    }

    /// An available result belongs to the last successfully submitted job. An incomplete result
    /// is distinct from an unavailable one, so the former still goes through the owner's retry.
    pub(super) fn take_result(&mut self) -> Option<Option<Inventory>> {
        let done = self.results.try_recv().ok()?;
        self.buffer = Some(done.pids);
        Some(done.inventory)
    }
}
