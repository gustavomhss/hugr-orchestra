//! Read the binding at admission, never the current session binding.
use super::{Error, Managed, Receipt, Report, Status, Worker};
use rusqlite::{OptionalExtension, params};

impl Managed {
    /// Recover output for exactly the live service creation identified by
    /// the origin's obligation. Never follow a replacement by service name.
    pub async fn service_streams(&self, obligation: u64) -> Result<Option<crate::execution::streams::Streams>, Error> {
        self.owner
            .call(move |worker| {
                if obligation == 0 || worker.services.attempt(obligation).is_none() {
                    return Ok(None);
                }
                let Some((_, positions)) = worker.active.get(&obligation) else {
                    return Ok(None);
                };
                let [custody] = positions.as_slice() else {
                    return Err(Error::RecoveryRequired);
                };
                let stage = custody.stage();
                if stage.owner != worker.journal.generation || stage.obligation != obligation || stage.position != 0 {
                    return Err(Error::RecoveryRequired);
                }
                Ok((custody.snapshot().creation == crate::execution::Creation::Started).then(|| custody.streams()))
            })
            .await
    }

    /// Resolve the exact owner generation and obligation in this origin.
    /// Only admitted attempts with a confirmed creation are addressable.
    pub async fn key_for_attempt(&self, owner: u64, obligation: u64) -> Result<Option<String>, Error> {
        if owner == 0 || obligation == 0 || owner > i64::MAX as u64 || obligation > i64::MAX as u64 {
            return Err(Error::Incompatible);
        }
        self.owner
            .call(move |worker| {
                let db = &worker.journal.connection;
                if !db.is_autocommit() {
                    return Err(Error::RecoveryRequired);
                }
                Ok(db
                    .query_row(
                        "SELECT request FROM admission a WHERE a.owner=?1 AND a.obligation=?2
                 AND EXISTS(SELECT 1 FROM attempt t WHERE t.obligation=a.obligation)",
                        params![owner, obligation],
                        |r| r.get(0),
                    )
                    .optional()?)
            })
            .await
    }

    /// Session ID, mission at admission and original binding version, if any.
    pub async fn request_session(&self, key: &str) -> Result<Option<(String, Option<String>, String)>, Error> {
        let key = key.to_owned();
        self.owner
            .call(move |worker| {
                let db = &worker.journal.connection;
                if !db.is_autocommit() {
                    return Err(Error::RecoveryRequired);
                }
                Ok(db
                    .query_row(
                        "SELECT q.session,q.mission,a.version FROM queued q
                 JOIN admission a ON a.request=q.request
                 WHERE q.request=?1 AND q.session IS NOT NULL",
                        [key],
                        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                    )
                    .optional()?)
            })
            .await
    }

    /// Page admissions, ordered by monotone obligation. Pass zero initially
    /// and the last receipt's obligation thereafter. Limit is 1 through 256.
    pub async fn session_requests(&self, id: &str, after: u64, limit: u32) -> Result<Vec<(String, Report)>, Error> {
        if id.is_empty() || !(1..=256).contains(&limit) || after > i64::MAX as u64 {
            return Err(Error::Incompatible);
        }
        let id = id.to_owned();
        self.owner
            .call(move |worker| {
                let db = &worker.journal.connection;
                if !db.is_autocommit() {
                    return Err(Error::RecoveryRequired);
                }
                let mut query = db.prepare(
                    "SELECT a.request,a.obligation,a.owner,a.status,
                    CASE WHEN EXISTS (SELECT 1 FROM attempt t WHERE t.obligation=a.obligation) THEN 1 ELSE r.started END,
                    r.exit_code,r.cancelled,r.timed_out,d.outcome
                 FROM admission a JOIN queued q ON q.request=a.request
                 LEFT JOIN result r ON r.obligation=a.obligation
                 LEFT JOIN result_decision d ON d.obligation=a.obligation
                 WHERE q.session=?1 AND a.obligation>?2 ORDER BY a.obligation LIMIT ?3",
                )?;
                let mut rows = query.query(params![id, after, limit])?;
                let mut results = Vec::new();
                while let Some(row) = rows.next()? {
                    let status = match row.get::<_, String>(3)?.as_str() {
                        "open" => Status::Outstanding,
                        "prevented" => Status::Prevented,
                        "cleaned" => Status::Cleaned,
                        _ => return Err(Error::Incompatible),
                    };
                    let receipt = Receipt {
                        obligation: row.get(1)?,
                        owner: row.get(2)?,
                        status,
                    };
                    let mut report = Report::receipt_only(receipt);
                    let started: Option<bool> = row.get(4)?;
                    report.start_known |= started.is_some();
                    report.started = started == Some(true);
                    report.exit_code = row.get(5)?;
                    report.cancelled = row.get::<_, Option<bool>>(6)?.unwrap_or_default();
                    report.timed_out = row.get::<_, Option<bool>>(7)?.unwrap_or_default();
                    report.restore_outcome(row.get(8)?)?;
                    worker.live_start(&mut report);
                    results.push((row.get(0)?, report));
                }
                Ok(results)
            })
            .await
    }
}

impl Worker {
    // An individual root exit cannot prove the collective outcome, even
    // when the pipeline consists of a single position.
    pub(super) fn live_start(&self, report: &mut Report) {
        let receipt = report.receipt;
        report.live = false;
        if receipt.status != Status::Outstanding || receipt.owner != self.journal.generation {
            return;
        }
        let Some((_, positions)) = self.active.get(&receipt.obligation) else {
            return;
        };
        for (position, custody) in positions.iter().enumerate() {
            let stage = custody.stage();
            if stage.owner != receipt.owner
                || stage.obligation != receipt.obligation
                || stage.position as usize != position
            {
                continue;
            }
            let facts = custody.snapshot();
            if facts.creation != crate::execution::Creation::Started {
                continue;
            }
            report.started = true;
            report.start_known = true;
            if facts.tree_id.is_some()
                && !facts.assembly_failed
                && facts.start_failure.is_none()
                && facts.root.is_none()
                && facts.root_failure.is_none()
                && facts.cleanup == crate::execution::Cleanup::Pending
            {
                report.live = true;
                break;
            }
        }
    }
}
