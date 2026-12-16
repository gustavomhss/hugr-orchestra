//! Owner entry points. A weak wake-up job never extends owner lifetime.

use super::{Entry, Options, Pressure, Reason, Status, Target};
use crate::admission::budget::{Denial, Reservation};
use crate::owner::{Error, Gate, Handoff, Owner, Submission};
use crate::state::identity::{Session, valid_id};
use tokio::sync::{mpsc, watch};

impl Owner {
    /// Queue one command under its original key. Every subscriber follows the
    /// original deadline. Dropping a receiver only ends that observation.
    pub async fn enqueue(
        &self,
        submission: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        target: mpsc::Sender<Handoff>,
        options: Options,
    ) -> Result<watch::Receiver<Status>, Error> {
        self.enqueue_reserved(submission, gate, target, options, Reservation::default())
            .await
    }

    /// Enqueue one indivisible workload, preserving all conditions on retries.
    pub async fn enqueue_reserved(
        &self,
        submission: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        target: mpsc::Sender<Handoff>,
        options: Options,
        reservation: Reservation,
    ) -> Result<watch::Receiver<Status>, Error> {
        self.schedule(submission, gate, Target::Single(target), options, reservation)
            .await
    }

    /// A pipeline costs one slot. All stage creation rights are transferred together.
    pub async fn enqueue_pipeline(
        &self,
        submission: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        target: mpsc::Sender<Vec<Handoff>>,
        options: Options,
        positions: u32,
    ) -> Result<watch::Receiver<Status>, Error> {
        self.enqueue_pipeline_reserved(submission, gate, target, options, positions, Reservation::default())
            .await
    }

    /// All pipeline positions share one reservation and one cleanup obligation.
    pub async fn enqueue_pipeline_reserved(
        &self,
        submission: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        target: mpsc::Sender<Vec<Handoff>>,
        options: Options,
        positions: u32,
        reservation: Reservation,
    ) -> Result<watch::Receiver<Status>, Error> {
        if positions < 2 {
            return Err(Denial::Invalid.into());
        }
        self.schedule(
            submission,
            gate,
            Target::Pipeline(positions, target),
            options,
            reservation,
        )
        .await
    }

    async fn schedule(
        &self,
        mut submission: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        target: Target,
        options: Options,
        reservation: Reservation,
    ) -> Result<watch::Receiver<Status>, Error> {
        let jobs = self.jobs.downgrade();
        let runtime = tokio::runtime::Handle::try_current().ok();
        self.call(move |worker| {
            let key = &submission.key;
            if !valid_id(key) {
                return Err(Denial::Invalid.into());
            }
            if let Some(entry) = worker.queue.live.get(key) {
                if entry.target.positions() != target.positions()
                    || entry.reservation != reservation
                    || entry.request.fingerprint != submission.fingerprint
                    || entry.options.session != options.session
                    || entry.options.interactive != options.interactive
                    || entry.request.version != submission.version
                {
                    return Err(Error::Conflict);
                }
                return Ok(entry.status.subscribe());
            }
            if let Some(status) = worker.journal.queue_history(key, Some(&submission.fingerprint))? {
                return Ok(watch::channel(status).1);
            }
            if worker.journal.recovery_required {
                return Err(Error::RecoveryRequired);
            }
            let binding = match &options.session {
                Some(id) => Some(
                    worker
                        .sessions
                        .get(id)
                        .filter(|s| s.open && s.version == submission.version)
                        .ok_or(Denial::MissionChanged)?
                        .clone(),
                ),
                None => None,
            };
            if let Some(session) = &binding {
                worker.scopes(session, &mut submission.scopes);
            }
            let timer = match options.deadline {
                Some(deadline) => Some((runtime.ok_or(Error::Unavailable)?, deadline)),
                None => None,
            };
            let (status, receiver) = watch::channel(Status::Queued(Reason::Pressure(worker.queue.pressure)));
            let key = key.clone();
            let entry = Entry {
                request: submission,
                reservation,
                options,
                gate: Box::new(gate),
                target,
                status,
                binding,
            };
            worker.journal.register_wait(&entry)?;
            worker.queue.live.insert(key.clone(), entry);
            worker.queue.order.push_back(key.clone());
            worker.pump_queue();
            if let Some((runtime, deadline)) = timer
                && worker.queue.live.contains_key(&key)
            {
                let mut done = receiver.clone();
                runtime.spawn(async move {
                    // Drop the borrowed watch value before awaiting the owner channel.
                    let elapsed = tokio::time::timeout_at(
                        deadline.into(),
                        done.wait_for(|state| !matches!(state, Status::Queued(_))),
                    )
                    .await
                    .is_err();
                    if elapsed && let Some(sender) = jobs.upgrade() {
                        let _ = sender
                            .send(Box::new(move |worker| {
                                if worker.queue.live.contains_key(&key) {
                                    worker.pump_queue();
                                }
                            }))
                            .await;
                    }
                });
            }
            Ok(receiver)
        })
        .await
    }

    /// Check current admission state. Does not pump, resubmit or change priority.
    pub async fn queue_status(&self, key: &str) -> Result<Option<Status>, Error> {
        let key = key.to_owned();
        self.call(move |worker| {
            if let Some(entry) = worker.queue.live.get(&key) {
                return Ok(Some(entry.status.borrow().clone()));
            }
            worker.journal.queue_history(&key, None)
        })
        .await
    }

    /// Withdraw only pending work. False means the caller must inspect the
    /// original operation, which may have crossed the dispatch boundary.
    pub async fn cancel_queued(&self, key: &str) -> Result<bool, Error> {
        let key = key.to_owned();
        self.call(move |worker| worker.cancel_queued(&key)).await
    }

    /// Apply host pressure without disturbing already running tasks.
    pub async fn update_pressure(&self, pressure: Pressure) -> Result<(), Error> {
        self.call(move |worker| {
            worker.queue.pressure = pressure;
            worker.pump_queue();
            Ok(())
        })
        .await
    }

    /// Immutable original session binding for an admitted attempt in this host.
    pub async fn admitted_session(&self, obligation: u64) -> Result<Option<Session>, Error> {
        self.call(move |worker| {
            let mut observed = worker.journal.binding_at(obligation)?;
            if let Some(s) = &mut observed
                && let Some(stored) = worker.sessions.get(&s.id)
            {
                s.policy = stored.policy;
            }
            Ok(observed)
        })
        .await
    }
}

impl crate::owner::Worker {
    pub(crate) fn queue_group(&mut self, key: String) {
        self.queue.order.push_back(key);
    }

    pub(crate) fn cancel_queued(&mut self, key: &str) -> Result<bool, Error> {
        let Some(entry) = self.queue.live.remove(key) else {
            if !self.services.withdraw(key) {
                return Ok(false);
            }
            self.queue.order.retain(|k| k != key);
            self.pump_queue();
            return Ok(true);
        };
        self.queue.order.retain(|k| k != key);
        if let Err(e) = self.journal.finish_wait(key, &Denial::Cancelled) {
            entry.notify(Status::Unavailable);
            return Err(e);
        }
        entry.notify(Status::Denied(Denial::Cancelled));
        self.pump_queue();
        Ok(true)
    }

    pub(crate) fn stop_bound(&mut self, id: &str, mission: bool) -> Result<usize, Error> {
        let selected = |s: &Session| {
            if mission {
                s.mission.as_deref() == Some(id)
            } else {
                s.id == id
            }
        };
        let keys: Vec<_> = self
            .queue
            .live
            .iter()
            .filter(|(_, e)| e.binding.as_ref().is_some_and(selected))
            .map(|(k, _)| k.clone())
            .collect();
        let mut count = self.services.stop_bound(id, mission);
        for key in keys {
            self.journal.finish_wait(&key, &Denial::Cancelled)?;
            if let Some(entry) = self.queue.live.remove(&key) {
                entry.notify(Status::Denied(Denial::Cancelled));
                count += 1;
            }
        }
        for (&obligation, (_, trees)) in &self.active {
            if self.journal.binding_at(obligation)?.as_ref().is_some_and(selected) {
                for tree in trees {
                    tree.cancel();
                }
                count += 1;
            }
        }
        self.pump_queue();
        Ok(count)
    }
}

impl Owner {
    /// Request cancellation on the original mission binding. The count reports
    /// accepted requests, never an assertion that every tree already stopped.
    pub async fn cancel_mission(&self, id: &str) -> Result<usize, Error> {
        let id = id.to_owned();
        self.call(move |worker| worker.stop_bound(&id, true)).await
    }
}
