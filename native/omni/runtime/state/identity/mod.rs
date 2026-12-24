//! One origin's stable identities. Names are only for locating work.

mod host;
mod intent;
mod policy;
mod resources;
pub use intent::Intent;
pub use policy::SessionPolicy;
#[cfg(test)]
mod tests;

use crate::admission::budget::Denial;
use crate::owner::Error;
use std::collections::BTreeMap;

/// Immutable view of a session at the time of observation or admission.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    /// Stable origin-local ID. Closed IDs remain reserved.
    pub id: String,
    /// Display name. Repetition is allowed.
    pub name: String,
    /// Original mission if captured at admission, current mission if read live.
    pub mission: Option<String>,
    /// Opaque version even when independent. An away-and-back change increments twice.
    pub version: String,
    /// Closing fences new work immediately. It does not prove tree cleanup.
    pub open: bool,
    /// Original session policy, immutable across binding changes.
    pub policy: SessionPolicy,
}

/// Mission membership is derived from sessions. No second membership list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mission {
    /// Stable origin-local ID.
    pub id: String,
    /// Human-readable objective.
    pub name: String,
    /// Explicit declaration by a participant. No implicit stop or test result.
    pub completed: bool,
    /// Original budget, if the origin enforces one.
    pub budget: Option<crate::admission::budget::Budget>,
}

/// Session data visible to a C0 consumer. Owner lifetime comes from the trusted host.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SessionView<'a> {
    /// Stable identity.
    pub id: &'a str,
    /// Display name that passed both C0 and SDK length checks.
    pub name: &'a str,
    /// C0 lifetime label.
    pub owner: &'static str,
}

impl Session {
    /// Project an observed binding without changing the C0 schema.
    pub fn view(&self, independent_owner: bool) -> SessionView<'_> {
        SessionView {
            id: &self.id,
            name: &self.name,
            owner: if independent_owner { "service" } else { "host" },
        }
    }

    fn bump(&mut self) -> Result<(), Error> {
        self.version = self
            .version
            .parse::<u64>()
            .ok()
            .and_then(|v| v.checked_add(1))
            .ok_or(Error::Incompatible)?
            .to_string();
        Ok(())
    }
}

/// C0 identifiers are opaque ASCII strings, distinct from a display name.
pub(crate) fn valid_id(id: &str) -> bool {
    id.len() <= 128
        && id.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-' | b'_'))
}

fn valid_name(name: &str) -> bool {
    !name.trim().is_empty() && !name.bytes().any(|c| c.is_ascii_control())
}

fn valid_session(s: &Session) -> bool {
    valid_id(&s.id)
        && valid_name(&s.name)
        && s.name.encode_utf16().count() <= 128
        && s.version
            .parse::<u64>()
            .is_ok_and(|v| v != 0 && v.to_string() == s.version)
}

/// Origin-owned catalog. Queries never implicitly create sessions or missions.
#[derive(Default)]
pub struct Sessions {
    sessions: BTreeMap<String, Session>,
    missions: BTreeMap<String, Mission>,
}

impl Sessions {
    /// Reject malformed or incomplete durable bindings before accepting a request.
    pub(crate) fn restore(missions: Vec<Mission>, sessions: Vec<Session>) -> Result<Self, Error> {
        let mut result = Self::default();
        for m in missions {
            if !valid_id(&m.id) || !valid_name(&m.name) || result.missions.insert(m.id.clone(), m).is_some() {
                return Err(Error::Incompatible);
            }
        }
        for s in sessions {
            if !valid_session(&s) || !result.known(&s.mission) || result.sessions.insert(s.id.clone(), s).is_some() {
                return Err(Error::Incompatible);
            }
        }
        Ok(result)
    }

    fn known(&self, id: &Option<String>) -> bool {
        id.as_ref().is_none_or(|key| self.missions.contains_key(key))
    }

    /// Retrieve a session by stable ID, including a closed session's history.
    pub fn get(&self, id: &str) -> Option<&Session> {
        self.sessions.get(id)
    }

    /// Return all matching live sessions rather than arbitrarily choosing one.
    pub fn named<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a Session> {
        self.sessions.values().filter(move |s| s.open && s.name == name)
    }

    fn change(&self, id: &str, expected: &str, next: Option<String>) -> Result<Session, Error> {
        let mut session = self.get(id).ok_or(Error::Conflict)?.clone();
        if !session.open || session.version != expected {
            return Err(Denial::MissionChanged.into());
        }
        if !self.known(&next) {
            return Err(Denial::Invalid.into());
        }
        if session.mission != next {
            session.bump()?;
            session.mission = next;
        }
        Ok(session)
    }
}
