//! Restore durable mission bindings before admitting the first request.
use super::Journal;
use crate::owner::Error;
use crate::state::identity::{Mission, Session, Sessions};
use rusqlite::params;

impl Journal {
    pub(crate) fn save_mission(&mut self, m: &Mission) -> Result<(), Error> {
        self.connection.execute(
            "INSERT INTO mission VALUES (?1,?2,?3)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name,completed=excluded.completed",
            params![m.id, m.name, m.completed],
        )?;
        Ok(())
    }

    pub(crate) fn save_session(&mut self, s: &Session) -> Result<(), Error> {
        self.connection.execute(
            "INSERT INTO session VALUES (?1,?2,?3,?4,?5)
            ON CONFLICT(id) DO UPDATE SET mission=excluded.mission,version=excluded.version,
            name=excluded.name,open=excluded.open",
            params![s.id, s.name, s.mission, s.version, s.open],
        )?;
        Ok(())
    }

    pub(crate) fn load_sessions(&self) -> Result<Sessions, Error> {
        let missions = self
            .connection
            .prepare("SELECT id,name,completed FROM mission ORDER BY id")?
            .query_map([], |r| {
                Ok(Mission {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    completed: r.get(2)?,
                    budget: None,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let sessions = self
            .connection
            .prepare("SELECT id,name,mission,version,open FROM session ORDER BY id")?
            .query_map([], |r| {
                Ok(Session {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    mission: r.get(2)?,
                    version: r.get(3)?,
                    open: r.get(4)?,
                    policy: Default::default(),
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Sessions::restore(missions, sessions)?.with_policies(self)
    }
}
