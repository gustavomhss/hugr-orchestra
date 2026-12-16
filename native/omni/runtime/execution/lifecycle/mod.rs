//! Every dispatch has one non-cloneable launch right and one retained observation.
//! Only the callback bound to that launch can deliver Core evidence.

mod facts;
#[cfg(test)]
mod tests;

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use super::streams::Streams;
use hugr_fabric::binding::{ManagedChild, ManagedEvent, StagePorts, spawn_stage};
use hugr_fabric::{CancellationToken, Command, Error};

pub use facts::{Cleanup, Creation, Failure, Proof, Snapshot, Stage};

#[derive(Debug)]
struct Record {
    snapshot: Snapshot,
    cancel: Option<CancellationToken>,
    group: Option<CancellationToken>,
}

#[derive(Debug)]
struct Shared {
    stage: Stage,
    record: Mutex<Record>,
    settled: CancellationToken,
    created: CancellationToken,
    streams: Streams,
}

/// The origin's retained observation. Cloning never creates another launch right.
/// Retain this independently of clients and the worker receiving the launch.
#[derive(Clone, Debug)]
pub struct Custody(Arc<Shared>);

impl Custody {
    /// Construct once per position after admission. The owner supplies the durable identity.
    pub fn new(stage: Stage) -> Self {
        Self(Arc::new(Shared {
            stage,
            record: Mutex::new(Record {
                snapshot: Snapshot::default(),
                cancel: None,
                group: None,
            }),
            settled: CancellationToken::new(),
            created: CancellationToken::new(),
            streams: Streams::new(),
        }))
    }

    fn record(&self) -> MutexGuard<'_, Record> {
        self.0.record.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Cursor history, prefix capture and service checks for this position.
    pub fn streams(&self) -> Streams {
        self.0.streams.clone()
    }

    /// The key used for the lifetime of this observation.
    pub fn stage(&self) -> Stage {
        self.0.stage
    }

    /// Commit the right to send exactly once. Cancellation and begin share this short critical section.
    pub fn begin(&mut self) -> Option<Launch> {
        let mut record = self.record();
        if record.snapshot.creation != Creation::Ready {
            return None;
        }
        record.snapshot.creation = Creation::InFlight;
        Some(Launch {
            custody: self.clone(),
            consumed: false,
        })
    }

    // Bind all positions before the first send. Close the race with cancellation
    // during queue transfer without a watcher task per stage.
    pub(super) fn link_group(&self, group: &CancellationToken) {
        let mut record = self.record();
        if record.snapshot.cancel_requested {
            drop(record);
            group.cancel();
        } else {
            record.group = Some(group.clone());
        }
    }

    /// Call only after authorization by the owner. Before dispatch this precludes every send.
    /// Otherwise a late start must still be observed and stopped. This records intent, not outcome.
    pub fn cancel(&self) {
        let (prevented, cancel, group) = {
            let mut record = self.record();
            let facts = &mut record.snapshot;
            if facts.cancel_requested || facts.cleanup != Cleanup::Pending {
                return;
            }
            facts.cancel_requested = true;
            let prevented = facts.creation == Creation::Ready;
            if prevented {
                facts.prevent();
            }
            (prevented, record.cancel.take(), record.group.take())
        };
        // Waking the Core or the owner is always outside the record lock.
        if let Some(group) = group {
            group.cancel();
        }
        if prevented {
            self.0.streams.finish(false);
            self.0.settled.cancel();
        }
        if let Some(token) = cancel {
            token.cancel();
        }
    }

    /// A non-blocking copy of the independent facts known so far.
    pub fn snapshot(&self) -> Snapshot {
        self.record().snapshot.clone()
    }

    /// Only a complete observation yields a proof. Verify the returned stage against the
    /// retained debit before considering settlement across all positions.
    pub fn proof(&self) -> Option<Proof> {
        self.record().snapshot.proof(self.stage())
    }

    /// Wait for a confirmed program start or final loss of that evidence.
    /// A held PTY waits for Go. None is never a proof of non-creation.
    pub async fn wait_creation(&self) -> Option<String> {
        tokio::select! {
            _ = self.0.created.cancelled() => (),
            _ = self.0.settled.cancelled() => (),
        }
        let view = self.snapshot();
        if view.creation == Creation::Started {
            view.tree_id.map(|id| id.to_string())
        } else {
            None
        }
    }

    /// Return a proof, or None on loss of observation. Dropping a waiter has no effect on the tree.
    pub async fn wait_cleanup(&self) -> Option<Proof> {
        self.0.settled.cancelled().await;
        self.proof()
    }

    pub(super) fn record_root(&self, result: Result<hugr_fabric::Exit, Error>) {
        self.observe(ManagedEvent::Root(result));
    }

    fn observe(&self, event: ManagedEvent) {
        match event {
            ManagedEvent::Block(stream, bytes) => return self.0.streams.push(stream, bytes),
            ManagedEvent::Incomplete(stream) => return self.0.streams.incomplete(stream),
            ManagedEvent::OutputEnded => self.0.streams.finish(true),
            ManagedEvent::NotSent
            | ManagedEvent::Rejected
            | ManagedEvent::Unknown
            | ManagedEvent::AssemblyFailed
            | ManagedEvent::GoFailed => self.0.streams.finish(false),
            _ => {}
        }
        let mut record = self.record();
        if let ManagedEvent::Armed(token) = event {
            if record.snapshot.cancel_requested {
                drop(record);
                token.cancel();
            } else {
                record.cancel = Some(token);
            }
            return;
        }
        let before = record.snapshot.creation;
        record.snapshot.apply(event);
        let started = before != Creation::Started && record.snapshot.creation == Creation::Started;
        if record.snapshot.cleanup != Cleanup::Pending {
            let token = record.cancel.take();
            drop(record);
            drop(token);
            self.0.settled.cancel();
        } else if started {
            drop(record);
            self.0.created.cancel();
        }
    }
}

/// Unique, movable dispatch right. Returning it unused proves this position was never submitted.
#[derive(Debug)]
#[must_use = "dropping an unused launch prevents this dispatch"]
pub struct Launch {
    custody: Custody,
    consumed: bool,
}

impl Launch {
    /// Bounded Core spawn. Use a worker, outside the state writer and host executor.
    /// Keep the child until the owner requests stop or finishes draining. Root exit alone
    /// never authorizes a replacement. A failed return can still leave cleanup pending.
    pub fn spawn(self, command: &Command) -> Result<ManagedChild, Error> {
        self.spawn_stage(command, StagePorts::default())
    }

    /// The observation retained by the origin.
    pub fn custody(&self) -> Custody {
        self.custody.clone()
    }

    pub(super) fn spawn_stage(mut self, command: &Command, ports: StagePorts) -> Result<ManagedChild, Error> {
        self.custody.0.streams.start();
        let observer = Observer {
            custody: self.custody.clone(),
        };
        self.consumed = true;
        spawn_stage(command, ports, move |event| observer.record(event)).inspect_err(|error| {
            self.custody.record().snapshot.start_failure = Some(Failure::from(error));
        })
    }
}

impl Drop for Launch {
    fn drop(&mut self) {
        if !self.consumed {
            self.custody.observe(ManagedEvent::NotSent);
        }
    }
}

// Retained by the Core through assembly, rollback and the normal receipt path.
// If forwarding itself fails, wake the owner without minting a cleanup proof.
struct Observer {
    custody: Custody,
}

impl Observer {
    fn record(&self, event: ManagedEvent) {
        self.custody.observe(event);
    }
}

impl Drop for Observer {
    fn drop(&mut self) {
        let mut record = self.custody.record();
        if record.snapshot.cleanup == Cleanup::Pending {
            record.snapshot.lose();
            drop(record);
            self.custody.0.streams.finish(false);
            self.custody.0.settled.cancel();
        }
    }
}
