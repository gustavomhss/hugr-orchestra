//! Only the origin can report a binding or a mission change.
use super::{Error, Grant, Stream};
use crate::read::trace::Execution;
use std::collections::HashMap;

/// Producer identity, independent of reader and current mission.
#[derive(Debug, Clone, Hash, PartialEq, Eq)]
pub struct Attempt {
    /// Installation.
    pub origin: String,
    /// Producer's execution target.
    pub target: String,
    /// Producer's original session.
    pub session: String,
    /// Original attempt.
    pub execution: String,
}
impl Attempt {
    /// Resolve an already-authorized execution without needing a request.
    pub fn from_trace(origin: &str, x: &Execution) -> Self {
        Self {
            origin: origin.into(),
            target: x.target.clone(),
            session: x.session.clone(),
            execution: x.id.clone(),
        }
    }
}
/// Lifecycle reported by the origin, never reconstructed from process status.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum State {
    /// Waiting, with the reason reported by C1.
    Queued(String),
    /// May have no linked process yet.
    Active,
    /// Final refusal before any effect, reason and origin timestamp.
    NotStarted(String, u64),
    /// Operation result and origin timestamp, independent of process cleanup.
    Finished(String, u64),
}
/// One original pipeline slot. Never compact unstarted stages.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Stage {
    /// No confirmed outcome of creation.
    Unknown,
    /// Explicitly skipped.
    NotStarted,
    /// Source execution ID.
    Started(String),
}
/// Confirmed service dependency.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Service {
    /// Session-scoped service ID.
    pub name: String,
    /// Instance execution.
    pub execution: String,
    /// True if this request created the instance.
    pub created: bool,
}
/// Validated facts supplied by the host for one C0 request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    /// Request origin.
    pub origin: String,
    /// Idempotent request identifier.
    pub id: String,
    /// Original session.
    pub session: String,
    /// Mission at admission, even after reassignment.
    pub mission: Option<String>,
    /// Known before the first binding.
    pub target: Option<String>,
    /// Latest operation state.
    pub state: State,
    /// Single command, mutually exclusive with pipeline.
    pub execution: Option<String>,
    /// Original ordered positions, empty for a single command.
    pub stages: Vec<Stage>,
    /// Instances bound by the producer.
    pub services: Vec<Service>,
    /// Explicit outstanding interaction, when confirmed.
    pub interaction: Option<String>,
}
impl Request {
    /// Check a locally resolved attempt before joining metrics or history to this request.
    pub fn binds(&self, a: &Attempt) -> bool {
        self.origin == a.origin
            && self.target.as_ref() == Some(&a.target)
            && self.session == a.session
            && self.includes(&a.execution)
    }
    fn includes(&self, id: &str) -> bool {
        self.execution.as_deref() == Some(id)
            || self.stages.iter().any(|s| matches!(s,Stage::Started(x) if x==id))
            || self.services.iter().any(|s| s.execution == id)
    }
    fn valid(&self) -> bool {
        let started = self.execution.is_some()
            || self.stages.iter().any(|s| matches!(s, Stage::Started(_)))
            || self.services.iter().any(|s| s.created);
        !(self.execution.is_some() && !self.stages.is_empty())
            && (!started || matches!(self.state, State::Active | State::Finished(..)))
            && (!(started || !self.services.is_empty()) || self.target.is_some())
            && self
                .interaction
                .as_ref()
                .is_none_or(|x| self.state == State::Active && self.includes(x))
    }
    fn follows(&self, old: &Self) -> bool {
        self.session == old.session
            && self.mission == old.mission
            && (old.target.is_none() || self.target == old.target)
            && (old.execution.is_none() || self.execution == old.execution)
            && (old.stages.is_empty()
                || (old.stages.len() == self.stages.len()
                    && old
                        .stages
                        .iter()
                        .zip(&self.stages)
                        .all(|(a, b)| *a == Stage::Unknown || a == b)))
            && old.services.iter().all(|s| self.services.contains(s))
            && match old.state {
                State::Finished(..) | State::NotStarted(..) => self == old,
                State::Active => !matches!(self.state, State::Queued(_)),
                State::Queued(_) => true,
            }
    }
}
/// Authority for exactly one (origin, request) pair.
pub struct Follow {
    origin: String,
    id: String,
    stream: Stream<Request>,
}
impl Follow {
    /// Resolve a request without executing it. Unsupported sources must stay offline.
    pub fn open(origin: &str, id: &str, grant: Grant, live: bool) -> Result<Self, Error> {
        if !live {
            return Err(Error::Unavailable);
        }
        Ok(Self {
            origin: origin.into(),
            id: id.into(),
            stream: Stream::new(grant)?,
        })
    }
    /// Current connection.
    pub fn ticket(&self) -> u64 {
        self.stream.ticket()
    }
    /// Accept an authoritative, ordered state.
    pub fn update(&mut self, ticket: u64, seq: u64, request: Request) -> Result<bool, Error> {
        if self.origin != request.origin || self.id != request.id || ticket != self.ticket() {
            return Err(Error::Stale);
        }
        if !request.valid()
            || self
                .stream
                .latest
                .as_ref()
                .is_some_and(|(_, old)| !request.follows(old))
        {
            return Err(Error::Conflict);
        }
        self.stream.publish(ticket, seq, request)
    }
    /// Last authorized request and whether it is current.
    pub fn read(&self, g: Grant) -> Result<(Option<&Request>, bool), Error> {
        Ok((self.stream.last(g)?.map(|(_, x)| x), self.stream.connected()))
    }
    /// Preserve history during a network loss. An expired record has no current evidence.
    pub fn disconnect(&mut self, expired: bool) {
        self.stream.disconnect();
        if expired {
            self.stream.latest = None;
        }
    }
    /// Resume the same key with fresh authority.
    pub fn reconnect(&mut self, g: Grant) -> Result<u64, Error> {
        self.stream.reconnect(g)
    }
}

/// One readiness stream per instance and authorization class, shared by interested requests.
#[derive(Default)]
pub struct Services(HashMap<(u64, Attempt), Stream<Option<bool>>>);
impl Services {
    /// Select a live instance. A new attempt starts without any proof of readiness.
    pub fn attach(&mut self, attempt: Attempt, g: Grant) -> Result<u64, Error> {
        g.check(g.group)?;
        let key = (g.group, attempt);
        if let Some(stream) = self.0.get(&key) {
            return Ok(stream.ticket());
        }
        if self.0.len() >= 64 {
            return Err(Error::Limit);
        }
        Ok(self.0.entry(key).or_insert(Stream::new(g)?).ticket())
    }
    /// Reject a late confirmation from another attempt, even for the same logical service.
    pub fn confirm(
        &mut self,
        g: Grant,
        ticket: u64,
        reported: &Attempt,
        seq: u64,
        ready: Option<bool>,
    ) -> Result<bool, Error> {
        g.check(g.group)?;
        let stream = self.0.get_mut(&(g.group, reported.clone())).ok_or(Error::Stale)?;
        stream.publish(ticket, seq, ready)
    }
    /// Source-proven readiness only. Exit removes the live association.
    pub fn ready(&self, a: &Attempt, g: Grant) -> Result<Option<bool>, Error> {
        g.check(g.group)?;
        Ok(self
            .0
            .get(&(g.group, a.clone()))
            .and_then(|s| s.latest.as_ref())
            .and_then(|(_, x)| *x))
    }
    /// Release on exit or last detach.
    pub fn remove(&mut self, a: &Attempt, group: u64) {
        self.0.remove(&(group, a.clone()));
    }
}
