//! Two FIFO passes per event, first for authorized interactive work.
//! Preserve free resources needed by a blocked older background request.

use super::{Entry, Reason, Status};
use crate::admission::budget::{Demand, Denial, Protection};
use crate::owner::{Admission, Error, Worker};

use std::time::Instant;

impl Worker {
    /// Called by the journal owner on admission, settlement and eligibility changes.
    pub(crate) fn pump_queue(&mut self) {
        if self.queue.pumping {
            return;
        }
        self.queue.pumping = true;
        let mut protected = Protection::default();
        for interactive in [true, false] {
            let count = self.queue.order.len();
            for _ in 0..count {
                let Some(key) = self.queue.order.pop_front() else { break };
                if self
                    .queue
                    .live
                    .get(&key)
                    .map_or(interactive, |entry| entry.options.interactive != interactive)
                {
                    self.queue.order.push_back(key);
                    continue;
                }
                let Some(mut entry) = self.queue.live.remove(&key) else {
                    if self.progress_group(&key, self.queue.pressure.blocks(false), &mut protected) {
                        self.queue.order.push_back(key);
                    }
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
                            protected.preserve(&entry.request.scopes, Demand::one(&entry.reservation));
                        }
                        self.queue.live.insert(key.clone(), entry);
                        self.queue.order.push_back(key);
                    }
                    Status::Admitted(_) | Status::Denied(_) | Status::Unavailable => {}
                }
            }
        }
        if !self.queue.pressure.blocks(false) {
            self.retry_services(&protected);
        }
        self.queue.pumping = false;
    }

    fn consider(&mut self, entry: &mut Entry, protected: &Protection) -> Status {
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
        if let Err(reason) = self.ledger.validate_demand(
            &entry.request.scopes,
            &entry.reservation,
            options.interactive,
            entry.target.positions() > 1,
        ) {
            return Status::Denied(reason);
        }
        let mut dependencies = Vec::new();
        if !entry.reservation.services.is_empty() {
            let Some(session) = &entry.binding else {
                return Status::Denied(Denial::Invalid);
            };
            match self
                .services
                .requirements(session, &entry.reservation.services, &mut dependencies)
            {
                Ok(Some(name)) => return Status::Queued(Reason::Service(name)),
                Err(reason) => return Status::Denied(reason),
                Ok(None) => {}
            }
        }
        if self.queue.pressure.blocks(options.interactive) {
            return Status::Queued(Reason::Pressure(self.queue.pressure));
        }
        if let Some(scope) = entry
            .request
            .scopes
            .iter()
            .find(|s| protected.blocks(&self.ledger, s, Demand::one(&entry.reservation)))
        {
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
                cancelled: gate.cancelled
                    || dependencies.iter().any(|custody| {
                        let facts = custody.snapshot();
                        facts.root.is_some() || facts.cancel_requested
                    }),
                expired: gate.expired,
            }
        };
        let target = entry.target.clone();
        match self.dispatch_reserved(
            entry.request.clone(),
            check,
            options.interactive,
            target.positions(),
            entry.reservation.clone(),
            move |work| target.deliver(work),
        ) {
            Ok(Admission::Forwarded(receipt) | Admission::Existing(receipt)) => Status::Admitted(receipt),
            Err(Error::Denied(Denial::Capacity(scope))) => Status::Queued(Reason::Capacity(scope)),
            Err(Error::Denied(why)) => Status::Denied(why),
            Err(_) => Status::Unavailable,
        }
    }
}
