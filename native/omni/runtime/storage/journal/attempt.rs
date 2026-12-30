//! The only source of attempt identity is a confirmed Core creation.
//! No PID or command text identifies a recoverable operation.

use super::Journal;
use crate::execution::{Creation, Custody, Snapshot, Stage};
use crate::owner::{Attempt, Error};
use rusqlite::{Connection, params};

pub(super) fn initialize(db: &Connection) -> Result<(), Error> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS attempt (
            obligation INTEGER NOT NULL REFERENCES admission(obligation),
            position INTEGER NOT NULL CHECK(position>=0),
            tree TEXT NOT NULL CHECK(length(tree)>0),
            root INTEGER NOT NULL,
            code INTEGER,
            stopped INTEGER NOT NULL,
            PRIMARY KEY(obligation, position)
        ) STRICT;
        CREATE TRIGGER IF NOT EXISTS retire_attempt AFTER DELETE ON result
        BEGIN DELETE FROM attempt WHERE obligation=old.obligation; END;",
    )?;
    Ok(())
}

fn save(db: &Connection, stage: Stage, facts: Snapshot, stopped: bool) -> Result<(), Error> {
    if facts.creation != Creation::Started {
        return Ok(());
    }
    let tree = facts.tree_id.ok_or(Error::RecoveryRequired)?;
    let root = facts.root.is_some();
    let code = facts.root.and_then(|exit| exit.code);
    let count = db.execute(
        "INSERT INTO attempt(obligation,position,tree,root,code,stopped)
         VALUES (?1,?2,?3,?4,?5,?6)
         ON CONFLICT(obligation,position) DO UPDATE SET
           root=max(root,excluded.root),code=coalesce(code,excluded.code),
           stopped=max(stopped,excluded.stopped)
         WHERE tree=excluded.tree AND (code IS NULL OR excluded.code IS NULL OR code=excluded.code)",
        params![stage.obligation, stage.position, tree.as_ref(), root, code, stopped],
    )?;
    if count != 1 {
        return Err(Error::RecoveryRequired);
    }
    Ok(())
}

pub(super) fn finish(db: &Connection, retained: &[Custody]) -> Result<(), Error> {
    for custody in retained {
        save(db, custody.stage(), custody.snapshot(), true)?;
    }
    Ok(())
}

impl Journal {
    pub(crate) fn started(&self, custody: &Custody) -> Result<(), Error> {
        if custody.stage().owner != self.generation || !self.connection.is_autocommit() {
            return Err(Error::RecoveryRequired);
        }
        save(&self.connection, custody.stage(), custody.snapshot(), false)
    }

    pub(crate) fn attempts(&self, obligation: u64) -> Result<Vec<Attempt>, Error> {
        let mut query = self
            .connection
            .prepare("SELECT position,tree,root,code,stopped FROM attempt WHERE obligation=?1 ORDER BY position")?;
        let attempts = query
            .query_map([obligation], |row| {
                Ok(Attempt {
                    position: row.get(0)?,
                    tree: row.get(1)?,
                    root_observed: row.get(2)?,
                    exit_code: row.get(3)?,
                    stopped: row.get(4)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(attempts)
    }
}
