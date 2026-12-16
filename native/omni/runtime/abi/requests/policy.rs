//! Preserve exact support requirements. Admission rechecks the selected attempts
//! inside the owner transaction before any command can be dispatched.
use super::*;
use fabric_runtime::{
    admission::budget::{Limit, Reservation},
    services::{Requirement, Service, ServiceState},
};
use std::{collections::BTreeSet, num::NonZeroU64};

#[derive(Default)]
pub(super) struct Policy {
    pub priority: u32,
    pub conditions: Vec<c::ResourceCondition>,
    pub monitor: Option<u64>,
    uses: Vec<(Requirement, Option<String>)>,
}

impl Policy {
    pub(super) fn parse(
        i: &Inputs,
        link: &Link,
        s: c::ManagedRun,
        intent: &mut Intent,
        reserved: &mut Reservation,
    ) -> Call<Self> {
        let mut policy = Self {
            priority: s.priority,
            conditions: i.array(s.requirements, s.requirement_count)?.to_vec(),
            ..Self::default()
        };
        policy.conditions.sort_by_key(|r| (r.mode, r.metric, r.scope));
        intent.number(policy.conditions.len() as u64);
        let mut seen = BTreeSet::new();
        for r in &policy.conditions {
            if !seen.insert((r.mode, r.metric, r.scope)) {
                return Err(BAD);
            }
            for n in [u64::from(r.mode), u64::from(r.metric), u64::from(r.scope), r.value] {
                intent.number(n);
            }
            let amount = NonZeroU64::new(r.value);
            if r.mode == c::RESOURCE_MODE_RESERVE {
                if !matches!(r.scope, c::SCOPE_MACHINE | c::SCOPE_MISSION | c::SCOPE_SESSION) {
                    return Err(BAD);
                }
                let amount = amount.ok_or(BAD)?;
                let slot = match r.metric {
                    c::METRIC_SLOTS if r.value == 1 => continue,
                    c::METRIC_CPU_UNITS => &mut reserved.cpu,
                    c::METRIC_MEMORY_BYTES => &mut reserved.memory,
                    _ => return Err(BAD),
                };
                if slot.replace(amount).is_some_and(|n| n != amount) {
                    return Err(BAD);
                }
            } else {
                let limit = match (r.mode, r.metric, amount) {
                    (c::RESOURCE_MODE_OBSERVE, c::METRIC_RSS_BYTES, None) => Limit::ObserveRss,
                    (c::RESOURCE_MODE_OBSERVE, c::METRIC_CPU_MS, None) => Limit::ObserveCpuMs,
                    (c::RESOURCE_MODE_MONITOR_STOP, c::METRIC_RSS_BYTES, Some(n)) if r.scope == c::SCOPE_TREE => {
                        policy.monitor = Some(n.get());
                        continue;
                    }
                    (c::RESOURCE_MODE_MONITOR_STOP, c::METRIC_RSS_BYTES, Some(n)) => Limit::MonitorRss(n),
                    (c::RESOURCE_MODE_ENFORCE, c::METRIC_RSS_BYTES, Some(n)) => Limit::EnforceRss(n),
                    (c::RESOURCE_MODE_ENFORCE, c::METRIC_CPU_MS, Some(n)) => Limit::EnforceCpuMs(n),
                    _ => return Err(BAD),
                };
                reserved.limits.push(limit);
            }
        }
        if !s.services.is_null() {
            let services = i.prefix(s.services)?;
            if services.definition_count != 0 || services.use_count == 0 {
                return Err(BAD);
            }
            let mut names = BTreeSet::new();
            let mut env = BTreeSet::new();
            for usage in i.array(services.uses, services.use_count)? {
                let name = i.text(usage.service_id)?;
                if !names.insert(name.clone()) {
                    return Err(BAD);
                }
                let ready = match usage.condition {
                    c::SERVICE_USE_READY => true,
                    c::SERVICE_USE_RUNNING => false,
                    _ => return Err(BAD),
                };
                let address = i.optional_text(usage.address_env)?;
                if let Some(key) = &address
                    && (key.is_empty()
                        || key.contains('=')
                        || !env.insert(if cfg!(windows) {
                            key.to_ascii_uppercase()
                        } else {
                            key.clone()
                        }))
                {
                    return Err(BAD);
                }
                let attempt = if usage.expected.is_null() {
                    None
                } else {
                    let expected = i.fixed(usage.expected)?;
                    if i.text(expected.target_id)? != link.target() {
                        return Err(BAD);
                    }
                    let id = i.text(expected.execution_id)?;
                    Some(id.strip_prefix("service-").ok_or(BAD)?.parse().map_err(|_| BAD)?)
                };
                policy.uses.push((Requirement { name, ready, attempt }, address));
            }
        }
        Ok(policy)
    }

    pub(super) async fn bind(
        self,
        link: &Link,
        session: &fabric_runtime::state::identity::Session,
        work: &mut Work,
        intent: &mut Intent,
        reserved: &mut Reservation,
    ) -> Result<Vec<Service>, Reply> {
        let scope = if matches!(work, Work::Chain(_)) {
            c::SCOPE_PIPELINE
        } else {
            c::SCOPE_TREE
        };
        for r in &self.conditions {
            if r.mode == c::RESOURCE_MODE_RESERVE {
                if r.scope == c::SCOPE_SESSION && session.policy.budget.is_none() {
                    return Err(Reply::unsupported());
                }
                if r.scope == c::SCOPE_MISSION {
                    let Some(id) = session.mission.as_ref() else {
                        return Err(Reply::unsupported());
                    };
                    let missions = link.host.managed.owner().missions().await.map_err(Reply::owner_error)?;
                    if !missions.iter().any(|m| m.id == *id && m.budget.is_some()) {
                        return Err(Reply::unsupported());
                    }
                }
            } else if r.scope != scope {
                return Err(Reply::unsupported());
            }
        }
        intent.number(self.uses.len() as u64);
        if self.uses.is_empty() {
            return Ok(Vec::new());
        }
        let subject = Subject::Session(session.id.clone());
        if !link.permits(&subject, c::ACTION_USE_SERVICE) {
            return Err(denied());
        }
        let available = link
            .host
            .managed
            .owner()
            .services(&session.id)
            .await
            .map_err(Reply::owner_error)?;
        let mut selected = Vec::new();
        for (mut usage, env) in self.uses {
            let mut service = available
                .iter()
                .find(|s| s.name == usage.name && s.attempt != 0)
                .cloned()
                .ok_or_else(Reply::stale)?;
            if usage.attempt.is_some_and(|a| a != service.attempt)
                || (usage.ready && service.state != ServiceState::Ready)
            {
                return Err(Reply::stale());
            }
            usage.attempt = Some(service.attempt);
            service.created = Some(false);
            intent.number(u64::from(env.is_some()));
            if let Some(key) = env {
                let address = service.address.as_ref().ok_or_else(Reply::stale)?;
                intent.field(key.as_bytes());
                intent.field(address.as_bytes());
                match work {
                    Work::Command(cmd) | Work::Terminal(cmd) => {
                        cmd.env(key, address);
                    }
                    Work::Chain(commands) => {
                        for cmd in commands {
                            cmd.env(&key, address);
                        }
                    }
                }
            }
            reserved.services.push(usage);
            selected.push(service);
        }
        if !link.permits(&subject, c::ACTION_USE_SERVICE) {
            return Err(denied());
        }
        Ok(selected)
    }
}
