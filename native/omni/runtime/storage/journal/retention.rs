//! The minimum follows completion, not admission or the last read.
//! A restart forgets elapsed time and can only extend this guarantee.
use rusqlite::{Connection, Transaction, params};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const BATCH: u64 = 32;

pub(super) struct Retention {
    observed: Instant,
    newest: u64,
    eligible: u64,
}

impl Retention {
    pub(super) fn open(db: &Connection) -> rusqlite::Result<Self> {
        // The sequence records completion order even if requests finish out
        // of order or the wall clock is adjusted. A rollback exposes no entry.
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS completed_order (
                sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                obligation INTEGER UNIQUE NOT NULL REFERENCES result(obligation) ON DELETE CASCADE
            ) STRICT;
            CREATE TRIGGER IF NOT EXISTS remember_result AFTER INSERT ON result
                BEGIN INSERT INTO completed_order(obligation) VALUES(new.obligation); END;
            CREATE TRIGGER IF NOT EXISTS remember_cleanup AFTER UPDATE OF status ON admission
             WHEN old.status='open' AND new.status!='open'
               AND EXISTS(SELECT 1 FROM result WHERE obligation=new.obligation)
             BEGIN
               DELETE FROM completed_order WHERE obligation=new.obligation;
               INSERT INTO completed_order(obligation) VALUES(new.obligation);
             END;",
        )?;
        let newest = Self::watermark(db)?;
        Ok(Self {
            observed: Instant::now(),
            newest,
            eligible: 0,
        })
    }

    fn watermark(db: &Connection) -> rusqlite::Result<u64> {
        db.query_row("SELECT coalesce(max(sequence),0) FROM completed_order", [], |r| {
            r.get(0)
        })
    }

    pub(super) fn maintain(&mut self, tx: &Transaction<'_>) -> rusqlite::Result<()> {
        self.sweep(tx, Instant::now(), SystemTime::now())
    }

    fn sweep(&mut self, tx: &Transaction<'_>, instant: Instant, wall: SystemTime) -> rusqlite::Result<()> {
        if instant.saturating_duration_since(self.observed) >= DAY {
            self.eligible = self.newest;
            self.newest = Self::watermark(tx)?;
            self.observed = instant;
        }
        if self.eligible == 0 {
            return Ok(());
        }
        let Ok(now) = wall.duration_since(UNIX_EPOCH) else {
            return Ok(());
        };
        let Some(cutoff) = now.checked_sub(DAY) else {
            return Ok(());
        };
        // Keep immutable keys as replay fences, and never retire an open
        // obligation. Removing facts cannot manufacture capacity.
        let count = tx.execute(
            "DELETE FROM result WHERE obligation IN (
                SELECT c.obligation FROM completed_order c
                JOIN admission a ON a.obligation=c.obligation
                JOIN result r ON r.obligation=c.obligation
                WHERE c.sequence<=?1 AND r.finished<=?2 AND a.status!='open'
                ORDER BY c.sequence LIMIT ?3
            )",
            params![self.eligible, cutoff.as_secs(), BATCH],
        )?;
        if count < BATCH as usize {
            self.eligible = 0;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wall_clock_cannot_shorten_an_obligation_or_result() -> rusqlite::Result<()> {
        let mut db = Connection::open_in_memory()?;
        db.execute_batch(
            "PRAGMA foreign_keys=ON;
            CREATE TABLE admission(obligation INTEGER PRIMARY KEY,status TEXT);
            CREATE TABLE result(obligation INTEGER PRIMARY KEY,finished INTEGER);
            INSERT INTO admission VALUES(1,'cleaned'),(2,'open'),(3,'cleaned');",
        )?;
        Retention::open(&db)?;
        db.execute_batch("INSERT INTO result VALUES(1,1),(2,1);")?;
        let mut clock = Retention::open(&db)?;
        let start = clock.observed;
        let tx = db.transaction()?;
        tx.execute("INSERT INTO result VALUES(3,1)", [])?;
        let wall = UNIX_EPOCH + DAY * 30;
        clock.sweep(&tx, start + DAY - Duration::from_secs(1), wall)?;
        let count = || tx.query_row("SELECT count(*) FROM result", [], |row| row.get::<_, i64>(0));
        assert_eq!(count()?, 3);
        clock.sweep(&tx, start + DAY, wall)?;
        assert_eq!(count()?, 2);
        let survivors: i64 = tx.query_row("SELECT sum(obligation) FROM result", [], |r| r.get(0))?;
        assert_eq!(survivors, 5);

        // A terminal outcome may precede cleanup by days. The proof advances
        // the completion watermark, retaining it for a full interval again.
        tx.execute("UPDATE admission SET status='cleaned' WHERE obligation=2", [])?;
        clock.sweep(&tx, start + DAY * 2, wall)?;
        assert_eq!(count()?, 1);
        assert_eq!(
            tx.query_row("SELECT obligation FROM result", [], |row| row.get::<_, i64>(0))?,
            2
        );
        clock.sweep(&tx, start + DAY * 3, wall)?;
        assert_eq!(count()?, 0);
        tx.commit()
    }
}
