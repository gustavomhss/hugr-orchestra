//! Group eligibility, selective compensation and native handoff.

use super::*;
use crate::admission::budget::{Demand, Denial, Protection};
use crate::owner::{Admission, Gate, Submission, Worker};

impl Worker {
    /// A request for a group occupies its original FIFO position among other jobs.
    pub(crate) fn progress_group(&mut self, key: &str, blocked: bool, protected: &mut Protection) -> bool {
        let Some(&sequence) = self.services.keys.get(key) else {
            return false;
        };
        if !self.services.active.contains(&sequence) {
            return false;
        }
        let Some(mut group) = self.services.groups.remove(&sequence) else {
            return false;
        };
        let mut services = std::mem::take(&mut self.services);
        let result = services.advance(self, &mut group, sequence, blocked, protected);
        let waiting = matches!(&result, Ok(None));
        if !waiting {
            let outcome = result.and_then(|state| state.ok_or(Failure::Unavailable));
            services.detach(&group, sequence, outcome.is_ok());
            group.outcome.send_replace(Some(outcome));
            services.active.remove(&sequence);
        }
        services.groups.insert(sequence, group);
        self.services = services;
        waiting
    }

    pub(crate) fn retry_services(&mut self, protected: &Protection) {
        let mut services = std::mem::take(&mut self.services);
        let retry: Vec<_> = services
            .instances
            .iter()
            .filter(|(_, s)| s.keep && s.view.state == ServiceState::Waiting)
            .map(|(key, _)| key.clone())
            .collect();
        for key in retry {
            if let Some(s) = services.instances.get(&key)
                && self.sessions.get(&s.owner.id) == Some(&s.owner)
                && s.scopes.iter().all(|scope| {
                    let demand = Demand::one(&s.definition.reservation);
                    demand.fits(&self.ledger, scope) == Ok(true) && !protected.blocks(&self.ledger, scope, demand)
                })
            {
                let _ = services.start(self, &key, None);
            }
        }
        self.services = services;
    }
}

impl Services {
    pub(crate) fn withdraw(&mut self, key: &str) -> bool {
        let Some(&id) = self.keys.get(key) else {
            return false;
        };
        if !self.active.remove(&id) {
            return false;
        }
        let Some(group) = self.groups.remove(&id) else {
            return false;
        };
        self.detach(&group, id, false);
        group.outcome.send_replace(Some(Err(Failure::Cancelled)));
        self.groups.insert(id, group);
        true
    }

    pub(crate) fn requirements(
        &self,
        session: &Session,
        uses: &[Requirement],
        dependencies: &mut Vec<Custody>,
    ) -> Result<Option<String>, Denial> {
        let mut waiting = None;
        let mut names = BTreeSet::new();
        for dep in uses {
            if !names.insert(&dep.name) || dep.attempt == Some(0) {
                return Err(Denial::Invalid);
            }
            let s = self
                .instances
                .get(&(session.id.clone(), dep.name.clone()))
                .ok_or(Denial::Stale)?;
            if s.owner != *session
                || dep.attempt.is_some_and(|attempt| attempt != s.view.attempt)
                || matches!(
                    s.view.state,
                    ServiceState::Stopping | ServiceState::Stopped | ServiceState::Failed | ServiceState::Unknown
                )
            {
                return Err(Denial::Stale);
            }
            if dep.ready && s.definition.readiness.is_none() {
                return Err(Denial::Invalid);
            }
            if let Some(custody) = s.custody.as_ref().filter(|_| s.ready_for(dep.ready)) {
                dependencies.push(custody.clone());
            } else {
                waiting.get_or_insert_with(|| dep.name.clone());
            }
        }
        Ok(waiting)
    }

    fn detach(&mut self, g: &Group, sequence: u64, success: bool) {
        if !g.attached {
            return;
        }
        for d in g.plan.0.iter().rev() {
            let id = (g.owner.id.clone(), d.name.clone());
            if let Some(s) = self.instances.get_mut(&id) {
                s.users.remove(&sequence);
                s.keep |= success;
                if !s.keep && s.users.is_empty() {
                    s.stop();
                } else {
                    s.refresh_deadline();
                }
            }
        }
    }

    fn attach(
        &mut self,
        w: &Worker,
        g: &mut Group,
        sequence: u64,
        blocked: bool,
        protected: &mut Protection,
    ) -> Result<bool, Failure> {
        let mut needed = Demand::default();
        let mut all = Demand::default();
        for d in &g.plan.0 {
            w.ledger
                .validate_demand(&g.scopes, &d.reservation, false, false)
                .map_err(|why| match why {
                    Denial::ExceedsBudget(scope) => Failure::TooLarge(scope),
                    _ => Failure::Invalid,
                })?;
            all.add(&d.reservation).map_err(|_| Failure::Invalid)?;
            let key = (g.owner.id.clone(), d.name.clone());
            match self.instances.get(&key) {
                None => needed.add(&d.reservation).map_err(|_| Failure::Invalid)?,
                Some(s)
                    if s.users.is_empty()
                        && s.custody.is_none()
                        && matches!(s.view.state, ServiceState::Stopped | ServiceState::Failed) =>
                {
                    needed.add(&d.reservation).map_err(|_| Failure::Invalid)?
                }
                Some(s) if s.owner != g.owner || s.definition != *d || s.scopes != g.scopes => {
                    return Err(Failure::Conflict(d.name.clone()));
                }
                _ => {}
            }
        }
        let mut wait = blocked && !needed.empty();
        for scope in &g.scopes {
            all.fits(&w.ledger, scope)
                .map_err(|_| Failure::TooLarge(scope.clone()))?;
            wait |= !needed.fits(&w.ledger, scope).map_err(|_| Failure::Invalid)?
                || protected.blocks(&w.ledger, scope, needed);
        }
        if wait {
            if !blocked {
                protected.preserve(&g.scopes, needed);
            }
            return Ok(false);
        }
        for d in &g.plan.0 {
            let key = (g.owner.id.clone(), d.name.clone());
            let s = self.instances.entry(key).or_insert_with(|| Instance::new(g, d));
            if s.users.is_empty()
                && s.custody.is_none()
                && matches!(s.view.state, ServiceState::Stopped | ServiceState::Failed)
            {
                *s = Instance::new(g, d);
            }
            s.users.insert(sequence, g.deadline);
            s.refresh_deadline();
        }
        g.attached = true;
        Ok(true)
    }

    fn advance(
        &mut self,
        w: &mut Worker,
        g: &mut Group,
        sequence: u64,
        blocked: bool,
        protected: &mut Protection,
    ) -> Result<Option<Vec<Service>>, Failure> {
        if Instant::now() >= g.deadline {
            return Err(Failure::Expired);
        }
        if w.sessions.get(&g.owner.id) != Some(&g.owner) {
            return Err(Failure::Binding);
        }
        if w.journal.recovery_required {
            return Err(Failure::Unavailable);
        }
        if !g.attached && !self.attach(w, g, sequence, blocked, protected)? {
            return Ok(None);
        }
        let mut views = Vec::new();
        let mut remaining = Demand::default();
        for d in &g.plan.0 {
            let id = (g.owner.id.clone(), d.name.clone());
            if !blocked
                && g.scopes
                    .iter()
                    .all(|scope| !protected.blocks(&w.ledger, scope, Demand::one(&d.reservation)))
            {
                self.start(w, &id, Some(sequence))?;
            }
            let s = self.instances.get(&id).ok_or(Failure::Unavailable)?;
            if let Some(err) = &s.failure {
                return Err(err.clone());
            }
            match s.view.state {
                ServiceState::Failed | ServiceState::Stopping | ServiceState::Stopped => {
                    return Err(Failure::Failed(d.name.clone()));
                }
                ServiceState::Unknown => return Err(Failure::Unavailable),
                ServiceState::Waiting => remaining.add(&d.reservation).map_err(|_| Failure::Invalid)?,
                _ => {}
            }
            if s.ready_for(d.readiness.is_some()) {
                let mut view = s.view.clone();
                view.created = Some(s.creator == Some(sequence));
                views.push(view);
            }
        }
        if !blocked && !remaining.empty() {
            protected.preserve(&g.scopes, remaining);
        }
        Ok((views.len() == g.plan.0.len()).then_some(views))
    }

    fn start(&mut self, w: &mut Worker, key: &Key, creator: Option<u64>) -> Result<(), Failure> {
        let s = self.instances.get(key).ok_or(Failure::Unavailable)?;
        if s.view.state != ServiceState::Waiting {
            return Ok(());
        }
        let mut effective = s.definition.clone();
        let mut dependencies = BTreeMap::new();
        let mut live = Vec::new();
        for dep in &s.definition.dependencies {
            let prior = self
                .instances
                .get(&(s.owner.id.clone(), dep.name.clone()))
                .ok_or(Failure::Invalid)?;
            let Some(custody) = prior.custody.as_ref().filter(|_| prior.ready_for(dep.ready)) else {
                return Ok(());
            };
            live.push(custody.clone());
            dependencies.insert(dep.name.clone(), prior.view.attempt);
            if let Some(env) = &dep.env {
                let address = prior.view.address.clone().ok_or(Failure::Invalid)?;
                effective.env.insert(env.clone(), address);
            }
        }
        let mut nonce = [0u8; 16];
        getrandom::fill(&mut nonce).map_err(|_| Failure::Unavailable)?;
        let request = format!("service-{:032x}", u128::from_be_bytes(nonce));
        let version = s.owner.version.clone();
        let submission = Submission {
            key: request.clone(),
            // Internal launch keys are fresh per attempt. The parent request
            // controls equivalence before selecting an attempt.
            fingerprint: sha2::Sha256::digest(request.as_bytes()).into(),
            version: version.clone(),
            scopes: s.scopes.clone(),
        };
        let (target, mut launch) = mpsc::channel(1);
        let gate = || Gate {
            version: version.clone(),
            cancelled: live.iter().any(|custody| {
                let facts = custody.snapshot();
                facts.root.is_some() || facts.cancel_requested
            }),
            expired: s.launch_deadline.borrow().is_some_and(|d| Instant::now() >= d),
        };
        use sha2::Digest;
        let receipt = match w.dispatch_reserved(
            submission,
            gate,
            false,
            1,
            s.definition.reservation.clone(),
            move |mut work| work.pop().is_some_and(|handoff| target.try_send(handoff).is_ok()),
        ) {
            Ok(Admission::Forwarded(r)) => r,
            Err(crate::owner::Error::Denied(crate::admission::budget::Denial::Capacity(_))) => return Ok(()),
            Err(crate::owner::Error::Denied(crate::admission::budget::Denial::Expired)) => {
                return Err(Failure::Expired);
            }
            _ => return Err(Failure::Unavailable),
        };
        let handoff = launch.try_recv().map_err(|_| Failure::Unavailable)?;
        let slot = self.instances.get_mut(key).ok_or(Failure::Unavailable)?;
        slot.creator = creator;
        slot.view.attempt = receipt.obligation;
        slot.view.state = ServiceState::Starting;
        slot.view.key = Some(request);
        slot.view.dependencies = dependencies;
        slot.custody = Some(handoff.custody.clone());
        slot.publish();
        slot.executor.runtime.spawn(health::drive(
            slot.executor.jobs.clone(),
            key.clone(),
            effective,
            handoff,
            slot.launch_deadline.subscribe(),
        ));
        Ok(())
    }
}
