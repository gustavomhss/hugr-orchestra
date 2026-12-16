//! Serialize a binding change through the same writer that authorizes dispatch.

use super::{Mission, Session, valid_id, valid_name, valid_session};
use crate::admission::budget::Denial;
use crate::owner::{Error, Owner, Worker};

impl Worker {
    fn persist_session(&mut self, session: Session) -> Result<Session, Error> {
        self.journal.save_session(&session)?;
        self.sessions.sessions.insert(session.id.clone(), session.clone());
        self.pump_queue();
        Ok(session)
    }

    fn persist_mission(&mut self, mission: Mission) -> Result<Mission, Error> {
        self.journal.save_mission(&mission)?;
        self.sessions.missions.insert(mission.id.clone(), mission.clone());
        Ok(mission)
    }
}

impl Owner {
    /// Create a mission independently of its sessions.
    pub async fn create_mission(&self, id: String, name: String) -> Result<Mission, Error> {
        self.call(move |worker| {
            if !valid_id(&id) || !valid_name(&name) {
                return Err(Denial::Invalid.into());
            }
            if worker.sessions.missions.contains_key(&id) {
                return Err(Error::Conflict);
            }
            worker.persist_mission(Mission {
                id,
                name,
                completed: false,
            })
        })
        .await
    }

    /// Record completion without closing or reassigning any session.
    pub async fn complete_mission(&self, id: &str) -> Result<Mission, Error> {
        let id = id.to_owned();
        self.call(move |worker| {
            let mut mission = worker.sessions.missions.get(&id).ok_or(Error::Conflict)?.clone();
            mission.completed = true;
            worker.persist_mission(mission)
        })
        .await
    }

    /// Create an independent session or bind it to an existing mission.
    pub async fn create_session(&self, id: String, name: String, mission: Option<String>) -> Result<Session, Error> {
        self.call(move |worker| {
            let session = Session {
                id,
                name,
                mission,
                version: "1".into(),
                open: true,
            };
            if !valid_session(&session) || !worker.sessions.known(&session.mission) {
                return Err(Denial::Invalid.into());
            }
            if worker.sessions.get(&session.id).is_some() {
                return Err(Error::Conflict);
            }
            worker.persist_session(session)
        })
        .await
    }

    /// Bind with compare-and-swap semantics, or detach with a null mission.
    pub async fn bind_session(&self, id: String, expected: String, mission: Option<String>) -> Result<Session, Error> {
        self.call(move |worker| {
            let updated = worker.sessions.change(&id, &expected, mission)?;
            worker.persist_session(updated)
        })
        .await
    }

    /// Fence pending work. Cleanup of live children still requires native proof.
    pub async fn close_session(&self, id: &str) -> Result<(), Error> {
        let id = id.to_owned();
        self.call(move |worker| {
            let mut session = worker.sessions.get(&id).ok_or(Error::Conflict)?.clone();
            if session.open {
                session.bump()?;
                session.open = false;
                worker.persist_session(session)?;
                worker.stop_bound(&id, false)?;
            }
            Ok(())
        })
        .await
    }

    /// Inspect a session without acquiring control or triggering work.
    pub async fn session(&self, id: &str) -> Result<Option<Session>, Error> {
        let id = id.to_owned();
        self.call(move |worker| Ok(worker.sessions.get(&id).cloned())).await
    }

    /// Stable session order, including closed identities.
    pub async fn sessions(&self) -> Result<Vec<Session>, Error> {
        self.call(|worker| Ok(worker.sessions.sessions.values().cloned().collect()))
            .await
    }

    /// Stable mission order including missions with no sessions.
    pub async fn missions(&self) -> Result<Vec<Mission>, Error> {
        self.call(|worker| Ok(worker.sessions.missions.values().cloned().collect()))
            .await
    }
}
