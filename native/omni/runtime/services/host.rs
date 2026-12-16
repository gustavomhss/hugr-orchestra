//! Host operations. Observers may leave independently of admission or lifetime.

use super::*;
use crate::owner::{Error, Owner};
use crate::state::identity::valid_id;

impl Owner {
    /// Start a validated graph, or join the same attempts. Each caller has
    /// its own monotonic deadline. Returning never transfers terminal control.
    pub async fn up(&self, key: &str, session: &str, plan: Plan, deadline: Instant) -> Result<Vec<Service>, Failure> {
        self.request_up(key, session, None, plan, deadline).await
    }

    /// Verify the caller's binding version atomically with registration.
    pub async fn up_bound(
        &self,
        key: &str,
        session: &str,
        version: &str,
        plan: Plan,
        deadline: Instant,
    ) -> Result<Vec<Service>, Failure> {
        self.request_up(key, session, Some(version.to_owned()), plan, deadline)
            .await
    }

    async fn request_up(
        &self,
        key: &str,
        session: &str,
        version: Option<String>,
        plan: Plan,
        deadline: Instant,
    ) -> Result<Vec<Service>, Failure> {
        if !valid_id(key) {
            return Err(Failure::Invalid);
        }
        let key = key.to_owned();
        let session = session.to_owned();
        let executor = Executor {
            runtime: Handle::try_current().map_err(|_| Failure::Unavailable)?,
            jobs: self.jobs.downgrade(),
        };
        let mut receiver = self
            .call(move |w| {
                let Some(owner) = w.sessions.get(&session).filter(|s| s.open).cloned() else {
                    return Ok(Err(Failure::Binding));
                };
                if version.is_some_and(|v| v != owner.version) {
                    return Ok(Err(Failure::Binding));
                }
                if let Some(old) = w.services.keys.get(&key).and_then(|seq| w.services.groups.get(seq)) {
                    if old.owner != owner || old.plan != plan {
                        return Ok(Err(Failure::Conflict(key)));
                    }
                    return Ok(Ok(old.outcome.subscribe()));
                }
                if Instant::now() >= deadline {
                    return Ok(Err(Failure::Expired));
                }
                let mut scopes = vec!["target".to_owned()];
                w.scopes(&owner, &mut scopes);
                let sequence = w.services.sequence.checked_add(1).ok_or(Error::Incompatible)?;
                if w.journal.recovery_required {
                    return Ok(Err(Failure::Unavailable));
                }
                if !w.journal.reserve_service_key(&key, &owner)? {
                    return Ok(Err(Failure::Conflict(key)));
                }
                w.services.sequence = sequence;
                w.queue_group(key.clone());
                w.services.keys.insert(key, sequence);
                w.services.active.insert(sequence);
                let (outcome, observer) = watch::channel(None);
                w.services.groups.insert(
                    sequence,
                    Group {
                        owner,
                        plan,
                        scopes,
                        deadline,
                        executor: executor.clone(),
                        outcome,
                        attached: false,
                        started: false,
                    },
                );
                w.pump_queue();
                let mut done = observer.clone();
                executor.runtime.spawn(async move {
                    // Drop the borrowed watch value before awaiting the owner channel.
                    let elapsed = tokio::time::timeout_at(deadline.into(), done.wait_for(Option::is_some))
                        .await
                        .is_err();
                    if elapsed && let Some(sender) = executor.jobs.upgrade() {
                        let _ = sender
                            .send(Box::new(move |worker| {
                                worker.pump_queue();
                            }))
                            .await;
                    }
                });
                Ok(Ok(observer))
            })
            .await
            .map_err(|_| Failure::Unavailable)??;
        let result = receiver
            .wait_for(Option::is_some)
            .await
            .map_err(|_| Failure::Unavailable)?
            .clone();
        result.ok_or(Failure::Unavailable)?
    }

    /// Observe the original group without starting work. Lost owner evidence
    /// never permits an implicit re-submission of the durable key.
    pub async fn service_request(&self, key: &str) -> Result<Option<ServiceRequest>, Error> {
        let key = key.to_owned();
        self.call(move |w| {
            let Some(group) = w.services.keys.get(&key).and_then(|seq| w.services.groups.get(seq)) else {
                return if w.journal.service_key(&key)? {
                    Err(Error::Unavailable)
                } else {
                    Ok(None)
                };
            };
            let outcome = group.outcome.borrow().clone();
            Ok(Some(ServiceRequest {
                session: group.owner.id.clone(),
                mission: group.owner.mission.clone(),
                started: group.started,
                cancel_requested: matches!(outcome, Some(Err(Failure::Cancelled))),
                outcome,
            }))
        })
        .await
    }

    /// Inspect only, without triggering probes or starting a dependency.
    pub async fn services(&self, session: &str) -> Result<Vec<Service>, Error> {
        let id = session.to_owned();
        self.call(move |w| {
            Ok(w.services
                .instances
                .values()
                .filter(|s| s.owner.id == id)
                .map(|s| s.view.clone())
                .collect())
        })
        .await
    }

    /// Subscribe to changes in one live instance, including a limited restart.
    /// Leaving this subscription does not affect the service.
    pub async fn observe_service(&self, session: &str, name: &str) -> Result<Option<watch::Receiver<Service>>, Error> {
        let key = (session.to_owned(), name.to_owned());
        self.call(move |w| Ok(w.services.instances.get(&key).map(|s| s.changes.subscribe())))
            .await
    }

    /// Completed attempts retain their original dependency bindings.
    pub async fn service_history(&self, session: &str) -> Result<Vec<Service>, Error> {
        let id = session.to_owned();
        self.call(move |w| Ok(w.services.history.iter().filter(|s| s.session == id).cloned().collect()))
            .await
    }

    /// Stop only this named service under the authority of its owning session.
    pub async fn stop_service(&self, session: &str, name: &str) -> Result<bool, Error> {
        self.request_stop(session, name, None).await
    }

    /// Never stop a replacement on the basis of an earlier service observation.
    pub async fn stop_service_attempt(&self, session: &str, name: &str, attempt: u64) -> Result<bool, Error> {
        if attempt == 0 {
            return Ok(false);
        }
        self.request_stop(session, name, Some(attempt)).await
    }

    async fn request_stop(&self, session: &str, name: &str, expected: Option<u64>) -> Result<bool, Error> {
        let key = (session.to_owned(), name.to_owned());
        self.call(move |w| {
            let Some(service) = w.services.instances.get_mut(&key) else {
                return Ok(false);
            };
            if expected.is_some_and(|id| id != service.view.attempt) {
                return Ok(false);
            }
            service.stop();
            w.pump_queue();
            Ok(true)
        })
        .await
    }
}
