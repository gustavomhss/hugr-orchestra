//! Results and cleanup are independent. Nothing here restores a running handle.

use super::Journal;
use crate::owner::{Boot, Error, Receipt, Report};
use rusqlite::{OptionalExtension, params};
use std::time::{SystemTime, UNIX_EPOCH};

impl Journal {
    pub(crate) fn status(&self, id: u64) -> Result<crate::owner::Status, Error> {
        let key: String =
            self.connection
                .query_row("SELECT request FROM admission WHERE obligation=?1", [id], |r| r.get(0))?;
        self.lookup(&key, None)?
            .map(|r| r.status)
            .ok_or(Error::RecoveryRequired)
    }
    pub(crate) fn pristine(&self) -> Result<bool, Error> {
        Ok(self.high_water == 0
            && !self.recovery_required
            && self.connection.query_row(
                "SELECT NOT EXISTS(SELECT 1 FROM session)
            AND NOT EXISTS(SELECT 1 FROM mission)",
                [],
                |row| row.get(0),
            )?)
    }

    pub(crate) fn tie_destination(&mut self, boot: Option<Boot>) -> Result<(), Error> {
        if let Some(sample) = &boot {
            // Only a transition on the very same proven target excludes
            // all prior positions. Keep missing or different targets open.
            let tx = self
                .connection
                .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            {
                let mut query = tx.prepare(
                    "SELECT DISTINCT b.token FROM boot b JOIN admission a USING(obligation)
                    WHERE a.status='open' AND b.destination=?1 AND b.token<>?2",
                )?;
                let rows = query.query_map(params![sample.destination, sample.token], |r| r.get::<_, String>(0))?;
                let mut finish = tx.prepare(
                    "UPDATE admission SET status='cleaned' WHERE status='open' AND obligation IN (
                     SELECT obligation FROM boot WHERE destination=?1 AND token=?2)",
                )?;
                for old in rows.collect::<Result<Vec<_>, _>>()? {
                    if sample.supersedes(&old) {
                        finish.execute(params![sample.destination, old])?;
                    }
                }
            }
            tx.commit()?;
        }
        self.boot = boot;
        Ok(())
    }

    pub(crate) fn pending(&self) -> Result<Vec<Vec<String>>, Error> {
        let mut open = self
            .connection
            .prepare("SELECT obligation FROM admission WHERE status='open' ORDER BY obligation")?;
        let ids = open.query_map([], |row| row.get::<_, u64>(0))?;
        let mut fields = self.connection.prepare("SELECT scope FROM debit WHERE obligation=?1")?;
        let mut groups = Vec::new();
        for id in ids {
            groups.push(
                fields
                    .query_map([id?], |row| row.get::<_, String>(0))?
                    .collect::<Result<_, _>>()?,
            );
        }
        Ok(groups)
    }

    pub(crate) fn completed(&mut self, report: &Report) -> Result<(), Error> {
        let finished = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| Error::Unavailable)?
            .as_secs();
        self.connection.execute(
            "INSERT INTO result VALUES(?1,?2,?3,?4,?5,?6)",
            params![
                report.receipt.obligation,
                report.start_known.then_some(report.started),
                report.exit_code,
                report.cancelled,
                report.timed_out,
                finished
            ],
        )?;
        Ok(())
    }

    pub(crate) fn report(&self, receipt: Receipt) -> Result<Report, Error> {
        let mut report = Report::receipt_only(receipt);
        self.connection
            .query_row(
                "SELECT started,exit_code,cancelled,timed_out FROM result WHERE obligation=?1",
                [receipt.obligation],
                |r| {
                    let start: Option<bool> = r.get(0)?;
                    report.start_known = start.is_some();
                    report.started = start == Some(true);
                    report.exit_code = r.get(1)?;
                    report.cancelled = r.get(2)?;
                    report.timed_out = r.get(3)?;
                    Ok(())
                },
            )
            .optional()?;
        if !report.started
            && self.connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM attempt WHERE obligation=?1)",
                [receipt.obligation],
                |r| r.get::<_, bool>(0),
            )?
        {
            report.started = true;
            report.start_known = true;
        }
        Ok(report)
    }
}
