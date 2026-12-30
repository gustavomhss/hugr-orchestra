//! Immutable session policy. The session and its effective budget commit together.
use super::{Session, Sessions, valid_session};
use crate::admission::budget::{Budget, Denial};
use crate::owner::{Error, Owner};
use crate::storage::journal::Journal;
use rusqlite::params;

/// Work defaults authorized by the host at creation.
#[derive(Default, Debug, Clone, Copy, PartialEq, Eq)]
pub struct SessionPolicy {
    /// Optional session ceiling in addition to machine and mission budgets.
    pub budget: Option<Budget>,
    /// None uses origin policy. Explicit job priority takes precedence.
    pub interactive: Option<bool>,
    /// Only an authorized persistent owner can promise independent lifetime.
    pub independent: bool,
}

impl Journal {
    fn save_policy(&mut self, s: &Session) -> Result<(), Error> {
        let policy = s.policy;
        let budget = policy.budget;
        let tx = self.connection.transaction()?;
        tx.execute(
            "INSERT INTO session(id,name,mission,version,open) VALUES (?1,?2,?3,?4,?5)",
            params![s.id, s.name, s.mission, s.version, s.open],
        )?;
        tx.execute(
            "INSERT INTO session_policy(session,priority,independent,slots,protected,cpu,memory)
                    VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![
                s.id,
                policy.interactive,
                policy.independent,
                budget.map(|b| b.slots),
                budget.map(|b| b.reserved_interactive),
                budget.and_then(|b| b.cpu_units),
                budget.and_then(|b| b.memory_bytes)
            ],
        )?;
        tx.commit()?;
        Ok(())
    }
}

impl Sessions {
    /// Load policies in bulk, before exposing any session.
    pub(crate) fn with_policies(mut self, journal: &Journal) -> Result<Self, Error> {
        let mut stmt = journal
            .connection
            .prepare("SELECT session,priority,independent,slots,protected,cpu,memory FROM session_policy")?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            let id: String = r.get(0)?;
            let session = self.sessions.get_mut(&id).ok_or(Error::Incompatible)?;
            session.policy = SessionPolicy {
                interactive: r.get(1)?,
                independent: r.get(2)?,
                budget: match r.get::<_, Option<u64>>(3)? {
                    Some(slots) => Some(Budget {
                        slots,
                        reserved_interactive: r.get(4)?,
                        cpu_units: r.get(5)?,
                        memory_bytes: r.get(6)?,
                    }),
                    None => None,
                },
            };
        }
        let mut stmt = journal
            .connection
            .prepare("SELECT mission,slots,protected,cpu,memory FROM mission_budget")?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            let id: String = r.get(0)?;
            let mission = self.missions.get_mut(&id).ok_or(Error::Incompatible)?;
            mission.budget = Some(Budget {
                slots: r.get(1)?,
                reserved_interactive: r.get(2)?,
                cpu_units: r.get(3)?,
                memory_bytes: r.get(4)?,
            });
        }
        Ok(self)
    }
}

impl Owner {
    /// Persist priority and budget with the initial binding. The embedded host
    /// cannot grant a lifetime that survives loss of that host.
    pub async fn create_session_with_policy(
        &self,
        id: String,
        name: String,
        mission: Option<String>,
        policy: SessionPolicy,
    ) -> Result<Session, Error> {
        if policy.independent {
            return Err(Denial::UnsupportedLimit.into());
        }
        self.create_persistent_session_with_policy(id, name, mission, policy)
            .await
    }

    /// Trusted host entry. Use only after the host has established that its
    /// owner survives disconnection of every client of the session.
    pub async fn create_persistent_session_with_policy(
        &self,
        id: String,
        name: String,
        mission: Option<String>,
        policy: SessionPolicy,
    ) -> Result<Session, Error> {
        self.call(move |worker| {
            let session = Session {
                id,
                name,
                mission,
                policy,
                version: "1".into(),
                open: true,
            };
            if !valid_session(&session) || !worker.sessions.known(&session.mission) {
                return Err(Denial::Invalid.into());
            }
            let scope = format!("session.{}", session.id);
            if worker.sessions.get(&session.id).is_some() || worker.ledger.available(&scope).is_some() {
                return Err(Error::Conflict);
            }
            if let Some(b) = policy.budget
                && (b.slots == 0
                    || b.reserved_interactive > b.slots
                    || [Some(b.slots), b.cpu_units, b.memory_bytes]
                        .into_iter()
                        .flatten()
                        .any(|v| i64::try_from(v).is_err()))
            {
                return Err(Denial::Invalid.into());
            }
            worker.journal.save_policy(&session)?;
            if let Some(b) = policy.budget {
                worker.ledger.add_budget(scope, b)?;
            }
            worker.sessions.sessions.insert(session.id.clone(), session.clone());
            Ok(session)
        })
        .await
    }

    /// Apply a session ceiling with otherwise default policy.
    pub async fn create_session_with_budget(
        &self,
        id: String,
        name: String,
        mission: Option<String>,
        budget: Budget,
    ) -> Result<Session, Error> {
        self.create_session_with_policy(
            id,
            name,
            mission,
            SessionPolicy {
                budget: Some(budget),
                ..SessionPolicy::default()
            },
        )
        .await
    }

    /// Read immutable policy without acquiring execution rights.
    pub async fn session_policy(&self, id: &str) -> Result<Option<SessionPolicy>, Error> {
        Ok(self.session(id).await?.map(|s| s.policy))
    }

    /// Budget of one session, if configured.
    pub async fn session_budget(&self, id: &str) -> Result<Option<Budget>, Error> {
        Ok(self.session_policy(id).await?.and_then(|p| p.budget))
    }

    /// Budget of one mission, if configured.
    pub async fn mission_budget(&self, id: &str) -> Result<Option<Budget>, Error> {
        let id = id.to_owned();
        self.call(move |w| Ok(w.sessions.missions.get(&id).and_then(|m| m.budget)))
            .await
    }
}
