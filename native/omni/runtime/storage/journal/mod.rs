//! Commit a complete debit before forwarding. Only accessed from the owner worker.

use std::fs::File;

use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};

use crate::admission::budget::Debit;
use crate::owner::{Error, Opening, Origin, Receipt, Status, Submission};

mod attempt;
mod balance;
mod progress;
mod retention;
mod sessions;

const SQLITE_WAL_FIX: i32 = 3_051_003;

pub(crate) struct Journal {
    pub(crate) connection: Connection,
    retention: retention::Retention,
    boot: Option<crate::owner::Boot>,
    pub(crate) generation: u64,
    pub(crate) high_water: u64,
    pub(crate) recovery_required: bool,
}

fn configure(connection: &Connection) -> Result<(), Error> {
    if rusqlite::version_number() < SQLITE_WAL_FIX {
        return Err(Error::Incompatible);
    }
    connection.busy_timeout(std::time::Duration::ZERO)?;
    let mode: String = connection.query_row("PRAGMA journal_mode=WAL", [], |row| row.get(0))?;
    connection.execute_batch("PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;")?;
    let full: i64 = connection.query_row("PRAGMA synchronous", [], |row| row.get(0))?;
    let keys: i64 = connection.query_row("PRAGMA foreign_keys", [], |row| row.get(0))?;
    if !mode.eq_ignore_ascii_case("wal") || full != 2 || keys != 1 {
        return Err(Error::Incompatible);
    }
    #[cfg(target_os = "macos")]
    {
        connection.execute_batch("PRAGMA fullfsync=ON;")?;
        let sync: i64 = connection.query_row("PRAGMA fullfsync", [], |row| row.get(0))?;
        if sync != 1 {
            return Err(Error::Incompatible);
        }
    }
    Ok(())
}

impl Journal {
    pub(crate) fn open(origin: &Origin, opening: Opening) -> Result<Self, Error> {
        let path = origin.directory.join("runtime.sqlite3");
        if opening == Opening::Create {
            // Never turn a failed reopen into an empty database.
            File::create_new(&path)?;
        }
        let mut connection = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        configure(&connection)?;
        let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        if opening == Opening::Create {
            tx.execute_batch(include_str!("schema.sql"))?;
            tx.execute(
                "INSERT INTO origin VALUES (1, 1, ?1, ?2, 0, 0)",
                params![origin.name, origin.binding.as_slice()],
            )?;
        }
        let (generation, high_water): (u64, u64) = tx
            .query_row(
                "UPDATE origin SET generation=generation+1
             WHERE singleton=1 AND version=1 AND name=?1 AND binding=?2
             RETURNING generation, high_water",
                params![origin.name, origin.binding.as_slice()],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?
            .ok_or(Error::Incompatible)?;
        attempt::initialize(&tx)?;
        balance::initialize(&tx)?;
        // Additive migration. Older results retain their native facts, and
        // purging any result also purges its aggregate decision.
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS result_decision (
                obligation INTEGER PRIMARY KEY REFERENCES result(obligation) ON DELETE CASCADE,
                outcome INTEGER NOT NULL CHECK(outcome BETWEEN 0 AND 5)
            ) STRICT;",
        )?;
        // Immutable keys are retained. Gaps, incomplete scope sets or an older
        // owner's unresolved debit prevent any new dispatch until recovery.
        let incomplete: bool = tx.query_row(
            "SELECT (SELECT count(*) FROM admission) != ?1
                OR coalesce((SELECT max(obligation) FROM admission), 0) != ?1
                OR EXISTS(SELECT 1 FROM admission a WHERE
                    a.scope_count != (SELECT count(*) FROM debit d
                                      WHERE d.obligation=a.obligation))",
            [high_water],
            |r| r.get(0),
        )?;
        if incomplete {
            return Err(Error::RecoveryRequired);
        }
        let recovery_required = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM admission WHERE status='open')",
            [],
            |row| row.get(0),
        )?;
        tx.commit()?;
        let retention = retention::Retention::open(&connection)?;
        Ok(Self {
            retention,
            connection,
            boot: None,
            generation,
            high_water,
            recovery_required,
        })
    }

    pub(crate) fn lookup(&self, key: &str, expected: Option<&[u8; 32]>) -> Result<Option<Receipt>, Error> {
        // A failed rollback must not expose this writer's uncommitted rows.
        if !self.connection.is_autocommit() {
            return Err(Error::RecoveryRequired);
        }
        let row = self
            .connection
            .query_row(
                "SELECT obligation, owner, status, fingerprint FROM admission WHERE request=?1",
                [key],
                |r| {
                    Ok((
                        r.get::<_, u64>(0)?,
                        r.get::<_, u64>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, Vec<u8>>(3)?,
                    ))
                },
            )
            .optional()?;
        let Some((obligation, owner, state, fingerprint)) = row else {
            return Ok(None);
        };
        if expected.is_some_and(|value| value.as_slice() != fingerprint.as_slice()) {
            return Err(Error::Conflict);
        }
        let status = match state.as_str() {
            "open" => Status::Outstanding,
            "prevented" => Status::Prevented,
            "cleaned" => Status::Cleaned,
            _ => return Err(Error::Incompatible),
        };
        Ok(Some(Receipt {
            obligation,
            owner,
            status,
        }))
    }

    pub(crate) fn record(&mut self, request: &Submission, debit: &Debit) -> Result<Receipt, Error> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        self.retention.maintain(&tx)?;
        let n = tx.execute(
            "UPDATE origin SET high_water=?1
             WHERE singleton=1 AND generation=?2 AND high_water=?1-1",
            params![debit.id(), self.generation],
        )?;
        if n != 1 {
            return Err(Error::RecoveryRequired);
        }
        tx.execute(
            "INSERT INTO admission VALUES (?1,?2,?3,?4,?5,?6,'open')",
            params![
                debit.id(),
                self.generation,
                request.key,
                request.fingerprint.as_slice(),
                request.version,
                debit.scopes().len()
            ],
        )?;
        {
            let mut insert = tx.prepare("INSERT INTO debit VALUES (?1, ?2)")?;
            for scope in debit.scopes() {
                insert.execute(params![debit.id(), scope])?;
            }
        }
        balance::record(&tx, debit)?;
        if let Some(boot) = &self.boot {
            tx.execute(
                "INSERT INTO boot VALUES(?1,?2,?3)",
                params![debit.id(), boot.destination, boot.token],
            )?;
        }
        tx.commit()?;
        self.high_water = debit.id();
        Ok(Receipt {
            obligation: debit.id(),
            owner: self.generation,
            status: Status::Outstanding,
        })
    }

    pub(crate) fn release(
        &mut self,
        id: u64,
        status: Status,
        retained: &[crate::execution::Custody],
    ) -> Result<(), Error> {
        let state = match status {
            Status::Prevented => "prevented",
            Status::Cleaned => "cleaned",
            Status::Outstanding => return Err(Error::RecoveryRequired),
        };
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        attempt::finish(&tx, retained)?;
        if tx.execute(
            "UPDATE admission SET status=?1
             WHERE obligation=?2 AND owner=?3 AND status='open'",
            params![state, id, self.generation],
        )? != 1
        {
            return Err(Error::RecoveryRequired);
        }
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
impl Journal {
    pub(crate) fn fail_at_commit(&self, release: bool) -> Result<(), Error> {
        // Deferred FK fails COMMIT, after every individual statement succeeds.
        self.connection.execute_batch(
            "CREATE TEMP TABLE parent (id INTEGER PRIMARY KEY);
             CREATE TEMP TABLE fault (
                 id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED
             );",
        )?;
        self.connection.execute_batch(if release {
            "CREATE TEMP TRIGGER stop_release AFTER UPDATE ON main.admission
             BEGIN INSERT INTO fault VALUES(1); END;"
        } else {
            "CREATE TEMP TRIGGER stop_admit AFTER INSERT ON main.admission
             BEGIN INSERT INTO fault VALUES(1); END;"
        })?;
        Ok(())
    }

    pub(crate) fn debit_count(&self) -> Result<u64, Error> {
        Ok(self
            .connection
            .query_row("SELECT count(*) FROM debit", [], |r| r.get(0))?)
    }
}
