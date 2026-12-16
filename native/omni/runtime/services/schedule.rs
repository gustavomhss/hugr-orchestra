//! Group eligibility, selective compensation and native handoff.

use super::*;
use crate::owner::{Admission, Gate, Submission, Worker};
use std::collections::HashSet;

impl Worker {
    pub(crate) fn service_tick(&mut self, blocked: bool) -> HashSet<String> {
        let mut services = std::mem::take(&mut self.services);
        let mut protected = HashSet::new();
        // Retried launches are new obligations and must pass admission again.
        if !blocked {
            let retry: Vec<_> = services
                .instances
                .iter()
                .filter(|(_, s)| s.keep && s.view.state == ServiceState::Waiting)
                .map(|(key, _)| key.clone())
                .collect();
            for key in retry {
                if let Some(s) = services.instances.get(&key)
                    && self.sessions.get(&s.owner.id) == Some(&s.owner)
                    && s.scopes
                        .iter()
                        .all(|scope| self.ledger.room(scope).is_some_and(|(_, free)| free > 0))
                {
                    let _ = services.start(self, &key, None);
                }
            }
        }
        let active = std::mem::take(&mut services.active);
        for sequence in active {
            let Some(mut group) = services.groups.remove(&sequence) else {
                continue;
            };
            let result = services.advance(self, &mut group, sequence, blocked, &mut protected);
            if !matches!(&result, Ok(None)) {
                let outcome = result.and_then(|state| state.ok_or(Failure::Unavailable));
                services.detach(&group, sequence, outcome.is_ok());
                group.outcome.send_replace(Some(outcome));
            } else {
                services.active.insert(sequence);
            }
            services.groups.insert(sequence, group);
        }
        self.services = services;
        protected
    }
}

impl Services {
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
        protected: &mut HashSet<String>,
    ) -> Result<bool, Failure> {
        let mut needed = 0;
        for d in &g.plan.0 {
            let key = (g.owner.id.clone(), d.name.clone());
            match self.instances.get(&key) {
                None => needed += 1,
                Some(s)
                    if s.users.is_empty()
                        && s.custody.is_none()
                        && matches!(s.view.state, ServiceState::Stopped | ServiceState::Failed) =>
                {
                    needed += 1
                }
                Some(s) if s.owner != g.owner || s.definition != *d || s.scopes != g.scopes => {
                    return Err(Failure::Conflict(d.name.clone()));
                }
                _ => {}
            }
        }
        let mut wait = blocked && needed > 0;
        for scope in &g.scopes {
            let (total, free) = w.ledger.room(scope).ok_or(Failure::Invalid)?;
            if total < g.plan.0.len() as u64 {
                return Err(Failure::TooLarge(scope.clone()));
            }
            wait |= free < needed || (needed > 0 && protected.contains(scope));
        }
        if wait {
            if !blocked {
                protected.extend(g.scopes.iter().cloned());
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
            s.users.insert(sequence);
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
        protected: &mut HashSet<String>,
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
        for d in &g.plan.0 {
            let id = (g.owner.id.clone(), d.name.clone());
            if !blocked {
                self.start(w, &id, Some((sequence, g.deadline)))?;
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
                ServiceState::Waiting => protected.extend(g.scopes.iter().cloned()),
                _ => {}
            }
            if s.ready_for(d.readiness.is_some()) {
                let mut view = s.view.clone();
                view.created = Some(s.creator == Some(sequence));
                views.push(view);
            }
        }
        Ok((views.len() == g.plan.0.len()).then_some(views))
    }

    fn start(&mut self, w: &mut Worker, key: &Key, request: Option<(u64, Instant)>) -> Result<(), Failure> {
        let deadline = request.map(|(_, d)| d);
        let creator = request.map(|(id, _)| id);
        let s = self.instances.get(key).ok_or(Failure::Unavailable)?;
        if s.view.state != ServiceState::Waiting {
            return Ok(());
        }
        let mut effective = s.definition.clone();
        let mut dependencies = BTreeMap::new();
        for dep in &s.definition.dependencies {
            let prior = self
                .instances
                .get(&(s.owner.id.clone(), dep.name.clone()))
                .ok_or(Failure::Invalid)?;
            if !prior.ready_for(dep.ready) || prior.custody.as_ref().is_none_or(|c| c.snapshot().root.is_some()) {
                return Ok(());
            }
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
            cancelled: false,
            expired: deadline.is_some_and(|d| Instant::now() >= d),
        };
        use sha2::Digest;
        let receipt = match w.submit_with_priority(submission, gate, target, false) {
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
            deadline,
        ));
        Ok(())
    }
}
