//! Two FIFO passes per event, first for authorized interactive work.
//! Preserve free resources needed by a blocked older background request.

use super::{Entry, Reason, Status};
use crate::admission::budget::Denial;
use crate::owner::{Admission, Error, Worker};
use std::collections::HashSet;
use std::time::Instant;

impl Worker {
    /// Called by the journal owner on admission, settlement and eligibility changes.
    pub(crate) fn pump_queue(&mut self) {
        if self.queue.pumping {
            return;
        }
        self.queue.pumping = true;
        let mut protected = HashSet::new();
        for interactive in [true, false] {
            if !interactive {
                protected = self.service_tick(self.queue.pressure.blocks(false));
            }
            let count = self.queue.order.len();
            for _ in 0..count {
                let Some(key) = self.queue.order.pop_front() else { break };
                if self
                    .queue
                    .live
                    .get(&key)
                    .is_some_and(|entry| entry.options.interactive != interactive)
                {
                    self.queue.order.push_back(key);
                    continue;
                }
                let Some(mut entry) = self.queue.live.remove(&key) else {
                    continue;
                };
                let mut status = self.consider(&mut entry, &protected);
                if let Status::Denied(why) = &status
                    && self.journal.finish_wait(&key, why).is_err()
                {
                    self.journal.recovery_required = true;
                    status = Status::Unavailable;
                }
                entry.notify(status.clone());
                match status {
                    Status::Queued(reason) => {
                        if !interactive && matches!(reason, Reason::Capacity(_)) {
                            // Leave free capacity untouched only on scopes shared
                            // with the blocked request. Other scopes may progress.
                            for scope in &entry.request.scopes {
                                if self.ledger.available(scope) == Some(1) {
                                    protected.insert(scope.clone());
                                }
                            }
                        }
                        self.queue.live.insert(key.clone(), entry);
                        self.queue.order.push_back(key);
                    }
                    Status::Admitted(_) | Status::Denied(_) | Status::Unavailable => {}
                }
            }
        }
        self.queue.pumping = false;
    }

    fn consider(&mut self, entry: &mut Entry, protected: &HashSet<String>) -> Status {
        if self.journal.recovery_required {
            return Status::Unavailable;
        }
        let options = &entry.options;
        let mut gate = (entry.gate)();
        if gate.cancelled {
            return Status::Denied(Denial::Cancelled);
        }
        if gate.expired || options.deadline.is_some_and(|d| Instant::now() >= d) {
            return Status::Denied(Denial::Expired);
        }
        if entry.request.version != gate.version
            || entry.binding.as_ref().is_some_and(|original| {
                !self
                    .sessions
                    .get(&original.id)
                    .is_some_and(|s| s.open && s.version == original.version)
            })
        {
            return Status::Denied(Denial::MissionChanged);
        }
        if self.queue.pressure.blocks(options.interactive) {
            return Status::Queued(Reason::Pressure(self.queue.pressure));
        }
        if let Some(scope) = entry.request.scopes.iter().find(|s| protected.contains(*s)) {
            return Status::Queued(Reason::Older(scope.clone()));
        }

        // The writer cannot change the binding while processing this job.
        // Sample cancellation and elapsed time again after persistent commit.
        let mut first = true;
        let check = || {
            if !first {
                gate = (entry.gate)();
            }
            first = false;
            gate.expired |= options.deadline.is_some_and(|d| Instant::now() >= d);
            crate::owner::Gate {
                version: gate.version.clone(),
                cancelled: gate.cancelled,
                expired: gate.expired,
            }
        };
        let target = entry.target.clone();
        match self.dispatch(
            entry.request.clone(),
            check,
            options.interactive,
            target.positions(),
            move |work| target.deliver(work),
        ) {
            Ok(Admission::Forwarded(receipt) | Admission::Existing(receipt)) => Status::Admitted(receipt),
            Err(Error::Denied(Denial::Capacity(scope))) => Status::Queued(Reason::Capacity(scope)),
            Err(Error::Denied(why)) => Status::Denied(why),
            Err(_) => Status::Unavailable,
        }
    }
}
