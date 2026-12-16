//! Mission budgets share the origin transaction and accounting domain.

use super::{Mission, Session, valid_id, valid_name};
use crate::admission::budget::{Balance, Budget, Denial};
use crate::owner::{Error, Owner, Worker};
use crate::storage::journal::Journal;
use rusqlite::params;

impl Journal {
    pub(crate) fn load_budgets(&self) -> Result<Vec<(String, Budget)>, Error> {
        self.connection.execute_batch(
            "CREATE TABLE IF NOT EXISTS mission_budget (
                mission TEXT PRIMARY KEY REFERENCES mission(id),
                slots INTEGER NOT NULL CHECK(slots>0),
                protected INTEGER NOT NULL CHECK(protected>=0 AND protected<=slots),
                cpu INTEGER, memory INTEGER
            ) STRICT;
            CREATE TABLE IF NOT EXISTS session_policy (
                session TEXT PRIMARY KEY REFERENCES session(id),
                priority INTEGER CHECK(priority IN (0,1)),
                independent INTEGER NOT NULL CHECK(independent IN (0,1)),
                slots INTEGER CHECK(slots>0),
                protected INTEGER CHECK(protected>=0 AND protected<=slots),
                cpu INTEGER, memory INTEGER
            ) STRICT;",
        )?;
        let mut statement = self
            .connection
            .prepare("SELECT 'mission.' || mission,slots,protected,cpu,memory FROM mission_budget
                      UNION ALL SELECT 'session.' || session,slots,protected,cpu,memory FROM session_policy WHERE slots IS NOT NULL
                      ORDER BY 1")?;
        let rows = statement.query_map([], |row| {
            let id: String = row.get(0)?;
            Ok((
                id,
                Budget {
                    slots: row.get(1)?,
                    reserved_interactive: row.get(2)?,
                    cpu_units: row.get(3)?,
                    memory_bytes: row.get(4)?,
                },
            ))
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    fn save_budget_mission(&mut self, mission: &Mission, budget: Budget) -> Result<(), Error> {
        let tx = self.connection.transaction()?;
        tx.execute(
            "INSERT INTO mission (id,name,completed) VALUES (?1,?2,0)",
            params![mission.id, mission.name],
        )?;
        tx.execute(
            "INSERT INTO mission_budget VALUES (?1,?2,?3,?4,?5)",
            params![
                mission.id,
                budget.slots,
                budget.reserved_interactive,
                budget.cpu_units,
                budget.memory_bytes
            ],
        )?;
        tx.commit()?;
        Ok(())
    }
}

impl Worker {
    /// Charge the binding captured by the origin, never a mission name supplied by a caller.
    pub(crate) fn scopes(&self, session: &Session, scopes: &mut Vec<String>) {
        if session.policy.budget.is_some() {
            let scope = format!("session.{}", session.id);
            if !scopes.contains(&scope) {
                scopes.push(scope);
            }
        }
        if let Some(id) = &session.mission {
            let scope = format!("mission.{id}");
            if self.ledger.available(&scope).is_some() && !scopes.contains(&scope) {
                scopes.push(scope);
            }
        }
    }
}

impl Owner {
    /// Commit the mission and its budget together before exposing either one.
    pub async fn create_mission_with_budget(&self, id: String, name: String, budget: Budget) -> Result<Mission, Error> {
        self.call(move |worker| {
            let scope = format!("mission.{id}");
            if !valid_id(&id)
                || !valid_name(&name)
                || budget.slots == 0
                || budget.reserved_interactive > budget.slots
                || [Some(budget.slots), budget.cpu_units, budget.memory_bytes]
                    .into_iter()
                    .flatten()
                    .any(|amount| i64::try_from(amount).is_err())
            {
                return Err(Denial::Invalid.into());
            }
            if worker.sessions.missions.contains_key(&id) || worker.ledger.available(&scope).is_some() {
                return Err(Error::Conflict);
            }
            let mission = Mission {
                id,
                name,
                completed: false,
                budget: Some(budget),
            };
            worker.journal.save_budget_mission(&mission, budget)?;
            worker.ledger.add_budget(scope, budget)?;
            worker.sessions.missions.insert(mission.id.clone(), mission.clone());
            Ok(mission)
        })
        .await
    }

    /// Stable snapshot. Reading it cannot trigger a launch.
    pub async fn resources(&self) -> Result<Vec<Balance>, Error> {
        self.call(|worker| Ok(worker.ledger.balances())).await
    }
}
